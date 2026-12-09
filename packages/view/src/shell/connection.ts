// The shell's live connection to the session process: the board protocol over one WebSocket. It
// says `connect` with the token as soon as the socket opens, numbers each request, and settles it
// with the `done`, `issued`, `document`, `picture` or `refused` that names its number. A socket that closes for another
// reason than a move or a discard opens again, with a growing wait.

import {
  BOARD_CLOSE_CODES,
  BOARD_PROTOCOL_VERSION,
  type BoardDocument,
  boardSocketProtocols,
  type DiscardReason,
  type DocumentMessage,
  type DoneMessage,
  type HostMessage,
  type IssuedMessage,
  type LookMessage,
  lookMessageFrom,
  type PictureMessage,
  type RefusedMessage,
  type ShellRequest,
} from "@askstage/contract";
import type { BoardState } from "./model.ts";

/** A request without its envelope: the connection adds the version and the number. */
export type Request = ShellRequest extends infer R
  ? R extends ShellRequest
    ? Omit<R, "version" | "id">
    : never
  : never;

/** How a request settles; `offline` when the socket closed before an answer came. */
export type Reply =
  | DoneMessage
  | DocumentMessage
  | IssuedMessage
  | PictureMessage
  | RefusedMessage
  | { readonly type: "offline"; readonly id: number };

export type ConnectionEvents = {
  readonly board: (document: BoardDocument) => void;
  readonly state: (state: BoardState) => void;
  readonly closed: (by: "user" | "agent" | "askstage", reason?: string) => void;
  /** The ask is gone: nothing comes back. */
  readonly discarded: (reason: DiscardReason) => void;
  /** Another tab took the board over. */
  readonly moved: () => void;
  /** A refusal that answers no request, such as the token's. */
  readonly refused: (message: RefusedMessage) => void;
  /** The socket is up (true) or down and waiting to open again (false). */
  readonly live: (live: boolean) => void;
  /**
   * The token files' checked result, once at each connect, after the state. Called only with a
   * message the contract's check accepts: any other is dropped.
   */
  readonly look?: (message: LookMessage) => void;
};

/** The parts of the browser's WebSocket the connection uses: tests pass a fake. */
export type SocketLike = {
  send(text: string): void;
  close(code?: number): void;
  addEventListener(type: "open" | "close" | "message", listener: (event: never) => void): void;
};

export type ConnectionOptions = {
  readonly url: string;
  readonly token: string;
  readonly events: ConnectionEvents;
  readonly open?: (url: string, protocols: readonly string[]) => SocketLike;
  /**
   * Asks the host about the board's own link, for a socket that closed without ever having opened,
   * which is all a browser shows of a refused upgrade. Resolves true when the host answers that the
   * link is not this session's; false when it answers otherwise; rejects when it cannot be reached.
   * Asked once per run of failures once the host has answered, and again while it cannot be reached.
   */
  readonly probe?: () => Promise<boolean>;
  readonly timers?: {
    readonly set: (run: () => void, ms: number) => unknown;
  };
};

const RETRY_FIRST_MS = 500;
const RETRY_MAX_MS = 10_000;

export class BoardConnection {
  readonly #options: ConnectionOptions;
  readonly #pending = new Map<number, (reply: Reply) => void>();
  #socket: SocketLike | undefined;
  #lastId = 0;
  #retryMs = RETRY_FIRST_MS;
  /** Set once the board moved, was discarded or refused the token: no reopening then. */
  #ended = false;
  /** Whether the host has answered the probe in this run of failures: it is asked no more then. */
  #probed = false;
  #probing = false;

  constructor(options: ConnectionOptions) {
    this.#options = options;
    this.#open();
  }

  /** Sends a request; it settles with its answer, or `offline` when the socket closes first. */
  request(request: Request): Promise<Reply> {
    this.#lastId += 1;
    const id = this.#lastId;
    const socket = this.#socket;
    if (socket === undefined) return Promise.resolve({ type: "offline", id });
    return new Promise((resolve) => {
      this.#pending.set(id, resolve);
      socket.send(JSON.stringify({ version: BOARD_PROTOCOL_VERSION, id, ...request }));
    });
  }

  #open(): void {
    const open =
      this.#options.open ??
      ((url: string, protocols: readonly string[]) =>
        new WebSocket(url, [...protocols]) as SocketLike);
    // The upgrade carries the token as a subprotocol value, which the host checks before it holds a
    // socket; the first message carries it again (Issue #9).
    const socket = open(this.#options.url, boardSocketProtocols(this.#options.token));
    let opened = false;
    socket.addEventListener("open", () => {
      opened = true;
      this.#probed = false;
      this.#socket = socket;
      this.#retryMs = RETRY_FIRST_MS;
      socket.send(
        JSON.stringify({
          version: BOARD_PROTOCOL_VERSION,
          type: "connect",
          token: this.#options.token,
        }),
      );
      this.#options.events.live(true);
    });
    socket.addEventListener("message", (event: MessageEvent) => this.#receive(event.data));
    socket.addEventListener("close", (event: CloseEvent) =>
      this.#closed(socket, event.code, opened),
    );
  }

  #closed(socket: SocketLike, code: number, opened: boolean): void {
    if (this.#socket === socket) this.#socket = undefined;
    for (const [id, settle] of this.#pending) settle({ type: "offline", id });
    this.#pending.clear();
    const final = code === BOARD_CLOSE_CODES.moved || code === BOARD_CLOSE_CODES.discarded;
    if (final || code === BOARD_CLOSE_CODES.refused) this.#ended = true;
    if (this.#ended) return;
    this.#options.events.live(false);
    if (!opened) this.#probe();
    const set = this.#options.timers?.set ?? ((run, ms) => setTimeout(run, ms));
    set(() => {
      if (!this.#ended) this.#open();
    }, this.#retryMs);
    this.#retryMs = Math.min(this.#retryMs * 2, RETRY_MAX_MS);
  }

  // A refused upgrade shows the browser nothing but a close: the host is asked about the board's own
  // link. A link that is not this session's, such as a tab of a session that is over reaching a new
  // one on the same port, ends like a refused `connect`; any other answer or none keeps the retry.
  #probe(): void {
    const probe = this.#options.probe;
    if (probe === undefined || this.#probed || this.#probing) return;
    this.#probing = true;
    probe().then(
      (notThisSession) => {
        this.#probing = false;
        this.#probed = true;
        if (!notThisSession || this.#ended) return;
        this.#ended = true;
        this.#options.events.refused({
          version: BOARD_PROTOCOL_VERSION,
          type: "refused",
          reason: "token",
          detail: "the host does not know this board's link",
        });
      },
      () => {
        this.#probing = false;
      },
    );
  }

  #receive(data: unknown): void {
    let message: HostMessage;
    try {
      message = JSON.parse(String(data)) as HostMessage;
    } catch {
      return;
    }
    const { events } = this.#options;
    // The look is no `HostMessage` of the protocol's own set: its schema stands alone, and the
    // shell checks it with the contract's check, which needs no `eval`.
    if ((message as { readonly type?: unknown }).type === "look") {
      const look = lookMessageFrom(message);
      if (look !== undefined) events.look?.(look);
      return;
    }
    switch (message.type) {
      case "board":
        events.board(message.document);
        return;
      case "state": {
        const { version: _, type: __, ...state } = message;
        events.state(state);
        return;
      }
      case "closed":
        events.closed(message.by, message.reason);
        return;
      case "discarded":
        this.#ended = true;
        events.discarded(message.reason);
        return;
      case "moved":
        this.#ended = true;
        events.moved();
        return;
      case "done":
      case "issued":
      case "document":
      case "picture":
        this.#settle(message.id, message);
        return;
      case "refused":
        if (message.id !== undefined && this.#pending.has(message.id)) {
          this.#settle(message.id, message);
        } else {
          if (message.reason === "token") this.#ended = true;
          events.refused(message);
        }
        return;
    }
  }

  #settle(id: number, reply: Reply): void {
    const settle = this.#pending.get(id);
    this.#pending.delete(id);
    settle?.(reply);
  }
}
