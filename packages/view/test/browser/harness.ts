// What every browser test shares: the world (the agent's session process with the real shell, the
// sink that stands in for the internet, Chromium) and the board a test drives. The shell has no hooks
// of its own for tests: a test reads its parts by their `data-shell` names, taps the board's WebSocket
// through Playwright, and reads what a page received from a recorder installed in every frame before
// any script of the frame runs.

import { realpathSync } from "node:fs";
import { join } from "node:path";
import { BOARD_PROTOCOL_VERSION } from "@askstage/contract";
import {
  type Browser,
  type BrowserContext,
  chromium,
  type Frame,
  type Locator,
  type Page,
  type WebSocketRoute,
} from "playwright";
import {
  PAGES_FOLDER,
  type Session,
  type SessionOptions,
  startSession,
  type TestAsk,
} from "./session.ts";
import { type Sink, startSink } from "./sink.ts";

export const HOSTILE = "evil.test";
export const CONTROL = "http://control.test";
const FIXTURES = join(import.meta.dir, "pages");

/**
 * The shapes of the board protocol and of a probe's answer are the contract's and the probe page's:
 * a test reads the fields it names and nothing checks the rest, so they are not typed again here.
 */
// biome-ignore lint/suspicious/noExplicitAny: a message of the protocol, read field by field
export type Loose = any;

/** One message of the board protocol, as the tap saw it. */
export type Message = Record<string, Loose>;

declare global {
  /** What the recorder keeps in every frame. */
  var __test: { received: { fromParent: boolean; data: Message }[]; violations: string[] };
  /** The probe page's probes, and what the delivery page's CDN script left behind. */
  var probes: Record<string, (...args: unknown[]) => unknown> | undefined;
  var __loaded: string[] | undefined;
  var got: string[] | undefined;
}

export type World = {
  readonly session: Session;
  readonly sink: Sink;
  readonly browser: Browser;
  readonly context: BrowserContext;
  /** Every line the browser logged to its console, in order. */
  readonly consoleLines: string[];
  /** Every request the browser made, as its URL. */
  readonly requested: string[];
  /** Every response the browser got for a document: its URL and status. */
  readonly answered: { readonly url: string; readonly status: number }[];
};

export const sleep = (ms: number): Promise<void> => new Promise((done) => setTimeout(done, ms));

/** Marks the board as reached over the network, as `network.ts` does for a host that is not loopback. */
export const reachedOverNetwork = (page: Page): Promise<void> =>
  page.evaluate(() => {
    document.querySelector('[data-shell="root"]')?.setAttribute("data-network", "lan");
    const notice = document.querySelector<HTMLElement>('[data-shell="network"]');
    if (notice) {
      notice.hidden = false;
      notice.textContent = "On the network · unencrypted";
    }
  });

/** Polls until `read` gives something other than false or undefined, or the time is up. */
export async function until<T>(
  read: () => T | Promise<T>,
  what: string,
  timeoutMs = 10_000,
  /** What the page was like when the time ran out: said in the error, so that a log tells the cause. */
  detail?: () => Promise<string>,
): Promise<NonNullable<T>> {
  const end = Date.now() + timeoutMs;
  for (;;) {
    const value = await read();
    if (value !== undefined && value !== false && value !== null) return value as NonNullable<T>;
    if (Date.now() > end) {
      const found =
        detail === undefined ? "" : ` (found: ${await detail().catch((e) => String(e))})`;
      throw new Error(`timed out waiting for ${what}${found}`);
    }
    await sleep(25);
  }
}

/**
 * Runs in every frame before its scripts: the messages the frame received (and whether its parent
 * sent them) and the policy violations it suffered.
 */
export function installRecorder(): void {
  const recorded: typeof globalThis.__test = { received: [], violations: [] };
  globalThis.__test = recorded;
  addEventListener(
    "message",
    (event) => recorded.received.push({ fromParent: event.source === parent, data: event.data }),
    true,
  );
  addEventListener("securitypolicyviolation", (event: SecurityPolicyViolationEvent) =>
    recorded.violations.push(`${event.violatedDirective} ${event.blockedURI}`),
  );
}

/**
 * A new browser context that records its frames. Its resolver rules, set at the launch, send every
 * host on ports 80 and 443 to the sink: whatever leaves a page lands there.
 */
export async function recordingContext(
  browser: Browser,
  motion: "reduce" | "no-preference" = "reduce",
): Promise<BrowserContext> {
  // Reduced motion by default: the activation screen, which takes the first click or key to lift,
  // is not shown, so a test's first click lands where it aims. The screens have tests of their own.
  const context = await browser.newContext({ ignoreHTTPSErrors: true, reducedMotion: motion });
  await context.addInitScript(installRecorder);
  return context;
}

/**
 * `mapped` names hosts that resolve to 127.0.0.1 on any other port, as a LAN name would on a real
 * network: the board is reached by them without a real interface (claims C2 and C3).
 */
export async function launchBrowser(sink: Sink, mapped: readonly string[] = []): Promise<Browser> {
  const rules = [
    `MAP *:80 127.0.0.1:${sink.httpPort}`,
    `MAP *:443 127.0.0.1:${sink.httpsPort}`,
    ...mapped.map((host) => `MAP ${host} 127.0.0.1`),
  ];
  return chromium.launch({
    channel: "chromium",
    headless: true,
    args: [`--host-resolver-rules=${rules.join(",")}`, "--ignore-certificate-errors"],
  });
}

/**
 * Whether the named face draws in this browser: the width of a fixed string in `"<name>", monospace`
 * differs from `monospace` alone, and in `"<name>", serif` from `serif` alone. A face that is not
 * installed falls back to the family after it, so it matches in at least one of the two.
 * `document.fonts.check` answers true for a face that does not exist and cannot be used.
 */
export const faceRenders = (page: Page, name: string): Promise<boolean> =>
  page.evaluate((face) => {
    const text = "Hamburgefonstiv 0123456789 Zapfino";
    const width = (family: string) => {
      const context = document.createElement("canvas").getContext("2d");
      if (context === null) throw new Error("no canvas to measure a face with");
      context.font = `32px ${family}`;
      return context.measureText(text).width;
    };
    const quoted = JSON.stringify(face);
    return (
      width(`${quoted}, monospace`) !== width("monospace") &&
      width(`${quoted}, serif`) !== width("serif")
    );
  }, name);

/**
 * The faces the sweeps name, one constant for each: the tallest and widest (a script face), four
 * symbol faces (Issue #117) and a narrow text face. All ship with macOS. A set that names one is
 * meaningful only where it renders.
 */
export const SWEEP_FACES = {
  tall: "Zapfino",
  ornaments: "Bodoni Ornaments",
  symbols: "Webdings",
  // Their letters are wider than their digits: the header wraps by its letters (Issue #117).
  symbols3: "Wingdings 3",
  symbols2: "Wingdings 2",
  // A text face with narrow digits and narrow letters: the header's type must not grow in it.
  narrow: "Arial Narrow",
} as const;

/**
 * The sweeps' faces that are on this machine, decided once with a browser of its own, with
 * `faceRenders`. A test file awaits it at its top level, before its tests register, and registers
 * the tests that name a face with `test.skipIf(!faces.has(face))`: where a face is missing (CI's
 * runner) a set that names it would run in the fallback face and prove nothing, so the run's totals
 * count it as skipped, never as passed.
 */
export async function sweepFacesRender(): Promise<ReadonlySet<string>> {
  const browser = await chromium.launch({ channel: "chromium", headless: true });
  try {
    const page = await browser.newPage();
    const found = new Set<string>();
    for (const face of Object.values(SWEEP_FACES)) {
      if (await faceRenders(page, face)) found.add(face);
    }
    return found;
  } finally {
    await browser.close();
  }
}

/** The session, the sink and the browser, with the two fixture pages in the project. */
export async function startWorld(
  options: SessionOptions & { readonly mapped?: readonly string[] } = {},
): Promise<World> {
  const session = await startSession(options);
  session.copyPage("delivery.html", join(FIXTURES, "delivery.html"));
  session.copyPage("probe.html", join(FIXTURES, "probe.html"));
  session.writePage("silent.html", "<!doctype html><title>silent</title><p>Never says ready.</p>");
  const sink = await startSink();
  const browser = await launchBrowser(sink, options.mapped);
  const context = await recordingContext(browser);
  const consoleLines: string[] = [];
  const requested: string[] = [];
  const answered: { url: string; status: number }[] = [];
  context.on("console", (message) => consoleLines.push(message.text()));
  context.on("request", (request) => requested.push(request.url()));
  context.on("response", (response) => {
    if (response.request().resourceType() === "document") {
      answered.push({ url: response.url(), status: response.status() });
    }
  });
  return { session, sink, browser, context, consoleLines, requested, answered };
}

/** Stops what started; a world that did not start (`undefined`) has nothing to stop. */
export async function stopWorld(world: World | undefined): Promise<void> {
  await world?.browser.close();
  await world?.sink.close();
  await world?.session.stop();
}

let askCount = 0;

/** The ask most claims use: two questions on a real page, one on the hostile page, one plain. */
export async function newAsk(world: World, label: string): Promise<TestAsk> {
  askCount += 1;
  return world.session.ask({
    askId: `${label}-${askCount}`,
    title: "Notification service · requirements review",
    questions: [
      { id: "guarantee", title: "Delivery guarantee", topic: "Delivery" },
      { id: "retries", title: "Retry policy", topic: "Delivery" },
      { id: "rollout", title: "Rollout order", topic: "Planning" },
      {
        id: "retention",
        title: "Retention of payloads",
        topic: "Data",
        plain: {
          text: "How long are payloads kept?",
          options: [
            { id: "d7", label: "7 days" },
            { id: "d30", label: "30 days", recommended: true },
          ],
          free: true,
        },
      },
    ],
    pages: [
      { file: `${PAGES_FOLDER}/delivery.html`, questions: ["guarantee", "retries"] },
      { file: `${PAGES_FOLDER}/probe.html`, questions: ["rollout"] },
    ],
  });
}

/** Calls one probe of the probe page in a frame or a page. */
export const probe = (target: Frame | Page, name: string, ...args: unknown[]): Promise<Loose> =>
  target.evaluate(
    ([probeName, probeArgs]) =>
      globalThis.probes?.[probeName as string]?.(...(probeArgs as unknown[])),
    [name, args],
  );

/** How long the shell's latch takes to see the browser's activation lapse (`LATCH_POLL_MS`), with a margin. */
const LATCH_SEEN_MS = 350;

/**
 * The user's act in a page: a real click in its frame, which raises the browser's activation and gives
 * the frame the focus. The shell takes one answer to each question for each act (page contract, 5.2), so it first waits
 * for the activation an earlier act or script of the test raised to lapse (about five seconds) and for
 * the shell's latch to see that. Any `evaluate` of the test raises the activation again: a test that
 * wants a second answer pays the five seconds.
 */
export async function userAct(frame: Frame): Promise<void> {
  await activationLapsed(frame.page());
  await frame.locator("body").click({ position: { x: 4, y: 4 } });
}

/**
 * Waits until the browser's activation of the board has lapsed and the shell's latch has seen it: a
 * click after this is a new act. Anything the test evaluates in the board or a frame raises the
 * activation again, so call it just before the click.
 */
export async function activationLapsed(page: Page): Promise<void> {
  await page.waitForFunction(() => navigator.userActivation.isActive === false, null, {
    timeout: 15_000,
  });
  await sleep(LATCH_SEEN_MS);
}

/** Posts a message to the shell from a page's frame, as a page does, with no act of the user before it. */
export const postBare = (frame: Frame, message: unknown): Promise<Loose> =>
  probe(frame, "post", message);

/**
 * Posts a message to the shell from a page's frame, as a page does. An answer is posted after the
 * user's act, as a page posts it from a control's handler (`userAct`, which waits for an earlier act
 * to lapse: the shell takes one answer to each question for each act, page contract, 5.2); the tests of the gate itself
 * and those of messages the shell refuses before it asks for the act use `postBare`.
 */
export async function post(frame: Frame, message: unknown): Promise<Loose> {
  if ((message as { type?: unknown } | null)?.type === "answer") await userAct(frame);
  return probe(frame, "post", message);
}

/** Everything a frame received, in order: the messages, whoever sent them. */
export const receivedBy = (frame: Frame): Promise<{ fromParent: boolean; data: Message }[]> =>
  frame.evaluate(() => globalThis.__test.received);

/** What the shell sent a frame: `state` and `closed`. */
export async function shellSaid(frame: Frame): Promise<Message[]> {
  return (await receivedBy(frame)).filter((item) => item.fromParent).map((item) => item.data);
}

export const violationsOf = (target: Frame | Page): Promise<string[]> =>
  target.evaluate(() => globalThis.__test.violations);

/** The probe page with no policy and no sandbox, served by the sink: the control of every "blocked" claim. */
export async function controlPage(world: World): Promise<Page> {
  const probeHtml = await Bun.file(join(FIXTURES, "probe.html")).text();
  world.sink.serve("probe", probeHtml);
  const page = await world.context.newPage();
  await page.goto(`${CONTROL}/doc/probe`);
  await page.waitForFunction(() => globalThis.probes);
  return page;
}

/** What the last board of a world left "Next question after an answer" at. */
const advanceOf = new WeakMap<World, boolean>();

const REQUEST_BASE = 100_000;
let requestCount = REQUEST_BASE;

/** The shell, open on one ask, with its socket tapped. */
export class Board {
  /** Every message the shell sent the session process. */
  readonly up: Message[] = [];
  /** Every message the session process sent the shell. */
  readonly down: Message[] = [];
  #server: WebSocketRoute | undefined;
  #client: WebSocketRoute | undefined;
  /** The types of reply held back from the shell, and what has been held. */
  readonly #held = new Set<string>();
  #queue: { type: string; text: string }[] = [];

  private constructor(
    readonly world: World,
    readonly page: Page,
    readonly ask: TestAsk,
  ) {}

  /**
   * `held` names the types of reply held back from the first message on (`release` gives them);
   * `before` runs on the new page before it goes to the board, such as installing a clock.
   */
  static async open(
    world: World,
    ask: TestAsk,
    options: {
      readonly held?: readonly string[];
      readonly before?: (page: Page) => Promise<void>;
      /**
       * "Next question after an answer" (Issue #230): off for every board of the tests, because the
       * move it makes 400 ms after an answer takes the page's frame and the focus away; a test about
       * the move opts in. The setting is kept per user, so the harness sets it when it differs from
       * what the last board of the world left.
       */
      readonly advance?: boolean;
    } = {},
  ): Promise<Board> {
    const page = await world.context.newPage();
    // A slower machine than this one (the CI runner): ASKSTAGE_CPU_THROTTLE=4 runs every page at a
    // quarter of the speed, to find what a test leaves to chance.
    const throttle = Number(process.env.ASKSTAGE_CPU_THROTTLE ?? "1");
    if (throttle > 1) {
      const client = await world.context.newCDPSession(page);
      await client.send("Emulation.setCPUThrottlingRate", { rate: throttle });
    }
    const board = new Board(world, page, ask);
    for (const type of options.held ?? []) board.#held.add(type);
    await options.before?.(page);
    await page.routeWebSocket(/\/ws\//, (client) => {
      const server = client.connectToServer();
      board.#server = server;
      board.#client = client;
      client.onMessage((message) => {
        board.up.push(JSON.parse(String(message)));
        server.send(message);
      });
      server.onMessage((message) => {
        const parsed: Message = JSON.parse(String(message));
        board.down.push(parsed);
        if (board.#held.has(parsed.type))
          board.#queue.push({ type: parsed.type, text: String(message) });
        else client.send(message);
      });
    });
    await page.goto(ask.board);
    await page.waitForSelector('[data-shell="question"]');
    const want = options.advance === true;
    if (want !== (advanceOf.get(world) ?? false)) {
      advanceOf.set(world, want);
      await board.request({ type: "preferences", set: { advance: want ? "on" : "off" } });
    }
    return board;
  }

  part(name: string): Locator {
    return this.page.locator(`[data-shell="${name}"]`);
  }

  /** The text of a part, or an empty string. */
  async text(name: string): Promise<string> {
    return (await this.part(name).first().textContent()) ?? "";
  }

  /** Whether a part is shown. */
  async shown(name: string): Promise<boolean> {
    return this.part(name).first().isVisible();
  }

  /** The user picks a question in the list. */
  async select(questionId: string): Promise<void> {
    await this.page.click(`[data-shell="question"][data-question="${questionId}"]`);
  }

  /** The frames of pages, newest last. */
  frames(): Frame[] {
    return this.page.frames().filter((frame) => frame.url().includes("/p/"));
  }

  /**
   * Picks a question and returns the frame of its page once the shell has answered the page's
   * `ready` with its first `state`.
   */
  async pageFrame(questionId: string): Promise<Frame> {
    await this.select(questionId);
    return this.readyFrame(questionId);
  }

  /** The frame of the page that covers a question, once the shell has said its first `state` to it. */
  async readyFrame(questionId: string): Promise<Frame> {
    return until(
      async () => {
        for (const frame of this.frames()) {
          const told = await shellSaid(frame).catch(() => []);
          const covers = (message: Message) =>
            message.type === "state" && message.questions.some((q: Message) => q.id === questionId);
          if (told.some(covers)) return frame;
        }
        return undefined;
      },
      `the page of ${questionId} to be ready`,
      15_000,
    );
  }

  /**
   * How many messages of the page the shell has refused, and for which reasons: read from the data
   * the notice carries, which it keeps even while the notice is hidden.
   */
  async refused(): Promise<{ count: number; reasons: string[] }> {
    const notice = this.part("refused").first();
    const count = Number((await notice.getAttribute("data-count")) ?? 0);
    const reasons = (await notice.getAttribute("data-reasons")) ?? "";
    return { count, reasons: reasons === "" ? [] : reasons.split(",") };
  }

  /** Waits until the shell has refused `count` messages of the page in all and returns the reasons. */
  async refusedCount(count: number): Promise<string[]> {
    return until(async () => {
      const { count: now, reasons } = await this.refused();
      return now >= count ? reasons : undefined;
    }, `${count} refused messages`);
  }

  /** How many messages from another window the shell has refused (it tells the user nothing of them). */
  async foreign(): Promise<number> {
    return Number((await this.part("refused").first().getAttribute("data-foreign")) ?? 0);
  }

  /** Waits until the shell has refused `count` messages from another window in all. */
  async foreignCount(count: number): Promise<number> {
    return until(async () => {
      const now = await this.foreign();
      return now >= count ? now : undefined;
    }, `${count} messages from another window refused`);
  }

  /** Holds back from the shell the replies of one type (such as `issued`) until `release`. */
  hold(type: string): void {
    this.#held.add(type);
  }

  /**
   * Gives the shell what was held back, in order, and holds nothing any more; with a `type`, only
   * the replies of that type are given and held no longer, the rest stays held.
   */
  release(type?: string): void {
    if (type === undefined) this.#held.clear();
    else this.#held.delete(type);
    const given = this.#queue.filter((item) => type === undefined || item.type === type);
    this.#queue = this.#queue.filter((item) => !given.includes(item));
    for (const item of given) this.#client?.send(item.text);
  }

  /** Drops the shell's connection, as a network that goes: the shell opens it again after a while. */
  async drop(): Promise<void> {
    await this.#client?.close();
  }

  /** The id of the last request of one type the shell sent. */
  lastRequestId(type: string): number {
    const request = this.up.findLast((message) => message.type === type);
    if (request === undefined) throw new Error(`the shell sent no ${type}`);
    return request.id;
  }

  /** Says a message to the shell as the session process would, on the shell's own socket. */
  tell(message: Message): void {
    this.#client?.send(JSON.stringify(message));
  }

  /** The board document the session process sent last: the questions and the pages. */
  lastDocument(): Message {
    const board = this.down.findLast((message) => message.type === "board");
    if (board === undefined) throw new Error("the session process sent no board");
    return board.document;
  }

  /** The state the session process sent last. */
  lastState(): Message {
    const state = this.down.findLast((message) => message.type === "state");
    if (state === undefined) throw new Error("the session process sent no state");
    return state;
  }

  /** The draft the session holds for a question, or none. */
  draftOf(questionId: string): Message | undefined {
    return this.lastState().questions.find((question: Message) => question.id === questionId)
      ?.draft;
  }

  /**
   * Puts a draft in the session as the shell does when a page's answer is taken (the request `draft`
   * on the shell's own socket), for a test that needs many drafts and not the bridge: the bridge takes
   * one answer to each question for each act of the user (page contract, 5.2), and the tests of that gate post by a real
   * click. Resolves with the session's reply.
   */
  async draft(questionId: string, value: unknown, summary = "an answer"): Promise<Message> {
    const document = this.lastDocument();
    const question = document.questions.find((item: Message) => item.id === questionId);
    const page = document.pages.find((item: Message) => item.questions.includes(questionId));
    if (question === undefined || page === undefined) throw new Error(`no page for ${questionId}`);
    return this.request({
      type: "draft",
      questionId,
      wording: question.wording,
      page: { file: page.file, rev: page.rev },
      value,
      ...(value === null ? {} : { summary }),
    });
  }

  /** How many requests of one type the shell has sent. */
  sent(type: string): number {
    return this.up.filter((message) => message.type === type).length;
  }

  /** Sends a request over the shell's own socket, as the shell would, and returns its reply. */
  async request(message: Message): Promise<Message> {
    if (this.#server === undefined) throw new Error("the board has no socket");
    requestCount += 1;
    const id = requestCount;
    this.#server.send(JSON.stringify({ version: BOARD_PROTOCOL_VERSION, id, ...message }));
    return until(() => this.down.find((reply) => reply.id === id), `the reply to request ${id}`);
  }

  /** A ticket for a page of the ask, as the shell asks for one: the path of its single use. */
  async ticket(file: string): Promise<{ path: string; rev: number }> {
    const reply = await this.request({ type: "ticket", file });
    if (reply.type !== "issued") throw new Error(`no ticket: ${JSON.stringify(reply)}`);
    return { path: reply.path, rev: reply.rev };
  }

  /** The address of a path on the board's own origin. */
  url(path: string): string {
    return new URL(path, this.ask.board).href;
  }

  /** The violations the shell's own document suffered. */
  violations(): Promise<string[]> {
    return violationsOf(this.page);
  }

  /**
   * True while a Send would send nothing: nothing to send, closed, or, with the review open, the
   * second after its opening or a row not yet in view (the header's button is off only for the first two).
   */
  sendHeld(): Promise<boolean> {
    return this.page.evaluate(() => {
      const review = document.querySelector('[data-shell="list-send"]') as HTMLButtonElement | null;
      const button =
        review ?? (document.querySelector('[data-shell="send-all"]') as HTMLButtonElement);
      return button.disabled || button.getAttribute("aria-disabled") === "true";
    });
  }

  /** The user's click on a part, now: also while a button is held, which Playwright's own click waits out. */
  async clickNow(name: string): Promise<void> {
    const box = await this.part(name).boundingBox();
    if (box === null) throw new Error(`no ${name} to click`);
    await this.page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
  }

  /**
   * The user's click on the header's "Review and send": the review opens over the board. An answer
   * a page changed a moment ago is left out of it and named; unless the test is about that
   * (`leftOut`), the review is opened again, a moment later, until nothing is.
   */
  async openReview(options: { leftOut?: boolean } = {}): Promise<void> {
    const dialog = '[data-shell="list-dialog"][open]';
    const leftOut = () =>
      this.page.evaluate(() => {
        const held = document.querySelector('[data-shell="list-held"]') as HTMLElement | null;
        return held !== null && !held.hidden;
      });
    for (let tries = 0; tries < 8; tries += 1) {
      if ((await this.page.locator(dialog).count()) === 0) {
        await this.part("send-all").click();
        await until(
          async () => (await this.page.locator(dialog).count()) > 0,
          "the review to be opened by the click on the header's button",
          5_000,
          () => this.reviewState(),
        );
      }
      await this.part("list-dialog").waitFor({ state: "visible" });
      if (options.leftOut === true || !(await leftOut())) return;
      await this.part("list-cancel").click();
      await this.page.locator(dialog).waitFor({ state: "detached" });
      // Closing it starts the holds again (an overlay closed): wait them out.
      await sleep(1_100);
    }
    throw new Error(`the review kept leaving answers out: ${await this.reviewState()}`);
  }

  /** The user's click on Cancel in the review: it closes and sends nothing. */
  async closeReview(): Promise<void> {
    await this.part("list-cancel").click();
    await this.page.locator('[data-shell="list-dialog"]').waitFor({ state: "detached" });
  }

  /** The user reads the review: scrolls its rows' box through, so that every row has been in view. */
  async scrollReview(): Promise<void> {
    await this.openReview();
    await this.page.locator('[data-shell="list-dialog"] .as-answers').evaluate(async (rows) => {
      const wait = () => new Promise<void>((done) => setTimeout(done, 70));
      rows.scrollTop = 0;
      await wait();
      const step = Math.max(6, rows.clientHeight - 8);
      for (let at = 0; at < rows.scrollHeight; at += step) {
        rows.scrollTop = at;
        await wait();
      }
      rows.scrollTop = rows.scrollHeight;
      await wait();
      rows.scrollTop = 0;
    });
  }

  /**
   * What the review is like now, in a line: the holds, which rows are there and what covers the
   * board. The waits say it when they time out.
   */
  async reviewState(): Promise<string> {
    return this.page.evaluate(() => {
      const q = (name: string) =>
        document.querySelector(`[data-shell="${name}"]`) as HTMLElement | null;
      const r = (node: Element | null) => {
        if (node === null) return null;
        const b = node.getBoundingClientRect();
        return [b.left, b.top, b.right, b.bottom].map((n) => Math.round(n * 10) / 10);
      };
      const box = document.querySelector(
        '[data-shell="list-dialog"] .as-answers',
      ) as HTMLElement | null;
      return JSON.stringify({
        window: [innerWidth, innerHeight],
        visibility: document.visibilityState,
        open: document.querySelector('[data-shell="list-dialog"][open]') !== null,
        header: q("send-all")?.querySelector(".as-btn-label")?.textContent,
        send: q("list-send")?.getAttribute("aria-disabled"),
        covered: {
          starting: document.body.hasAttribute("data-starting"),
          menus: document.querySelectorAll('[role="menu"]:not([hidden])').length,
          dialogs: document.querySelectorAll("dialog[open]").length,
        },
        note: q("send-note")?.hidden ? "" : q("send-note")?.textContent,
        reviewNote: q("list-note")?.hidden ? "" : q("list-note")?.textContent,
        rects: { dialog: r(q("list-dialog")), box: r(box) },
        scroll: box === null ? null : [box.scrollTop, box.clientHeight, box.scrollHeight],
        rows: [...(box?.querySelectorAll("li") ?? [])].map((row) => [
          (row as HTMLElement).dataset.question,
          (row as HTMLElement).dataset.draft,
          r(row),
        ]),
      });
    });
  }

  /** Opens the review, reads it, and waits until its Send would send: the second over, every row shown. */
  async waitSendFree(): Promise<void> {
    await this.scrollReview();
    // A row that a layout in progress hid from the first sweep is shown by the next.
    let sweeps = 0;
    await until(
      async () => {
        if (!(await this.sendHeld())) return true;
        if (++sweeps % 10 === 0) await this.scrollReview();
        return false;
      },
      "Send to be free",
      10_000,
      () => this.reviewState(),
    );
  }

  /** The user's click on "Send" in the review, once it would send; the review closes. */
  async clickSend(): Promise<void> {
    await this.waitSendFree();
    await this.part("list-send").click();
    await this.page.locator('[data-shell="list-dialog"]').waitFor({ state: "detached" });
  }

  /**
   * The user's click on the Send of a list that is already open (the question before closing, a
   * review the test opened): once its second is over and every row has been in view.
   */
  async clickListSend(): Promise<void> {
    await this.part("list-dialog").waitFor({ state: "visible" });
    let sweeps = 0;
    await until(
      async () => {
        if (!(await this.sendHeld())) return true;
        if (++sweeps % 10 === 0) await this.scrollReview();
        return false;
      },
      "the list's Send to be free",
      10_000,
      () => this.reviewState(),
    );
    await this.part("list-send").click();
  }

  /** The user's click on Postpone or Decline… in the page's head line, once it is free of its hold. */
  async command(name: "postpone" | "decline"): Promise<void> {
    await until(
      async () =>
        (await this.part(name).getAttribute("aria-disabled")) !== "true" &&
        (await this.part(name).isEnabled()),
      `${name} to be free`,
      10_000,
      () => this.reviewState(),
    );
    await this.part(name).click();
  }

  /** The review's row for a question. */
  row(questionId: string): Locator {
    return this.page.locator(
      `[data-shell="list-dialog"] [data-shell="row"][data-question="${questionId}"]`,
    );
  }

  async close(): Promise<void> {
    await this.page.close();
  }
}

/** The project's real path, for a test that names a file by it. */
export const projectOf = (world: World): string => realpathSync(world.session.project);
