// board-host: each ask's board on the local machine only, behind its own token, and the board
// protocol between the board page and ask-core. It imports only ask-core and the contract. The
// listener opens at the first link ask-core asks for. Beside it, in `local-api/`, the local API for
// the hooks and the mod and its session file, on a listener of its own: neither token reaches the
// other's routes.

import { createServer, type Server } from "node:http";
import {
  BOARD_HOST,
  BOARD_PORT_RANGE,
  BOARD_TOKEN_QUERY,
  boardLink,
  type LookMessage,
  launchLink,
  parseBoardRoute,
} from "@askstage/contract";
import { type ServerOptions, WebSocketServer } from "ws";
import type { AskCore, BoardAddress } from "../core/index.ts";
import { Boards, CLOSE_GRACE_MS, MESSAGE_MAX_BYTES, type SocketLimits } from "./boards.ts";
import { handleRequest, handleUpgrade } from "./http.ts";
import { listen, type PortRange, stop } from "./listener.ts";
import { PageTickets } from "./page-tickets.ts";
import type { HostPictures } from "./pictures.ts";
import type { BoardShell } from "./shell.ts";
import { TicketStore } from "./ticket-store.ts";
import { LaunchTickets } from "./tickets.ts";
import { BoardTokens, newToken } from "./tokens.ts";

/**
 * The part of ask-core `board-host` uses: what the board shows, the shell's commands, the pages at
 * their current revisions, the subscription and the board's connections; push delivery's part is optional: `setWorking` hears
 * each board's working signal, and `whoAsked` and `agentStatus` give the context header's data.
 */
export type HostCore = Pick<
  AskCore,
  "board" | "shellCommand" | "page" | "subscribe" | "connected" | "disconnected"
> &
  Partial<Pick<AskCore, "setWorking" | "whoAsked" | "agentStatus">>;

export type BoardHostOptions = {
  /** ask-core, read at the first link: ask-core takes this host's address when it is made. */
  readonly core: () => HostCore;
  /** Where a failure no caller can take goes, such as a socket handler that threw. */
  readonly report: (error: unknown) => void;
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
   * Where the feedback dialog's session pictures are saved: the `snapshot` unit's picture store.
   * Without it, `POST /m/<askId>` names no route.
   */
  readonly pictures?: HostPictures;
};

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
export type { HostPictures } from "./pictures.ts";
export type { BoardShell } from "./shell.ts";

export type BoardHost = {
  /** The `BoardAddress` port ask-core holds: the first link opens the listener. */
  readonly address: BoardAddress;
  /**
   * The launch link for a board's link this host made, with a new single-use ticket that replaces
   * the board's earlier one: what the system opener receives, so the token never reaches a
   * process's arguments. None for any other link, or while the listener is not running.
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
  readonly server: Server;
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
  let closed = false;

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
    });
    // A live board's largest message; before `connect`, `Boards` holds a socket to far less. A close
    // handshake the peer does not finish ends the socket after `CLOSE_GRACE_MS`, not ws's 30 s:
    // ws 8.22's `closeTimeout`, which its type declarations do not name yet.
    const socketOptions: ServerOptions & { readonly closeTimeout: number } = {
      noServer: true,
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
      closed: () => closed,
      ...(options.pictures === undefined ? {} : { pictures: options.pictures }),
    };
    const server = createServer((request, response) => handleRequest(deps, request, response));
    server.on("upgrade", (request, socket, head) =>
      handleUpgrade(deps, request, socket, (askId) =>
        sockets.handleUpgrade(request, socket, head, (open) => boards.attach(open, askId, socket)),
      ),
    );
    const port = await listen(server, range);
    listening = port;
    // A failure of the listening server, such as on accepting a connection, is reported: with no
    // listener it would end the session process.
    server.on("error", options.report);
    const unsubscribe = core.subscribe((event) => boards.hear(event));
    return { port, server, boards, unsubscribe };
  };

  const address: BoardAddress = {
    link: async (askId) => {
      if (closed) throw new BoardHostClosedError("the board host is closed");
      running ??= start().catch((error: unknown) => {
        // A failed start opens nothing: the next link tries again.
        running = undefined;
        throw error;
      });
      const { port } = await running;
      if (closed) throw new BoardHostClosedError("the board host is closed");
      return boardLink({ port, askId, token: tokens.issue(askId) });
    },
  };

  const launch = (link: string): string | undefined => {
    if (closed || listening === undefined || !URL.canParse(link)) return undefined;
    const url = new URL(link);
    const route = parseBoardRoute(url.pathname);
    const token = url.searchParams.get(BOARD_TOKEN_QUERY);
    if (url.protocol !== "http:" || url.hostname !== BOARD_HOST) return undefined;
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
    await stop(started.server);
  };

  return { address, launch, close };
};
