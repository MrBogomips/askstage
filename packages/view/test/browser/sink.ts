// Stands in for the internet. Chromium's resolver rules send every host on ports 80 and 443 here,
// so whatever a page manages to send is logged with its host, path and query.

import { execFileSync } from "node:child_process";
import { createSocket } from "node:dgram";
import { mkdtempSync, readFileSync } from "node:fs";
import { createServer as createHttp, type IncomingMessage, type ServerResponse } from "node:http";
import { createServer as createHttps } from "node:https";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";

export interface SinkHit {
  readonly via: "http" | "https" | "tls" | "udp";
  readonly host: string;
  readonly url: string;
  readonly method: string;
  readonly headers: Record<string, string | undefined>;
}

export interface Sink {
  readonly httpPort: number;
  readonly httpsPort: number;
  readonly udpPort: number;
  readonly hits: SinkHit[];
  /** Hits whose host, URL or payload contains the marker. */
  seen(marker: string): SinkHit[];
  /** A document the sink serves at http://<any host>/doc/<name>, with the headers given. */
  serve(name: string, body: string, headers?: Record<string, string>): void;
  close(): Promise<void>;
}

function selfSigned(): { key: Buffer; cert: Buffer } {
  const folder = mkdtempSync(join(tmpdir(), "askstage-spike-"));
  const key = join(folder, "key.pem");
  const cert = join(folder, "cert.pem");
  execFileSync(
    "openssl",
    [
      "req",
      "-x509",
      "-newkey",
      "rsa:2048",
      "-nodes",
      "-keyout",
      key,
      "-out",
      cert,
      "-days",
      "2",
      "-subj",
      "/CN=askstage-spike-sink",
    ],
    { stdio: "ignore" },
  );
  return { key: readFileSync(key), cert: readFileSync(cert) };
}

/**
 * What any TURN server answers to a first Allocate request: 401 with a realm and a nonce.
 * The browser then repeats the request with the user name the page chose, in clear text.
 */
function turnChallenge(message: Buffer): Buffer | null {
  const ALLOCATE = 0x0003;
  if (
    message.length < 20 ||
    message.readUInt16BE(0) !== ALLOCATE ||
    message.includes("spike-realm")
  )
    return null;
  const attribute = (type: number, value: Buffer): Buffer => {
    const head = Buffer.alloc(4);
    head.writeUInt16BE(type, 0);
    head.writeUInt16BE(value.length, 2);
    return Buffer.concat([head, value, Buffer.alloc((4 - (value.length % 4)) % 4)]);
  };
  const body = Buffer.concat([
    attribute(0x0009, Buffer.concat([Buffer.from([0, 0, 4, 1]), Buffer.from("Unauthorized")])),
    attribute(0x0014, Buffer.from("spike-realm")),
    attribute(0x0015, Buffer.from("spike-nonce")),
  ]);
  const head = Buffer.alloc(20);
  head.writeUInt16BE(0x0113, 0);
  head.writeUInt16BE(body.length, 2);
  message.copy(head, 4, 4, 20);
  return Buffer.concat([head, body]);
}

const listening = (server: {
  listen(port: number, host: string, done: () => void): unknown;
  address(): unknown;
}): Promise<number> =>
  new Promise((resolve) =>
    server.listen(0, "127.0.0.1", () => resolve((server.address() as AddressInfo).port)),
  );

export async function startSink(): Promise<Sink> {
  const hits: SinkHit[] = [];
  const documents = new Map<string, { body: string; headers: Record<string, string> }>();

  const answer =
    (via: "http" | "https") =>
    (request: IncomingMessage, response: ServerResponse): void => {
      const url = request.url ?? "";
      const picked = ["referer", "origin", "sec-fetch-site", "sec-fetch-dest", "sec-fetch-mode"];
      hits.push({
        via,
        host: request.headers.host ?? "",
        url,
        method: request.method ?? "",
        headers: Object.fromEntries(
          picked.map((name) => [name, request.headers[name] as string | undefined]),
        ),
      });
      const path = url.split("?")[0] ?? "";
      const document = documents.get(path.replace("/doc/", ""));
      const cors = { "Access-Control-Allow-Origin": "*", "Cache-Control": "no-store" };
      if (path.startsWith("/doc/") && document) {
        response
          .writeHead(200, {
            "Content-Type": "text/html; charset=utf-8",
            ...cors,
            ...document.headers,
          })
          .end(document.body);
      } else if (path.endsWith(".js") || path.endsWith(".mjs")) {
        const loaded = `globalThis.__loaded=(globalThis.__loaded||[]).concat(${JSON.stringify(url)});`;
        response
          .writeHead(200, { "Content-Type": "text/javascript", ...cors })
          .end(path.endsWith(".mjs") ? `${loaded}export default 1;` : loaded);
      } else if (path.endsWith(".css")) {
        response.writeHead(200, { "Content-Type": "text/css", ...cors }).end(":root{--from-cdn:1}");
      } else {
        response
          .writeHead(200, { "Content-Type": "text/html; charset=utf-8", ...cors })
          .end("<!doctype html><title>sink</title>sink");
      }
    };

  const http = createHttp(answer("http"));
  const https = createHttps(selfSigned(), answer("https"));
  https.on("secureConnection", (socket) =>
    hits.push({
      via: "tls",
      host: (socket as { servername?: string }).servername || "",
      url: "",
      method: "CONNECT",
      headers: {},
    }),
  );
  for (const server of [http, https]) {
    server.on("upgrade", (request, socket) => {
      hits.push({
        via: server === http ? "http" : "https",
        host: request.headers.host ?? "",
        url: request.url ?? "",
        method: "UPGRADE",
        headers: {},
      });
      socket.destroy();
    });
  }
  const udp = createSocket("udp4");
  udp.on("message", (message, remote) => {
    hits.push({
      via: "udp",
      host: remote.address,
      url: message.toString("latin1"),
      method: "UDP",
      headers: {},
    });
    const challenge = turnChallenge(message);
    if (challenge) udp.send(challenge, remote.port, remote.address);
  });
  const udpPort = await new Promise<number>((resolve) =>
    udp.bind(0, "0.0.0.0", () => resolve(udp.address().port)),
  );

  return {
    httpPort: await listening(http),
    httpsPort: await listening(https),
    udpPort,
    hits,
    seen: (marker) => hits.filter((hit) => hit.url.includes(marker) || hit.host.includes(marker)),
    serve: (name, body, headers = {}) => void documents.set(name, { body, headers }),
    close: async () => {
      http.closeAllConnections();
      https.closeAllConnections();
      await Promise.all([
        new Promise((done) => http.close(done)),
        new Promise((done) => https.close(done)),
        new Promise<void>((done) => udp.close(done)),
      ]);
    },
  };
}
