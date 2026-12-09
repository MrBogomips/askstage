// Claims A1 to A8 and C1 of the page contract (docs/page-contract.md, section 4; docs/threat-model.md),
// held against the real session process and the real shell in Chromium: how a page with inline script
// reaches an opaque-origin frame, and what authorises the request.

import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { createHash } from "node:crypto";
import { BOARD_PROTOCOL_VERSION, boardSocketProtocols, PAGE_HEADERS } from "@askstage/contract";
import {
  Board,
  CONTROL,
  controlPage,
  newAsk,
  post,
  probe,
  shellSaid,
  sleep,
  startWorld,
  stopWorld,
  until,
  violationsOf,
  type World,
} from "./harness.ts";
import { PAGES_FOLDER, type TestAsk } from "./session.ts";

let world: World;
beforeAll(async () => {
  world = await startWorld();
});
afterAll(async () => {
  await stopWorld(world);
});

const sha256 = (text: string): string => createHash("sha256").update(text).digest("base64");
const LISTEN = `window.got=[];addEventListener("message",function(e){got.push(e.data)});`;
const CHILD = `<script>parent.postMessage("ran","*")</scr${"ipt"}>`;

/** Loads a document the sink serves under a policy and returns what its child frame managed to say. */
async function childSaid(name: string, body: string, policy: string): Promise<string[]> {
  world.sink.serve(name, `<!doctype html><title>${name}</title>${body}`, {
    "Content-Security-Policy": policy,
  });
  const page = await world.context.newPage();
  await page.goto(`${CONTROL}/doc/${name}`);
  await sleep(700);
  const got = await page.evaluate(() => globalThis.got ?? []);
  await page.close();
  return got;
}

/** What a socket that never sent the token hears, after it opens and asks for something. */
async function bareSocketHears(
  ask: TestAsk,
  request: Record<string, unknown>,
): Promise<Record<string, unknown>[]> {
  const origin = new URL(ask.board).origin;
  // Bun's WebSocket takes the headers a browser would send.
  // It offers the token as the shell does, so the upgrade is accepted; it never sends `connect`.
  const token = new URL(ask.board).searchParams.get("t") ?? "";
  const socket = new WebSocket(`ws://${new URL(ask.board).host}/ws/${ask.askId}`, {
    protocols: [...boardSocketProtocols(token)],
    headers: { Origin: origin },
  } as never);
  const heard: string[] = [];
  socket.onmessage = (event) => heard.push(String(event.data));
  await new Promise((opened) => {
    socket.onopen = opened;
  });
  socket.send(JSON.stringify({ version: BOARD_PROTOCOL_VERSION, id: 1, ...request }));
  await sleep(400);
  socket.close();
  return heard.map((line) => JSON.parse(line));
}

/** The only thing a socket without the token is told: that it needs one, naming no content. */
const NEEDS_TOKEN = [{ version: BOARD_PROTOCOL_VERSION, type: "refused", reason: "token" }];
const refusals = (heard: Record<string, unknown>[]) =>
  heard.map(({ detail: _detail, ...rest }) => rest);

describe("A: delivery", () => {
  test("A1: a srcdoc frame inherits the shell's policy: inline script does not run", async () => {
    // The shell's own policy admits its script by hash and nothing inline.
    const ask = await newAsk(world, "a1");
    const header = (await fetch(ask.board)).headers.get("content-security-policy") ?? "";
    expect(header).toMatch(/script-src 'sha256-[A-Za-z0-9+/=]+'/);
    expect(header.match(/script-src[^;]*/)?.[0]).not.toContain("unsafe-inline");

    const body = `<script>${LISTEN}</script><iframe sandbox="allow-scripts" srcdoc='${CHILD}'></iframe>`;
    const before = world.consoleLines.length;
    const strict = await childSaid(
      "srcdoc-strict",
      body,
      `default-src 'none'; script-src 'sha256-${sha256(LISTEN)}'`,
    );
    const refusal = world.consoleLines.slice(before).find((line) => /inline script/i.test(line));
    const control = await childSaid(
      "srcdoc-control",
      body,
      "default-src 'none'; script-src 'unsafe-inline'",
    );
    expect(control).toContain("ran");
    expect(strict).toEqual([]);
    expect(refusal).toBeDefined();
  });

  test("A2: a blob: frame made by the shell inherits the shell's policy too", async () => {
    const make = `${LISTEN}var f=document.createElement("iframe");f.setAttribute("sandbox","allow-scripts");f.src=URL.createObjectURL(new Blob([${JSON.stringify(CHILD).replace("</scr", "<\\/scr")}],{type:"text/html"}));document.documentElement.appendChild(f);`;
    const body = `<script>${make}</script>`;
    const strict = await childSaid(
      "blob-strict",
      body,
      `default-src 'none'; script-src 'sha256-${sha256(make)}'; frame-src blob:`,
    );
    const control = await childSaid(
      "blob-control",
      body,
      "default-src 'none'; script-src 'unsafe-inline'; frame-src blob:",
    );
    expect(control).toContain("ran");
    expect(strict).toEqual([]);
  });

  test("A3: a ticketed frame with sandbox=allow-scripts runs inline script in an opaque origin", async () => {
    const ask = await newAsk(world, "a3");
    const board = await Board.open(world, ask);
    const frame = await board.pageFrame("rollout");
    const env = await probe(frame, "env");
    expect(await board.part("frame").getAttribute("sandbox")).toBe("allow-scripts");
    expect(await board.part("frame").getAttribute("referrerpolicy")).toBe("no-referrer");
    expect(await board.part("frame").getAttribute("allow")).toBeNull();
    expect(env.origin).toBe("null");
    expect(env.cookie).toBe("threw SecurityError");
    expect(env.storage).toBe("threw SecurityError");
    expect(env.parentDocument).toBe("threw SecurityError");
    // No powerful feature is delegated to the frame.
    expect([env.camera, env.microphone, env.geolocation, env.fullscreen]).toEqual([
      false,
      false,
      false,
      false,
    ]);
    await board.close();
  });

  test("A4: a ticket opens one page revision once; a used ticket and an unknown one look the same", async () => {
    const ask = await newAsk(world, "a4");
    const board = await Board.open(world, ask);
    const frame = await board.pageFrame("rollout");
    // The frame's own ticket was spent by the frame.
    const spent = await fetch(frame.url());
    const unknown = await fetch(board.url(`/p/${"A".repeat(22)}`));
    expect(spent.status).toBe(404);
    expect(unknown.status).toBe(404);
    expect(await spent.text()).toBe(await unknown.text());

    // A ticket the shell asks for: one GET opens the page under the page's headers.
    const file = `${PAGES_FOLDER}/probe.html`;
    const { path, rev } = await board.ticket(file);
    expect(rev).toBe(1);
    const first = await fetch(board.url(path));
    expect(first.status).toBe(200);
    for (const [name, value] of Object.entries(PAGE_HEADERS)) {
      expect(first.headers.get(name)).toBe(value);
    }
    const second = await fetch(board.url(path));
    expect(second.status).toBe(404);
    expect(await second.text()).not.toContain("probes");
    await board.close();
  });

  test("A4: a page revision an update replaced no longer opens its ticket", async () => {
    const ask = await newAsk(world, "a4-old");
    const board = await Board.open(world, ask);
    const file = `${PAGES_FOLDER}/probe.html`;
    const { path } = await board.ticket(file);
    await world.session.update(ask.askId, [{ action: "page", file, questions: ["rollout"] }]);
    expect((await fetch(board.url(path))).status).toBe(404);
    await board.close();
  });

  test("A4: a ticket is minted only on the socket that sent the token", async () => {
    const ask = await newAsk(world, "a4-token");
    // A page of a foreign origin: the browser sends its Origin, and the upgrade is refused.
    const foreign = await controlPage(world);
    const opened = await foreign.evaluate(
      ({ url, protocols }) =>
        new Promise<string>((resolve) => {
          const socket = new WebSocket(url, protocols);
          socket.onopen = () => resolve("open");
          socket.onerror = () => resolve("refused");
        }),
      {
        url: `ws://${new URL(ask.board).host}/ws/${ask.askId}`,
        protocols: [...boardSocketProtocols(new URL(ask.board).searchParams.get("t") ?? "")],
      },
    );
    await foreign.close();
    expect(opened).toBe("refused");
    // Without the token's `connect` first, nothing is served on a socket: the same request that
    // the shell's own socket is answered with a ticket for gets no answer here.
    const file = `${PAGES_FOLDER}/probe.html`;
    const heard = await bareSocketHears(ask, { type: "ticket", file });
    expect(refusals(heard)).toEqual(NEEDS_TOKEN);
    const board = await Board.open(world, ask);
    expect((await board.ticket(file)).rev).toBe(1);
    await board.close();
  });

  test("A5: a ticket address opened as a top-level document is still sandboxed", async () => {
    const ask = await newAsk(world, "a5");
    const board = await Board.open(world, ask);
    await board.page.evaluate(() => localStorage.setItem("shell-secret", "1"));
    const { path } = await board.ticket(`${PAGES_FOLDER}/probe.html`);
    const top = await world.context.newPage();
    await top.goto(board.url(path));
    const direct = await probe(top, "env");
    await top.close();
    expect(direct.origin).toBe("null");
    expect(direct.storage).toBe("threw SecurityError");
    await board.close();
  });

  test("A6: the page cannot learn the token", async () => {
    const ask = await newAsk(world, "a6");
    const board = await Board.open(world, ask);
    const frame = await board.pageFrame("rollout");
    const env = await probe(frame, "env");
    expect(JSON.stringify(env)).not.toContain(ask.token);
    expect(env.referrer).toBe("");
    expect(env.parentLocation).toBe("threw SecurityError");
    expect(env.href).toBe(env.baseURI);
    expect(env.href).toMatch(/\/p\/[A-Za-z0-9_-]{22}$/);
    await board.close();
  });

  test("A7: the page cannot call the shell's API: fetch is blocked and the socket serves nothing without the token", async () => {
    const ask = await newAsk(world, "a7");
    const board = await Board.open(world, ask);
    const frame = await board.pageFrame("rollout");
    const result = await probe(frame, "fetch", board.url(`/b/${ask.askId}`));
    const violations = await violationsOf(frame);
    expect(result).toStartWith("rejected");
    expect(violations.some((line) => line.startsWith("connect-src"))).toBe(true);
    // The board's address without its token opens nothing, and the socket serves nothing before the
    // token: no message of any kind, on a request for the board or for a ticket.
    const bare = await fetch(board.url(`/b/${ask.askId}`));
    expect(bare.status).toBeGreaterThanOrEqual(400);
    const other = await newAsk(world, "a7-socket");
    expect(
      refusals(
        await bareSocketHears(other, { type: "ticket", file: `${PAGES_FOLDER}/probe.html` }),
      ),
    ).toEqual(NEEDS_TOKEN);
    expect((await board.refused()).count).toBe(0);
    await board.close();
  });

  test("A8: another site cannot put the board or a page in a frame", async () => {
    const ask = await newAsk(world, "a8");
    const board = await Board.open(world, ask);
    const { path } = await board.ticket(`${PAGES_FOLDER}/probe.html`);
    const framed = [ask.board, board.url(path)];
    world.sink.serve(
      "framer",
      `<!doctype html><title>framer</title>${framed.map((src) => `<iframe src="${src}"></iframe>`).join("")}`,
    );
    const site = await world.context.newPage();
    await site.goto(`${CONTROL}/doc/framer`);
    await sleep(700);
    const shown = site
      .frames()
      .filter((frame) => frame !== site.mainFrame())
      .map((frame) => frame.url());
    await site.close();
    // The server answered both; the browser showed neither: the board's policy says
    // `frame-ancestors 'none'`, the page's `frame-ancestors 'self'`.
    expect(shown).toHaveLength(2);
    expect(shown.every((url) => url.startsWith("chrome-error"))).toBe(true);
    expect(framed.every((src) => world.requested.includes(src))).toBe(true);
    await board.close();
  });
});

describe("C: the secure context", () => {
  test("C1: on http://127.0.0.1 the shell is a secure context, and so is the sandboxed page", async () => {
    const ask = await newAsk(world, "c1");
    const board = await Board.open(world, ask);
    const frame = await board.pageFrame("rollout");
    const shell = await board.page.evaluate(() => ({
      secure: isSecureContext,
      subtle: typeof crypto.subtle,
      randomUUID: typeof crypto.randomUUID,
      clipboard: typeof navigator.clipboard,
    }));
    const page = await probe(frame, "env");
    expect(shell).toEqual({
      secure: true,
      subtle: "object",
      randomUUID: "function",
      clipboard: "object",
    });
    expect(page.secure).toBe(true);
    expect(page.subtle).toBe("object");
    expect(page.randomUUID).toBe("function");
    await board.close();
  });
});

// A page's own messages reach the shell and the shell answers: the delivery works end to end.
describe("A: the bridge works through a ticketed frame", () => {
  test("a page's answer crosses the sandbox and the shell tells the page its state", async () => {
    const ask = await newAsk(world, "bridge");
    const board = await Board.open(world, ask);
    const frame = await board.pageFrame("rollout");
    await post(frame, {
      askstage: 1,
      type: "answer",
      question: "rollout",
      value: "eu-first",
      summary: "EU first",
    });
    await until(() => board.draftOf("rollout"), "the draft of rollout");
    expect(board.draftOf("rollout")?.value).toBe("eu-first");
    expect((await shellSaid(frame)).filter((m) => m.type === "state").length).toBeGreaterThan(0);
    await board.close();
  });
});
