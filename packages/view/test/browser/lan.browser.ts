// Claim C2 and the LAN half of C3 (docs/page-contract.md, sections 4 and 10; docs/threat-model.md, T-8),
// held against the real session process and the real shell in Chromium. The LAN is simulated, as the
// spike did: the session's per-user file turns LAN access on for 127.0.0.1 and the name askstage.lan,
// and Chromium resolves that name to 127.0.0.1, so the board is reached by a name that is not
// loopback over plain HTTP, which is not a secure context. No real interface, no privilege: it runs
// in CI.

import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { request } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { boardSocketProtocols } from "@askstage/contract";
import {
  Board,
  newAsk,
  post,
  probe,
  startWorld,
  stopWorld,
  until,
  violationsOf,
  type World,
} from "./harness.ts";

const LAN_NAME = "askstage.lan";
const OTHER_NAME = "other.lan";
const MAPPED = [LAN_NAME, OTHER_NAME];

const configHome = realpathSync(mkdtempSync(join(tmpdir(), "askstage-lan-")));
mkdirSync(join(configHome, "askstage"), { recursive: true });
writeFileSync(
  join(configHome, "askstage", "config.json"),
  JSON.stringify({ version: "1.0", lan: { address: "127.0.0.1", name: LAN_NAME } }),
);

let lan: World;
let off: World;
beforeAll(async () => {
  lan = await startWorld({ configHome, mapped: MAPPED });
  off = await startWorld({ mapped: MAPPED });
});
afterAll(async () => {
  await stopWorld(lan);
  await stopWorld(off);
  rmSync(configHome, { recursive: true, force: true });
});

/** What a document sees of the APIs a secure context adds, as the shell and a page would. */
type Env = {
  secure: boolean;
  subtle: string;
  randomUUID: string;
  clipboard: string;
  displayMedia: string;
  serviceWorker: boolean;
  notification: string;
  randomValues: number | undefined;
};

const envOf = (page: Board["page"]): Promise<Env> =>
  page.evaluate(() => ({
    secure: isSecureContext,
    subtle: typeof crypto.subtle,
    randomUUID: typeof crypto.randomUUID,
    clipboard: typeof navigator.clipboard,
    displayMedia: typeof navigator.mediaDevices?.getDisplayMedia,
    serviceWorker: "serviceWorker" in navigator,
    notification: typeof Notification === "undefined" ? "undefined" : Notification.permission,
    randomValues: crypto.getRandomValues(new Uint8Array(4)).length,
  }));

/**
 * What a shell over plain HTTP on a LAN name finds. Chromium keeps the `Notification` interface on
 * an insecure origin but denies the permission outright (`default` on loopback), so notifications
 * cannot be used: the measured form of "notifications are missing".
 */
const MISSING = {
  secure: false,
  subtle: "undefined",
  randomUUID: "undefined",
  clipboard: "undefined",
  displayMedia: "undefined",
  serviceWorker: false,
  notification: "denied",
  randomValues: 4,
} as const;

const answer = (value: unknown, summary: string) => ({
  askstage: 1,
  type: "answer",
  question: "rollout",
  value,
  summary,
});

describe("C2: over plain HTTP on a host that is not loopback", () => {
  test("C2: the board link the agent receives names the LAN name over plain HTTP", async () => {
    const ask = await newAsk(lan, "c2-link");
    const link = new URL(ask.board);
    expect(link.hostname).toBe(LAN_NAME);
    expect(link.protocol).toBe("http:");
    expect(Number(link.port)).toBeGreaterThan(0);
  });

  test("C2: the shell is not a secure context and lacks crypto.subtle, crypto.randomUUID, the clipboard, getDisplayMedia and service workers, and cannot use notifications; getRandomValues works", async () => {
    const board = await Board.open(lan, await newAsk(lan, "c2-shell"));
    expect(new URL(board.page.url()).hostname).toBe(LAN_NAME);
    expect(await envOf(board.page)).toEqual(MISSING);
    await board.close();
  });

  test("C2: the ticket frame loads, a page answers through the bridge, the answer reaches the session, and the live connection works", async () => {
    const ask = await newAsk(lan, "c2-board");
    const board = await Board.open(lan, ask);
    // The live connection: the shell is live and the session's state has reached it.
    expect(await board.page.locator('[data-shell="root"]').getAttribute("data-connection")).toBe(
      "live",
    );
    expect(board.lastState().questions.length).toBeGreaterThan(0);
    // The ticket frame: the page's address is on the board's own origin, and loads once.
    const frame = await board.pageFrame("rollout");
    expect(new URL(frame.url()).hostname).toBe(LAN_NAME);
    expect(new URL(frame.url()).pathname).toMatch(/^\/p\//);
    const env = await probe(frame, "env");
    expect(env).toMatchObject({
      origin: "null",
      secure: false,
      subtle: "undefined",
      randomUUID: "undefined",
      clipboard: "undefined",
      displayMedia: "undefined",
      serviceWorker: false,
      getRandomValues: 4,
    });
    // The bridge: the page answers, the shell passes it on, the session holds it as a draft.
    await post(frame, answer({ order: ["eu", "us"] }, "EU first"));
    await until(() => board.draftOf("rollout"), "the session to hold the page's draft");
    expect(board.draftOf("rollout")?.value).toEqual({ order: ["eu", "us"] });
    // Send: the answer reaches the agent.
    await board.clickSend();
    const sent = await until(async () => {
      const { events } = await lan.session.collect(ask);
      return events.find(
        (event: { type: string; questionId?: string }) =>
          event.type === "answer" && event.questionId === "rollout",
      );
    }, "the answer to reach the agent");
    expect(sent).toMatchObject({ value: { order: ["eu", "us"] }, summary: "EU first" });
    expect(await violationsOf(board.page)).toEqual([]);
    await board.close();
  });

  test("C2: the shell says it is on the network and unencrypted, and marks its root", async () => {
    const board = await Board.open(lan, await newAsk(lan, "c2-network"));
    const root = board.page.locator('[data-shell="root"]');
    expect(await root.getAttribute("data-network")).toBe("lan");
    expect(await board.shown("network")).toBe(true);
    expect(await board.text("network")).toBe("On the network · unencrypted");
    expect(await board.part("network").getAttribute("role")).toBe("status");
    await board.close();
  });

  test("C2: on loopback the same shell is a secure context, shows no network notice and sets no mark", async () => {
    const board = await Board.open(off, await newAsk(off, "c2-loopback"));
    expect(new URL(board.page.url()).hostname).toBe("127.0.0.1");
    expect(await envOf(board.page)).toMatchObject({
      secure: true,
      subtle: "object",
      randomUUID: "function",
      clipboard: "object",
      displayMedia: "function",
      serviceWorker: true,
      notification: "default",
    });
    expect(await board.page.locator('[data-shell="root"]').getAttribute("data-network")).toBeNull();
    expect(await board.shown("network")).toBe(false);
    await board.close();
  });
});

/** The status of a request with the headers a browser would never let a page set. */
const raw = (
  port: number,
  path: string,
  headers: Record<string, string>,
  method = "GET",
): Promise<number> =>
  new Promise((resolve, reject) => {
    const sent = request(
      { host: "127.0.0.1", port, path, method, headers, setHost: false },
      (response) => {
        response.resume();
        resolve(response.statusCode ?? 0);
      },
    );
    sent.on("upgrade", (response, socket) => {
      socket.destroy();
      resolve(response.statusCode ?? 0);
    });
    sent.on("error", reject);
    sent.end();
  });

// The upgrade as the shell makes it, offering the board's token as the subprotocols (Issue #9): what
// the rows below pass or fail is the `Host` and the `Origin`.
const upgradeFor = (token: string) => ({
  connection: "Upgrade",
  upgrade: "websocket",
  "sec-websocket-version": "13",
  "sec-websocket-key": "c3Bpa2Utc3Bpa2Utc3Bpaw==",
  "sec-websocket-protocol": boardSocketProtocols(token).join(", "),
});

describe("C3, the LAN half: the Host check and the Origin check", () => {
  test("C3: in the browser, the configured name opens the board and a name nobody configured gets 403 with a valid token in the address", async () => {
    const ask = await newAsk(lan, "c3-browser");
    const port = new URL(ask.board).port;
    const path = `${new URL(ask.board).pathname}${new URL(ask.board).search}`;
    const page = await lan.context.newPage();
    try {
      const configured = await page.goto(`http://${LAN_NAME}:${port}${path}`);
      expect(configured?.status()).toBe(200);
      // The name resolves to 127.0.0.1 as well, as a rebinding name would: it is refused.
      const rebound = await page.goto(`http://${OTHER_NAME}:${port}${path}`);
      expect(rebound?.status()).toBe(403);
      expect(await page.content()).not.toContain(ask.token);
      const numeric = await page.goto(`http://127.0.0.1:${port}${path}`);
      expect(numeric?.status()).toBe(200);
    } finally {
      await page.close();
    }
  });

  test("C3: with LAN access off, the name is refused although it resolves to the board", async () => {
    const ask = await newAsk(off, "c3-off");
    const port = new URL(ask.board).port;
    const path = `${new URL(ask.board).pathname}${new URL(ask.board).search}`;
    const page = await off.context.newPage();
    try {
      const refused = await page.goto(`http://${LAN_NAME}:${port}${path}`);
      expect(refused?.status()).toBe(403);
      const loopback = await page.goto(`http://127.0.0.1:${port}${path}`);
      expect(loopback?.status()).toBe(200);
    } finally {
      await page.close();
    }
  });

  test("C3: on the LAN name only the configured Host passes, and a socket or a state change needs the Origin of that Host", async () => {
    const ask = await newAsk(lan, "c3-raw");
    const port = Number(new URL(ask.board).port);
    const path = `${new URL(ask.board).pathname}${new URL(ask.board).search}`;
    const socketPath = `/ws/${ask.askId}`;
    const host = `${LAN_NAME}:${port}`;
    const UPGRADE = upgradeFor(new URL(ask.board).searchParams.get("t") ?? "");
    const statuses = {
      configured: await raw(port, path, { host }),
      loopback: await raw(port, path, { host: `127.0.0.1:${port}` }),
      unconfigured: await raw(port, path, { host: `${OTHER_NAME}:${port}` }),
      lookalike: await raw(port, path, { host: `${LAN_NAME}.evil.test:${port}` }),
      unconfiguredAddress: await raw(port, path, { host: `127.0.0.2:${port}` }),
      unspecified: await raw(port, path, { host: `0.0.0.0:${port}` }),
    };
    expect(statuses).toEqual({
      configured: 200,
      loopback: 200,
      unconfigured: 403,
      lookalike: 403,
      unconfiguredAddress: 403,
      unspecified: 403,
    });
    const sockets = {
      ownOrigin: await raw(port, socketPath, { host, origin: `http://${host}`, ...UPGRADE }),
      noOrigin: await raw(port, socketPath, { host, ...UPGRADE }),
      loopbackOrigin: await raw(port, socketPath, {
        host,
        origin: `http://127.0.0.1:${port}`,
        ...UPGRADE,
      }),
      foreignOrigin: await raw(port, socketPath, { host, origin: "http://evil.test", ...UPGRADE }),
      nullOrigin: await raw(port, socketPath, { host, origin: "null", ...UPGRADE }),
      unconfiguredHost: await raw(port, socketPath, {
        host: `${OTHER_NAME}:${port}`,
        origin: `http://${OTHER_NAME}:${port}`,
        ...UPGRADE,
      }),
    };
    expect(sockets).toEqual({
      ownOrigin: 101,
      noOrigin: 403,
      loopbackOrigin: 403,
      foreignOrigin: 403,
      nullOrigin: 403,
      unconfiguredHost: 403,
    });
    const posts = {
      noOrigin: await raw(port, path, { host }, "POST"),
      foreignOrigin: await raw(port, path, { host, origin: "http://evil.test" }, "POST"),
      nullOrigin: await raw(port, path, { host, origin: "null" }, "POST"),
    };
    expect(posts).toEqual({ noOrigin: 403, foreignOrigin: 403, nullOrigin: 403 });
  });
});
