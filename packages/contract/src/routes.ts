// Board routes, the token's places and what each route answers. Both the board page and
// `board-host` read them, so they live in the contract.

import { BOARD_HOST, ID_PATTERN } from "./constants.ts";
import { PAGE_TICKET_PATTERN } from "./page/limits.ts";

export const BOARD_ROUTES = {
  /** `GET /b/<askId>?t=<token>`: the board page. */
  board: "/b/",
  /**
   * The WebSocket upgrade at `/ws/<askId>`: once `Host` and `Origin` pass, it is accepted only with
   * the ask's board token in its subprotocols (`boardSocketProtocols`), and refused without it
   * before a socket is held; the first message carries the token again, where a wrong one is told
   * so (Issue #9).
   */
  socket: "/ws/",
  /**
   * `GET /o/<ticket>`: a board's launch link, the one the system opener receives. The ticket is
   * random, single-use and short-lived, and the answer redirects to the board's link: the token
   * never appears in a process's arguments.
   */
  launch: "/o/",
  /**
   * `GET /p/<ticket>`: one revision of one page, served once to the frame the shell made for it
   * (page contract, section 4.2). The ticket is what authorises the request: the frame holds no token.
   */
  pages: "/p/",
  /**
   * `POST /m/<askId>`: a session picture from the feedback dialog, a PNG, saved under
   * `MEDIA_FOLDER`. The board token comes in the `PICTURE_TOKEN_HEADER` header, which no page or
   * other site can send without a preflight this listener never answers; only a request that came
   * to a loopback address is taken.
   */
  pictures: "/m/",
} as const;

/** The subprotocol the host selects on a board's socket. */
export const BOARD_SOCKET_PROTOCOL = "askstage";

/** What precedes the board token in the subprotocol that carries it; the token is base64url, a valid subprotocol token. */
export const BOARD_SOCKET_TOKEN_PREFIX = "askstage.t.";

/** The subprotocols a board's socket offers: the fixed one, which the host selects, and the token's. */
export const boardSocketProtocols = (token: string): readonly string[] => [
  BOARD_SOCKET_PROTOCOL,
  `${BOARD_SOCKET_TOKEN_PREFIX}${token}`,
];

/** The header that carries the board token to the picture route. */
export const PICTURE_TOKEN_HEADER = "X-AskStage-Token";

/** How long a launch ticket opens its board, from when it is issued: room for a cold browser start. */
export const LAUNCH_TICKET_LIFETIME_MS = 60_000;

/** A launch ticket: 16 random bytes in base64url, as a board token, and never one. */
export const LAUNCH_TICKET_PATTERN = "^[A-Za-z0-9_-]{22}$";

/** The board link's query parameter that holds the token. */
export const BOARD_TOKEN_QUERY = "t";

/** `/p/<ticket>`, the address of a page's frame. */
export const pagePath = (ticket: string): string => `${BOARD_ROUTES.pages}${ticket}`;

export const boardPath = (askId: string): string => `${BOARD_ROUTES.board}${askId}`;
export const socketPath = (askId: string): string => `${BOARD_ROUTES.socket}${askId}`;
export const picturePath = (askId: string): string => `${BOARD_ROUTES.pictures}${askId}`;

/**
 * `http://127.0.0.1:<port>/b/<askId>?t=<token>`, the link the `ask` result returns; with LAN access
 * on, `host` is the LAN host (the host name, or an IPv4 address with no name) and the link names it.
 */
export const boardLink = (link: {
  port: number;
  askId: string;
  token: string;
  host?: string;
}): string =>
  `http://${link.host ?? BOARD_HOST}:${link.port}${boardPath(link.askId)}?${BOARD_TOKEN_QUERY}=${link.token}`;

/** `http://127.0.0.1:<port>/o/<ticket>`, the link the system opener receives. */
export const launchLink = (link: { port: number; ticket: string }): string =>
  `http://${BOARD_HOST}:${link.port}${BOARD_ROUTES.launch}${link.ticket}`;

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
  /**
   * `/o/`: a live ticket, now spent, redirected to its board's link (`Location`), for a GET. A HEAD
   * request spends no ticket and gets `notFound`.
   */
  launched: { status: 303, contentType: TEXT },
  /** `/o/`: the spent-link page, for a ticket already used, expired, or never issued. */
  spentLaunch: { status: 410, contentType: HTML },
  /** `/p/`: a page revision, for a live ticket, now spent, with the headers of `PAGE_HEADERS`. */
  page: { status: 200, contentType: HTML },
  /**
   * `/p/`: one and the same refusal for a ticket that was used, expired, names a replaced revision
   * or was never issued, so that the answer says nothing about which. A HEAD request spends no ticket.
   */
  spentPage: { status: 404, contentType: TEXT },
  /**
   * `/m/`: the picture saved; the body is `{"path": "<file>"}`, the file relative to the session
   * project root, under `MEDIA_FOLDER`, with `"reveal": {"key": <n>, "as": "file" | "folder"}` when
   * the session process can show it in the file manager (`PictureSavedBody`, Issue #92).
   */
  pictureSaved: { status: 201, contentType: "application/json; charset=utf-8" },
  /** `/m/`: a body that is not a PNG, by its `Content-Type` or by its signature. */
  pictureRefused: { status: 415, contentType: TEXT },
  /** `/m/`: a body over `FEEDBACK_LIMITS.pictureBytes`. */
  pictureTooLarge: { status: 413, contentType: TEXT },
  /** `/m/`: the ask has saved `FEEDBACK_LIMITS.picturesPerAsk` pictures already. */
  picturesSpent: { status: 429, contentType: TEXT },
  /** `/m/`: the file could not be written, such as without a session project root. */
  pictureNotSaved: { status: 500, contentType: TEXT },
  /**
   * Any path that names no route, and any method but GET or HEAD, except `POST` at `/m/`. A picture
   * sent to an address other than loopback, without the token that opens its board, or for an ask
   * the session process does not hold, is answered `refused`.
   */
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
  | { readonly kind: "socket"; readonly askId: string }
  | { readonly kind: "launch"; readonly ticket: string }
  | { readonly kind: "page"; readonly ticket: string }
  | { readonly kind: "picture"; readonly askId: string };

const ID = new RegExp(ID_PATTERN);
const TICKET = new RegExp(LAUNCH_TICKET_PATTERN);
const PAGE_TICKET = new RegExp(PAGE_TICKET_PATTERN);

/** The route a request path names, without its query; undefined for any other path. */
export const parseBoardRoute = (pathname: string): BoardRoute | undefined => {
  if (pathname.startsWith(BOARD_ROUTES.launch)) {
    const ticket = pathname.slice(BOARD_ROUTES.launch.length);
    return TICKET.test(ticket) ? { kind: "launch", ticket } : undefined;
  }
  if (pathname.startsWith(BOARD_ROUTES.pages)) {
    const ticket = pathname.slice(BOARD_ROUTES.pages.length);
    return PAGE_TICKET.test(ticket) ? { kind: "page", ticket } : undefined;
  }
  for (const [kind, prefix] of [
    ["board", BOARD_ROUTES.board],
    ["socket", BOARD_ROUTES.socket],
    ["picture", BOARD_ROUTES.pictures],
  ] as const) {
    if (!pathname.startsWith(prefix)) continue;
    const rest = pathname.slice(prefix.length);
    return ID.test(rest) ? { kind, askId: rest } : undefined;
  }
  return undefined;
};
