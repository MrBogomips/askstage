// Test helpers for board-host: a board host around the real ask-core with fixed tokens, raw HTTP
// requests that set any `Host` and `Origin`, and board sockets whose messages and close are queued
// for the test to await.

import { request as httpRequest, type IncomingHttpHeaders } from "node:http";
import { connect, type Socket } from "node:net";
import {
  BOARD_HOST,
  BOARD_PROTOCOL_VERSION,
  boardSocketProtocols,
  type LookMessage,
  type PluginUpdate,
} from "@askstage/contract";
import WebSocket from "ws";
import type { SocketLimits } from "../../src/board-host/boards.ts";
import {
  type BoardHost,
  createBoardHost,
  type HostPictures,
  type LinkOpener,
} from "../../src/board-host/index.ts";
import {
  AskCore,
  type Clock,
  type CorePorts,
  type PageFiles,
  type UpdateOutcome,
} from "../../src/core/index.ts";
import { type FakeLinkFiles, fakeLinkFiles } from "./link-files-fake.ts";
import { type FakePages, fakePages } from "./page-files-fake.ts";
import { TEST_SHELL } from "./test-shell.ts";

/**
 * ask-core for the tests that call `update` directly: with no page files given, the update reads
 * through the pages port as a call with nothing prepared (the tool takes its pages from
 * `readyPages`, Issue #127).
 */
export class TestCore extends AskCore {
  readonly #pages: PageFiles;

  constructor(ports: CorePorts) {
    super(ports);
    this.#pages = ports.pages;
  }

  override update(request: unknown, pages: PageFiles = this.#pages): UpdateOutcome {
    return super.update(request, pages);
  }
}

/** The board protocol's version, as every message names it. */
export const version = BOARD_PROTOCOL_VERSION;

/** The ask the tests use unless they name another: one plain question, with a token a test may fix. */
export const PLAIN = {
  askId: "order-db-choice-x7k2",
  token: "pV3xK9qLmT2wR7nB4cYh8A",
  questionId: "database",
} as const;

/** The title of the plain ask's one question. */
export const QUESTION_TEXT = "Which database?";

/** The plain ask's one question: a single choice of two options, which the host treats as opaque. */
export const PLAIN_QUESTION = {
  id: PLAIN.questionId,
  title: QUESTION_TEXT,
  plain: {
    text: QUESTION_TEXT,
    options: [
      { id: "postgres", label: "PostgreSQL" },
      { id: "sqlite", label: "SQLite" },
    ],
  },
} as const;

/** The plain ask under another ID when given. */
export const plainChoiceAsk = (askId: string = PLAIN.askId) => ({
  askId,
  title: "Order database",
  questions: [PLAIN_QUESTION],
});

/** A plain answer's value: the options chosen and the free text. */
export const plainValue = (...options: string[]) => ({ options, text: "" });

/** The page file of the paged ask, under the project's pages folder, and its bytes. */
export const PAGE_FILE = ".askstage/pages/delivery.html";
export const PAGE_HTML = "<!DOCTYPE html><p>Delivery guarantee</p>";
/** The page files `startHost` holds unless a test gives others. */
export const PAGE_FILES: Readonly<Record<string, string>> = { [PAGE_FILE]: PAGE_HTML };

/** An ask whose one question `guarantee` is answered on the page `PAGE_FILE`. */
export const pagedAsk = (askId: string = PLAIN.askId) => ({
  askId,
  title: "Delivery",
  questions: [{ id: "guarantee", title: "Delivery guarantee" }],
  pages: [{ file: PAGE_FILE, questions: ["guarantee"] }],
});

// ask-core's Clock port over the runtime's timers, as the session entry point gives it, except that
// a timer left running, such as the grace timer of a board a test closed, does not hold the test
// process.
export const runtimeClock: Clock = {
  now: () => Date.now(),
  after: (ms, run) => {
    const timer = setTimeout(run, ms);
    timer.unref();
    return () => clearTimeout(timer);
  },
};

/** A Clock the test moves by hand: `advance` runs the timers that fall due, in order. */
export const manualClock = () => {
  let now = Date.parse("2026-10-31T14:00:00Z");
  const pending = new Map<number, { at: number; run: () => void }>();
  const delays: number[] = [];
  let next = 0;
  const clock: Clock = {
    now: () => now,
    after: (ms, run) => {
      const id = next++;
      delays.push(ms);
      pending.set(id, { at: now + ms, run });
      return () => pending.delete(id);
    },
  };
  const advance = (ms: number) => {
    const target = now + ms;
    for (;;) {
      const due = [...pending.entries()]
        .filter(([, timer]) => timer.at <= target)
        .sort(([, a], [, b]) => a.at - b.at)[0];
      if (due === undefined) break;
      const [id, timer] = due;
      now = timer.at;
      pending.delete(id);
      timer.run();
    }
    now = target;
  };
  return { clock, advance, delays, pending: () => pending.size };
};

// Ports are held with Bun's listener: the test program loads two versions of Node's types, whose
// merged `net.Server` loses its event methods.
type Held = { stop(closeActive?: boolean): void; readonly port: number };

const hold = (port: number, hostname: string): Held =>
  Bun.listen({ hostname, port, socket: { data: () => undefined } });

/**
 * A port on the loopback interface that was free a moment ago. It is drawn below the range the
 * system hands out to outgoing connections and to ports asked for by number 0, so that test files
 * running in parallel (bun test --parallel) do not take the ports of one another's ranges.
 */
export const freePort = async (): Promise<number> => {
  for (let tries = 0; tries < 50; tries += 1) {
    const port = 20_000 + Math.floor(Math.random() * 12_000);
    try {
      hold(port, BOARD_HOST).stop(true);
      return port;
    } catch {
      // Taken: draw another.
    }
  }
  const probe = hold(0, BOARD_HOST);
  probe.stop(true);
  return probe.port;
};

/** Holds a port on an interface, as another process would; throws when it is taken. */
export const holdPort = async (port: number, host: string = BOARD_HOST): Promise<Held> =>
  hold(port, host);

export const release = async (held: Held): Promise<void> => held.stop(true);

/** Ports `first` to `first + count - 1`, all free a moment ago. */
export const freeRange = async (count: number): Promise<{ first: number; last: number }> => {
  for (let tries = 0; tries < 20; tries += 1) {
    const first = await freePort();
    const held: Held[] = [];
    try {
      for (let port = first; port < first + count; port += 1) held.push(await holdPort(port));
      return { first, last: first + count - 1 };
    } catch {
      // A port of the range is taken: try another start.
    } finally {
      await Promise.all(held.map(release));
    }
  }
  throw new Error(`no ${count} free ports in a row`);
};

export type TestHost = {
  readonly host: BoardHost;
  readonly core: TestCore;
  readonly reported: unknown[];
  /** The lines the host asked to be written to standard error. */
  readonly noticed: string[];
  readonly opened: string[];
  /** The asks whose used launch link was presented again, as the host told them. */
  readonly replayed: string[];
  /** The page files ask-core reads, in memory: a test may write or refuse one. */
  readonly pages: FakePages;
  /** The link files ask-core checks and the host reads, in memory: a test may write or refuse one. */
  readonly linkFiles: FakeLinkFiles;
  /**
   * Creates an ask, with the plain-choice question unless `request` gives another ask, and the
   * call identity `call` when given, and returns its link's port, ID and token.
   */
  ask(
    askId?: string,
    request?: unknown,
    call?: Parameters<AskCore["ask"]>[1],
  ): Promise<{ port: number; askId: string; token: string; link: string }>;
};

/**
 * A board host around the real ask-core, on `ports`, and issuing `tokens` in order before falling
 * back to random ones.
 */
export const startHost = (
  options: {
    ports?: { first: number; last: number };
    tokens?: readonly string[];
    /** Tickets to issue in order, before random ones: launch links and page tickets draw alike. */
    tickets?: readonly string[];
    /** The page files ask-core reads; `PAGE_FILES` by default. */
    pages?: Readonly<Record<string, string>>;
    /** The host's clock for launch tickets; the runtime's by default. */
    now?: () => number;
    limits?: Partial<SocketLimits>;
    /** ask-core's clock; the runtime's by default. */
    clock?: Clock;
    /** The session project, which turns on the context header's messages. */
    projectDir?: string;
    /** Push delivery's record table and the context header's ports. */
    push?: Pick<CorePorts, "records" | "header">;
    /** What a connect asks for as the look message; none by default, so none is sent. */
    look?: () => Promise<LookMessage | undefined>;
    /** Whether the activation screen shows, asked once for each connect; none by default. */
    activation?: () => boolean;
    /** What the plugin versions on the machine say of the running one, asked once for each connect; none by default. */
    update?: () => PluginUpdate | undefined;
    /** Where the picture route saves; without it the route names nothing. */
    pictures?: HostPictures;
    /** The preferences file's port; without it the preferences live in memory. */
    preferences?: CorePorts["preferences"];
    /**
     * The `lan` key of the per-user configuration file, as written; the project file has none. A
     * test may give `userFile` to write the whole file.
     */
    lan?: unknown;
    userFile?: string;
    /** The project file's text, to show that it cannot turn LAN access on. */
    projectFile?: string;
    /** `settings`, which the host reads at its start, in place of ask-core's. */
    settings?: () => Promise<unknown>;
    /** The project files a link may name, with their text; none by default. */
    linkFiles?: Readonly<Record<string, string | Uint8Array>>;
    /** What opens a linked file; without it the host has none. */
    opener?: LinkOpener;
    /** The host is given no link files, as a session with no project root has none. */
    noHostLinks?: boolean;
  } = {},
): TestHost => {
  const reported: unknown[] = [];
  const noticed: string[] = [];
  const opened: string[] = [];
  const replayed: string[] = [];
  const tokens = [...(options.tokens ?? [])];
  const tickets = [...(options.tickets ?? [])];
  const pages = fakePages(options.pages ?? PAGE_FILES);
  const linkFiles = fakeLinkFiles(options.linkFiles);
  let core: TestCore | undefined;
  const host = createBoardHost({
    shell: TEST_SHELL,
    core: () => {
      if (core === undefined) throw new Error("no core yet");
      const own = core;
      if (options.settings === undefined) return own;
      // ask-core with `settings` replaced: its methods keep their own `this`.
      return new Proxy(own, {
        get: (target, key) => {
          if (key === "settings") return options.settings;
          const value = Reflect.get(target, key, target);
          return typeof value === "function" ? value.bind(target) : value;
        },
      });
    },
    report: (error) => reported.push(error),
    notice: (line) => noticed.push(line),
    replayed: (askId) => replayed.push(askId),
    ...(options.ports ? { ports: options.ports } : {}),
    ...(options.limits ? { limits: options.limits } : {}),
    ...(options.tokens ? { token: () => tokens.shift() ?? `random-${crypto.randomUUID()}` } : {}),
    ...(options.projectDir === undefined ? {} : { projectDir: options.projectDir }),
    ...(options.look ? { look: options.look } : {}),
    ...(options.activation ? { activation: options.activation } : {}),
    ...(options.update ? { update: options.update } : {}),
    ...(options.tickets ? { ticket: () => tickets.shift() ?? `r${crypto.randomUUID()}` } : {}),
    ...(options.now ? { now: options.now } : {}),
    ...(options.pictures ? { pictures: options.pictures } : {}),
    ...(options.noHostLinks ? {} : { links: linkFiles.port }),
    ...(options.opener ? { opener: options.opener } : {}),
  });
  const created = new TestCore({
    address: host.address,
    pages: pages.port,
    links: linkFiles.port,
    showing: { check: async () => ({ showable: true }), open: (link) => opened.push(link) },
    identity: { gitUserName: async () => "Paola Greco", loginName: async () => "paola" },
    randomness: { bytes: (count) => crypto.getRandomValues(new Uint8Array(count)) },
    report: (error) => reported.push(error),
    clock: options.clock ?? runtimeClock,
    ...options.push,
    ...(options.lan === undefined &&
    options.userFile === undefined &&
    options.projectFile === undefined
      ? {}
      : {
          config: {
            userFile: async () => {
              const text =
                options.userFile ??
                (options.lan === undefined
                  ? undefined
                  : JSON.stringify({ version: "1.0", lan: options.lan }));
              return text === undefined
                ? { kind: "absent" as const }
                : { kind: "read" as const, text };
            },
            projectFile: async () =>
              options.projectFile === undefined
                ? { kind: "absent" as const }
                : { kind: "read" as const, text: options.projectFile },
            ensureProjectFolders: async () => ({ kind: "no-project" as const }),
            paths: {},
          },
        }),
    ...(options.preferences === undefined ? {} : { preferences: options.preferences }),
  });
  core = created;
  return {
    host,
    core: created,
    reported,
    noticed,
    opened,
    replayed,
    pages,
    linkFiles,
    ask: async (askId, request, call) => {
      const outcome = await created.ask(request ?? plainChoiceAsk(askId), call);
      if (outcome.kind !== "created") throw new Error(`ask not created: ${outcome.kind}`);
      const link = new URL(outcome.ask.board);
      return {
        port: Number(link.port),
        askId: outcome.ask.askId,
        token: link.searchParams.get("t") ?? "",
        link: outcome.ask.board,
      };
    },
  };
};

/** A random ticket of the contract's form: 22 characters of base64url. */
export const newTicket = (): string =>
  Buffer.from(crypto.getRandomValues(new Uint8Array(16))).toString("base64url");

export type Answer = {
  readonly status: number;
  readonly headers: IncomingHttpHeaders;
  readonly body: string;
};

/**
 * One HTTP request through `node:http`, which lets a test set `Host` and `Origin` as any page or
 * tool could; `host: null` sends no `Host` header at all.
 */
export const request = (
  port: number,
  path: string,
  options: {
    method?: string;
    host?: string | null;
    headers?: Readonly<Record<string, string>>;
    /** The request body, sent as it is. */
    body?: Uint8Array;
  } = {},
): Promise<Answer> =>
  new Promise((resolve, reject) => {
    const host = options.host === undefined ? `${BOARD_HOST}:${port}` : options.host;
    const sent = httpRequest(
      {
        host: BOARD_HOST,
        port,
        path,
        method: options.method ?? "GET",
        setHost: false,
        headers: { ...(host === null ? {} : { Host: host }), ...options.headers },
      },
      (answer) => {
        const chunks: Buffer[] = [];
        answer.on("data", (chunk: Buffer) => chunks.push(chunk));
        answer.on("end", () =>
          resolve({
            status: answer.statusCode ?? 0,
            headers: answer.headers,
            body: Buffer.concat(chunks).toString("utf8"),
          }),
        );
      },
    );
    sent.on("error", reject);
    sent.end(options.body);
  });

/**
 * A board socket as the board page opens it, with its messages and close queued. The context
 * header's origin and agent messages are queued apart, so that the exchanges of the board and the
 * state read on their own.
 */
export type BoardSocket = {
  readonly socket: WebSocket;
  /** The next message `board-host` sent, parsed, other than the header's; fails after a wait. */
  next(): Promise<unknown>;
  /** The close code, once `board-host` closed the socket. */
  closed(): Promise<number>;
  /**
   * Sends a message; resolves once `ws` has written it to the socket, or failed to, so that a
   * `terminate()` that follows cannot drop it (the replays' network drops).
   */
  send(message: unknown): Promise<void>;
  /** Messages received and not taken by `next`. */
  readonly pending: unknown[];
  /** The next origin or agent message; fails after a wait. */
  nextHeader(): Promise<unknown>;
  /** Origin and agent messages received and not taken by `nextHeader`. */
  readonly header: unknown[];
  /** The type of every message received, in order, the header's included. */
  readonly types: string[];
};

const HEADER_TYPES: readonly unknown[] = ["origin", "agent"];

const WAIT_MS = 2_000;

const waitFor = async <T>(probe: () => T | undefined, what: string): Promise<T> => {
  const until = Date.now() + WAIT_MS;
  for (;;) {
    const found = probe();
    if (found !== undefined) return found;
    if (Date.now() > until) throw new Error(`timed out waiting for ${what}`);
    await Bun.sleep(5);
  }
};

/**
 * Opens `/ws/<askId>` with the board page's `Origin`, unless `origin` says otherwise, and the
 * subprotocols the shell offers with `token` (the plain ask's unless given; `null` offers none).
 * `protocols` replaces the offer as it is.
 */
export const openSocket = async (
  port: number,
  askId: string,
  options: {
    origin?: string | null;
    host?: string;
    to?: string;
    token?: string | null;
    protocols?: readonly string[];
  } = {},
): Promise<BoardSocket> => {
  const host = options.host ?? `${BOARD_HOST}:${port}`;
  const origin = options.origin === undefined ? `http://${host}` : options.origin;
  // `to` is the address the socket connects to, 127.0.0.1 unless a test reaches another interface.
  const target = options.to?.includes(":") ? `[${options.to}]` : (options.to ?? BOARD_HOST);
  const token = options.token === undefined ? PLAIN.token : options.token;
  const protocols = options.protocols ?? (token === null ? [] : boardSocketProtocols(token));
  const socket = new WebSocket(`ws://${target}:${port}/ws/${askId}`, [...protocols], {
    headers: { Host: host },
    ...(origin === null ? {} : { origin }),
  });
  const pending: unknown[] = [];
  const header: unknown[] = [];
  const types: string[] = [];
  let code: number | undefined;
  const queueOf = (type: unknown) => (HEADER_TYPES.includes(type) ? header : pending);
  socket.on("message", (data) => {
    const message = JSON.parse(String(data)) as { type?: unknown };
    types.push(String(message.type));
    queueOf(message.type).push(message);
  });
  socket.on("close", (closeCode) => {
    code = closeCode;
  });
  await new Promise<void>((resolve, reject) => {
    socket.once("open", () => resolve());
    socket.once("error", reject);
    socket.once("unexpected-response", (_request, answer) =>
      reject(new Error(`upgrade refused: ${answer.statusCode}`)),
    );
  });
  return {
    socket,
    pending,
    header,
    types,
    next: () => waitFor(() => pending.shift(), "a message"),
    nextHeader: () => waitFor(() => header.shift(), "an origin or agent message"),
    closed: () => waitFor(() => code, "the close"),
    send: (message) =>
      new Promise<void>((resolve) => socket.send(JSON.stringify(message), () => resolve())),
  };
};

/** A client's text frame of `payload`: masked, as RFC 6455 requires of a client, of any length. */
export const clientFrame = (payload: string): Buffer => {
  const data = Buffer.from(payload);
  const mask = Buffer.from([1, 2, 3, 4]);
  let header: Buffer;
  if (data.length < 126) {
    header = Buffer.from([0x81, 0x80 | data.length]);
  } else if (data.length < 65_536) {
    header = Buffer.from([0x81, 0x80 | 126, 0, 0]);
    header.writeUInt16BE(data.length, 2);
  } else {
    header = Buffer.from([0x81, 0x80 | 127, 0, 0, 0, 0, 0, 0, 0, 0]);
    header.writeBigUInt64BE(BigInt(data.length), 2);
  }
  const masked = data.map((byte, at) => byte ^ (mask[at % 4] ?? 0));
  return Buffer.concat([header, mask, masked]);
};

/** A peer on raw TCP that has opened `/ws/<askId>`, and whether the host has ended it. */
export type RawPeer = {
  readonly socket: Socket;
  /** Whether the host ended the TCP connection within `ms`. */
  endedWithin(ms: number): Promise<boolean>;
};

/**
 * Opens `/ws/<askId>` over raw TCP, writing `trailing` in the same write as the opening handshake,
 * as a peer that does not wait for the answer may, and never answering a close frame.
 */
export const rawUpgrade = (
  port: number,
  askId: string,
  trailing: Buffer = Buffer.alloc(0),
  token: string = PLAIN.token,
): Promise<RawPeer> =>
  new Promise((resolve, reject) => {
    let ended = false;
    const socket = connect({ host: BOARD_HOST, port }, () => {
      const handshake = [
        `GET /ws/${askId} HTTP/1.1`,
        `Host: ${BOARD_HOST}:${port}`,
        `Origin: http://${BOARD_HOST}:${port}`,
        "Upgrade: websocket",
        "Connection: Upgrade",
        "Sec-WebSocket-Key: dGhlIHNhbXBsZSBub25jZQ==",
        "Sec-WebSocket-Version: 13",
        `Sec-WebSocket-Protocol: ${boardSocketProtocols(token).join(", ")}`,
        "",
        "",
      ].join("\r\n");
      socket.write(Buffer.concat([Buffer.from(handshake), trailing]));
    });
    socket.on("close", () => {
      ended = true;
    });
    socket.on("error", () => undefined);
    socket.once("data", (data) => {
      if (!String(data).startsWith("HTTP/1.1 101")) {
        reject(new Error(String(data).split("\r\n")[0]));
        return;
      }
      resolve({
        socket,
        endedWithin: async (ms) => {
          const until = Date.now() + ms;
          while (!ended && Date.now() < until) await Bun.sleep(5);
          return ended;
        },
      });
    });
  });

/**
 * The status an upgrade to `/ws/<askId>` is refused with, or "open" when it is accepted; it offers
 * the subprotocols of `token`, the plain ask's unless given (`null`: none).
 */
export const upgradeStatus = (
  port: number,
  path: string,
  headers: Readonly<Record<string, string>>,
  token: string | null = PLAIN.token,
): Promise<number | "open"> =>
  new Promise((resolve, reject) => {
    const socket = new WebSocket(
      `ws://${BOARD_HOST}:${port}${path}`,
      token === null ? [] : [...boardSocketProtocols(token)],
      { headers },
    );
    socket.once("open", () => {
      socket.terminate();
      resolve("open");
    });
    socket.once("unexpected-response", (_request, answer) => {
      resolve(answer.statusCode ?? 0);
      answer.resume();
    });
    socket.once("error", (error) => {
      if (/Unexpected server response: (\d+)/.test(error.message)) {
        resolve(Number(/Unexpected server response: (\d+)/.exec(error.message)?.[1]));
      } else reject(error);
    });
  });

/** The status of an ask's first question as ask-core shows it, or none for an ask it does not show. */
export const firstQuestionState = (core: AskCore, askId: string): string | undefined => {
  const view = core.board(askId);
  return view === undefined || view.state === "discarded"
    ? undefined
    : view.status.questions[0]?.status;
};

/** A board socket that has sent `connect` with the token and taken the board and the state. */
export const connectBoard = async (
  port: number,
  askId: string,
  token: string,
  options: { host?: string; to?: string } = {},
): Promise<BoardSocket> => {
  const board = await openSocket(port, askId, { ...options, token });
  await board.send({ version, type: "connect", token });
  const opening = [await board.next(), await board.next()] as { type: string }[];
  if (opening[0]?.type !== "board" || opening[1]?.type !== "state") {
    throw new Error(`the board opened with ${opening.map((message) => message.type).join(", ")}`);
  }
  return board;
};

// A WebSocket client that completes the opening handshake and then never answers a close frame.
export const silentSocket = (
  port: number,
  path: string,
  token: string | null = PLAIN.token,
): Promise<Socket> =>
  new Promise((resolve, reject) => {
    const socket = connect({ host: BOARD_HOST, port }, () => {
      socket.write(
        [
          `GET /ws/${path} HTTP/1.1`,
          `Host: ${BOARD_HOST}:${port}`,
          `Origin: http://${BOARD_HOST}:${port}`,
          "Upgrade: websocket",
          "Connection: Upgrade",
          "Sec-WebSocket-Key: dGhlIHNhbXBsZSBub25jZQ==",
          "Sec-WebSocket-Version: 13",
          ...(token === null
            ? []
            : [`Sec-WebSocket-Protocol: ${boardSocketProtocols(token).join(", ")}`]),
          "",
          "",
        ].join("\r\n"),
      );
    });
    socket.once("data", (data) => {
      if (String(data).startsWith("HTTP/1.1 101")) resolve(socket);
      else reject(new Error(String(data).split("\r\n")[0]));
    });
    socket.once("error", reject);
  });

type StateShown = {
  readonly type: string;
  readonly questions?: readonly {
    readonly id: string;
    readonly draft?: { readonly number: number };
  }[];
};

/**
 * Answers the plain question on a live board as the shell does: a draft of `value` (SQLite unless
 * given) with request `id`, then a Send of the draft the state shows with request `id + 1`. Returns
 * what answered each request and the state after the Send.
 */
export const answerOnBoard = async (
  board: BoardSocket,
  value: unknown = plainValue("sqlite"),
  id = 1,
): Promise<{ drafted: unknown; sent: unknown; state: unknown }> => {
  await board.send({
    version,
    type: "draft",
    id,
    questionId: PLAIN.questionId,
    wording: 1,
    value,
    summary: "SQLite",
  });
  const drafted = await board.next();
  const shown = (await board.next()) as StateShown;
  const number = shown.questions?.find((question) => question.id === PLAIN.questionId)?.draft
    ?.number;
  await board.send({
    version,
    type: "send",
    id: id + 1,
    answers: [{ questionId: PLAIN.questionId, draft: number ?? 0 }],
  });
  const sent = await board.next();
  return { drafted, sent, state: await board.next() };
};
