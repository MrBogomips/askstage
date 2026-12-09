// The board listener's HTTP side: the gate of every request, then the board page at its link and
// the launch link's single redirect to it, a page's revision once at its ticket, a session picture
// at `/m/<askId>` (`pictures.ts`), each answer with the status and type of the contract's
// `BOARD_RESPONSES`, and the WebSocket upgrade at `/ws/<askId>`, whose token comes in the first
// message.

import { type IncomingMessage, type ServerResponse, STATUS_CODES } from "node:http";
import type { Duplex } from "node:stream";
import {
  BOARD_RESPONSES,
  BOARD_SOCKET_PROTOCOL,
  BOARD_SOCKET_TOKEN_PREFIX,
  BOARD_TOKEN_QUERY,
  type BoardRoute,
  boardPath,
  PAGE_HEADERS,
  parseBoardRoute,
  type RevealAs,
} from "@askstage/contract";
import { gateRefusal, isLoopbackHost } from "./gate.ts";
import type { HostCore } from "./index.ts";
import type { PageTickets } from "./page-tickets.ts";
import {
  INVALID_LINK_PAGES,
  PLAIN_POLICY,
  REPLAYED_LAUNCH_PAGE,
  SPENT_LAUNCH_PAGE,
} from "./pages.ts";
import {
  type HostPictures,
  isLoopbackAddress,
  type PictureReply,
  replyToPicture,
} from "./pictures.ts";
import { type BoardShell, shellPolicy } from "./shell.ts";
import type { LaunchTickets } from "./tickets.ts";
import type { BoardTokens } from "./tokens.ts";

export type HttpDeps = {
  readonly core: HostCore;
  readonly tokens: BoardTokens;
  readonly tickets: LaunchTickets;
  readonly pageTickets: PageTickets;
  /** The shell document the board link serves. */
  readonly shell: BoardShell;
  readonly report: (error: unknown) => void;
  /** A used launch link was presented again: once per link (Issue #14). */
  readonly replayed: (askId: string) => void;
  /** The LAN address and name the `Host` check adds to loopback: none unless LAN access is on and bound. */
  readonly lanHosts: () => readonly string[];
  /** Whether the host is closing: no socket is accepted then. */
  readonly closed: () => boolean;
  /** Where the picture route saves; without it, `/m/` names no route. */
  readonly pictures?: HostPictures;
  /** How a saved picture could be shown in the file manager, or undefined where it is not offered. */
  readonly revealAs?: () => RevealAs | undefined;
};

type Answer = { readonly status: number; readonly contentType: string };

/** Sent on every response: no referrer, no sniffing, no caching of a tokenized page. */
const COMMON_HEADERS = {
  "Referrer-Policy": "no-referrer",
  "X-Content-Type-Options": "nosniff",
  "Cache-Control": "no-store",
} as const;

/** What one request is answered with. */
type Reply = {
  readonly answer: Answer;
  readonly body: string | Uint8Array;
  /** A page document: served with `PAGE_HEADERS` in place of the common headers and policy. */
  readonly page?: true;
  readonly policy?: string;
  /** The redirect's target, a path on this listener. */
  readonly location?: string;
  /** Ends the connection after the answer: a request body was left unread. */
  readonly close?: true;
};

const text = (answer: Answer): Reply => ({
  answer,
  body: `${STATUS_CODES[answer.status] ?? "Refused"}\n`,
});

const send = (request: IncomingMessage, response: ServerResponse, reply: Reply): void => {
  const bytes = typeof reply.body === "string" ? Buffer.from(reply.body, "utf8") : reply.body;
  const headers =
    reply.page === true
      ? { ...PAGE_HEADERS }
      : {
          ...COMMON_HEADERS,
          "Content-Type": reply.answer.contentType,
          "Content-Security-Policy": reply.policy ?? PLAIN_POLICY,
        };
  response.writeHead(reply.answer.status, {
    ...headers,
    "Content-Length": bytes.length,
    ...(reply.location === undefined ? {} : { Location: reply.location }),
    ...(reply.close === true ? { Connection: "close" } : {}),
  });
  response.end(request.method === "HEAD" ? undefined : bytes);
};

const NO_ROUTE = { query: new URLSearchParams() } as const;

/**
 * The request target's route and query. Only an origin-form target names one; a backslash, which
 * the URL parser reads as a slash, or a target it cannot parse names none.
 */
const targetOf = (url: string | undefined): { route?: BoardRoute; query: URLSearchParams } => {
  if (url === undefined || !url.startsWith("/") || url.startsWith("//") || url.includes("\\")) {
    return NO_ROUTE;
  }
  let parsed: URL;
  try {
    parsed = new URL(url, "http://127.0.0.1");
  } catch {
    return NO_ROUTE;
  }
  const route = parseBoardRoute(parsed.pathname);
  return { ...(route ? { route } : {}), query: parsed.searchParams };
};

const gateOf = (deps: HttpDeps, request: IncomingMessage, upgrade: boolean): string | undefined =>
  gateRefusal(
    {
      host: request.headers.host,
      origin: request.headers.origin,
      method: request.method,
      upgrade,
    },
    deps.lanHosts(),
  );

const boardPage = (
  deps: HttpDeps,
  askId: string,
  query: URLSearchParams,
  host: string | undefined,
): Reply => {
  const token = query.get(BOARD_TOKEN_QUERY);
  if (token === null || token === "") {
    return { answer: BOARD_RESPONSES.invalidLink, body: INVALID_LINK_PAGES.incomplete };
  }
  const board = deps.tokens.opens(askId, token) ? deps.core.board(askId) : undefined;
  if (board === undefined) {
    return { answer: BOARD_RESPONSES.invalidLink, body: INVALID_LINK_PAGES.invalid };
  }
  if (board.state === "discarded") {
    return { answer: BOARD_RESPONSES.discardedLink, body: INVALID_LINK_PAGES.discarded };
  }
  return {
    answer: BOARD_RESPONSES.boardPage,
    body: deps.shell.html,
    policy: shellPolicy(deps.shell, host),
  };
};

const SPENT: Reply = { answer: BOARD_RESPONSES.spentLaunch, body: SPENT_LAUNCH_PAGE };
const REPLAYED: Reply = { answer: BOARD_RESPONSES.spentLaunch, body: REPLAYED_LAUNCH_PAGE };

// A launch ticket, spent here, redirects once to its board's link. A ticket presented again after
// it was used is reported, once: a process other than the user's browser may have read it first.
// Whoever presents it again is told what to do (Issue #14).
const launch = (deps: HttpDeps, ticket: string): Reply => {
  const redeemed = deps.tickets.redeem(ticket);
  if (redeemed.kind === "used") {
    if (redeemed.first) deps.replayed(redeemed.askId);
    return REPLAYED;
  }
  if (redeemed.kind !== "opened") return SPENT;
  const token = deps.tokens.of(redeemed.askId);
  if (token === undefined) return SPENT;
  const location = `${boardPath(redeemed.askId)}?${BOARD_TOKEN_QUERY}=${token}`;
  return { ...text(BOARD_RESPONSES.launched), location };
};

// A page ticket, spent here, serves the revision it was minted for, if that is still the page's
// current one. Every other ticket gets the same refusal (page contract, section 4.2).
const page = (deps: HttpDeps, ticket: string): Reply => {
  const opened = deps.pageTickets.redeem(ticket);
  const served = opened === undefined ? undefined : deps.core.page(opened.askId, opened.file);
  if (served === undefined || served.rev !== opened?.rev) return text(BOARD_RESPONSES.spentPage);
  return { answer: BOARD_RESPONSES.page, body: served.bytes, page: true };
};

const replyTo = (deps: HttpDeps, request: IncomingMessage): Reply => {
  if (gateOf(deps, request, false) !== undefined) return text(BOARD_RESPONSES.refused);
  const { route: target, query } = targetOf(request.url);
  const readable = request.method === "GET" || request.method === "HEAD";
  if (target === undefined || !readable || target.kind === "socket" || target.kind === "picture") {
    return text(BOARD_RESPONSES.notFound);
  }
  if (target.kind === "launch") {
    // Only the browser's GET spends a ticket.
    return request.method === "GET" ? launch(deps, target.ticket) : text(BOARD_RESPONSES.notFound);
  }
  if (target.kind === "page") {
    // Only the frame's GET spends a ticket.
    return request.method === "GET" ? page(deps, target.ticket) : text(BOARD_RESPONSES.notFound);
  }
  return boardPage(deps, target.askId, query, request.headers.host);
};

/** The picture route's ask and store, for a `POST /m/<askId>` that passed the gate on a host with a store. */
const pictureTarget = (
  deps: HttpDeps,
  request: IncomingMessage,
): { readonly askId: string; readonly pictures: HostPictures } | undefined => {
  if (deps.pictures === undefined || request.method !== "POST") return undefined;
  if (gateOf(deps, request, false) !== undefined) return undefined;
  const { route } = targetOf(request.url);
  return route?.kind === "picture" ? { askId: route.askId, pictures: deps.pictures } : undefined;
};

const fromPicture = (reply: PictureReply): Reply => ({
  ...text(reply.answer),
  ...(reply.body === undefined ? {} : { body: reply.body }),
  ...(reply.close === true ? { close: true } : {}),
});

/** Answers one HTTP request; a handler failure is reported and answered with 500. */
export const handleRequest = (
  deps: HttpDeps,
  request: IncomingMessage,
  response: ServerResponse,
): void => {
  const failed = (error: unknown): Reply => {
    deps.report(error);
    return text({ status: 500, contentType: BOARD_RESPONSES.notFound.contentType });
  };
  const picture = pictureTarget(deps, request);
  if (picture !== undefined) {
    const { tokens, core, revealAs } = deps;
    replyToPicture(
      { core, tokens, pictures: picture.pictures, ...(revealAs === undefined ? {} : { revealAs }) },
      request,
      picture.askId,
    )
      .then(fromPicture, (error: unknown) => ({ ...failed(error), close: true as const }))
      .then((reply) => send(request, response, reply))
      .catch(deps.report);
    return;
  }
  let reply: Reply;
  try {
    reply = replyTo(deps, request);
  } catch (error) {
    reply = failed(error);
  }
  send(request, response, reply);
};

// Refuses an upgrade with a bare HTTP answer and closes the connection.
const refuseUpgrade = (socket: Duplex, status: number): void => {
  const headers = [
    `HTTP/1.1 ${status} ${STATUS_CODES[status] ?? "Refused"}`,
    "Connection: close",
    "Content-Length: 0",
    ...Object.entries(COMMON_HEADERS).map(([name, value]) => `${name}: ${value}`),
  ];
  socket.end(`${headers.join("\r\n")}\r\n\r\n`);
};

/**
 * Whether the connection came to the machine's own loopback interface with a loopback `Host`: the
 * only one whose user sits at the machine that runs the session, so the only one that may have a
 * file opened in its application (threat model, T-16). Both must hold: a LAN address named in
 * `Host` is not enough, and neither is a loopback `Host` that came in over the LAN interface.
 */
export const isLocalConnection = (request: IncomingMessage): boolean =>
  isLoopbackHost(request.headers.host) && isLoopbackAddress(request.socket.localAddress);

// The board token an upgrade offers: the value after the prefix in the one subprotocol that has it,
// when the fixed protocol is offered too, which the host selects so that a browser accepts the answer.
const upgradeToken = (request: IncomingMessage): string | undefined => {
  const header = request.headers["sec-websocket-protocol"];
  if (header === undefined) return undefined;
  const offered = header.split(",").map((protocol) => protocol.trim());
  if (!offered.includes(BOARD_SOCKET_PROTOCOL)) return undefined;
  return offered
    .find((p) => p.startsWith(BOARD_SOCKET_TOKEN_PREFIX))
    ?.slice(BOARD_SOCKET_TOKEN_PREFIX.length);
};

/**
 * Passes a WebSocket upgrade at `/ws/<askId>` that clears the gate and offers that ask's board
 * token in its subprotocols to `accept`; refuses any other, before a socket is held. The first
 * message carries the token again.
 */
export const handleUpgrade = (
  deps: HttpDeps,
  request: IncomingMessage,
  socket: Duplex,
  accept: (askId: string, local: boolean) => void,
): void => {
  socket.on("error", (error) => deps.report(error));
  try {
    if (gateOf(deps, request, true) !== undefined) {
      refuseUpgrade(socket, BOARD_RESPONSES.refused.status);
      return;
    }
    const { route: target } = targetOf(request.url);
    if (target?.kind !== "socket" || deps.closed()) {
      refuseUpgrade(socket, BOARD_RESPONSES.notFound.status);
    } else if (!deps.tokens.opens(target.askId, upgradeToken(request) ?? "")) {
      refuseUpgrade(socket, BOARD_RESPONSES.refused.status);
    } else {
      accept(target.askId, isLocalConnection(request));
    }
  } catch (error) {
    // A throw here would escape the listener's event and end the session process.
    deps.report(error);
    socket.destroy();
  }
};
