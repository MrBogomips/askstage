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
import type { Page } from "playwright";
import {
  Board,
  post,
  reachedOverNetwork,
  SWEEP_FACES,
  sleep,
  startWorld,
  stopWorld,
  sweepFacesRender,
  until,
  type World,
} from "./harness.ts";
import { installWorstProgress } from "./header-probe.ts";

type TokenSet = {
  readonly name: string;
  readonly tokens: Record<string, string>;
  /** The sweep face the set names: it runs only where the face renders. */
  readonly face?: string;
  /** The set is not run for the agent's close: another set of the same kind of face covers it. */
  readonly sweepOnly?: boolean;
};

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

// Decided once, before the tests register: where the face is missing, its sets are skipped.
const FACES = await sweepFacesRender();

const TOKEN_SETS: readonly TokenSet[] = [
  { name: "default tokens", tokens: {} },
  { name: "zero spacing", tokens: NO_SPACE },
  { name: "widest spacing with Verdana", tokens: { ...WIDEST_SPACE, "font-sans": "Verdana" } },
  // A font far wider and taller than any text face; where it is missing the set is skipped (`FACES`).
  {
    name: "widest spacing with Zapfino",
    tokens: { ...WIDEST_SPACE, "font-sans": `"${SWEEP_FACES.tall}"` },
    face: SWEEP_FACES.tall,
  },
  // Symbol faces, whose letters are as wide as their digits: they wrapped the header's rows and the
  // countdown's buttons (Issue #117).
  {
    name: "default spacing with Bodoni Ornaments",
    tokens: { "font-sans": `"${SWEEP_FACES.ornaments}"` },
    face: SWEEP_FACES.ornaments,
  },
  {
    name: "default spacing with Webdings",
    tokens: { "font-sans": `"${SWEEP_FACES.symbols}"` },
    face: SWEEP_FACES.symbols,
  },
  {
    name: "widest spacing with Webdings",
    tokens: { ...WIDEST_SPACE, "font-sans": `"${SWEEP_FACES.symbols}"` },
    face: SWEEP_FACES.symbols,
    sweepOnly: true,
  },
  // Faces whose letters are wider than their digits: the header wraps by its letters.
  {
    name: "default spacing with Wingdings 3",
    tokens: { "font-sans": `"${SWEEP_FACES.symbols3}"` },
    face: SWEEP_FACES.symbols3,
  },
  {
    name: "widest spacing with Wingdings 3",
    tokens: { ...WIDEST_SPACE, "font-sans": `"${SWEEP_FACES.symbols3}"` },
    face: SWEEP_FACES.symbols3,
    sweepOnly: true,
  },
  {
    name: "default spacing with Wingdings 2",
    tokens: { "font-sans": `"${SWEEP_FACES.symbols2}"` },
    face: SWEEP_FACES.symbols2,
    sweepOnly: true,
  },
  // A text face narrower than the board's: held at every size, and the measure does not enlarge its type.
  {
    name: "default spacing with Arial Narrow",
    tokens: { "font-sans": `"${SWEEP_FACES.narrow}"` },
    face: SWEEP_FACES.narrow,
    sweepOnly: true,
  },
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

const CONTROLS = [
  "decline",
  "postpone",
  "send",
  "drawer-pin",
  "drawer-close",
  "close",
  "help",
  "send-all",
];
/** The controls to measure at a size: View is not shown under 480 px wide. */
const controlsAt = (size: { width: number }) => [
  ...CONTROLS,
  ...(size.width >= 480 ? ["view"] : []),
];
const MOVERS = ["decline", "postpone", "send"];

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
  /** The notices whose top is above the main area's top: cut there by its clip. */
  readonly aboveMain: readonly string[];
  /** What the box of the closing notice measures: the floor the shell set and the parts of it. */
  readonly closing?: Closing;
};
type Closing = {
  readonly floor: number;
  readonly box: number;
  readonly frame: number;
  readonly line: number;
  /** How much of the notice's text its box does not show: what it scrolls for. */
  readonly hidden: number;
  readonly gap: number;
  readonly bar: number;
  readonly barInside: boolean;
  readonly buttonsWhole: boolean;
  /**
   * What the box needs to hold the whole of what must not scroll away: its frame, the sentence, a
   * line of the reason, the visible counts, the gap and the countdown's row.
   */
  readonly needed: number;
  /** The visible counts lie wholly inside what the notice shows of itself. */
  readonly countsInside: boolean;
  /** How far the reason's height is from a whole number of its lines, in px; 0 with no reason. */
  readonly reasonOff: number;
};
type SizeReport = Record<string, State>;

/**
 * Runs in the page at its present size: the controls in each state asked for. A state is the
 * network (this machine or over it), the token-files list (closed or open) and, for the worst
 * board, the connection lost. The page leaves each as it found it. A board the agent closed waits
 * two frames in each state, for the shell to measure its notice again as it does when the room
 * changes (`notice-floor.ts`).
 */
async function measureStates(wanted: {
  readonly lost: boolean;
  readonly open: readonly boolean[];
  readonly controls: readonly string[];
}): Promise<SizeReport> {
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
      if (hit !== node && !node.contains(hit))
        unreachable.push(
          `${name} (covered by ${(hit as HTMLElement | null)?.outerHTML.slice(0, 90)})`,
        );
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
    const aboveMain: string[] = [];
    if (clipped > 1) {
      cutNotices.push(
        "DBGM " +
          innerWidth +
          "x" +
          innerHeight +
          JSON.stringify([
            frame.top,
            frame.bottom,
            ...[...main.children].map((c) => [
              c.getAttribute("data-shell"),
              Math.round(c.getBoundingClientRect().top * 10) / 10,
              Math.round(c.getBoundingClientRect().bottom * 10) / 10,
            ]),
            ...[...(part("answers")?.children ?? [])].map((c) => [
              "a:" + c.getAttribute("data-shell"),
              Math.round(c.getBoundingClientRect().top * 10) / 10,
              Math.round(c.getBoundingClientRect().bottom * 10) / 10,
            ]),
            getComputedStyle(part("answers") as Element).getPropertyValue("--drawer-fit"),
            getComputedStyle(part("answers") as Element).minHeight,
            getComputedStyle(part("answers") as Element).maxHeight,
          ]),
      );
    }
    for (const name of ["notice", "refused", "send-note"]) {
      const node = part(name) as HTMLElement | null;
      if (node === null || node.hidden || node.clientHeight === 0) continue;
      // The top of a notice is never above the main area's top, where the clip would cut it.
      const above = frame.top - node.getBoundingClientRect().top;
      if (above > 0.5) aboveMain.push(`${name} (${Math.round(above)} px above the main area)`);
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
    // The box of the closing notice: the floor the shell measured for it, and what it holds.
    let closing: Closing | undefined;
    const boxNode = part("notice-box");
    const noticeNode = part("notice");
    if (boxNode !== null && !boxNode.hidden && noticeNode !== null && !noticeNode.hidden) {
      const boxRect = boxNode.getBoundingClientRect();
      const boxStyle = getComputedStyle(boxNode);
      const clipBottom = boxRect.bottom - Number.parseFloat(boxStyle.borderBottomWidth);
      const bar = part("closing-bar");
      const barRect = bar?.getBoundingClientRect();
      const buttons = ["closing-keep", "closing-now"].map((name) =>
        part(name)?.getBoundingClientRect(),
      );
      const part_ = (selector: string) => noticeNode.querySelector<HTMLElement>(selector);
      const counts = [
        ...noticeNode.querySelectorAll<HTMLElement>(".as-notice-long, .as-notice-short"),
      ].find((node) => getComputedStyle(node).display !== "none");
      const countsRect = counts?.getBoundingClientRect();
      const shownRect = noticeNode.getBoundingClientRect();
      const lineHeight = Number.parseFloat(getComputedStyle(noticeNode).lineHeight);
      const frameSize = [
        boxStyle.borderTopWidth,
        boxStyle.borderBottomWidth,
        boxStyle.paddingTop,
        boxStyle.paddingBottom,
      ].reduce((sum, value) => sum + Number.parseFloat(value), 0);
      const reasonNode = part_(".as-notice-reason");
      const reasonLines =
        reasonNode === null ? 0 : reasonNode.getBoundingClientRect().height / lineHeight;
      closing = {
        reasonOff: Math.abs(reasonLines - Math.round(reasonLines)) * lineHeight,
        needed:
          frameSize +
          (part_("strong")?.getBoundingClientRect().height ?? lineHeight) +
          (part_(".as-notice-reason") === null ? 0 : lineHeight) +
          (countsRect?.height ?? 0) +
          (Number.parseFloat(boxStyle.rowGap) || 0) +
          (barRect?.height ?? 0),
        countsInside:
          countsRect === undefined ||
          (countsRect.top >= shownRect.top - 0.5 &&
            countsRect.bottom <= Math.min(shownRect.bottom, clipBottom) + 0.5),
        floor: Number.parseFloat(boxNode.style.getPropertyValue("--notice-floor")),
        box: boxRect.height,
        frame: [
          boxStyle.borderTopWidth,
          boxStyle.borderBottomWidth,
          boxStyle.paddingTop,
          boxStyle.paddingBottom,
        ].reduce((sum, value) => sum + Number.parseFloat(value), 0),
        line: Number.parseFloat(getComputedStyle(noticeNode).lineHeight),
        hidden: Math.max(0, noticeNode.scrollHeight - noticeNode.clientHeight),
        gap: Number.parseFloat(boxStyle.rowGap) || 0,
        bar: barRect?.height ?? 0,
        barInside: barRect !== undefined && barRect.bottom <= clipBottom + 0.5,
        buttonsWhole: buttons.every(
          (rect) =>
            rect !== undefined && rect.top >= boxRect.top - 0.5 && rect.bottom <= clipBottom + 0.5,
        ),
      };
    }
    return {
      boxes,
      unreachable,
      cutNotices,
      aboveMain,
      ...(closing === undefined ? {} : { closing }),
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
  const frames = async (): Promise<void> => {
    if (part("notice-box")?.hidden !== false) return;
    await new Promise<void>((done) =>
      requestAnimationFrame(() => requestAnimationFrame(() => done())),
    );
  };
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
      await frames();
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
async function openBoard(label: string, before?: (page: Page) => Promise<void>) {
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
  const board = await Board.open(world, ask, before === undefined ? {} : { before });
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
  // The drawer is pinned: its commands are the controls the sweep keeps in view.
  await board.pinDrawer();
  return { ask, board, frame };
}

/** The worst board: a full bar with an open value, refused messages, a long status. */
async function worstBoard(label: string, before?: (page: Page) => Promise<void>) {
  const { ask, board, frame } = await openBoard(`${label}-worst`, before);
  for (const id of ids) {
    await post(frame, answerOf(id, { note: `the value of ${id} `.repeat(30) }, `Answer for ${id}`));
  }
  await until(
    async () => (await board.page.locator('[data-shell="row"]').count()) === ids.length,
    "a row for each answer",
    15_000,
  );
  await board.pinDrawer();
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
  // A click after the second of the pinning, with cards not shown, is answered with a note above the drawer.
  await sleep(1_200);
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

const SET_SLUG = (set: TokenSet) => set.name.replaceAll(" ", "-");

describe("T-4: the answers' controls at every size, with the worst above them", () => {
  for (const set of TOKEN_SETS) {
    test.skipIf(set.face !== undefined && !FACES.has(set.face))(
      `${set.name}: in the window, hit-testable and in the places the quiet board has them, from ${CLAIMED.width}x${CLAIMED.height} up`,
      async () => {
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
            if (now.aboveMain.length > 0) found.push(`${state}: ${now.aboveMain.join(", ")}`);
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
          if (found.length > 0 && claimed) {
            // What moved first: it is the finding of T-4.
            found.sort((a, b) => Number(b.includes("moved")) - Number(a.includes("moved")));
            problems.push(`${at}: ${found.slice(0, 3).join("; ")}`);
          }
        }
        console.log(
          `[sweep] ${set.name}: ${SIZES.length} sizes in ${Math.round((Date.now() - started) / 1000)} s; not holding: ${failing.join(" ") || "none"}`,
        );
        await quiet.board.close();
        await worst.board.close();
        expect(problems.slice(0, 12)).toEqual([]);
      },
      280_000,
    );
  }
});

describe("T-4: the measure never enlarges a face whose words are narrower than the board's", () => {
  // The factor is capped at 1: only a wider face is shrunk (Issue #117). A face that lacks the header's
  // letters can still be drawn larger through its fallback glyphs, which this does not claim (T-14).
  test.skipIf(!FACES.has(SWEEP_FACES.narrow))(
    "Arial Narrow: the header's words are as wide as they are with the shell's own sizing switched off",
    async () => {
      writeTokens({ "font-sans": `"${SWEEP_FACES.narrow}"` });
      const { board } = await quietBoard("narrow-face");
      rmSync(tokenFile(), { force: true });
      const widths: Record<string, number[]> = {};
      for (const size of [
        { width: 360, height: 420 },
        { width: 699, height: 420 },
        { width: 900, height: 519 },
      ]) {
        await board.page.setViewportSize(size);
        await settle(board);
        widths[`${size.width}x${size.height}`] = await board.page.evaluate(() => {
          const header = document.querySelector('[data-shell="header"]') as HTMLElement;
          const words = () =>
            ["help", "send-all"].map((name) =>
              Math.round(
                (
                  document.querySelector(`[data-shell="${name}"]`) as HTMLElement
                ).getBoundingClientRect().width,
              ),
            );
          const shown = words();
          header.style.setProperty("font-size-adjust", "none");
          const plain = words();
          header.style.removeProperty("font-size-adjust");
          return [...shown, ...plain];
        });
      }
      await board.close();
      for (const [size, [help, send, plainHelp, plainSend]] of Object.entries(widths)) {
        expect([size, help, send]).toEqual([size, plainHelp, plainSend]);
      }
    },
    60_000,
  );
});

describe("T-4: the header's adjustment reaches only the sans parts", () => {
  // The adjustment is measured on the header's sans words and inherited, so the parts in another
  // face (the wordmark, a mono label) must not take it: they keep their width (Issue #117).
  test.skipIf(!FACES.has(SWEEP_FACES.tall))(
    "Zapfino at 900x500: the wordmark and a menu label are as wide as they are with the adjustment off",
    async () => {
      writeTokens({ "font-sans": `"${SWEEP_FACES.tall}"` });
      const { board } = await quietBoard("sans-parts");
      rmSync(tokenFile(), { force: true });
      await board.page.setViewportSize({ width: 900, height: 500 });
      await settle(board);
      await board.part("view").click();
      const widths = await board.page.evaluate(() => {
        const header = document.querySelector('[data-shell="header"]') as HTMLElement;
        const label = [...document.querySelectorAll<HTMLElement>(".as-menu-label")].find(
          (node) => node.getBoundingClientRect().width > 0,
        ) as HTMLElement;
        const wordmark = document.querySelector<HTMLElement>(".as-wordmark") as HTMLElement;
        const words = document.querySelector<HTMLElement>('[data-shell="help"]') as HTMLElement;
        // The width of the text itself, not of a box: a block's box does not follow its text.
        const read = () =>
          [wordmark, label, words].map((node) => {
            const range = document.createRange();
            range.selectNodeContents(node);
            return range.getBoundingClientRect().width;
          });
        const adjust = header.style.getPropertyValue("--header-adjust");
        const on = read();
        header.style.setProperty("font-size-adjust", "none");
        const off = read();
        header.style.removeProperty("font-size-adjust");
        return { adjust, on, off };
      });
      await board.close();
      // The adjustment is set, and it acts on the sans words (Help is narrower with it on).
      expect(widths.adjust).not.toBe("");
      expect(widths.on[2]).toBeLessThan(widths.off[2] as number);
      // The wordmark and the label keep the width of their text.
      for (const index of [0, 1]) {
        expect(widths.on[index]).toBeGreaterThan(0);
        expect(widths.on[index]).toBeCloseTo(widths.off[index] as number, 1);
      }
    },
    60_000,
  );
});

describe("T-4: the header's fit is measured again when the face changes", () => {
  const adjustOf = (board: Board) =>
    board.page.evaluate(() =>
      (document.querySelector('[data-shell="header"]') as HTMLElement).style.getPropertyValue(
        "--header-adjust",
      ),
    );
  const fontsReady = (board: Board) =>
    board.page.evaluate(() => document.fonts.ready.then(() => 1));

  test.skipIf(!FACES.has(SWEEP_FACES.symbols))(
    "a look that arrives with a wider face sets the adjustment, with the font-load trigger switched off",
    async () => {
      rmSync(tokenFile(), { force: true });
      // Only the shell's own call on the look can measure: the page's font set tells nothing.
      const { board } = await openBoard("fit-look", async (page) => {
        await page.addInitScript(() => {
          Object.defineProperty(document.fonts, "addEventListener", { value: () => {} });
        });
      });
      await board.page.setViewportSize({ width: 400, height: 420 });
      await fontsReady(board);
      await settle(board);
      expect(await adjustOf(board)).toBe("");
      const look = board.down.findLast((message) => message.type === "look") as unknown as {
        scalars: Record<string, string>;
      };
      expect(look).toBeDefined();
      board.tell({
        ...look,
        scalars: { ...look.scalars, "font-sans": `"${SWEEP_FACES.symbols}"` },
      } as never);
      await until(async () => (await adjustOf(board)) !== "", "the adjustment");
      // And the board's own face again takes it off.
      board.tell(look as never);
      await until(async () => (await adjustOf(board)) === "", "the adjustment taken off");
      await board.close();
    },
    60_000,
  );

  test.skipIf(!FACES.has(SWEEP_FACES.symbols))(
    "the font set's loadingdone measures again, with no look arriving",
    async () => {
      rmSync(tokenFile(), { force: true });
      const { board } = await openBoard("fit-fonts");
      await board.page.setViewportSize({ width: 400, height: 420 });
      await fontsReady(board);
      expect(await adjustOf(board)).toBe("");
      // The face changes under the shell, as a late font load would change what a face measures.
      await board.page.evaluate((face) => {
        document.documentElement.style.setProperty("--font-sans", `"${face}"`);
        document.fonts.dispatchEvent(new Event("loadingdone"));
      }, SWEEP_FACES.symbols);
      await until(async () => (await adjustOf(board)) !== "", "the adjustment");
      await board.close();
    },
    60_000,
  );
});

describe("T-4: the countdown of the agent's close, with the worst above it", () => {
  // The notice and the countdown are the first parts of the main area, so they are what an overflow
  // would cut first. Every size of the sweep from 360 px wide: the sizes where the tallest face
  // leaves the main area short, where the counts are said short (Issue #81), where the countdown's
  // row wraps differently, and the smallest window.
  const SIZES_OF_THE_CLOSE = SIZES.filter((size) => size.width >= CLAIMED.width);

  /**
   * Runs in the page: puts a padding above the notice's box that leaves it its floor and 12 px, so
   * the room the box has is under its whole notice at every size. The padding is measured, not set.
   */
  const standInAbove = () => {
    const main = document.querySelector('[data-shell="main"]') as HTMLElement;
    const box = document.querySelector('[data-shell="notice-box"]') as HTMLElement;
    main.style.paddingTop = "0px";
    const floor = Number.parseFloat(box.style.getPropertyValue("--notice-floor"));
    const room = main.clientHeight - Number.parseFloat(getComputedStyle(main).paddingBottom);
    main.style.paddingTop = `${Math.max(0, room - floor - 12)}px`;
  };

  /** The board with the worst above the controls, which the agent has closed, its countdown running. */
  const closedWorstBoard = async (
    label: string,
    tokens: Record<string, string>,
    before?: (page: Page) => Promise<void>,
  ) => {
    writeTokens(tokens);
    const { ask, board } = await worstBoard(label, before);
    rmSync(tokenFile(), { force: true });
    await world.session.update(ask.askId, [
      { action: "close", reason: "I have what I need. ".repeat(20) },
    ]);
    await until(() => board.shown("closing-bar"), "the countdown");
    return board;
  };
  const closing = { lost: true, open: [false, true], controls: ["closing-keep", "closing-now"] };
  /** What the box must hold: its frame, a line of the notice, the gap and the countdown's row. */
  const floorOf = (box: Closing) => box.frame + box.line + box.gap + box.bar;

  /** What a state of the closed worst board holds against the layout rule. */
  const problemsOf = (at: string, now: State): string[] => {
    const problems: string[] = [];
    if (now.unreachable.length > 0) problems.push(`${at}: ${now.unreachable.join(", ")}`);
    // The notice keeps a line, inside its box, above the countdown's row.
    if (now.cutNotices.length > 0) problems.push(`${at}: ${now.cutNotices.join(", ")}`);
    // The notice's first line is in view, and what is above the controls fits the main area
    // (Issue #116): the clip at the main area's top cuts nothing of it.
    if (now.aboveMain.length > 0) problems.push(`${at}: ${now.aboveMain.join(", ")}`);
    if (now.mainOverflow > 1) problems.push(`${at}: main overflows by ${now.mainOverflow}`);
    // The shell's floor for the box is what the box keeps, and the box holds it whole.
    const box = now.closing;
    if (box === undefined) return [...problems, `${at}: no box for the notice`];
    if (Math.abs(box.floor - floorOf(box)) > 0.6) {
      problems.push(`${at}: floor ${box.floor} px, measured ${floorOf(box)} px`);
    }
    if (!box.barInside || !box.buttonsWhole) problems.push(`${at}: the countdown is cut`);
    // The reason is a whole number of lines, so that its last line shows its ellipsis.
    if (box.reasonOff > 0.5) {
      problems.push(`${at}: the reason is cut through a line (${box.reasonOff} px)`);
    }
    // Wherever the sentence, a line of the reason, the counts and the countdown fit the box, the
    // counts are in view: only the reason gives way before them (Issue #116).
    if (box.box + 0.5 >= box.needed && !box.countsInside) {
      problems.push(
        `${at}: the counts scroll out of a box of ${box.box} px that needs ${box.needed} px`,
      );
    }
    return problems;
  };

  // The widest spacing runs in Verdana too, so a machine without Zapfino (CI) still checks it.
  for (const set of TOKEN_SETS.filter((set) => set.sweepOnly !== true)) {
    test.skipIf(set.face !== undefined && !FACES.has(set.face))(
      `${set.name}: Keep it on screen and Close now are in the window and take a click, with the connection lost, on this machine and over the network`,
      async () => {
        const board = await closedWorstBoard(`close-${SET_SLUG(set)}`, set.tokens);
        // The countdown runs 15 s, which the sizes take longer than: "Keep it on screen" stops it, and
        // the board is then put back as it was while it counted (both buttons, the countdown's words),
        // which the test checks against the layout it had.
        await board.page.setViewportSize({ width: 700, height: 520 });
        await settle(board);
        const counting = await barAndBox(board);
        await board.part("closing-keep").click();
        await board.page.evaluate(() => {
          const part = (name: string) =>
            document.querySelector(`[data-shell="${name}"]`) as HTMLElement;
          part("closing-keep").hidden = false;
          part("closing-countdown").textContent = "Closing in 15 s";
        });
        await settle(board);
        expect(await barAndBox(board)).toEqual(counting);
        const problems: string[] = [];
        for (const size of SIZES_OF_THE_CLOSE) {
          await board.page.setViewportSize(size);
          await settle(board);
          const states = await board.page.evaluate(measureStates, closing);
          for (const [state, now] of Object.entries(states)) {
            problems.push(...problemsOf(`${size.width}x${size.height}, ${state}`, now));
          }
        }
        expect(await board.shown("closing-keep")).toBe(true);
        // The agent has closed the session: the header's Close is gone (EXPERIENCE.md, section 1).
        expect(await board.shown("close")).toBe(false);
        await board.close();
        expect(problems).toEqual([]);
      },
      400_000,
    );
  }

  /** The countdown's row and its box as laid out: what the frozen countdown must keep. */
  const barAndBox = (board: Board) =>
    board.page.evaluate(() => {
      const size = (name: string) => {
        const rect = (
          document.querySelector(`[data-shell="${name}"]`) as HTMLElement
        ).getBoundingClientRect();
        return [Math.round(rect.width * 10) / 10, Math.round(rect.height * 10) / 10];
      };
      return { bar: size("closing-bar"), box: size("notice-box") };
    });

  test("while the countdown is counting: Keep it on screen and Close now are in the window, whole, in the sizes of the close", async () => {
    // The sizes where the countdown's row wraps three ways and the notice has least room, run on a
    // board whose countdown is still counting (they take far less than its 15 s).
    const board = await closedWorstBoard("close-counting", {});
    const problems: string[] = [];
    for (const size of [
      { width: 700, height: 520 },
      { width: 760, height: 530 },
      { width: 700, height: 420 },
      { width: 360, height: 420 },
    ]) {
      await board.page.setViewportSize(size);
      await settle(board);
      const states = await board.page.evaluate(measureStates, closing);
      for (const [state, now] of Object.entries(states)) {
        problems.push(...problemsOf(`${size.width}x${size.height}, ${state}`, now));
      }
    }
    expect(await board.shown("closing-keep")).toBe(true);
    expect(await board.text("closing-countdown")).toMatch(/^Closing in \d+ s$/);
    await board.close();
    expect(problems).toEqual([]);
  }, 60_000);

  test("a message the page posts after the close, in the worst board at 700x520, moves neither Keep it on screen nor Close now", async () => {
    const board = await closedWorstBoard("close-junk", {});
    await board.page.setViewportSize({ width: 700, height: 520 });
    await settle(board);
    const boxes = async () => ({
      keep: await board.part("closing-keep").boundingBox(),
      now: await board.part("closing-now").boundingBox(),
    });
    const before = await boxes();
    expect(before.keep).not.toBeNull();
    const seen = (await board.refused()).count;
    await board.frames()[0]?.evaluate(() => parent.postMessage("junk", "*"));
    await board.refusedCount(seen + 1);
    await sleep(400);
    expect(await boxes()).toEqual(before);
    expect(await board.shown("refused")).toBe(false);
    await board.close();
  }, 60_000);

  test("a box held to its floor keeps the countdown whole, and the floor is what the box keeps", async () => {
    const board = await closedWorstBoard("close-floor", {});
    const problems: string[] = [];
    for (const size of [
      { width: 700, height: 520 },
      { width: 760, height: 530 },
      { width: 1280, height: 600 },
      { width: 900, height: 700 },
    ]) {
      await board.page.setViewportSize(size);
      await settle(board);
      // More above the box than the window has room for, by construction: the main area's padding
      // leaves the box a little more than its floor, whatever the window and the fonts, which is
      // less than the whole notice it would keep with room.
      await board.page.evaluate(standInAbove);
      await settle(board);
      const states = await board.page.evaluate(measureStates, closing);
      for (const [state, now] of Object.entries(states)) {
        const at = `${size.width}x${size.height}, ${state}`;
        const box = now.closing;
        if (box === undefined) problems.push(`${at}: no box for the notice`);
        else {
          if (Math.abs(box.box - box.floor) > 0.6) {
            problems.push(`${at}: the box is ${box.box} px, its floor ${box.floor} px`);
          }
          if (Math.abs(box.floor - floorOf(box)) > 0.6) {
            problems.push(`${at}: floor ${box.floor} px, measured ${floorOf(box)} px`);
          }
          if (!box.barInside || !box.buttonsWhole) problems.push(`${at}: the countdown is cut`);
          if (box.hidden < box.line) problems.push(`${at}: the notice gave up no text`);
        }
        if (now.unreachable.length > 0) problems.push(`${at}: ${now.unreachable.join(", ")}`);
      }
    }
    await board.close();
    expect(problems).toEqual([]);
  }, 60_000);

  test("while the page has room to give, the box keeps its whole notice and the page gives way", async () => {
    // Sizes where the notice fits whole beside a page smaller than it prefers: were the box to give
    // way first, its text would scroll while the page kept its room. The page has no floor of its
    // own (EXPERIENCE, What gives way), and how much of it is left depends on the system's fonts:
    // a page above 0 px shows the size still tests this case.
    const board = await closedWorstBoard("close-page-first", {});
    const problems: string[] = [];
    for (const size of [
      { width: 760, height: 600 },
      { width: 900, height: 600 },
      { width: 1280, height: 520 },
      { width: 1280, height: 600 },
    ]) {
      await board.page.setViewportSize(size);
      await settle(board);
      const states = await board.page.evaluate(measureStates, closing);
      for (const [state, now] of Object.entries(states)) {
        const at = `${size.width}x${size.height}, ${state}`;
        if ((now.closing?.hidden ?? 1) > 1) {
          problems.push(
            `${at}: the notice scrolls (${now.closing?.hidden} px) with the page at ${now.page} px`,
          );
        }
        if (now.page <= 0)
          problems.push(`${at}: the page has no room left, so this size tests nothing`);
      }
    }
    await board.close();
    expect(problems).toEqual([]);
  }, 60_000);

  test("a look that arrives after the close measures the floor again", async () => {
    // With no ResizeObserver in the page, only the shell's own calls measure the floor: the drawing
    // of the closed board, and the look. (With one, a look that changes the spacing also resizes the
    // main area, and the observer measures it whatever the look's handler does.)
    const board = await closedWorstBoard("close-look", {}, async (page) => {
      await page.addInitScript(() => {
        window.ResizeObserver = class {
          observe(): void {}
          unobserve(): void {}
          disconnect(): void {}
        };
      });
    });
    await board.page.setViewportSize({ width: 1280, height: 600 });
    await settle(board);
    const floor = () =>
      board.page.evaluate(() =>
        Number.parseFloat(
          (
            document.querySelector('[data-shell="notice-box"]') as HTMLElement
          ).style.getPropertyValue("--notice-floor"),
        ),
      );
    const before = await floor();
    expect(before).toBeGreaterThan(0);
    // The session process sends the look at every connect; this one changes only the spacing that
    // pads the box (12 px to 18 px, above and below).
    const look = board.down.findLast((message) => message.type === "look") as unknown as {
      scalars: Record<string, string>;
    };
    expect(look).toBeDefined();
    board.tell({ ...look, scalars: { ...look.scalars, "space-3": "18px" } } as never);
    await until(async () => Math.abs((await floor()) - (before + 12)) < 0.6, "the floor again");
    await board.close();
  }, 60_000);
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
      await board.pinDrawer();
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

describe("the answers' controls: Decline… and Postpone at the left, Send at the right", () => {
  test("the markup and Tab order are Decline…, Postpone, Send, in one row with Send at the right", async () => {
    const { board } = await openBoard("order");
    await board.page.setViewportSize({ width: 700, height: 800 });
    await settle(board);
    await board.pinDrawer();
    const order = await board.page.evaluate(() =>
      [...document.querySelectorAll('[data-shell="actions"] [data-shell]')].map((child) =>
        child.getAttribute("data-shell"),
      ),
    );
    expect(order).toEqual(["decline", "postpone", "send"]);
    // Tab walks them in that order.
    await board.part("decline").focus();
    await board.page.keyboard.press("Tab");
    expect(
      await board.page.evaluate(() => document.activeElement?.getAttribute("data-shell")),
    ).toBe("postpone");
    // (Send is disabled while no answer is ready, and Tab passes it.)
    const at = async (name: string) => (await board.part(name).boundingBox()) as Box2;
    const [decline, postpone, send] = [await at("decline"), await at("postpone"), await at("send")];
    expect(postpone.y).toBe(decline.y);
    expect(send.y).toBe(decline.y);
    expect(postpone.x).toBeGreaterThan(decline.x + decline.width - 1);
    expect(send.x).toBeGreaterThan(postpone.x + postpone.width - 1);
    await board.close();
  });
});

type Box2 = { x: number; y: number; width: number; height: number };
