// The board protocol over each board's WebSocket. Until a socket's `connect` is accepted, nothing
// of the ask reaches it and it costs the host little: a first message that is not `connect` with
// the board's token is refused with reason `token` before the schema validator reads it, a
// `connect` with the token but of another major with reason `version`, and the socket is closed; a
// socket that sends more than `PRE_CONNECT_MAX_BYTES` before its `connect` is accepted is ended
// unanswered. Once accepted, the socket is the ask's live board: a newer one takes it over, the
// older tab is told it moved and closed, refusals leave it open and the ask unchanged, and
// ask-core's events reach it as the board, the state, the close and the discard.
//
// Accepting a board and the live board's close are reported to ask-core, which runs the grace
// timer. A live board's presence messages say whether the user works on it, which ask-core hears
// with `setWorking` until it closes or is taken over. With the session project given, a live board
// also gets who asked and where and the agent status at its opening, and each change of the status.
// With a look given, each live board also gets the token files' checked result after its state.

import type { Duplex } from "node:stream";
import {
  ABOUT_QUOTE_CHARS,
  type AgentStatus,
  BOARD_CLOSE_CODES,
  BOARD_MESSAGE_MAX_BYTES,
  type BoardClosing,
  type ClosedReason,
  type DiscardReason,
  FEEDBACK_LIMITS,
  type HostMessage,
  LINK_PICTURE_BYTES,
  LINK_VIEW_BYTES,
  LOOK_LIMITS,
  type LookMessage,
  type OpenRequest,
  PAGE_LIMITS,
  type PageMessage,
  type PictureRequest,
  type PluginUpdate,
  type PreferencesRequest,
  pagePath,
  type ReadRequest,
  type RefusalReason,
  type RevealRequest,
  type ShellRequest,
  THREAD_WINDOW,
  type TicketRequest,
} from "@askstage/contract";
import { type Problem, validateBoardMessage, validateLook } from "@askstage/contract/validate";
import { type RawData, WebSocket } from "ws";
import type { CoreEvent, ShellCommand, ShellCommandOutcome } from "../core/index.ts";
import type { HostCore } from "./index.ts";
import { LINK_BUDGET_CAPACITY, LinkBudget } from "./link-budget.ts";
import { busyRefusal, type LinkServing, openLink, pictureLink, readLink } from "./link-requests.ts";
import {
  boardMessage,
  closedMessage,
  discardedMessage,
  doneMessage,
  issuedMessage,
  MOVED,
  type OpenAskView,
  problemsDetail,
  refusedMessage,
  stateMessage,
} from "./messages.ts";
import type { PageTickets } from "./page-tickets.ts";
import { presenceOf } from "./presence.ts";
import { type RevealServing, revealPicture } from "./reveal.ts";
import type { BoardTokens } from "./tokens.ts";
import { agentMessage, originMessage } from "./who-and-where.ts";

/**
 * The largest message a board page may send: the contract's `BOARD_MESSAGE_MAX_BYTES`. It bounds
 * what the schema validator, which reports every error, ever reads.
 */
export const MESSAGE_MAX_BYTES = BOARD_MESSAGE_MAX_BYTES;

/**
 * The most a socket may send before its `connect` is accepted, frames included: far above what a
 * `connect` takes, far below `MESSAGE_MAX_BYTES`, so a socket without the board's token cannot make
 * the host read a live board's largest message.
 */
export const PRE_CONNECT_MAX_BYTES = 8 * 1024;

// What a board's opening weighs at most, in bytes. Sizes bounded in UTF-16 units of JSON text take
// at most 3 bytes of UTF-8 a unit; sizes bounded in characters at most 6 (a control character,
// escaped). The rest is IDs, numbers and field names. A question weighs its declaration, its answer's
// and its draft's values and summaries, and its decline's reason.
const ID_MAX_BYTES = 64;
const QUESTION_OPENING_MAX_BYTES =
  3 * (PAGE_LIMITS.questionChars + 2 * PAGE_LIMITS.valueChars) +
  6 * (2 * PAGE_LIMITS.summaryChars + PAGE_LIMITS.reasonChars + 2 * PAGE_LIMITS.fileChars) +
  1024;
// A page names its file, and the pages together list each question at most once.
const PAGES_OPENING_MAX_BYTES =
  PAGE_LIMITS.pages * (6 * PAGE_LIMITS.fileChars + 64) + PAGE_LIMITS.questions * (ID_MAX_BYTES + 8);
// The thread's window, each message with its cursor, question, the cursor it answers and, from
// board protocol 1.8, what it is about: a file's path, a heading, a passage of at most
// `ABOUT_QUOTE_CHARS` characters, the lines and the thread, each character escaped to six bytes.
const ABOUT_OPENING_MAX_BYTES =
  6 * (PAGE_LIMITS.linkFileChars + PAGE_LIMITS.linkNameChars + ABOUT_QUOTE_CHARS) + 256;
const THREAD_OPENING_MAX_BYTES =
  THREAD_WINDOW * (6 * PAGE_LIMITS.chatChars + ABOUT_OPENING_MAX_BYTES + 512);
// The look message, sent after the state: each diagnostic's path and message in characters, as
// above, and a theme's twenty colours at under 30 bytes each, with its name and ID; the colours,
// the three font lists (under 700 characters, a quote escaped to 2 bytes) and the eight sizes, and
// the envelope, in the rest.
export const LOOK_OPENING_MAX_BYTES =
  LOOK_LIMITS.diagnostics * (6 * (LOOK_LIMITS.pathChars + LOOK_LIMITS.messageChars) + 64) +
  LOOK_LIMITS.themes * 1024 +
  8192;
// The agent's drafted Issue in the state: its title and body, bounded by the address that opens it.
const FEEDBACK_OPENING_MAX_BYTES =
  6 * (FEEDBACK_LIMITS.addressChars + 2 * FEEDBACK_LIMITS.titleChars);
// The ask's own links in the board document: a name in characters and an address or a path in
// characters, as above, and each link's number, kind and field names in the rest. A question's links
// are part of its declaration, which `QUESTION_OPENING_MAX_BYTES` bounds.
const ASK_LINKS_OPENING_MAX_BYTES =
  PAGE_LIMITS.askLinks *
  (6 * (PAGE_LIMITS.linkNameChars + Math.max(PAGE_LIMITS.linkUrlChars, PAGE_LIMITS.linkFileChars)) +
    128);
export const OPENING_MAX_BYTES =
  ASK_LINKS_OPENING_MAX_BYTES +
  PAGE_LIMITS.questions * QUESTION_OPENING_MAX_BYTES +
  LOOK_OPENING_MAX_BYTES +
  PAGES_OPENING_MAX_BYTES +
  THREAD_OPENING_MAX_BYTES +
  6 * (PAGE_LIMITS.activityChars + PAGE_LIMITS.reasonChars + PAGE_LIMITS.titleChars) +
  FEEDBACK_OPENING_MAX_BYTES +
  4096;

/**
 * What a `document` message weighs at most: the file's text read up to `LINK_VIEW_BYTES`, each byte
 * a control character that JSON escapes to six, the path it names (minor 1.4) at the most characters
 * a link's file takes, each escaped likewise, and the envelope.
 */
export const LINK_TEXT_MESSAGE_MAX_BYTES = 6 * (LINK_VIEW_BYTES + PAGE_LIMITS.linkFileChars) + 1024;

/**
 * What a `picture` message weighs at most (minor 1.4): a file read up to `LINK_PICTURE_BYTES` in
 * base64, which JSON escapes nothing of, and the envelope.
 */
export const LINK_PICTURE_MESSAGE_MAX_BYTES = 4 * Math.ceil(LINK_PICTURE_BYTES / 3) + 1024;

/**
 * The most a board's socket may hold unsent: a peer that keeps sending without reading the replies
 * is ended at this point, rather than growing the session process's memory. It holds the largest
 * opening an ask can have, its document and its state, with a message of the board's own largest, a
 * read and a picture of a document in flight, so a board within the contract's bounds always opens.
 */
export const SEND_BUFFER_MAX_BYTES =
  OPENING_MAX_BYTES +
  MESSAGE_MAX_BYTES +
  LINK_TEXT_MESSAGE_MAX_BYTES +
  LINK_PICTURE_MESSAGE_MAX_BYTES;

/**
 * How long a socket may wait before its first message. The board page sends `connect` as soon as
 * its socket opens, from the open event, which a hidden tab does not throttle the way it throttles
 * timers; a socket still silent then is refused like one whose first message is not `connect`.
 */
export const CONNECT_TIMEOUT_MS = 5_000;

/**
 * The most sockets that may wait for their first message at once, across every ask. A board page's
 * socket waits only for as long as its `connect` takes to arrive.
 */
export const WAITING_SOCKETS_MAX = 64;

/** What bounds the sockets that have not sent their first message yet, and the live ones. */
export type SocketLimits = {
  readonly connectTimeoutMs: number;
  readonly waitingMax: number;
  /** The most a socket may send before its `connect` is accepted: `PRE_CONNECT_MAX_BYTES`. */
  readonly preConnectMaxBytes: number;
  /** The most a socket may hold unsent: `SEND_BUFFER_MAX_BYTES`. */
  readonly sendBufferMaxBytes: number;
};

/** RFC 6455's "try again later": over the cap, the board page reconnects with backoff. */
const TRY_AGAIN_LATER = 1013;

/**
 * How long a board's socket may take to finish a close handshake, when the host closes or
 * board-host closes one socket, such as after a refusal before `connect`; past it, it is ended.
 */
export const CLOSE_GRACE_MS = 500;

/** RFC 6455's "going away": the session process is closing the board listener. */
const GOING_AWAY = 1001;

const FIRST_MESSAGE = "the first message on a board's socket is connect with its token";
const NOT_THIS_SESSION = "the token does not open a board of this session";
const NOT_JSON = "a board-protocol message is a JSON object in a text frame";
const CONNECTED = "the board is already connected";

// An ask's link requests: the tail of the chain each waits on, how many wait, and whether the ask
// was discarded, which drops what is left.
type LinkQueue = { tail: Promise<void>; waiting: number; discarded: boolean };

type Connection = {
  readonly socket: WebSocket;
  readonly askId: string;
  /** Whether it came to a loopback address with a loopback `Host`: only then a file is opened. */
  readonly local: boolean;
  phase: "waiting" | "live" | "closed";
  /** Whether its last presence message says the user works on it, as ask-core last heard. */
  working: boolean;
  /** Cancels the first-message timer of a waiting socket. */
  stopTimer: () => void;
  /** Stops counting what the socket sends before its `connect` is accepted. */
  stopCounting: () => void;
};

const parse = (data: RawData, binary: boolean): unknown => {
  if (binary) return undefined;
  const text = Array.isArray(data)
    ? Buffer.concat(data).toString("utf8")
    : Buffer.from(data as ArrayBuffer).toString("utf8");
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
};

/** What a live board does with each of ask-core's events, by type. */
type Heard = {
  readonly [T in CoreEvent["type"]]: (
    connection: Connection,
    event: Extract<CoreEvent, { readonly type: T }>,
  ) => void;
};

// The size of a message as it arrived, in bytes.
const sizeOf = (data: RawData): number =>
  Array.isArray(data)
    ? data.reduce((total, chunk) => total + chunk.byteLength, 0)
    : (data as Buffer | ArrayBuffer).byteLength;

// The request a message on a live socket carries, or the refusal it gets: the socket stays open
// and the ask unchanged.
const requestOf = (value: unknown): ShellRequest | HostMessage => {
  if (value === undefined) return refusedMessage("schema", NOT_JSON);
  const checked = validateBoardMessage("toHost", value);
  if (!checked.ok) {
    return refusedMessage(refusalOf(value, checked), problemsDetail(checked.problems), idOf(value));
  }
  const message = checked.value as PageMessage;
  if (message.type === "connect") return refusedMessage("schema", CONNECTED);
  return message;
};

// Why the validator refused a message: its version, the values of a preferences request (every
// problem is in its `set`, which it names: section 7.2's `invalid`), or its shape.
const refusalOf = (
  value: unknown,
  checked: { readonly reason: "version" | "schema"; readonly problems: readonly Problem[] },
): RefusalReason => {
  if (checked.reason === "version") return "version";
  const inSet =
    isRecord(value) &&
    value.type === "preferences" &&
    Object.hasOwn(value, "set") &&
    checked.problems.every(({ path }) => path === "/set" || path.startsWith("/set/"));
  return inSet ? "invalid" : "schema";
};

// A refused message's `id`, when it carries one the contract would accept.
const idOf = (value: unknown): number | undefined => {
  const id = isRecord(value) ? value.id : undefined;
  return typeof id === "number" && Number.isSafeInteger(id) && id >= 1 ? id : undefined;
};

// The requests of the shell that are commands on the ask: a ticket, the preferences and a link's
// requests and the showing of a saved picture are answered by the host itself.
type ShellCommandRequest = Exclude<
  ShellRequest,
  TicketRequest | PreferencesRequest | ReadRequest | OpenRequest | PictureRequest | RevealRequest
>;

// What a postpone or a decline names, as ask-core takes it: the schema holds that exactly one of the
// two forms is given.
const settledBy = (
  request: ShellCommandRequest & {
    type: "postpone" | "decline";
  },
): Omit<Extract<ShellCommand, { kind: "postpone" }>, "kind"> =>
  request.questions === undefined
    ? { questionId: request.questionId }
    : { questions: request.questions };

// The command ask-core takes for a request of the shell other than a ticket.
const shellCommandOf = (request: ShellCommandRequest): ShellCommand => {
  switch (request.type) {
    case "draft":
      return {
        kind: "draft",
        questionId: request.questionId,
        wording: request.wording,
        value: request.value,
        ...(request.page === undefined ? {} : { page: request.page }),
        ...(request.summary === undefined ? {} : { summary: request.summary }),
      };
    case "send":
      return {
        kind: "send",
        answers: request.answers,
        ...(request.note === undefined ? {} : { note: request.note }),
      };
    case "postpone":
      return { kind: "postpone", ...settledBy(request) };
    case "decline":
      return {
        kind: "decline",
        ...settledBy(request),
        ...(request.reason === undefined ? {} : { reason: request.reason }),
      };
    case "chat":
      return {
        kind: "chat",
        text: request.text,
        ...(request.questionId === undefined ? {} : { questionId: request.questionId }),
        ...(request.change === undefined ? {} : { change: request.change }),
        ...(request.about === undefined ? {} : { about: request.about }),
      };
    case "close":
      return { kind: "close" };
  }
};

/** Who closed, as the board protocol says it: a subagent's end is AskStage's doing. */
const CLOSED_BY: Readonly<Record<ClosedReason, BoardClosing["by"]>> = {
  user: "user",
  agent: "agent",
  "agent-finished": "askstage",
};

type Refusal = { readonly reason: "token" | "version"; readonly detail: string };

export type BoardsDeps = {
  readonly core: HostCore;
  readonly tokens: BoardTokens;
  readonly pageTickets: PageTickets;
  readonly report: (error: unknown) => void;
  /** The defaults of this module unless given. */
  readonly limits?: Partial<SocketLimits>;
  /** The session project: with it, the context header's messages go to each live board. */
  readonly projectDir?: string;
  /** What a connect asks for as the look message; without it, none is sent. */
  readonly look?: () => Promise<LookMessage | undefined>;
  /** Whether the activation screen shows; asked once for each connect. */
  readonly activation?: () => boolean;
  /** What the plugin versions on this machine say of the running one; asked once for each connect. */
  readonly update?: () => PluginUpdate | undefined;
  /** The link files and the opener the shell's `read` and `open` requests use. */
  readonly links?: LinkServing["links"];
  readonly opener?: LinkServing["opener"];
  /** The picture store the `reveal` request looks a saved session picture up in. */
  readonly pictures?: RevealServing["pictures"];
  /** Milliseconds, for the count of a connection's requests for linked files; the runtime's by default. */
  readonly now?: () => number;
};

const isRecord = (value: unknown): value is Readonly<Record<string, unknown>> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

/** Every board socket of the session process, and each ask's live one. */
export class Boards {
  readonly #core: HostCore;
  readonly #tokens: BoardTokens;
  readonly #pageTickets: PageTickets;
  readonly #report: (error: unknown) => void;
  readonly #live = new Map<string, Connection>();
  readonly #sockets = new Set<WebSocket>();
  readonly #waiting = new Set<Connection>();
  readonly #limits: SocketLimits;
  // The connection whose command ask-core is applying: its answer, state and close come from the
  // command, after the `done` or `refused` that answers it.
  #acting: Connection | undefined;
  readonly #projectDir: string | undefined;
  readonly #look: (() => Promise<LookMessage | undefined>) | undefined;
  readonly #activation: (() => boolean) | undefined;
  readonly #update: (() => PluginUpdate | undefined) | undefined;
  readonly #serving: LinkServing;
  readonly #revealing: RevealServing;
  readonly #now: () => number;
  // The count of each ask's requests for linked files: shared by its connections, and kept as it
  // stands when another takes the board over. Made at the ask's first request and dropped with it.
  readonly #budgets = new Map<string, LinkBudget>();
  // The ask's link requests in the order they came: the tail of the chain each one waits on.
  readonly #linkQueues = new Map<string, LinkQueue>();
  // Set when the host starts closing: no socket is accepted or heard from then.
  #closing = false;

  constructor(deps: BoardsDeps) {
    this.#core = deps.core;
    this.#tokens = deps.tokens;
    this.#pageTickets = deps.pageTickets;
    this.#report = deps.report;
    this.#limits = {
      connectTimeoutMs: deps.limits?.connectTimeoutMs ?? CONNECT_TIMEOUT_MS,
      waitingMax: deps.limits?.waitingMax ?? WAITING_SOCKETS_MAX,
      preConnectMaxBytes: deps.limits?.preConnectMaxBytes ?? PRE_CONNECT_MAX_BYTES,
      sendBufferMaxBytes: deps.limits?.sendBufferMaxBytes ?? SEND_BUFFER_MAX_BYTES,
    };
    this.#projectDir = deps.projectDir;
    this.#look = deps.look;
    this.#activation = deps.activation;
    this.#update = deps.update;
    this.#serving = { core: deps.core, links: deps.links, opener: deps.opener };
    this.#revealing = { pictures: deps.pictures, opener: deps.opener };
    this.#now = deps.now ?? Date.now;
  }

  /**
   * Takes a socket opened at `/ws/<askId>` over the upgraded `stream`; it waits for its `connect`
   * within the connect timeout. Over the cap on waiting sockets, it is closed at once with "try
   * again later". `local` is whether it came to a loopback address with a loopback `Host`.
   */
  attach(socket: WebSocket, askId: string, stream: Duplex, local = false): void {
    const connection: Connection = {
      socket,
      askId,
      local,
      phase: "waiting",
      working: false,
      stopTimer: () => undefined,
      stopCounting: () => undefined,
    };
    this.#sockets.add(socket);
    this.#countBeforeConnect(connection, stream);
    socket.on("error", (error) => this.#report(error));
    socket.on("close", () => {
      this.#sockets.delete(socket);
      connection.stopCounting();
      this.#settle(connection);
      this.#guard(() => this.#setWorking(connection, false));
      connection.phase = "closed";
      // Closing a board discards nothing: only the live slot is freed, and ask-core hears that its
      // live board closed, which starts its grace timer.
      if (this.#live.get(askId) === connection) {
        this.#live.delete(askId);
        if (!this.#closing) this.#guard(() => this.#core.disconnected(askId));
      }
    });
    if (this.#waiting.size >= this.#limits.waitingMax) {
      this.#close(connection, TRY_AGAIN_LATER);
      return;
    }
    this.#waiting.add(connection);
    const timer = setTimeout(
      () => this.#guard(() => this.#timedOut(connection)),
      this.#limits.connectTimeoutMs,
    );
    connection.stopTimer = () => clearTimeout(timer);
    socket.on("message", (data, binary) =>
      this.#guard(() => this.#receive(connection, data, binary)),
    );
  }

  /** ask-core's events, forwarded to the ask's live board. */
  hear(event: CoreEvent): void {
    // A discarded ask's count goes with it, whether or not a board is open.
    if (event.type === "discarded") {
      this.#budgets.delete(event.askId);
      const queue = this.#linkQueues.get(event.askId);
      if (queue !== undefined) queue.discarded = true;
      this.#linkQueues.delete(event.askId);
    }
    const connection = this.#live.get(event.askId);
    if (connection === undefined) return;
    const handle = this.#heard[event.type] as (connection: Connection, event: CoreEvent) => void;
    this.#guard(() => handle(connection, event));
  }

  // What a live board hears of each of ask-core's events, by type.
  readonly #heard: Heard = {
    appended: (connection) => {
      if (this.#acting !== connection) this.#sendState(connection);
    },
    received: (connection) => this.#sendState(connection),
    discarded: (connection, event) => {
      this.#pageTickets.forget(connection.askId);
      this.#discard(connection, event.reason);
    },
    document: (connection) => {
      const view = this.#view(connection.askId);
      if (view !== undefined) this.#send(connection, boardMessage(view));
    },
    state: (connection) => {
      if (this.#acting !== connection) this.#sendState(connection);
    },
    closed: (connection, event) => {
      if (this.#acting !== connection) this.#sendClosed(connection, event.reason);
    },
    agent: (connection, event) => {
      this.#sendAgent(connection, event.status);
      this.#sendState(connection);
    },
    origin: (connection) => this.#sendOrigin(connection),
  };

  /**
   * Closes every socket with "going away" and waits for their close handshakes, those already
   * closing included, within `CLOSE_GRACE_MS`; any socket still open then is ended.
   */
  async closeAll(): Promise<void> {
    this.#closing = true;
    for (const connection of this.#waiting) connection.stopTimer();
    this.#waiting.clear();
    const sockets = [...this.#sockets];
    const closed = sockets.map(
      (socket) =>
        new Promise<void>((resolve) => {
          if (socket.readyState === WebSocket.CLOSED) resolve();
          else socket.once("close", () => resolve());
        }),
    );
    for (const socket of sockets) {
      if (socket.readyState === WebSocket.OPEN) socket.close(GOING_AWAY);
    }
    let timer: ReturnType<typeof setTimeout> | undefined;
    const bound = new Promise<void>((resolve) => {
      timer = setTimeout(resolve, CLOSE_GRACE_MS);
    });
    await Promise.race([Promise.all(closed), bound]);
    clearTimeout(timer);
    for (const socket of this.#sockets) socket.terminate();
  }

  // What a socket sends before its `connect` is accepted is counted as it arrives, where the
  // runtime's WebSocket reads the upgraded stream, as the `ws` package does: past the bound, the
  // socket is ended mid-frame, before the rest is read. Where the runtime reads it natively, as
  // Bun's own WebSocket does, `#receive` bounds each message before it is parsed.
  #countBeforeConnect(connection: Connection, stream: Duplex): void {
    let counting = true;
    let received = 0;
    const count = (chunk: Buffer) => {
      if (!counting) return;
      received += chunk.byteLength;
      if (received > this.#limits.preConnectMaxBytes) this.#guard(() => this.#cutOff(connection));
    };
    stream.on("data", count);
    connection.stopCounting = () => {
      counting = false;
      stream.off("data", count);
    };
  }

  // A socket that sent too much before its `connect` was accepted is ended, unanswered.
  #cutOff(connection: Connection): void {
    connection.stopCounting();
    this.#settle(connection);
    connection.phase = "closed";
    connection.socket.terminate();
  }

  #guard(run: () => void): void {
    try {
      run();
    } catch (error) {
      this.#report(error);
    }
  }

  #receive(connection: Connection, data: RawData, binary: boolean): void {
    if (connection.phase === "closed" || this.#closing) return;
    if (connection.phase === "waiting") {
      this.#settle(connection);
      if (sizeOf(data) > this.#limits.preConnectMaxBytes) this.#cutOff(connection);
      else this.#connect(connection, parse(data, binary));
      return;
    }
    this.#command(connection, parse(data, binary));
  }

  // A socket no longer waiting for its first message: its timer stops and its place frees.
  #settle(connection: Connection): void {
    connection.stopTimer();
    this.#waiting.delete(connection);
  }

  // No first message in time: refused as a socket whose first message is not `connect`.
  #timedOut(connection: Connection): void {
    if (connection.phase !== "waiting" || this.#closing) return;
    this.#settle(connection);
    this.#send(connection, refusedMessage("token", FIRST_MESSAGE));
    this.#close(connection, BOARD_CLOSE_CODES.refused);
  }

  // The board a first message opens, or why it opens none. Only a `connect` carrying the board's
  // token reaches the schema validator, whose work grows with what it is given.
  #opening(askId: string, value: unknown): OpenAskView | Refusal {
    if (!isRecord(value) || value.type !== "connect" || typeof value.token !== "string") {
      return { reason: "token", detail: FIRST_MESSAGE };
    }
    if (!this.#tokens.opens(askId, value.token))
      return { reason: "token", detail: NOT_THIS_SESSION };
    const checked = validateBoardMessage("toHost", value);
    if (!checked.ok && checked.reason === "version") {
      return { reason: "version", detail: problemsDetail(checked.problems) };
    }
    if (!checked.ok) return { reason: "token", detail: FIRST_MESSAGE };
    const view = this.#view(askId);
    // A discarded ask's token stops working.
    return view ?? { reason: "token", detail: NOT_THIS_SESSION };
  }

  #connect(connection: Connection, value: unknown): void {
    const opening = this.#opening(connection.askId, value);
    if ("reason" in opening) {
      this.#send(connection, refusedMessage(opening.reason, opening.detail));
      this.#close(connection, BOARD_CLOSE_CODES.refused);
    } else {
      this.#accept(connection, opening);
    }
  }

  // The ask's live board is now this socket. ask-core hears of a board connecting when the ask had
  // none; a takeover hands the board from one tab to another: the older one is told it moved and
  // closed, and ask-core hears nothing.
  #accept(connection: Connection, view: OpenAskView): void {
    connection.stopCounting();
    const previous = this.#live.get(connection.askId);
    this.#live.set(connection.askId, connection);
    connection.phase = "live";
    // The preferences file is read as a board connects, so the opening state holds what it holds now.
    this.#core.loadPreferences();
    if (previous === undefined) {
      this.#core.connected(connection.askId);
    } else {
      this.#setWorking(previous, false);
      this.#send(previous, MOVED);
      this.#close(previous, BOARD_CLOSE_CODES.moved);
    }
    this.#open(connection, this.#view(connection.askId) ?? view);
  }

  // The opening state: the state, from minor 1.6 whether the activation screen shows, and from minor
  // 1.10 what the plugin versions on this machine say of the running one (absent when not known). A
  // closed ask's board opens locked and shows no activation screen, and does not use up the day's
  // showing; it still shows its version. Neither rule ever throws; one that does is reported, and
  // the screen shows as without the rule, or the update is left out.
  #openingState(view: OpenAskView): HostMessage {
    const state = { ...stateMessage(view), ...this.#updateField() };
    const rule = this.#activation;
    if (rule === undefined) return state as HostMessage;
    if (view.closed !== undefined) return { ...state, activation: false } as HostMessage;
    let show = true;
    try {
      show = rule();
    } catch (error) {
      this.#report(error);
    }
    return { ...state, activation: show } as HostMessage;
  }

  // The `update` field of the opening state, or nothing.
  #updateField(): { readonly update?: PluginUpdate } {
    try {
      const update = this.#update?.();
      return update === undefined ? {} : { update };
    } catch (error) {
      this.#report(error);
      return {};
    }
  }

  // The board's opening, in order: its document, its state, the close when the ask is closed, then
  // who asked and where, the agent status, and the look, which follows when its files are read.
  #open(connection: Connection, view: OpenAskView): void {
    this.#send(connection, boardMessage(view));
    this.#send(connection, this.#openingState(view));
    if (view.closed !== undefined) this.#sendClosed(connection, view.closed);
    this.#sendOrigin(connection);
    const status = this.#core.agentStatus?.(connection.askId);
    if (status !== undefined) this.#sendAgent(connection, status);
    this.#sendLook(connection);
  }

  // The token files' checked result, read again for this connect. Nothing it does can fail the
  // connection: a rejection, a throw or a message the schema refuses is reported and sends nothing,
  // and a board that closed or moved meanwhile gets nothing.
  #sendLook(connection: Connection): void {
    const look = this.#look;
    if (look === undefined) return;
    const run = async () => {
      try {
        const message = await look();
        if (message === undefined || connection.phase !== "live" || this.#closing) return;
        const checked = validateLook(message);
        if (checked.ok) {
          this.#send(connection, message);
        } else {
          const detail = problemsDetail(checked.problems);
          this.#report(new Error(`board-host: the look message was refused: ${detail}`));
        }
      } catch (error) {
        this.#report(error);
      }
    };
    void run();
  }

  // A live board's message. Presence has a standalone schema of its own and is handled before the
  // board protocol's validator reads it; any other is checked by that validator, then handled by
  // its type, and a refusal goes back as it is.
  #command(connection: Connection, value: unknown): void {
    if (isRecord(value) && value.type === "presence") {
      const presence = presenceOf(value);
      if ("type" in presence) this.#send(connection, presence);
      else this.#setWorking(connection, presence.working);
      return;
    }
    const request = requestOf(value);
    if (!("id" in request) || request.type === "refused") this.#send(connection, request);
    else if (request.type === "ticket") this.#ticket(connection, request);
    else if (request.type === "preferences") this.#preferences(connection, request);
    else if (request.type === "read" || request.type === "picture") {
      this.#linkRequest(connection, request as ReadRequest | PictureRequest);
    } else if (request.type === "open") {
      void this.#answerLater(connection, () =>
        openLink(this.#serving, connection.askId, request, connection.local),
      );
    } else if (request.type === "reveal") {
      void this.#answerLater(connection, () =>
        revealPicture(
          this.#revealing,
          connection.askId,
          request as RevealRequest,
          connection.local,
        ),
      );
    } else this.#shell(connection, request as ShellCommandRequest);
  }

  // A `read` or a `picture`: one at a time for the ask, each counted just before it reads and
  // charged for its bytes when it ends (`link-budget.ts`), so that a read that waits for a file
  // changed a moment ago lets no burst past the count: the next request is counted only after the
  // one before has been charged. At most `LINK_BUDGET_CAPACITY` requests of an ask wait at once:
  // one that comes when that many wait is refused as `link-busy` at once, since the count is
  // decided at the head of the queue and could not refuse it for seconds. A request whose socket
  // closed or whose ask was discarded while it waited is dropped, reading nothing and counting
  // nothing. The reply goes out when it is known, and only if this socket is still the ask's live
  // board; the board matches it by the request's id.
  #linkRequest(connection: Connection, request: ReadRequest | PictureRequest): void {
    const { askId } = connection;
    let queue = this.#linkQueues.get(askId);
    if (queue === undefined) {
      queue = { tail: Promise.resolve(), waiting: 0, discarded: false };
      this.#linkQueues.set(askId, queue);
    }
    if (queue.waiting >= LINK_BUDGET_CAPACITY) {
      this.#send(connection, busyRefusal(request));
      return;
    }
    const line = queue;
    line.waiting += 1;
    const job = line.tail.then(async () => {
      try {
        if (line.discarded || connection.phase !== "live" || this.#closing) return;
        await this.#answerLater(connection, async () => {
          const budget = this.#budgetOf(askId);
          if (!budget.take()) return busyRefusal(request);
          const spend = (bytes: number) => budget.spend(bytes);
          return request.type === "read"
            ? await readLink(this.#serving, askId, request, spend)
            : await pictureLink(this.#serving, askId, request, spend);
        });
      } finally {
        line.waiting -= 1;
        if (line.waiting === 0 && this.#linkQueues.get(askId) === line) {
          this.#linkQueues.delete(askId);
        }
      }
    });
    line.tail = job;
  }

  #budgetOf(askId: string): LinkBudget {
    let budget = this.#budgets.get(askId);
    if (budget === undefined) {
      budget = new LinkBudget(this.#now);
      this.#budgets.set(askId, budget);
    }
    return budget;
  }

  // An `open` or a `reveal` request: the opener answers after a moment (up to two seconds), so the
  // reply goes out when it is known, and only if this socket is still the ask's live board: one
  // that closed or moved meanwhile gets nothing, and a failure is reported, never thrown.
  #answerLater(connection: Connection, answer: () => Promise<HostMessage>): Promise<void> {
    const run = async () => {
      try {
        const reply = await answer();
        if (connection.phase === "live" && !this.#closing) this.#send(connection, reply);
      } catch (error) {
        this.#report(error);
      }
    };
    return run();
  }

  // A page ticket for the page's current revision: the frame's address, or a refusal.
  #ticket(connection: Connection, request: TicketRequest): void {
    const { askId } = connection;
    const page = this.#core.page(askId, request.file);
    if (page === undefined) {
      const detail = `the ask shows no page "${request.file}"`;
      this.#send(connection, refusedMessage("unknown-page", detail, request.id));
      return;
    }
    const ticket = this.#pageTickets.mint({ askId, file: page.file, rev: page.rev });
    if (ticket === undefined) {
      const detail = "too many page tickets wait to be used; load a page before asking for more";
      this.#send(connection, refusedMessage("too-many-tickets", detail, request.id));
      return;
    }
    this.#send(connection, issuedMessage(request.id, page.file, page.rev, pagePath(ticket)));
  }

  // The preferences request, already checked by the schema: ask-core keeps the values and tells every
  // other live board with a state; this board hears `done`, then its own state. It is the user's,
  // not an ask's, so a closed ask's board may change it too.
  #preferences(connection: Connection, request: PreferencesRequest): void {
    this.#acting = connection;
    try {
      this.#core.setPreferences(request.set);
    } finally {
      this.#acting = undefined;
    }
    this.#send(connection, doneMessage(request.id));
    this.#sendState(connection);
  }

  // A request applied by ask-core: `done` or `refused` answers it, then the state follows, and the
  // close when it closed the ask. Every other live board hears the change from ask-core's events.
  #shell(connection: Connection, request: ShellCommandRequest): void {
    let outcome: ShellCommandOutcome;
    this.#acting = connection;
    try {
      outcome = this.#core.shellCommand(connection.askId, shellCommandOf(request));
    } finally {
      this.#acting = undefined;
    }
    if (!outcome.ok) {
      this.#send(connection, refusedMessage(outcome.refusal, outcome.detail, request.id));
      this.#sendState(connection);
      return;
    }
    this.#send(connection, doneMessage(request.id, outcome.sent));
    this.#sendState(connection);
    if (request.type === "close") this.#sendClosed(connection, "user");
  }

  // What ask-core shows of the ask, unless it is gone.
  #view(askId: string): OpenAskView | undefined {
    const view = this.#core.board(askId);
    return view === undefined || view.state === "discarded" ? undefined : view;
  }

  // ask-core hears a board's working flag when it changes; the board's end makes it false.
  #setWorking(connection: Connection, working: boolean): void {
    if (connection.working === working) return;
    connection.working = working;
    this.#core.setWorking?.(connection.askId, working);
  }

  // The ask's state, unless it is discarded: its board then hears the discard instead.
  #sendState(connection: Connection): void {
    const view = this.#view(connection.askId);
    if (view !== undefined) this.#send(connection, stateMessage(view));
  }

  // The ask closed: who closed it and the agent's reason, as the state holds them.
  #sendClosed(connection: Connection, reason: ClosedReason): void {
    const closing = this.#view(connection.askId)?.status.closed;
    this.#send(connection, closedMessage(closing ?? { by: CLOSED_BY[reason] }));
  }

  // Who asked and where, as it is now.
  #sendOrigin(connection: Connection): void {
    const asked = this.#core.whoAsked?.(connection.askId);
    if (this.#projectDir !== undefined && asked !== undefined) {
      this.#send(connection, originMessage(this.#projectDir, asked));
    }
  }

  #sendAgent(connection: Connection, status: AgentStatus): void {
    if (this.#projectDir !== undefined) this.#send(connection, agentMessage(status));
  }

  #discard(connection: Connection, reason: DiscardReason): void {
    this.#live.delete(connection.askId);
    this.#send(connection, discardedMessage(reason));
    this.#close(connection, BOARD_CLOSE_CODES.discarded);
  }

  // Any message to the page: each names its protocol version and its type.
  #send(
    connection: Connection,
    message: { readonly version: string; readonly type: string },
  ): void {
    const { socket } = connection;
    if (socket.readyState !== WebSocket.OPEN) return;
    const unsent = socket.bufferedAmount;
    if (unsent > this.#limits.sendBufferMaxBytes) {
      connection.phase = "closed";
      socket.terminate();
      this.#report(
        new Error(
          `board-host: ended the board socket of ${connection.askId}: ${unsent} bytes unsent`,
        ),
      );
      return;
    }
    socket.send(JSON.stringify(message));
  }

  #close(connection: Connection, code: number): void {
    connection.phase = "closed";
    connection.socket.close(code);
  }
}
