// Board routes, the token's places and what each route answers. Both the board page and
// `board-host` read them, so they live in the contract.

import { BOARD_HOST, ID_PATTERN } from "./constants.ts";

export const BOARD_ROUTES = {
  /** `GET /b/<askId>?t=<token>`: the board page. */
  board: "/b/",
  /**
   * The WebSocket upgrade at `/ws/<askId>`, accepted for any well-formed ask ID once `Host` and
   * `Origin` pass: the token travels in the first message, which is where a wrong one is refused.
   */
  socket: "/ws/",
} as const;

/** The board link's query parameter that holds the token. */
export const BOARD_TOKEN_QUERY = "t";

export const boardPath = (askId: string): string => `${BOARD_ROUTES.board}${askId}`;
export const socketPath = (askId: string): string => `${BOARD_ROUTES.socket}${askId}`;

/** `http://127.0.0.1:<port>/b/<askId>?t=<token>`, the link the `ask` result returns. */
export const boardLink = (link: { port: number; askId: string; token: string }): string =>
  `http://${BOARD_HOST}:${link.port}${boardPath(link.askId)}?${BOARD_TOKEN_QUERY}=${link.token}`;

const HTML = "text/html; charset=utf-8";
const TEXT = "text/plain; charset=utf-8";

/**
 * The status and `Content-Type` of each answer an HTTP route gives. Every response also carries
 * `X-Content-Type-Options: nosniff`, `Referrer-Policy: no-referrer` and `Cache-Control: no-store`,
 * and sets no cookie.
 */
export const BOARD_RESPONSES = {
  /** `/b/`: the board page, for a board's link with that board's token. */
  boardPage: { status: 200, contentType: HTML },
  /**
   * `/b/`: the invalid-link page, for a link without `t`, with a token that does not open that
   * ask's board, or naming an ask the session process does not know.
   */
  invalidLink: { status: 403, contentType: HTML },
  /** `/b/`: the invalid-link page saying only that the ask was discarded. */
  discardedLink: { status: 410, contentType: HTML },
  /** Any path that names no route, and any method but GET or HEAD. */
  notFound: { status: 404, contentType: TEXT },
  /**
   * Any route, before anything else: a request whose `Host` is not a loopback name, whose `Origin`
   * is not `http://` plus its `Host`, or that lacks the `Origin` an upgrade or a method other than
   * GET or HEAD needs. A WebSocket upgrade refused for it gets this status.
   */
  refused: { status: 403, contentType: TEXT },
} as const;

export type BoardRoute =
  | { readonly kind: "board"; readonly askId: string }
  | { readonly kind: "socket"; readonly askId: string };

const ID = new RegExp(ID_PATTERN);

/** The route a request path names, without its query; undefined for any other path. */
export const parseBoardRoute = (pathname: string): BoardRoute | undefined => {
  for (const kind of ["board", "socket"] as const) {
    const prefix = BOARD_ROUTES[kind];
    if (!pathname.startsWith(prefix)) continue;
    const rest = pathname.slice(prefix.length);
    return ID.test(rest) ? { kind, askId: rest } : undefined;
  }
  return undefined;
};
