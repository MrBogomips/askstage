// The answers' controls at every window size (threat model, T-4; EXPERIENCE.md, section 1, "A narrow
// or short window"; docs/shell-seams.md, Layout rule): from 360x420 up, in each token set the look
// allows, with the worst a page, the agent, the connection and the token files can put above the
// controls, Decline, Postpone and Send are wholly in the window, are what a click at their centre
// reaches, and sit where they sat before any of that came: nothing a page says moves them.
//
// Two boards per token set, both resized together: one holds a single answer and no notice (the
// baseline), the other the worst content. At each size the controls of the second are compared with
// the first. The sweep runs on this machine and with the root marked as reached over the network,
// whose notice takes a row of the header.

import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import {
  Board,
  post,
  reachedOverNetwork,
  sleep,
  startWorld,
  stopWorld,
  until,
  type World,
} from "./harness.ts";
import { installWorstProgress } from "./header-probe.ts";

type TokenSet = { readonly name: string; readonly tokens: Record<string, string> };

/** The largest size a token file may give each space token (DESIGN.md, section 3). */
const WIDEST_SPACE = Object.fromEntries(
  ["6px", "12px", "18px", "24px", "30px", "36px"].map((size, index) => [
    `space-${index + 1}`,
    size,
  ]),
);
const NO_SPACE = Object.fromEntries([1, 2, 3, 4, 5, 6].map((step) => [`space-${step}`, "0px"]));
/** Keys no look knows: each is a problem the board's "Token files" line counts. */
const PROBLEMS = Object.fromEntries(
  Array.from({ length: 40 }, (_, index) => [`not-a-token-${index}`, "x"]),
);

const TOKEN_SETS: readonly TokenSet[] = [
  { name: "default tokens", tokens: {} },
  { name: "zero spacing", tokens: NO_SPACE },
  { name: "widest spacing with Verdana", tokens: { ...WIDEST_SPACE, "font-sans": "Verdana" } },
  // A font far wider and taller than any text face; where it is missing the face falls back.
  { name: "widest spacing with Zapfino", tokens: { ...WIDEST_SPACE, "font-sans": '"Zapfino"' } },
];

const NARROW_WIDTHS = [320, 359, 360, 400, 440, 479, 480, 520, 560, 600, 640, 680, 699];
// 1000 is the wide short window (1000x519) and 1439 and 1440 are the two sides of the header's one row.
const WIDE_WIDTHS = [700, 701, 760, 900, 1000, 1280, 1439, 1440];
const HEIGHTS = [...Array.from({ length: 18 }, (_, step) => 420 + step * 20), 800];
const WIDE_HEIGHTS = [420, 500, 519, 520, 530, 540, 560, 600, 800];
const SIZES = [
  ...NARROW_WIDTHS.flatMap((width) => HEIGHTS.map((height) => ({ width, height }))),
  ...WIDE_WIDTHS.flatMap((width) => WIDE_HEIGHTS.map((height) => ({ width, height }))),
];
/** The documents' claim: these sizes and larger (EXPERIENCE.md, "A narrow or short window"). */
const CLAIMED = { width: 360, height: 420 };

const CONTROLS = ["decline", "postpone", "send", "decline-reason", "close", "help", "send-all"];
/** The controls to measure at a size: View is not shown under 480 px wide. */
const controlsAt = (size: { width: number }) => [
  ...CONTROLS,
  ...(size.width >= 480 ? ["view"] : []),
];
const MOVERS = ["decline", "postpone", "send", "decline-reason"];

// More than 16 questions, so that the header's meter is the dense one.
const ids = Array.from({ length: 18 }, (_, index) => `q${index}`);
const answerOf = (question: string, value: unknown, summary = "an answer") => ({
  askstage: 1,
  type: "answer",
  question,
  value,
  summary,
});

type Box = readonly [number, number, number, number];
/** What one run in the page reports for one state of the board. */
type State = {
  readonly boxes: Record<string, Box | null>;
  /** The controls not wholly in the window, or not what a click at their centre reaches. */
  readonly unreachable: readonly string[];
  readonly mainOverflow: number;
  readonly workOverflow: number;
  readonly page: number;
  readonly cutNotices: readonly string[];
};
type SizeReport = Record<string, State>;

/**
 * Runs in the page at its present size: the controls in each state asked for. A state is the
 * network (this machine or over it), the token-files list (closed or open) and, for the worst
 * board, the connection lost. The page leaves each as it found it.
 */
function measureStates(wanted: {
  readonly lost: boolean;
  readonly open: readonly boolean[];
  readonly controls: readonly string[];
}): SizeReport {
  const part = (name: string) => document.querySelector<HTMLElement>(`[data-shell="${name}"]`);
  const root = part("root") as HTMLElement;
  const network = part("network") as HTMLElement;
  const connection = part("connection") as HTMLElement;
  const note = part("look-note") as HTMLDetailsElement;
  const boxOf = (name: string): Box | null => {
    const rect = part(name)?.getBoundingClientRect();
    return rect === undefined || rect.width === 0 || rect.height === 0
      ? null
      : ([rect.x, rect.y, rect.width, rect.height].map(
          (n) => Math.round(n * 10) / 10,
        ) as unknown as Box);
  };
  const report = (): State => {
    const boxes = Object.fromEntries(wanted.controls.map((name) => [name, boxOf(name)]));
    const unreachable: string[] = [];
    for (const name of wanted.controls) {
      const box = boxes[name];
      const node = part(name);
      if (box === null || box === undefined || node === null) {
        unreachable.push(`${name} (not shown)`);
        continue;
      }
      const [x, y, width, height] = box;
      if (x < 0 || y < 0 || x + width > innerWidth + 0.5 || y + height > innerHeight + 0.5) {
        unreachable.push(`${name} (outside the window)`);
        continue;
      }
      const hit = document.elementFromPoint(x + width / 2, y + height / 2);
      if (hit !== node && !node.contains(hit)) unreachable.push(`${name} (covered)`);
    }
    const main = part("main") as HTMLElement;
    const work = part("work") as HTMLElement;
    // What overflows the main area goes out at its top, which no scroll height counts: measure the
    // parts themselves.
    const frame = main.getBoundingClientRect();
    let clipped = 0;
    for (const child of main.children) {
      const rect = child.getBoundingClientRect();
      if (rect.height === 0 && rect.width === 0) continue;
      clipped = Math.max(clipped, frame.top - rect.top, rect.bottom - frame.bottom);
    }
    // A notice that gave way keeps a line of its text: under its padding above, its box holds one
    // whole line. The padding below is what it gives up.
    const cutNotices: string[] = [];
    for (const name of ["notice", "refused", "send-note"]) {
      const node = part(name) as HTMLElement | null;
      if (node === null || node.hidden || node.clientHeight === 0) continue;
      const style = getComputedStyle(node);
      const line = Number.parseFloat(style.lineHeight);
      const inner = node.clientHeight - Number.parseFloat(style.paddingTop);
      if (!Number.isNaN(line) && inner < line - 0.5) {
        cutNotices.push(`${name} (${Math.round(inner)} of ${Math.round(line)} px)`);
      }
      // The closing notice is drawn in a box that clips what leaves it: the line the notice keeps
      // is a line the box shows, above the countdown's row, not one it holds out of view.
      const box = part("notice-box");
      if (name === "notice" && box !== null && !Number.isNaN(line)) {
        const clip = box.getBoundingClientRect();
        const text = node.getBoundingClientRect();
        const bottom = clip.bottom - Number.parseFloat(getComputedStyle(box).borderBottomWidth);
        if (text.top + line > bottom + 0.5) cutNotices.push("notice (its line is outside its box)");
        const bar = part("closing-bar");
        if (bar !== null && !bar.hidden && bar.getBoundingClientRect().bottom > bottom + 0.5) {
          cutNotices.push("closing-bar (outside the notice's box)");
        }
      }
    }
    return {
      boxes,
      unreachable,
      cutNotices,
      mainOverflow: Math.max(
        Math.round(main.scrollHeight - main.clientHeight),
        Math.round(clipped),
      ),
      workOverflow: work.scrollWidth - work.clientWidth,
      page: part("page")?.getBoundingClientRect().height ?? 0,
    };
  };
  const savedConnection = {
    hidden: connection.hidden,
    text: connection.textContent,
    state: root.dataset.connection,
  };
  const savedNetwork = {
    hidden: network.hidden,
    text: network.textContent,
    state: root.dataset.network,
  };
  const savedOpen = note.open;
  const statusText = part("status-text");
  const savedStatus = [...(statusText?.childNodes ?? [])].map((node) => node.cloneNode(true));
  let restoreProgress = () => {};
  if (wanted.lost && statusText !== null) {
    const activity = "rewriting the page of every question ".repeat(6).slice(0, 200);
    const state = Object.assign(document.createElement("span"), {
      className: "as-status-state",
      textContent: "Agent working",
    });
    const line = Object.assign(document.createElement("span"), {
      className: "as-status-activity",
      textContent: `: ${activity}`,
    });
    statusText.replaceChildren(state, line);
  }
  // The worst progress as well: a three-digit count, a dense meter and all five figures.
  if (wanted.lost) {
    const probe = (globalThis as unknown as { __worstProgress?: () => () => void }).__worstProgress;
    if (probe === undefined) throw new Error("the worst-progress probe is not installed");
    restoreProgress = probe();
  }
  const out: SizeReport = {};
  if (wanted.lost) {
    connection.hidden = false;
    connection.textContent = "Connection lost: trying again…";
    root.dataset.connection = "lost";
  }
  for (const lan of [false, true]) {
    network.hidden = !lan;
    network.textContent = lan ? "On the network · unencrypted" : "";
    if (lan) root.dataset.network = "lan";
    else delete root.dataset.network;
    for (const open of wanted.open) {
      note.open = open;
      out[`${lan ? "network" : "loopback"}${open ? ", token files open" : ""}`] = report();
    }
  }
  note.open = savedOpen;
  statusText?.replaceChildren(...savedStatus);
  restoreProgress();
  connection.hidden = savedConnection.hidden;
  connection.textContent = savedConnection.text;
  if (savedConnection.state === undefined) delete root.dataset.connection;
  else root.dataset.connection = savedConnection.state;
  network.hidden = savedNetwork.hidden;
  network.textContent = savedNetwork.text;
  if (savedNetwork.state === undefined) delete root.dataset.network;
  else root.dataset.network = savedNetwork.state;
  return out;
}

const settle = (board: Board): Promise<void> =>
  board.page.evaluate(
    () =>
      new Promise<void>((done) => requestAnimationFrame(() => requestAnimationFrame(() => done()))),
  );

let world: World;
beforeAll(async () => {
  world = await startWorld();
});
afterAll(async () => {
  await stopWorld(world);
});

const tokenFile = () => join(world.session.project, ".askstage", "tokens.json");
let askCount = 0;

/** An ask of 12 questions on one page, with titles as long as an agent may write them. */
async function openBoard(label: string) {
  askCount += 1;
  const file = world.session.copyPage(
    `sweep-${askCount}.html`,
    `${import.meta.dir}/pages/probe.html`,
  );
  const ask = await world.session.ask({
    askId: `sweep-${label}-${askCount}`,
    questions: ids.map((id) => ({
      id,
      title: `Question ${id} ${"with a long title ".repeat(10)}`,
    })),
    pages: [{ file, questions: [...ids] }],
  });
  const board = await Board.open(world, ask);
  await board.page.setViewportSize({ width: 1280, height: 800 });
  await installWorstProgress(board.page);
  return { ask, board, frame: await board.pageFrame("q0") };
}

const writeTokens = (tokens: Record<string, string>) => {
  mkdirSync(join(world.session.project, ".askstage"), { recursive: true });
  writeFileSync(tokenFile(), JSON.stringify({ tokens: { ...tokens, ...PROBLEMS } }));
};

/** The baseline board: one answer and no notice. */
async function quietBoard(label: string) {
  const { ask, board, frame } = await openBoard(`${label}-quiet`);
  await post(frame, answerOf("q0", "yes"));
  await until(async () => (await board.page.locator('[data-shell="row"]').count()) === 1, "a row");
  return { ask, board, frame };
}

/** The worst board: a full bar with an open value, refused messages, a long status. */
async function worstBoard(label: string) {
  const { ask, board, frame } = await openBoard(`${label}-worst`);
  for (const id of ids) {
    await post(frame, answerOf(id, { note: `the value of ${id} `.repeat(30) }, `Answer for ${id}`));
  }
  await until(
    async () => (await board.page.locator('[data-shell="row"]').count()) === ids.length,
    "a row for each answer",
    15_000,
  );
  await board.row("q3").locator("summary").click();
  for (const message of [
    "text",
    { askstage: 2, type: "ready" },
    { askstage: 1, type: "send" },
    answerOf("q1", 1, "one\ntwo"),
    answerOf("nobody", 1),
  ]) {
    await post(frame, message);
  }
  await board.refusedCount(5);
  // A click during the hold is answered with a note below the rows.
  await board.page.evaluate(() =>
    (document.querySelector('[data-shell="send"]') as HTMLButtonElement).click(),
  );
  // The activity line is at most 120 characters; the sweep makes it 200 in the page.
  const long = "rewriting the page of every question ".repeat(4).slice(0, 120);
  await world.session.update(ask.askId, [{ action: "activity", text: long }]);
  await until(async () => (await board.text("status-text")).includes("rewriting"), "the status");
  await sleep(300);
  return { ask, board, frame };
}

const same = (a: Box | null, b: Box | null) => JSON.stringify(a) === JSON.stringify(b);

/**
 * The one limit known (threat model, R-10; Issue #67): with every space token at its largest
 * and a face far taller than any text face, the header is 259 px high at 700 px wide, and in a
 * window 700 px wide or more and from 520 to under 540 px high, where no compact rule applies, the
 * floors of the notices, the answers and the page need up to 16 px more than the window has over
 * the network. The main area then loses that much at its top, above the controls, and the quiet
 * board's page is 3 px under the height it prefers. Only that is excused there: a control out of the window, covered or moved is a failure at every size. The face
 * is the machine's: where it is missing the set runs in the fallback face and has nothing to excuse.
 */
const EXCUSED_OVERFLOW_PX = 17;
/** There the quiet board's page is that much under the height it prefers, and no more. */
const EXCUSED_PAGE_PX = 4;
const excused = (set: TokenSet, size: { width: number; height: number }, finding: string) => {
  if (set.name !== "widest spacing with Zapfino") return false;
  if (size.width < 700 || size.height < 520 || size.height >= 540) return false;
  const overflow = /: main overflows by (\d+)$/.exec(finding);
  if (overflow !== null) return Number(overflow[1]) <= EXCUSED_OVERFLOW_PX;
  const page = /: the page is (\d+) px, under (\d+)$/.exec(finding);
  return page !== null && Number(page[2]) - Number(page[1]) <= EXCUSED_PAGE_PX;
};

const SET_SLUG = (set: TokenSet) => set.name.replaceAll(" ", "-");

describe("T-4: the answers' controls at every size, with the worst above them", () => {
  for (const set of TOKEN_SETS) {
    test(`${set.name}: in the window, hit-testable and in the places the quiet board has them, from ${CLAIMED.width}x${CLAIMED.height} up`, async () => {
      writeTokens(set.tokens);
      const quiet = await quietBoard(SET_SLUG(set));
      const worst = await worstBoard(SET_SLUG(set));
      rmSync(tokenFile(), { force: true });
      // The token files' line is shown, and long; the held click's note is shown.
      expect(await worst.board.shown("look-note")).toBe(true);
      expect(
        await worst.board.page.locator('[data-shell="look-note-list"] > li').count(),
      ).toBeGreaterThan(20);
      expect(await worst.board.shown("send-note")).toBe(true);
      expect(worst.board.sent("send")).toBe(0);
      await reachedOverNetwork(quiet.board.page);
      await reachedOverNetwork(worst.board.page);

      const problems: string[] = [];
      const failing: string[] = [];
      const started = Date.now();
      for (const size of SIZES) {
        await quiet.board.page.setViewportSize(size);
        await worst.board.page.setViewportSize(size);
        await settle(quiet.board);
        await settle(worst.board);
        const base = await quiet.board.page.evaluate(measureStates, {
          lost: false,
          open: [false],
          controls: controlsAt(size),
        });
        const bad = await worst.board.page.evaluate(measureStates, {
          lost: true,
          open: [false, true],
          controls: controlsAt(size),
        });
        const at = `${size.width}x${size.height}`;
        const found: string[] = [];
        for (const [state, now] of Object.entries(bad)) {
          const quietState = base[state.replace(", token files open", "")] as State;
          if (now.mainOverflow > 1) found.push(`${state}: main overflows by ${now.mainOverflow}`);
          if (now.workOverflow > 0) found.push(`${state}: work scrolls sideways`);
          if (now.unreachable.length > 0) found.push(`${state}: ${now.unreachable.join(", ")}`);
          if (now.cutNotices.length > 0)
            found.push(`${state}: under a line of ${now.cutNotices.join(", ")}`);
          const moved = MOVERS.filter(
            (name) => !same(now.boxes[name] ?? null, quietState.boxes[name] ?? null),
          );
          if (moved.length > 0) found.push(`${state}: moved ${moved.join(", ")}`);
        }
        for (const [state, now] of Object.entries(base)) {
          if (now.unreachable.length > 0)
            found.push(`quiet ${state}: ${now.unreachable.join(", ")}`);
          // With the bar quiet the page keeps the size the shell prefers for it, `min(120px, 20vh)`.
          const preferred = Math.min(120, size.height * 0.2);
          if (now.page < preferred - 1) {
            found.push(
              `quiet ${state}: the page is ${Math.round(now.page)} px, under ${Math.round(preferred)}`,
            );
          }
        }
        if (found.length > 0) failing.push(at);
        const claimed = size.width >= CLAIMED.width && size.height >= CLAIMED.height;
        const held = found.filter((finding) => !excused(set, size, finding));
        if (held.length > 0 && claimed) {
          // What moved first: it is the finding of T-4.
          held.sort((a, b) => Number(b.includes("moved")) - Number(a.includes("moved")));
          problems.push(`${at}: ${held.slice(0, 3).join("; ")}`);
        }
      }
      console.log(
        `[sweep] ${set.name}: ${SIZES.length} sizes in ${Math.round((Date.now() - started) / 1000)} s; not holding: ${failing.join(" ") || "none"}`,
      );
      await quiet.board.close();
      await worst.board.close();
      expect(problems.slice(0, 12)).toEqual([]);
    }, 280_000);
  }
});

describe("T-4: the countdown of the agent's close, with the worst above it", () => {
  // The notice and the countdown are the first parts of the main area, so they are what an overflow
  // would cut first: the sizes where the tallest face leaves the main area short (R-10), and the
  // smallest window.
  const SIZES_OF_THE_CLOSE = [
    { width: 700, height: 520 },
    { width: 760, height: 530 },
    { width: 700, height: 420 },
    { width: 360, height: 420 },
    // Where the notice says its counts short (Issue #81), and the widths between.
    { width: 480, height: 420 },
    { width: 699, height: 700 },
    { width: 900, height: 420 },
    { width: 1439, height: 519 },
    { width: 1280, height: 600 },
  ];
  for (const set of [TOKEN_SETS[0] as TokenSet, TOKEN_SETS[3] as TokenSet]) {
    test(`${set.name}: Keep it on screen and Close now are in the window and take a click, with the connection lost, on this machine and over the network`, async () => {
      writeTokens(set.tokens);
      const { ask, board } = await worstBoard(`close-${SET_SLUG(set)}`);
      rmSync(tokenFile(), { force: true });
      await world.session.update(ask.askId, [
        { action: "close", reason: "I have what I need. ".repeat(20) },
      ]);
      await until(() => board.shown("closing-bar"), "the countdown");
      // While the countdown runs: both buttons show. The four sizes take far less than its 15 s.
      const problems: string[] = [];
      for (const size of SIZES_OF_THE_CLOSE) {
        await board.page.setViewportSize(size);
        await settle(board);
        const states = await board.page.evaluate(measureStates, {
          lost: true,
          open: [false, true],
          controls: ["closing-keep", "closing-now"],
        });
        for (const [state, now] of Object.entries(states)) {
          if (now.unreachable.length > 0) {
            problems.push(`${size.width}x${size.height}, ${state}: ${now.unreachable.join(", ")}`);
          }
          // The notice keeps a line, inside its box, above the countdown's row.
          if (now.cutNotices.length > 0) {
            problems.push(`${size.width}x${size.height}, ${state}: ${now.cutNotices.join(", ")}`);
          }
        }
      }
      expect(await board.shown("closing-keep")).toBe(true);
      // The agent has closed the session: the header's Close is gone (EXPERIENCE.md, section 1).
      expect(await board.shown("close")).toBe(false);
      await board.close();
      expect(problems).toEqual([]);
    }, 120_000);
  }
});

describe("T-4: a click aimed at Postpone never declines, whatever the page sends meanwhile", () => {
  // The sizes at which, before the answers' controls were kept in view, a refusal moved Decline
  // under a pointer aimed at Postpone.
  const SIZES_OF_THE_REPORT = [
    { width: 360, height: 600 },
    { width: 360, height: 620 },
    { width: 400, height: 560 },
    { width: 479, height: 540 },
    { width: 360, height: 420 },
    { width: 480, height: 520 },
    { width: 700, height: 420 },
  ];
  for (const size of SIZES_OF_THE_REPORT) {
    test(`at ${size.width}x${size.height}: after the page's refused message the click lands on Postpone, and Decline was not sent`, async () => {
      rmSync(tokenFile(), { force: true });
      const { board, frame } = await openBoard(`click-${size.width}x${size.height}`);
      await board.page.setViewportSize(size);
      await settle(board);
      await post(frame, answerOf("q0", "yes"));
      await until(
        async () => (await board.page.locator('[data-shell="row"]').count()) === 1,
        "a row",
      );
      await sleep(1_300);
      const old = await board.part("postpone").boundingBox();
      expect(old).not.toBeNull();
      // A message the shell refuses: its notice is drawn above the controls.
      await post(frame, answerOf("nobody", 1));
      await board.refusedCount(1);
      await post(frame, answerOf("q1", 1, "one\ntwo"));
      await post(frame, answerOf("q2", { note: "x ".repeat(100) }, "a long one"));
      await sleep(400);
      await board.page.mouse.click(
        (old?.x ?? 0) + (old?.width ?? 0) / 2,
        (old?.y ?? 0) + (old?.height ?? 0) / 2,
      );
      await sleep(400);
      expect(board.sent("decline")).toBe(0);
      expect(board.sent("postpone")).toBe(1);
      await board.close();
    });
  }
});

describe("the answers' controls: Decline and its reason above, Postpone and Send below", () => {
  test("the markup and Tab order are Decline, the reason, Postpone, Send, and the grid puts the reason beside Decline", async () => {
    const { board } = await openBoard("order");
    await board.page.setViewportSize({ width: 700, height: 800 });
    await settle(board);
    const order = await board.page.evaluate(() =>
      [...(document.querySelector('[data-shell="actions"]')?.children ?? [])].map((child) =>
        child.getAttribute("data-shell"),
      ),
    );
    expect(order).toEqual(["decline", "decline-reason", "postpone", "send"]);
    // Tab walks them in that order.
    await board.part("decline").focus();
    const walked: string[] = [];
    for (let step = 0; step < 2; step++) {
      await board.page.keyboard.press("Tab");
      walked.push(
        await board.page.evaluate(() => document.activeElement?.getAttribute("data-shell") ?? ""),
      );
    }
    // (Send is disabled while no answer is ready, and Tab passes it.)
    expect(walked).toEqual(["decline-reason", "postpone"]);
    const at = async (name: string) => (await board.part(name).boundingBox()) as Box2;
    const [decline, reason, postpone, send] = [
      await at("decline"),
      await at("decline-reason"),
      await at("postpone"),
      await at("send"),
    ];
    expect(reason.y).toBe(decline.y);
    expect(send.y).toBe(postpone.y);
    expect(postpone.y).toBeGreaterThan(decline.y + decline.height - 1);
    expect(postpone.x).toBe(decline.x);
    expect(send.x).toBe(reason.x);
    await board.close();
  });
});

type Box2 = { x: number; y: number; width: number; height: number };
