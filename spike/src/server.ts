// The spike's shell server: the gate, the token, the shell document, the page route and its tickets.
// The routes between the shell and its server are private; the contract freezes only what a page sees.

import { createHash, timingSafeEqual } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { COMMON_HEADERS, LIMITS, PLAIN_POLICY, pagePolicy, shellPolicy } from "./policy.ts";
import type { Session } from "./session.ts";

const LOOPBACK_NAMES = new Set(["127.0.0.1", "localhost", "[::1]"]);
const HOST_PATTERN = /^(\[[0-9A-Fa-f:.]+\]|[^:[\]]+)(?::([0-9]{1,5}))?$/;
export const TOKEN_HEADER = "x-askstage-token";

export interface SpikeServerOptions {
  /** The one address added to the loopback names when the user turns LAN access on. */
  lanHost?: string;
  /** Claim B7 measures the page policy with and without `webrtc 'block'`. */
  webrtcBlock: boolean;
}

export interface SeenRequest {
  readonly host: string;
  readonly path: string;
  readonly secFetchSite: string | null;
  readonly origin: string | null;
}

export interface SpikeServer {
  readonly port: number;
  readonly options: SpikeServerOptions;
  readonly requests: SeenRequest[];
  /** Documents the runner registers for its controls, served at /lab/<name>. Spike only. */
  readonly lab: Map<string, { body: string; policy: string }>;
  stop(): void;
}

const sha256Base64 = (text: string): string => createHash("sha256").update(text).digest("base64");

function sameToken(given: string | null, expected: string): boolean {
  const a = Buffer.from(given ?? "");
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

function reply(status: number, body: string | Uint8Array, type: string, policy: string = PLAIN_POLICY): Response {
  return new Response(body, { status, headers: { ...COMMON_HEADERS, "Content-Type": type, "Content-Security-Policy": policy } });
}
const text = (status: number, body: string): Response => reply(status, body, "text/plain; charset=utf-8");
const json = (status: number, body: unknown): Response => reply(status, JSON.stringify(body), "application/json");

/** Returns the origin the request was addressed to, or null when the gate refuses it. */
function gate(request: Request, options: SpikeServerOptions, upgrade: boolean): string | null {
  const host = request.headers.get("host") ?? "";
  const name = HOST_PATTERN.exec(host)?.[1]?.toLowerCase();
  if (!name || !(LOOPBACK_NAMES.has(name) || name === options.lanHost?.toLowerCase())) return null;
  const origin = request.headers.get("origin");
  const expected = `http://${host}`.toLowerCase();
  if (origin !== null && origin.toLowerCase() !== expected) return null;
  const needsOrigin = upgrade || !(request.method === "GET" || request.method === "HEAD");
  return needsOrigin && origin === null ? null : `http://${host}`;
}

export function startServer(session: Session, shellFolder: string, options: SpikeServerOptions): SpikeServer {
  const style = readFileSync(join(shellFolder, "shell.css"), "utf8");
  const script = readFileSync(join(shellFolder, "shell.js"), "utf8");
  const shellDocument = readFileSync(join(shellFolder, "shell.html"), "utf8").replace("/*STYLE*/", () => style).replace("/*SCRIPT*/", () => script);
  const requests: SeenRequest[] = [];
  const lab = new Map<string, { body: string; policy: string }>();

  async function api(request: Request, askId: string, operation: string): Promise<Response> {
    const ask = session.asks.get(askId);
    if (!ask || !sameToken(request.headers.get(TOKEN_HEADER), ask.token)) return text(401, "token refused");
    if (request.method === "GET" && operation === "board") return json(200, session.boardOf(askId));
    if (request.method !== "POST") return text(404, "not found");
    let body: Record<string, unknown>;
    try {
      const parsed: unknown = await request.json();
      if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) return text(400, "not an object");
      body = parsed as Record<string, unknown>;
    } catch {
      return text(400, "not JSON");
    }
    const done =
      operation === "ticket" ? session.mintTicket(askId, body.file)
      : operation === "draft" ? session.draft(askId, body)
      : operation === "send" ? session.send(askId, body.answers)
      : operation === "postpone" ? session.settle(askId, "postponed", body.questionId)
      : operation === "decline" ? session.settle(askId, "declined", body.questionId, body.reason)
      : operation === "chat" ? session.chat(askId, body)
      : operation === "close" ? session.closeByUser(askId)
      : null;
    if (!done) return text(404, "not found");
    return json(done.ok ? 200 : 409, done);
  }

  const server = Bun.serve<{ askId: string; connected: boolean }, never>({
    // A larger body is refused before it is read.
    maxRequestBodySize: LIMITS.requestBytes,
    port: 0,
    hostname: "127.0.0.1",
    async fetch(request, bunServer) {
      const url = new URL(request.url);
      const upgrade = request.headers.get("upgrade")?.toLowerCase() === "websocket";
      requests.push({ host: request.headers.get("host") ?? "", path: url.pathname, secFetchSite: request.headers.get("sec-fetch-site"), origin: request.headers.get("origin") });
      const origin = gate(request, options, upgrade);
      if (!origin) return text(403, "refused");
      const [, area, first, second] = url.pathname.split("/");
      if (upgrade) {
        if (area !== "ws" || !first || !session.asks.has(first)) return text(404, "not found");
        return bunServer.upgrade(request, { data: { askId: first, connected: false } }) ? undefined : text(400, "upgrade failed");
      }
      if (area === "api" && first && second) return api(request, first, second);
      if (request.method !== "GET") return text(404, "not found");
      if (area === "b" && first) {
        const ask = session.asks.get(first);
        if (!ask || !sameToken(url.searchParams.get("t"), ask.token)) return text(403, "This link is not valid.");
        return reply(200, shellDocument, "text/html; charset=utf-8", shellPolicy(origin, sha256Base64(script), sha256Base64(style)));
      }
      if (area === "p" && first) {
        const page = session.openTicket(first);
        if (!page) return text(404, "This page is not available.");
        return reply(200, page.bytes, "text/html; charset=utf-8", pagePolicy({ webrtcBlock: options.webrtcBlock }));
      }
      if (area === "lab" && first && lab.has(first)) {
        const document = lab.get(first) as { body: string; policy: string };
        return reply(200, document.body, "text/html; charset=utf-8", document.policy.replaceAll("{origin}", origin));
      }
      return text(404, "not found");
    },
    websocket: {
      message(socket, message) {
        if (socket.data.connected) return;
        let token: unknown;
        try {
          token = (JSON.parse(String(message)) as { token?: unknown }).token;
        } catch {
          token = null;
        }
        const ask = session.asks.get(socket.data.askId);
        if (!ask || typeof token !== "string" || !sameToken(token, ask.token)) return void socket.close(1008, "token refused");
        socket.data.connected = true;
        socket.subscribe(socket.data.askId);
        socket.send("changed");
      },
    },
  });
  const stopListening = session.onChange((askId) => void server.publish(askId, "changed"));

  return {
    port: server.port as number,
    options,
    requests,
    lab,
    stop: () => {
      stopListening();
      server.stop(true);
    },
  };
}
