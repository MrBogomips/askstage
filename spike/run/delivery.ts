// Group A: how a page with inline script reaches an opaque-origin frame, and what authorises the request.

import { createHash } from "node:crypto";
import { COMMON_HEADERS, PAGES_FOLDER, pagePolicy } from "../src/policy.ts";
import * as tools from "../src/tools.ts";
import { CONTROL, type World, check, claim, newAsk, openBoard, pageFrame, probe, settle, shellState, tokenFetch } from "./harness.ts";

const sha256 = (text: string): string => createHash("sha256").update(text).digest("base64");
const LISTEN = `window.got=[];addEventListener("message",function(e){got.push(e.data)});`;
const CHILD = `<script>parent.postMessage("ran","*")</scr` + `ipt>`;

/** Loads a lab document and returns what its child frame managed to say. */
async function childSaid(world: World, name: string, body: string, policy: string): Promise<string[]> {
  world.server.lab.set(name, { body: `<!doctype html><title>${name}</title>${body}`, policy });
  const page = await world.context.newPage();
  await page.goto(`${world.origin}/lab/${name}`);
  await settle(700);
  const got = await page.evaluate(() => (window as any).got as string[]);
  await page.close();
  return got;
}

export async function deliveryClaims(world: World): Promise<void> {
  const ask = newAsk(world, "delivery");

  await claim(world, "A1", "A srcdoc frame inherits the shell's policy: inline script does not run", "holds", async (note) => {
    const body = `<script>${LISTEN}</script><iframe sandbox="allow-scripts" srcdoc='${CHILD}'></iframe>`;
    const before = world.consoleLines.length;
    const strict = await childSaid(world, "srcdoc-strict", body, `default-src 'none'; script-src 'sha256-${sha256(LISTEN)}'`);
    const refusal = world.consoleLines.slice(before).find((line) => /inline script/i.test(line));
    const control = await childSaid(world, "srcdoc-control", body, "default-src 'none'; script-src 'unsafe-inline'");
    check(control.includes("ran"), "control: the srcdoc script should run under a policy that allows inline script");
    check(strict.length === 0, "the srcdoc script ran under the hash-only policy");
    check(refusal, "no policy refusal was logged for the srcdoc script");
    note(`Hash-only parent policy: the child said nothing; console: "${refusal.slice(0, 110)}…"`);
    note("Control (parent allows inline script): the child said \"ran\".");
  });

  await claim(world, "A2", "A blob: frame made by the shell inherits the shell's policy too", "holds", async (note) => {
    const make = `${LISTEN}var f=document.createElement("iframe");f.setAttribute("sandbox","allow-scripts");f.src=URL.createObjectURL(new Blob([${JSON.stringify(CHILD).replace("</scr", "<\\/scr")}],{type:"text/html"}));document.documentElement.appendChild(f);`;
    const body = `<script>${make}</script>`;
    const strict = await childSaid(world, "blob-strict", body, `default-src 'none'; script-src 'sha256-${sha256(make)}'; frame-src blob:`);
    const control = await childSaid(world, "blob-control", body, "default-src 'none'; script-src 'unsafe-inline'; frame-src blob:");
    check(control.includes("ran"), "control: the blob script should run under a policy that allows inline script");
    check(strict.length === 0, "the blob script ran under the hash-only policy");
    note("Hash-only parent policy: the child said nothing. Control: the child said \"ran\".");
  });

  const board = await openBoard(world, ask);
  const frame = await pageFrame(board, "rollout");
  const env = await probe(frame, "env");

  await claim(world, "A3", "A sandboxed frame with src=/p/<ticket> runs inline script in an opaque origin", "holds", async (note) => {
    const sandbox = await board.evaluate(() => document.querySelector("iframe")?.getAttribute("sandbox"));
    check(sandbox === "allow-scripts", `sandbox attribute is ${sandbox}`);
    check(env.origin === "null", `origin is ${env.origin}`);
    check(env.cookie === "threw SecurityError" && env.storage === "threw SecurityError", `cookie: ${env.cookie}; storage: ${env.storage}`);
    check(env.parentDocument === "threw SecurityError", `parent.document: ${env.parentDocument}`);
    check(env.camera === false && env.microphone === false && env.geolocation === false && env.fullscreen === false, `a powerful feature is delegated to the frame: ${JSON.stringify([env.camera, env.microphone, env.geolocation, env.fullscreen])}`);
    note(`The page's inline script ran and said ready. self.origin = "${env.origin}"; document.cookie, localStorage and parent.document each ${env.cookie}.`);
    note(`indexedDB.open: ${env.indexedDB}. Camera, microphone, geolocation and fullscreen are not delegated to the frame.`);
  });

  await claim(world, "A4", "The ticket authorises the request: minted with the token, opens one revision once", "holds", async (note) => {
    const ask = newAsk(world, "tickets");
    const file = `${PAGES_FOLDER}/probe.html`;
    const noToken = await tokenFetch(world, ask, "ticket", { file }, { "x-askstage-token": "wrong" });
    const badOrigin = await tokenFetch(world, ask, "ticket", { file }, { origin: "http://evil.test" });
    const noOrigin = await fetch(`${world.origin}/api/${ask.askId}/ticket`, { method: "POST", headers: { "x-askstage-token": ask.token, "content-type": "application/json" }, body: JSON.stringify({ file }) });
    check(noToken.status === 401 && badOrigin.status === 403 && noOrigin.status === 403, `statuses ${noToken.status}, ${badOrigin.status}, ${noOrigin.status}`);
    note("Minting: wrong token → 401; right token with a foreign Origin → 403; right token with no Origin → 403.");

    const mint = async (): Promise<string> => ((await (await tokenFetch(world, ask, "ticket", { file })).json()) as { url: string }).url;
    const first = await fetch(world.origin + (await mint()));
    check(first.status === 200 && first.headers.get("content-security-policy") === pagePolicy(), "first GET of a ticket");
    for (const [name, value] of Object.entries(COMMON_HEADERS)) check(first.headers.get(name) === value, `header ${name}`);
    const url = await mint();
    await fetch(world.origin + url);
    const second = await fetch(world.origin + url);
    const unknown = await fetch(`${world.origin}/p/${"A".repeat(22)}`);
    check(second.status === 404 && unknown.status === 404 && (await second.text()) === (await unknown.text()), "a used ticket and an unknown one must look the same");
    note("A ticket opens its page once (200, with the page policy, no-store, nosniff, no-referrer); the second GET and an unknown ticket both get the same 404.");

    const stale = await mint();
    world.clock.offset += 61_000;
    const expired = await fetch(world.origin + stale);
    world.clock.offset -= 61_000;
    const outdated = await mint();
    const updated = tools.update(world.session, { askId: ask.askId, actions: [{ action: "page", file, questions: ["rollout"] }] }) as { outcome: string };
    check(updated.outcome === "ok", `update: ${JSON.stringify(updated)}`);
    const replaced = await fetch(world.origin + outdated);
    check(expired.status === 404 && replaced.status === 404, `expired ${expired.status}, outdated ${replaced.status}`);
    note("A ticket unused for 60 s is refused; a ticket minted for a revision that an update replaced is refused.");
  });

  await claim(world, "A5", "A ticket URL opened as a top-level document is still sandboxed", "holds", async (note) => {
    await board.evaluate(() => localStorage.setItem("shell-secret", "1"));
    const ticket = (await (await tokenFetch(world, ask, "ticket", { file: `${PAGES_FOLDER}/probe.html` })).json()) as { url: string };
    const top = await world.context.newPage();
    await top.goto(world.origin + ticket.url);
    const direct = await probe(top, "env");
    await top.close();
    check(direct.origin === "null" && direct.storage === "threw SecurityError", `origin ${direct.origin}, storage ${direct.storage}`);
    note(`Opened directly in a tab: self.origin = "${direct.origin}", localStorage ${direct.storage}: the shell origin's storage is out of reach.`);
  });

  await claim(world, "A6", "The page cannot learn the token", "holds", async (note) => {
    const visible = JSON.stringify(env);
    check(!visible.includes(ask.token), "the token is visible to the page");
    check(env.referrer === "", `document.referrer is ${env.referrer}`);
    check(env.parentLocation === "threw SecurityError", `parent.location.href: ${env.parentLocation}`);
    check(env.href === env.baseURI && /\/p\/[A-Za-z0-9_-]{22}$/.test(env.href), `href ${env.href}`);
    note(`document.referrer = ""; location.href and document.baseURI are the used ticket URL; parent.location.href ${env.parentLocation}; ancestorOrigins[0] = ${env.ancestor} (no token).`);
  });

  await claim(world, "A7", "The page cannot call the shell's API", "holds", async (note) => {
    const result = await probe(frame, "fetch", `${world.origin}/api/${ask.askId}/board`);
    const violations: string[] = await frame.evaluate(() => (window as any).violations);
    const bare = await fetch(`${world.origin}/api/${ask.askId}/board`);
    check(result.startsWith("rejected") && violations.some((line) => line.startsWith("connect-src")), `fetch ${result}; violations ${violations}`);
    check(bare.status === 401, `tokenless API call: ${bare.status}`);
    check((await shellState(board)).refused.length === 0, "the shell refused a message it should not have seen");
    note(`fetch("/api/…/board") from the page: ${result}, violation "${violations.find((line) => line.startsWith("connect-src"))}". The same call without the token from outside the browser: 401.`);
  });

  await claim(world, "A8", "Another site cannot put the board or a page in a frame", "holds", async (note) => {
    const ticket = (await (await tokenFetch(world, ask, "ticket", { file: `${PAGES_FOLDER}/probe.html` })).json()) as { url: string };
    world.sink.serve("framer", `<!doctype html><title>framer</title><iframe src="${world.origin}${ask.link}"></iframe><iframe src="${world.origin}${ticket.url}"></iframe>`);
    const site = await world.context.newPage();
    await site.goto(`${CONTROL}/doc/framer`);
    await settle(700);
    const shown = site.frames().filter((frame) => frame !== site.mainFrame()).map((frame) => frame.url());
    await site.close();
    const asked = world.server.requests.filter((request) => request.path === ticket.url || request.path === `/b/${ask.askId}`).length;
    check(shown.length === 2 && shown.every((url) => url.startsWith("chrome-error")), `frames show ${shown}`);
    check(asked >= 3, `the server was asked ${asked} time(s)`);
    note("A document on another site framed the board's link (token included) and a fresh ticket address. The server answered both, and the browser showed neither: the board's policy says `frame-ancestors 'none'`, the page's says `frame-ancestors 'self'`. The control is the board itself, which frames the same page in every other claim. The board cannot be overlaid by another site to steal a click.");
  });

  await board.close();
}
