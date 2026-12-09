// The header at every width (threat model, T-4, T-8; docs/shell-seams.md, Layout rule): one rule for
// this machine and for a board reached over the network. The header's rows break by the window and
// its controls alone, so at every size no control leaves the window, is covered or moves when a text
// changes, and a count that changes (the answers ready, the progress) never changes the number of
// rows. From 1440 px wide the header is one row; under it the facts (the progress) have the second
// row, unless the window is short (under 520 px high) and 900 px wide or more, which keeps one row.

import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { BOARD_PROTOCOL_VERSION } from "@askstage/contract";
import {
  Board,
  newAsk,
  reachedOverNetwork,
  recordingContext,
  SWEEP_FACES,
  startWorld,
  stopWorld,
  sweepFacesRender,
  until,
  type World,
} from "./harness.ts";
import { installWorstProgress } from "./header-probe.ts";

let world: World;
beforeAll(async () => {
  world = await startWorld();
});
afterAll(async () => {
  await stopWorld(world);
});

const tokenFile = () => join(world.session.project, ".askstage", "tokens.json");
const writeTokens = (tokens: unknown) => {
  mkdirSync(join(world.session.project, ".askstage"), { recursive: true });
  writeFileSync(tokenFile(), JSON.stringify(tokens));
};
const noTokens = () => rmSync(tokenFile(), { force: true });

// The widest a token file makes the header: the longest theme name, the largest spacing, a wide font.
const WIDEST = {
  tokens: {
    "font-sans": "Verdana",
    "space-1": "6px",
    "space-2": "12px",
    "space-3": "18px",
    "space-4": "24px",
  },
  themes: { ["W".repeat(24)]: { dark: { "ink-1": "#F5B942" } } },
};
// A font that is far wider than any text face. Where it is missing the face falls back and the run
// would prove nothing: the test is skipped (`FACES`).
// Decided once, before the tests register.
const FACES = await sweepFacesRender();
const WIDEST_ZAPFINO = {
  ...WIDEST,
  tokens: { ...WIDEST.tokens, "font-sans": `"${SWEEP_FACES.tall}"` },
};
// A face whose "8" is not its widest digit (Issue #132): the Send button must keep its width as the
// count changes, with the digits as wide as that face makes them.
const BODONI = {
  ...WIDEST,
  tokens: { "font-sans": `"${SWEEP_FACES.ornaments}"` },
};
const NARROWEST = {
  tokens: { "space-1": "0px", "space-2": "0px", "space-3": "0px", "space-4": "0px" },
};

// Every 40 px from 320 to 1600, and both sides of each width where the header changes.
const SWEEP_WIDTHS = [
  ...Array.from({ length: 33 }, (_, step) => 320 + step * 40),
  479,
  481,
  599,
  601,
  699,
  701,
  899,
  901,
  1439,
  1440,
  1441,
].sort((a, b) => a - b);
// 800 and 519 high on both sides of 1440 px wide; 519 is the short window that is wide (1000x519).
const SWEEP_HEIGHTS = [800, 519, 420];

type SweepReport = {
  readonly moved: readonly string[];
  readonly out: readonly string[];
  readonly covered: readonly string[];
  readonly shown: readonly string[];
  readonly notice: string;
  /** The rows of the header as it is, and the runs after which another number of rows showed. */
  readonly rows: number;
  readonly rowsChanged: readonly string[];
  /** The runs after which the progress was cut in the second row, where it is whole. */
  readonly progressCut: readonly string[];
};

/**
 * One synchronous run in the page at its present size: the header's controls as they are, then
 * again after each text that may change (the connection's words, the status, the title, the
 * progress, the count of ready answers) and after all of them at once. Reports what moved, what is
 * not wholly in the window or is covered, how many rows the header has, which controls show, and
 * whether the progress, the worst there can be, is whole where the second row gives it room.
 */
function sweepHeader(lan: boolean): SweepReport {
  const part = (name: string) => document.querySelector<HTMLElement>(`[data-shell="${name}"]`);
  const names = ["view", "send-all", "chat-toggle", "help", "close"];
  const things = ["wordmark", "title", "header-facts", ...names, "connection", "network"];
  const box = (name: string) => {
    const rect = part(name)?.getBoundingClientRect();
    return rect === undefined || rect.width === 0 || rect.height === 0
      ? null
      : [rect.x, rect.y, rect.width, rect.height].map((n) => Math.round(n * 10) / 10);
  };
  const boxes = () => names.map((name) => JSON.stringify(box(name)));
  /** The rows of the header: the distinct heights of the centres of what it shows. */
  const rows = () => {
    const centres: number[] = [];
    for (const name of things) {
      const at = box(name);
      if (at === null) continue;
      const centre = (at[1] ?? 0) + (at[3] ?? 0) / 2;
      if (!centres.some((known) => Math.abs(known - centre) < 6)) centres.push(centre);
    }
    return centres.length;
  };
  const connection = part("connection");
  const statusText = part("status-text");
  const title = part("title");
  const progress = part("progress");
  const sendLabel = part("send-all")?.querySelector<HTMLElement>(".as-btn-label") ?? null;
  const clones = (node: Element | null) =>
    [...(node?.childNodes ?? [])].map((child) => child.cloneNode(true));
  const saved = {
    connection: connection?.textContent ?? "",
    hidden: connection?.hidden ?? true,
    status: clones(statusText),
    title: clones(title),
    progress: clones(progress),
    send: sendLabel?.textContent ?? "",
    unread: part("chat-toggle")?.hasAttribute("data-unread") ?? false,
  };
  const LONG = "Long words from the agent ".repeat(8);
  const bdi = (text: string) => Object.assign(document.createElement("bdi"), { textContent: text });
  const make = (tag: string, className: string, ...children: (Node | string)[]) => {
    const node = Object.assign(document.createElement(tag), { className });
    node.append(...children);
    return node;
  };
  const reset = () => {
    if (connection) {
      connection.hidden = saved.hidden;
      connection.textContent = saved.connection;
    }
    statusText?.replaceChildren(...saved.status.map((node) => node.cloneNode(true)));
    title?.replaceChildren(...saved.title.map((node) => node.cloneNode(true)));
    progress?.replaceChildren(...saved.progress.map((node) => node.cloneNode(true)));
    if (sendLabel) sendLabel.textContent = saved.send;
    part("chat-toggle")?.toggleAttribute("data-unread", saved.unread);
  };
  const say = {
    connection: () => {
      if (!connection) return;
      connection.hidden = false;
      connection.textContent = "Connection lost: trying again…";
    },
    status: () => {
      statusText?.replaceChildren(
        make("span", "as-status-state", "Agent working"),
        make("span", "as-status-activity", ": ", bdi(LONG)),
      );
    },
    statusShort: () => statusText?.replaceChildren(make("span", "as-status-state", "W")),
    title: () => title?.replaceChildren(bdi(LONG)),
    titleShort: () => title?.replaceChildren(bdi("T")),
    // The worst progress, drawn by the probe the test installed in the page.
    progress: () => {
      const probe = (globalThis as unknown as { __worstProgress?: () => unknown }).__worstProgress;
      if (probe === undefined) throw new Error("the worst-progress probe is not installed");
      return probe();
    },
    progressShort: () =>
      progress?.replaceChildren(make("span", "as-progress-count", "1 of 1 sent")),
    count: () => {
      if (sendLabel) sendLabel.textContent = "Send 12 answers";
    },
    unread: () => part("chat-toggle")?.toggleAttribute("data-unread", true),
    one: () => {
      if (sendLabel) sendLabel.textContent = "Send 1 answer";
    },
  };
  const all = () => {
    for (const change of [say.connection, say.status, say.title, say.progress, say.count]) change();
  };
  const noticeProblem = () => {
    if (!lan) return "";
    const notice = part("network");
    if (notice === null) return "missing";
    const rect = notice.getBoundingClientRect();
    const problems: string[] = [];
    if (rect.width === 0 || rect.height === 0) problems.push("not shown");
    // Words that spill past the box sideways, or a box that clips them. A face whose glyphs are
    // taller than its line (Zapfino) overflows the box upwards and downwards, uncut.
    const clips = getComputedStyle(notice).overflow !== "visible";
    if (notice.scrollWidth > notice.clientWidth + 0.5) problems.push("cut");
    if (clips && notice.scrollHeight > notice.clientHeight + 0.5) problems.push("cut");
    if (rect.left < 0 || rect.right > innerWidth + 0.5 || rect.bottom > innerHeight + 0.5) {
      problems.push("outside the window");
    }
    const hit = document.elementFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2);
    if (hit !== null && hit !== notice && !notice.contains(hit)) problems.push("covered");
    return problems.join(", ");
  };

  reset();
  const base = boxes();
  const baseRows = rows();
  const moved: string[] = [];
  const out: string[] = [];
  const covered: string[] = [];
  const rowsChanged: string[] = [];
  const progressCut: string[] = [];
  const problems: string[] = [];
  const inWindow = () => {
    for (const name of names) {
      const at = box(name);
      if (at === null) continue;
      const [x = 0, y = 0, width = 0, height = 0] = at;
      if (x < 0 || y < 0 || x + width > innerWidth + 0.5 || y + height > innerHeight + 0.5) {
        out.push(name);
        continue;
      }
      const hit = document.elementFromPoint(x + width / 2, y + height / 2);
      const node = part(name);
      if (hit !== node && !node?.contains(hit)) covered.push(name);
    }
  };
  inWindow();
  const wrapper = noticeProblem();
  if (wrapper !== "") problems.push(`base: ${wrapper}`);
  const runs: [string, () => void][] = [
    ["connection", say.connection],
    ["status", say.status],
    ["statusShort", say.statusShort],
    ["title", say.title],
    ["titleShort", say.titleShort],
    ["progress", say.progress],
    ["progressShort", say.progressShort],
    ["count", say.count],
    ["one", say.one],
    ["unread", say.unread],
    ["all", all],
  ];
  // The connection's words take a row of their own by design: no claim of rows after them.
  const ownRow = new Set(["connection", "all"]);
  const secondRow = innerWidth >= 900 && innerWidth < 1440 && innerHeight >= 520;
  for (const [label, change] of runs) {
    reset();
    change();
    const now = boxes();
    const differing = names.filter((_, index) => now[index] !== base[index]);
    if (differing.length > 0) moved.push(`${label}: ${differing.join(" ")}`);
    if (!ownRow.has(label) && rows() !== baseRows)
      rowsChanged.push(`${label}: ${rows()} not ${baseRows}`);
    if (secondRow && progress !== null && progress.scrollWidth > progress.clientWidth + 0.5) {
      progressCut.push(label);
    }
    inWindow();
    const bad = noticeProblem();
    if (bad !== "") problems.push(`${label}: ${bad}`);
  }
  reset();
  return {
    moved,
    out: [...new Set(out)],
    covered: [...new Set(covered)],
    shown: names.filter((name) => box(name) !== null),
    notice: problems.join("; "),
    rows: baseRows,
    rowsChanged,
    progressCut,
  };
}

/** What the board is when the header is measured: open, closed by the agent, or ended in this tab. */
type BoardState = "open" | "closed" | "ended";

/**
 * The controls that show at a size (EXPERIENCE.md, "A narrow or short window"). A closed session
 * has nothing to send or close, and a board that ended has no chat and no View, whose choices could
 * not act (threat model, T-4).
 */
const controlsShownAt = (width: number, state: BoardState = "open"): string[] =>
  [
    ...(width < 480 || state === "ended" ? [] : ["view"]),
    ...(state === "open" ? ["send-all"] : []),
    ...(width < 700 && state !== "ended" ? ["chat-toggle"] : []),
    "help",
    ...(state === "open" ? ["close"] : []),
  ].sort();

/**
 * The rows of the header where the window alone decides them, with the default tokens: one from
 * 1440 px wide, and in a window 900 px wide or more and under 520 px high; two between, the facts
 * under the controls. The network notice has a row of its own over the network. Below 900 px the
 * controls may need a row more, by the window's width.
 */
const rowsAt = (
  width: number,
  height: number,
  lan: boolean,
  state: BoardState = "open",
): number | undefined => {
  if (width < 900) return undefined;
  // An ended board shows no facts: the wordmark, the title and the controls are one row.
  const wide = state === "ended" || width >= 1440 || height < 520 ? 1 : 2;
  return wide + (lan ? 1 : 0);
};

/** One run of the sweep over every height and width; what failed, by size. */
async function sweepSizes(
  board: Board,
  options: { lan: boolean; checkRows: boolean; state: BoardState },
): Promise<string[]> {
  const { lan, checkRows, state } = options;
  const failures: string[] = [];
  for (const height of SWEEP_HEIGHTS) {
    for (const width of SWEEP_WIDTHS) {
      await board.page.setViewportSize({ width, height });
      const report = await board.page.evaluate(sweepHeader, lan);
      const at = `${width}x${height}`;
      if (report.moved.length > 0) failures.push(`${at} moved: ${report.moved.join(" | ")}`);
      if (report.out.length > 0) failures.push(`${at} outside: ${report.out.join(" ")}`);
      if (report.covered.length > 0) failures.push(`${at} covered: ${report.covered.join(" ")}`);
      if (report.notice !== "") failures.push(`${at} notice: ${report.notice}`);
      if (report.rowsChanged.length > 0)
        failures.push(`${at} rows changed: ${report.rowsChanged.join(" | ")}`);
      const wanted = controlsShownAt(width, state).join(" ");
      if ([...report.shown].sort().join(" ") !== wanted) {
        failures.push(`${at} shows ${[...report.shown].sort().join(" ")}, not ${wanted}`);
      }
      // Where the window alone decides the rows: one row from 1440 px, and when short and wide;
      // two between, with the progress whole, the worst there can be, in the second.
      const rows = rowsAt(width, height, lan, state);
      if (checkRows && rows !== undefined && report.rows !== rows) {
        failures.push(`${at} has ${report.rows} rows, not ${rows}`);
      }
      if (report.progressCut.length > 0) {
        failures.push(`${at} progress cut after: ${report.progressCut.join(" ")}`);
      }
    }
  }
  return failures;
}

describe("the header at every width (threat model, T-4, T-8)", () => {
  for (const network of ["loopback", "lan"] as const) {
    for (const [name, tokens] of [
      ["the default tokens", undefined],
      ["no spacing", NARROWEST],
      ["the widest tokens (Verdana, 24 letters in a theme name)", WIDEST],
      ["the widest tokens with a wider font", WIDEST_ZAPFINO],
      ["a face whose 8 is not its widest digit", BODONI],
    ] as const) {
      test.skipIf(
        (tokens === WIDEST_ZAPFINO && !FACES.has(SWEEP_FACES.tall)) ||
          (tokens === BODONI && !FACES.has(SWEEP_FACES.ornaments)),
      )(
        `on ${network} with ${name}, no text moves a control, every control is wholly in the window and not covered, no count changes the rows, and the network notice is whole`,
        async () => {
          if (tokens !== undefined) writeTokens(tokens);
          try {
            const board = await Board.open(world, await newAsk(world, `header-${network}`));
            if (tokens !== undefined && "themes" in tokens) {
              await until(
                async () =>
                  (await board.part("theme").locator('[role="menuitemradio"]').count()) === 6,
                "the added theme in the menu",
              );
              // The theme's name is in the View menu and sizes nothing in the header.
              await board.part("view").click();
              await board
                .part("theme")
                .locator(`[data-theme="${"W".repeat(24)}"]`)
                .click();
              await board.part("view").click();
            }
            if (network === "lan") await reachedOverNetwork(board.page);
            await installWorstProgress(board.page);
            const failures = await sweepSizes(board, {
              lan: network === "lan",
              checkRows: tokens === undefined,
              state: "open",
            });
            expect(failures).toEqual([]);
            await board.close();
          } finally {
            noTokens();
          }
        },
      );
    }
  }
});

describe("the header of a closed session and of an ended board (threat model, T-4, T-8)", () => {
  // The agent closed the session: the notice's box and the countdown show, and the header keeps
  // View, Help and the chat's button where it shows. The countdown is stopped, with the page's own
  // clock, so that it is still running at the last size of the sweep.
  const closedBoard = async (label: string) => {
    const context = await recordingContext(world.browser, "reduce");
    const ask = await newAsk(world, label);
    const board = await Board.open({ ...world, context }, ask, {
      before: (page) => page.clock.install(),
    });
    await world.session.update(ask.askId, [
      { action: "close", reason: "I have what I need. ".repeat(20) },
    ]);
    await until(() => board.shown("closing-bar"), "the countdown");
    let paused = false;
    for (const ahead of [20, 100, 400]) {
      const now = await board.page.evaluate(() => Date.now());
      try {
        await board.page.clock.pauseAt(now + ahead);
        paused = true;
        break;
      } catch (error) {
        if (!String(error).includes("fast-forward to the past")) throw error;
      }
    }
    expect(paused).toBe(true);
    return { board, context };
  };

  const endedBoard = async (label: string) => {
    const board = await Board.open(world, await newAsk(world, label));
    board.tell({ version: BOARD_PROTOCOL_VERSION, type: "discarded", reason: "session-exit" });
    await until(
      async () => (await board.part("root").getAttribute("data-ended")) === "discarded",
      "the board to end",
    );
    return { board, context: undefined };
  };

  for (const network of ["loopback", "lan"] as const) {
    for (const [name, tokens] of [
      ["the default tokens", undefined],
      ["the widest tokens (Verdana, 24 letters in a theme name)", WIDEST],
    ] as const) {
      for (const [state, make] of [
        ["closed", closedBoard],
        ["ended", endedBoard],
      ] as const) {
        test(`on ${network} with ${name}, a ${state} board's header keeps its controls in the window, uncovered and still, and the network notice its row`, async () => {
          if (tokens !== undefined) writeTokens(tokens);
          try {
            const { board, context } = await make(`header-${state}-${network}`);
            if (network === "lan") await reachedOverNetwork(board.page);
            await installWorstProgress(board.page);
            if (state === "closed") expect(await board.shown("closing-bar")).toBe(true);
            const failures = await sweepSizes(board, {
              lan: network === "lan",
              checkRows: tokens === undefined,
              state,
            });
            if (state === "closed") {
              // The countdown ran under every size: the notice's box is still there.
              expect(await board.shown("notice-box")).toBe(true);
              expect(await board.shown("closing-bar")).toBe(true);
            }
            expect(failures).toEqual([]);
            await board.close();
            await context?.close();
          } finally {
            noTokens();
          }
        }, 280_000);
      }
    }
  }
});
