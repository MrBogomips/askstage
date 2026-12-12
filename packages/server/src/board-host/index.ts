// board-host: each ask's board on the local machine only, behind its own token, and the board
// protocol between the board page and ask-core. It imports only ask-core and the contract. The
// listener opens at the first link ask-core asks for. Beside it, in `local-api/`, the local API for
// the hooks and the mod and its session file, on a listener of its own: neither token reaches the
// other's routes.

import { createServer, type Server } from "node:http";
import {
  BOARD_HOST,
  BOARD_PORT_RANGE,
  BOARD_SOCKET_PROTOCOL,
  BOARD_TOKEN_QUERY,
  boardLink,
  checkLan,
  type LanHost,
  type LookMessage,
  launchLink,
  type PluginUpdate,
  parseBoardRoute,
} from "@askstage/contract";
import { type ServerOptions, WebSocketServer } from "ws";
import type { AskCore, BoardAddress, LinkFileAccess } from "../core/index.ts";
import { Boards, CLOSE_GRACE_MS, MESSAGE_MAX_BYTES, type SocketLimits } from "./boards.ts";
import { isLoopbackHost } from "./gate.ts";
import { handleRequest, handleUpgrade } from "./http.ts";
import type { LinkOpener } from "./link-requests.ts";
import { listen, type PortRange, stop } from "./listener.ts";
import { PageTickets } from "./page-tickets.ts";
import type { HostPictures } from "./pictures.ts";
import type { BoardShell } from "./shell.ts";
import { TicketStore } from "./ticket-store.ts";
import { LaunchTickets } from "./tickets.ts";
import { BoardTokens, newToken } from "./tokens.ts";

/**
 * The part of ask-core `board-host` uses: what the board shows, the shell's commands, the pages at
 * their current revisions, the subscription and the board's connections, and the preferences
 * (read when a board connects, changed by its request); push delivery's part is optional: `setWorking` hears
 * each board's working signal, and `whoAsked` and `agentStatus` give the context header's data; and
 * `settings`, read once when the listener starts, says whether LAN access is on (without it, it is off).
 */
export type HostCore = Pick<
  AskCore,
  | "board"
  | "link"
  | "shellCommand"
  | "page"
  | "subscribe"
  | "connected"
  | "disconnected"
  | "loadPreferences"
  | "setPreferences"
> &
  Partial<Pick<AskCore, "setWorking" | "whoAsked" | "agentStatus" | "settings">>;

export type BoardHostOptions = {
  /** ask-core, read at the first link: ask-core takes this host's address when it is made. */
  readonly core: () => HostCore;
  /** Where a failure no caller can take goes, such as a socket handler that threw. */
  readonly report: (error: unknown) => void;
  /**
   * AskStage's own fixed line for standard error, written once when the listener starts with LAN
   * access on, or asked for and not bound. It never holds a token or a link.
   */
  readonly notice?: (line: string) => void;
  /** The shell document the board link serves, made at build time by `@askstage/view`. */
  readonly shell: BoardShell;
  /** A used launch link was presented again, once per link: another program may have used it first. */
  readonly replayed?: (askId: string) => void;
  /** The ports to try, in order; the contract's range by default. */
  readonly ports?: PortRange;
  /** Makes a board token; 16 random bytes in base64url by default. */
  readonly token?: () => string;
  /** Makes a launch link's or a page's ticket; 16 random bytes in base64url by default. */
  readonly ticket?: () => string;
  /** Milliseconds, for the tickets' lifetimes; the runtime's clock by default. */
  readonly now?: () => number;
  /** Bounds on sockets that have not sent their first message; `boards.ts`'s constants by default. */
  readonly limits?: Partial<SocketLimits>;
  /**
   * The session project's root: with it, each board receives who asked and where and the agent
   * status after its board document and state on each connect, and the agent status on each
   * change. Without it, neither is sent.
   */
  readonly projectDir?: string;
  /**
   * What a board's connect asks for as the look message, after its state: the token files read
   * again, so an edited file applies on reload. Without it, none is sent; a failure of it, or a
   * message the schema refuses, sends nothing and leaves the connection as it is.
   */
  readonly look?: () => Promise<LookMessage | undefined>;
  /**
   * Whether the activation screen shows, asked once for each connect of a board (minor 1.6): the
   * answer is the opening state's `activation`. Without it, the state carries none and the shell
   * shows the screen as an older session process has it do.
   */
  readonly activation?: () => boolean;
  /**
   * What the plugin versions already on this machine say of the running one, asked once for each
   * connect of a board (minor 1.10): the answer is the opening state's `update`. Without it, or when
   * it says nothing, the state carries none and the shell shows no update state.
   */
  readonly update?: () => PluginUpdate | undefined;
  /**
   * Where the feedback dialog's session pictures are saved: the `snapshot` unit's picture store.
   * Without it, `POST /m/<askId>` names no route.
   */
  readonly pictures?: HostPictures;
  /**
   * The project's link files, for the shell's `read` and `open` requests. Without them, every file
   * of a link is refused as missing.
   */
  readonly links?: LinkFileAccess;
  /** What opens a linked file in the system's application. Without it, `open` is refused as `no-opener`. */
  readonly opener?: LinkOpener;
};

export type { LinkOpener, LinkOpening } from "./link-requests.ts";
export {
  createLocalApi,
  createOrigins,
  type LocalApi,
  type LocalApiOptions,
  newSessionToken,
  type OriginOf,
  type ParentArgv,
  type ParentArgvOptions,
  parentTeammate,
  RecordTable,
  type Run,
  readParentArgv,
} from "./local-api/index.ts";
export type { HostPictures, PictureLocated } from "./pictures.ts";
export type { BoardShell } from "./shell.ts";

export type BoardHost = {
  /** The `BoardAddress` port ask-core holds: the first link opens the listener. */
  readonly address: BoardAddress;
  /**
   * The launch link for a board's link this host made, with a new single-use ticket that replaces
   * the board's earlier one: what the system opener receives, so the token never reaches a
   * process's arguments. It names `127.0.0.1` also when the board link names the LAN host. None for
   * any other link, or while the listener is not running.
   */
  launch(link: string): string | undefined;
  /** Closes every board socket and the listener; no link is made afterwards. */
  close(): Promise<void>;
};

/** The host could not make a link: it is closed. */
export class BoardHostClosedError extends Error {
  override readonly name = "BoardHostClosedError";
  readonly code = "BOARD_HOST_CLOSED";
}

type Running = {
  readonly port: number;
  readonly servers: readonly Server[];
  /** The LAN host the board answers on and links name; undefined unless LAN access is on and served. */
  readonly lan: LanHost | undefined;
  readonly boards: Boards;
  readonly unsubscribe: () => void;
};

export const createBoardHost = (options: BoardHostOptions): BoardHost => {
  const tokens = new BoardTokens(options.token ?? newToken);
  // Launch links and page tickets share one store (threat model, T-15).
  const store = new TicketStore({
    ...(options.ticket ? { make: options.ticket } : {}),
    now: options.now ?? Date.now,
  });
  const tickets = new LaunchTickets({ store, now: store.now });
  const pageTickets = new PageTickets({ store, now: store.now });
  const range = options.ports ?? BOARD_PORT_RANGE;
  let running: Promise<Running> | undefined;
  let listening: number | undefined;
  /** What the `Host` check adds to loopback and what `launch` takes: set once the listener is up. */
  let lanHosts: readonly string[] = [];
  let closed = false;

  // LAN access as ask-core's settings in effect say, or none: settings that cannot be read, or that
  // hold a value `checkLan` refuses, leave it off.
  const lanSetting = async (core: HostCore): Promise<LanHost | undefined> => {
    if (core.settings === undefined) return undefined;
    try {
      const { lan } = (await core.settings()).values;
      const checked = lan === undefined ? undefined : checkLan(lan);
      return checked?.ok === true ? checked.lan : undefined;
    } catch (error) {
      options.report(error);
      return undefined;
    }
  };

  const lanLine = (lan: LanHost, port: number): string => {
    const [address = "", name] = [...lan.hosts];
    const named = name === undefined ? "" : ` (${name})`;
    // A loopback address in the setting serves nothing beyond this machine: say so, not "besides".
    if (address === BOARD_HOST) {
      return `LAN access is on with the address 127.0.0.1${named}: the board listens on 127.0.0.1:${port} only, over plain HTTP, unencrypted.`;
    }
    if (isLoopbackHost(address)) {
      return `LAN access is on with a loopback address: the board listens on 127.0.0.1:${port} and ${address}:${port}${named}, on this machine only, over plain HTTP, unencrypted.`;
    }
    return `LAN access is on: besides 127.0.0.1, the board listens on ${address}:${port}${named} over plain HTTP, unencrypted. Use it only on a network you trust.`;
  };

  const lanFailedLine = (lan: LanHost, code: string): string =>
    `LAN access is off for this session: the board could not listen on ${lan.hosts[0]} (${/^[A-Z0-9_]{1,32}$/.test(code) ? code : "error"}); it listens on 127.0.0.1 only.`;

  const start = async (): Promise<Running> => {
    const core = options.core();
    const boards = new Boards({
      core,
      tokens,
      pageTickets,
      report: options.report,
      ...(options.limits ? { limits: options.limits } : {}),
      ...(options.projectDir === undefined ? {} : { projectDir: options.projectDir }),
      ...(options.look ? { look: options.look } : {}),
      ...(options.activation ? { activation: options.activation } : {}),
      ...(options.update ? { update: options.update } : {}),
      ...(options.links === undefined ? {} : { links: options.links }),
      ...(options.opener === undefined ? {} : { opener: options.opener }),
      ...(options.pictures === undefined ? {} : { pictures: options.pictures }),
      now: store.now,
    });
    // A live board's largest message; before `connect`, `Boards` holds a socket to far less. A close
    // handshake the peer does not finish ends the socket after `CLOSE_GRACE_MS`, not ws's 30 s:
    // ws 8.22's `closeTimeout`, which its type declarations do not name yet.
    const socketOptions: ServerOptions & { readonly closeTimeout: number } = {
      noServer: true,
      // The upgrade was accepted only with the fixed protocol offered: it is the one selected.
      handleProtocols: () => BOARD_SOCKET_PROTOCOL,
      maxPayload: MESSAGE_MAX_BYTES,
      closeTimeout: CLOSE_GRACE_MS,
    };
    const sockets = new WebSocketServer(socketOptions);
    const deps = {
      core,
      tokens,
      tickets,
      pageTickets,
      shell: options.shell,
      report: options.report,
      replayed: options.replayed ?? (() => undefined),
      lanHosts: () => lanHosts,
      closed: () => closed,
      ...(options.pictures === undefined ? {} : { pictures: options.pictures }),
      // Whether the picture's answer offers showing it: the opener's, read at each answer.
      ...(options.opener?.revealAs === undefined
        ? {}
        : { revealAs: () => options.opener?.revealAs?.() }),
    };
    const make = (): Server => {
      const server = createServer((request, response) => handleRequest(deps, request, response));
      server.on("upgrade", (request, socket, head) =>
        handleUpgrade(deps, request, socket, (askId, local) =>
          sockets.handleUpgrade(request, socket, head, (open) =>
            boards.attach(open, askId, socket, local),
          ),
        ),
      );
      return server;
    };
    const wanted = await lanSetting(core);
    const opened = await listen(make, range, wanted?.address);
    const { port, servers } = opened;
    listening = port;
    // A failure of a listening server, such as on accepting a connection, is reported: with no
    // listener it would end the session process.
    for (const server of servers) server.on("error", options.report);
    const lan = opened.lan ? wanted : undefined;
    lanHosts = lan?.hosts ?? [];
    if (lan !== undefined) options.notice?.(lanLine(lan, port));
    else if (wanted !== undefined) options.notice?.(lanFailedLine(wanted, opened.lanFailure ?? ""));
    const unsubscribe = core.subscribe((event) => boards.hear(event));
    return { port, servers, lan, boards, unsubscribe };
  };

  const address: BoardAddress = {
    link: async (askId) => {
      if (closed) throw new BoardHostClosedError("the board host is closed");
      running ??= start().catch((error: unknown) => {
        // A failed start opens nothing: the next link tries again.
        running = undefined;
        throw error;
      });
      const { port, lan } = await running;
      if (closed) throw new BoardHostClosedError("the board host is closed");
      return boardLink({
        port,
        askId,
        token: tokens.issue(askId),
        ...(lan === undefined ? {} : { host: lan.link }),
      });
    },
  };

  const launch = (link: string): string | undefined => {
    if (closed || listening === undefined || !URL.canParse(link)) return undefined;
    const url = new URL(link);
    const route = parseBoardRoute(url.pathname);
    const token = url.searchParams.get(BOARD_TOKEN_QUERY);
    // The board's own host: loopback, or the configured LAN address or name (never a userinfo).
    const named = url.hostname === BOARD_HOST || lanHosts.includes(url.hostname);
    if (url.protocol !== "http:" || !named || url.username !== "" || url.password !== "") {
      return undefined;
    }
    if (url.port !== String(listening) || route?.kind !== "board" || token === null) {
      return undefined;
    }
    if (!tokens.opens(route.askId, token)) return undefined;
    return launchLink({ port: listening, ticket: tickets.issue(route.askId) });
  };

  const close = async (): Promise<void> => {
    closed = true;
    const started = await running?.catch(() => undefined);
    if (started === undefined) return;
    started.unsubscribe();
    await started.boards.closeAll();
    await Promise.all(started.servers.map(stop));
  };

  return { address, launch, close };
};
