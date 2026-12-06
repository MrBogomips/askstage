// What every group of claims shares: the world (servers, browser, project folder) and the claim recorder.

import { cpSync, mkdirSync, mkdtempSync, realpathSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { type Browser, type BrowserContext, type Frame, type Page, chromium } from "playwright";
import { PAGES_FOLDER } from "../src/policy.ts";
import { type SpikeServer, startServer } from "../src/server.ts";
import { Session } from "../src/session.ts";
import { type Sink, startSink } from "../src/sink.ts";
import * as tools from "../src/tools.ts";

export type Verdict = "holds" | "leak" | "recorded";

export interface ClaimResult {
  readonly id: string;
  readonly title: string;
  readonly verdict: Verdict | "FAILED";
  readonly notes: readonly string[];
}

export interface World {
  readonly root: string;
  readonly clock: { offset: number };
  readonly session: Session;
  readonly server: SpikeServer;
  readonly sink: Sink;
  readonly browser: Browser;
  readonly context: BrowserContext;
  readonly origin: string;
  readonly lanOrigin: string;
  readonly results: ClaimResult[];
  readonly consoleLines: string[];
}

export const LAN_HOST = "askstage.lan";
export const HOSTILE = "evil.test";
export const CONTROL = "http://control.test";
const SPIKE = join(import.meta.dir, "..");

export async function startWorld(): Promise<World> {
  const root = realpathSync(mkdtempSync(join(tmpdir(), "askstage-spike-project-")));
  mkdirSync(join(root, PAGES_FOLDER), { recursive: true });
  cpSync(join(SPIKE, "pages"), join(root, PAGES_FOLDER), { recursive: true });
  const clock = { offset: 0 };
  const session = new Session(root, () => Date.now() + clock.offset);
  const sink = await startSink();
  const server = startServer(session, join(SPIKE, "shell"), { lanHost: LAN_HOST, webrtcBlock: true });
  const rules = [`MAP ${LAN_HOST} 127.0.0.1`, "MAP rebind.test 127.0.0.1", `MAP *:80 127.0.0.1:${sink.httpPort}`, `MAP *:443 127.0.0.1:${sink.httpsPort}`];
  const browser = await chromium.launch({ channel: "chromium", headless: true, args: [`--host-resolver-rules=${rules.join(",")}`, "--ignore-certificate-errors"] });
  const context = await browser.newContext({ ignoreHTTPSErrors: true });
  const consoleLines: string[] = [];
  context.on("console", (message) => consoleLines.push(message.text()));
  return { root, clock, session, server, sink, browser, context, origin: `http://127.0.0.1:${server.port}`, lanOrigin: `http://${LAN_HOST}:${server.port}`, results: [], consoleLines };
}

export async function stopWorld(world: World): Promise<void> {
  await world.browser.close();
  world.server.stop();
  await world.sink.close();
  rmSync(world.root, { recursive: true, force: true });
}

export function check(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message);
}

/** Runs one claim. `expected` is what the claim list predicts; a different outcome, or a thrown check, fails it. */
export async function claim(world: World, id: string, title: string, expected: Verdict, run: (note: (line: string) => void) => Promise<void>): Promise<void> {
  const notes: string[] = [];
  let verdict: ClaimResult["verdict"] = expected;
  try {
    await run((line) => notes.push(line));
  } catch (error) {
    verdict = "FAILED";
    notes.push(`FAILED: ${error instanceof Error ? error.message : String(error)}`);
  }
  world.results.push({ id, title, verdict, notes });
  process.stdout.write(`${verdict === "FAILED" ? "✗" : "✓"} ${id} ${verdict.padEnd(8)} ${title}\n`);
  if (verdict === "FAILED") for (const line of notes) process.stdout.write(`    ${line}\n`);
}

export interface TestAsk {
  readonly askId: string;
  readonly link: string;
  readonly token: string;
  readonly cursor: string;
}

let askCount = 0;

/** The ask every group uses: two questions on a real page, one on the hostile page, one plain. */
export function newAsk(world: World, label: string): TestAsk {
  const askId = `${label}-${++askCount}`;
  const result = tools.ask(world.session, {
    askId,
    title: "Notification service · requirements review",
    questions: [
      { id: "guarantee", title: "Delivery guarantee", topic: "Delivery" },
      { id: "retries", title: "Retry policy", topic: "Delivery" },
      { id: "rollout", title: "Rollout order", topic: "Planning" },
      { id: "retention", title: "Retention of payloads", topic: "Data", plain: { text: "How long are payloads kept?", options: [{ id: "d7", label: "7 days" }, { id: "d30", label: "30 days", recommended: true }], free: true } },
    ],
    pages: [
      { file: `${PAGES_FOLDER}/delivery.html`, questions: ["guarantee", "retries"] },
      { file: `${PAGES_FOLDER}/probe.html`, questions: ["rollout"] },
    ],
  }) as { outcome: string; link: string; cursor: string; problems?: string[] };
  check(result.outcome === "ok", `ask failed: ${JSON.stringify(result)}`);
  return { askId, link: result.link, token: new URL(result.link, "http://x").searchParams.get("t") as string, cursor: result.cursor };
}

export async function openBoard(world: World, ask: TestAsk, origin = world.origin): Promise<Page> {
  const page = await world.context.newPage();
  await page.goto(`${origin}${ask.link}`);
  await page.waitForFunction(() => (window as any).askstageShell?.board);
  return page;
}

/** Selects a question in the rail and returns its page's frame once the page has said `ready`. */
export async function pageFrame(page: Page, questionId: string): Promise<Frame> {
  await page.click(`#rail [data-question="${questionId}"]`);
  await page.waitForFunction((id) => {
    const slot = (window as any).askstageShell.slot;
    return slot?.ready && slot.questions.includes(id);
  }, questionId);
  const frame = page.frames().find((candidate) => candidate.url().includes("/p/"));
  check(frame, "no page frame");
  return frame;
}

export const probe = (target: Frame | Page, name: string, ...args: unknown[]): Promise<any> =>
  target.evaluate(([probeName, probeArgs]) => (window as any).probes[probeName as string](...(probeArgs as unknown[])), [name, args]);

/** The probe page with no policy and no sandbox, served by the sink: the control for every "blocked" claim. */
export async function controlPage(world: World): Promise<Page> {
  const page = await world.context.newPage();
  await page.goto(`${CONTROL}/doc/probe`);
  await page.waitForFunction(() => (window as any).probes);
  return page;
}

export const shellState = (page: Page): Promise<{ refused: string[]; violations: string[]; live: boolean }> =>
  page.evaluate(() => {
    const shell = (window as any).askstageShell;
    return { refused: shell.refused, violations: shell.violations, live: Boolean(shell.live) };
  });

/** True while "Send" would send nothing: nothing to send, the ask closed, or the hold after a page's change. */
export const sendHeld = (page: Page): Promise<boolean> =>
  page.evaluate(() => {
    const button = document.getElementById("send") as HTMLButtonElement;
    return button.disabled || button.getAttribute("aria-disabled") === "true";
  });

/** The user's click on "Send", once the button would send. */
export async function clickSend(page: Page): Promise<void> {
  await page.waitForFunction(() => {
    const button = document.getElementById("send") as HTMLButtonElement;
    return !button.disabled && button.getAttribute("aria-disabled") !== "true";
  });
  await page.click("#send");
}

export const settle = (ms = 400): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

export async function tokenFetch(world: World, ask: TestAsk, operation: string, body?: unknown, headers: Record<string, string> = {}): Promise<Response> {
  return fetch(`${world.origin}/api/${ask.askId}/${operation}`, {
    method: body === undefined ? "GET" : "POST",
    headers: { "x-askstage-token": ask.token, ...(body === undefined ? {} : { "content-type": "application/json", origin: world.origin }), ...headers },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}
