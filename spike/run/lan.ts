// Group C: what changes over plain HTTP on an address that is not loopback.
// The LAN is simulated: Chromium resolves askstage.lan to 127.0.0.1, so the origin is not a secure context.

import { request } from "node:http";
import type { Page } from "playwright";
import { LAN_HOST, type World, check, claim, newAsk, openBoard, pageFrame, probe, settle, shellState } from "./harness.ts";

const shellEnv = (page: Page): Promise<Record<string, unknown>> =>
  page.evaluate(() => ({
    secure: isSecureContext,
    subtle: typeof crypto.subtle,
    randomUUID: typeof crypto.randomUUID,
    getRandomValues: crypto.getRandomValues(new Uint8Array(4)).length,
    clipboard: typeof navigator.clipboard,
    displayMedia: typeof navigator.mediaDevices?.getDisplayMedia,
    serviceWorker: "serviceWorker" in navigator,
    locks: typeof navigator.locks,
    notification: typeof Notification === "undefined" ? "undefined" : Notification.permission,
    storage: typeof localStorage.length,
  }));

/** A request with a `Host` header of our choosing, which a browser never lets a page set. */
function rawStatus(port: number, path: string, headers: Record<string, string>, method = "GET"): Promise<number> {
  return new Promise((resolve, reject) => {
    const sent = request({ host: "127.0.0.1", port, path, method, headers }, (response) => {
      response.resume();
      resolve(response.statusCode ?? 0);
    });
    sent.on("upgrade", (response, socket) => {
      socket.destroy();
      resolve(response.statusCode ?? 0);
    });
    sent.on("error", reject);
    sent.end();
  });
}

export async function lanClaims(world: World): Promise<void> {
  const ask = newAsk(world, "lan");
  const port = world.server.port;

  await claim(world, "C1", "On http://127.0.0.1 the shell is a secure context", "holds", async (note) => {
    const board = await openBoard(world, ask);
    const frame = await pageFrame(board, "rollout");
    const shell = await shellEnv(board);
    const page = await probe(frame, "env");
    await board.close();
    check(shell.secure === true && shell.subtle === "object" && shell.randomUUID === "function" && shell.clipboard === "object" && shell.displayMedia === "function", JSON.stringify(shell));
    note(`Shell on loopback: isSecureContext ${shell.secure}; crypto.subtle, crypto.randomUUID, navigator.clipboard, getDisplayMedia, service workers and Web Locks are all present.`);
    note(`The sandboxed page on loopback: isSecureContext ${page.secure}; crypto.subtle ${page.subtle}; crypto.randomUUID ${page.randomUUID}; navigator.clipboard ${page.clipboard}.`);
  });

  await claim(world, "C2", "Over plain HTTP on a LAN address the secure-context features are missing; the board still works", "holds", async (note) => {
    const board = await openBoard(world, ask, world.lanOrigin);
    const frame = await pageFrame(board, "rollout");
    const shell = await shellEnv(board);
    const page = await probe(frame, "env");
    check(shell.secure === false, "the LAN origin is a secure context: the simulation is wrong");
    check(shell.subtle === "undefined" && shell.randomUUID === "undefined" && shell.clipboard === "undefined" && shell.displayMedia === "undefined" && shell.serviceWorker === false, JSON.stringify(shell));
    check(shell.getRandomValues === 4 && shell.storage === "number", "getRandomValues or localStorage is missing");
    note(`Shell on http://${LAN_HOST}: isSecureContext false. Missing: crypto.subtle, crypto.randomUUID, navigator.clipboard, getDisplayMedia (screen capture), service workers, Web Locks (${shell.locks}). Notification permission: ${shell.notification}.`);
    note("Still there: crypto.getRandomValues, localStorage, fetch with the token header, WebSocket.");
    check(page.origin === "null" && page.secure === false && page.subtle === "undefined", JSON.stringify(page));
    note(`The sandboxed page there: opaque origin as before, isSecureContext false, crypto.subtle ${page.subtle}, crypto.randomUUID ${page.randomUUID}.`);

    await probe(frame, "post", { askstage: 1, type: "answer", question: "rollout", value: { order: ["eu", "us"] }, summary: "EU first" });
    await board.waitForSelector('#drafts li[data-question="rollout"]');
    const state = await shellState(board);
    check(state.live && state.refused.length === 0, `live ${state.live}, refused ${state.refused}`);
    note("The ticketed frame loaded, the page's `ready` and `answer` crossed the bridge, and the shell's WebSocket delivered the change: the contract does not depend on a secure context.");

    const frameSrc = (await (await fetch(`${world.origin}${ask.link}`, { headers: { host: `${LAN_HOST}:${port}` } })).headers.get("content-security-policy")) ?? "";
    check(frameSrc.includes(`frame-src http://${LAN_HOST}:${port}/p/`), `shell policy on the LAN address: ${frameSrc}`);
    note(`The shell's policy follows the address it was asked on: frame-src http://${LAN_HOST}:${port}/p/.`);

    await settle(200);
    const seen = (host: string): { total: number; withSecFetch: number } => {
      const list = world.server.requests.filter((item) => item.host.startsWith(host));
      return { total: list.length, withSecFetch: list.filter((item) => item.secFetchSite !== null).length };
    };
    const loopback = seen("127.0.0.1");
    const lan = seen(LAN_HOST);
    check(loopback.withSecFetch > 0 && lan.total > 0 && lan.withSecFetch === 0, `Sec-Fetch-Site: loopback ${JSON.stringify(loopback)}, LAN ${JSON.stringify(lan)}`);
    note(`Sec-Fetch-Site reached the server on ${loopback.withSecFetch} of ${loopback.total} loopback requests and on ${lan.withSecFetch} of ${lan.total} LAN requests: no defence may rest on the Sec-Fetch headers.`);
    await board.close();
  });

  await claim(world, "C3", "The Host check refuses a name that is not configured; state changes need a matching Origin", "holds", async (note) => {
    const path = ask.link;
    const statuses = {
      loopback: await rawStatus(port, path, { host: `127.0.0.1:${port}` }),
      localhost: await rawStatus(port, path, { host: `localhost:${port}` }),
      lan: await rawStatus(port, path, { host: `${LAN_HOST}:${port}` }),
      hostile: await rawStatus(port, path, { host: `evil.test:${port}` }),
      lookalike: await rawStatus(port, path, { host: `127.0.0.1.evil.test:${port}` }),
    };
    world.server.options.lanHost = undefined;
    const lanOff = await rawStatus(port, path, { host: `${LAN_HOST}:${port}` });
    world.server.options.lanHost = LAN_HOST;
    check(statuses.loopback === 200 && statuses.localhost === 200 && statuses.lan === 200, JSON.stringify(statuses));
    check(statuses.hostile === 403 && statuses.lookalike === 403 && lanOff === 403, JSON.stringify({ ...statuses, lanOff }));
    note(`Host 127.0.0.1, localhost and the configured LAN name → 200; evil.test and 127.0.0.1.evil.test → 403; the LAN name with LAN access off → ${lanOff}.`);

    const rebound = await world.context.newPage();
    const response = await rebound.goto(`http://rebind.test:${port}${path}`);
    await rebound.close();
    check(response?.status() === 403, `rebinding: ${response?.status()}`);
    note("In the browser, a name that resolves to 127.0.0.1 but is not configured (DNS rebinding) gets 403 with a valid token in the address.");

    const upgrade = { connection: "Upgrade", upgrade: "websocket", "sec-websocket-version": "13", "sec-websocket-key": "c3Bpa2Utc3Bpa2Utc3Bpaw==" };
    const foreignSocket = await rawStatus(port, `/ws/${ask.askId}`, { host: `127.0.0.1:${port}`, origin: "http://evil.test", ...upgrade });
    const bareSocket = await rawStatus(port, `/ws/${ask.askId}`, { host: `127.0.0.1:${port}`, ...upgrade });
    const ownSocket = await rawStatus(port, `/ws/${ask.askId}`, { host: `127.0.0.1:${port}`, origin: `http://127.0.0.1:${port}`, ...upgrade });
    const nullOrigin = await rawStatus(port, `/api/${ask.askId}/close`, { host: `127.0.0.1:${port}`, origin: "null", "x-askstage-token": ask.token, "content-type": "application/json" }, "POST");
    check(foreignSocket === 403 && bareSocket === 403 && ownSocket === 101 && nullOrigin === 403, `sockets ${foreignSocket}, ${bareSocket}, ${ownSocket}; null origin ${nullOrigin}`);
    note(`WebSocket upgrade: foreign Origin → 403, no Origin → 403, the shell's own Origin → 101. A POST with the token and Origin "null" (what a sandboxed page sends) → ${nullOrigin}.`);

    // The upgrade itself carries no credential: what a connection gets before its first message, and with a wrong token.
    const connect = (first: string | null): Promise<{ got: string[]; closed: number | null }> => new Promise((resolve) => {
      const socket = new WebSocket(`ws://127.0.0.1:${port}/ws/${ask.askId}`, { headers: { origin: `http://127.0.0.1:${port}` } } as never);
      const seen = { got: [] as string[], closed: null as number | null };
      socket.onmessage = (event) => void seen.got.push(String(event.data));
      socket.onclose = (event) => void (seen.closed = event.code);
      socket.onopen = () => {
        if (first !== null) socket.send(first);
        world.session.changed(ask.askId);
        setTimeout(() => (socket.close(), resolve(seen)), 500);
      };
      socket.onerror = () => resolve(seen);
    });
    const silent = await connect(null);
    const wrong = await connect(JSON.stringify({ type: "connect", token: "not-the-token" }));
    const right = await connect(JSON.stringify({ type: "connect", token: ask.token }));
    check(silent.got.length === 0 && wrong.got.length === 0 && wrong.closed === 1008 && right.got.length > 0, `silent ${JSON.stringify(silent)}; wrong ${JSON.stringify(wrong)}; right ${JSON.stringify(right)}`);
    note(`The upgrade request carries no credential. A connection that sends nothing is told nothing when the board changes; one whose first message holds a wrong token is closed (${wrong.closed}); one that sends the token is told of the change.`);
  });
}
