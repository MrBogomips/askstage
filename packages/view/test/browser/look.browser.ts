// The look on the real board (Issue #31): the style sheets and fonts under the board page's policy,
// themes and modes, the token files, the list's two forms, the splitters, "Send n answers" (Issue
// #24), the question before closing (Issue #3), and the brand screens with and without motion
// (Issue #4). The T-4 layout rule with the look loaded is in authority-bar.browser.ts.

import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { BOARD_PROTOCOL_VERSION } from "@askstage/contract";
import type { Frame, Page } from "playwright";
import {
  Board,
  newAsk,
  post,
  reachedOverNetwork,
  recordingContext,
  shellSaid,
  sleep,
  startWorld,
  stopWorld,
  until,
  type World,
} from "./harness.ts";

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

/** The preferences are kept by the session process, so a test that needs the defaults asks for them. */
const defaults = async (board: Board) => {
  await board.request({
    type: "preferences",
    set: { theme: "Neutral", mode: "system", list: "auto", widths: { rail: 280, chat: 330 } },
  });
};

const answer = (value: unknown, summary = "Canary first") => ({
  askstage: 1,
  type: "answer",
  question: "rollout",
  value,
  summary,
});

/** The tokens the last `state` the page was sent carries. */
const pageTokens = async (frame: Frame): Promise<Record<string, string>> => {
  const last = (await shellSaid(frame)).filter((message) => message.type === "state").at(-1);
  return (last?.theme as { tokens: Record<string, string> } | undefined)?.tokens ?? {};
};

const rootAttribute = (page: Page, name: string) =>
  page.evaluate((attribute) => document.documentElement.getAttribute(attribute), name);
const screens = (page: Page, screen: string) =>
  page.locator(`.as-brand[data-screen="${screen}"]`).count();
const answered = async (board: Board) =>
  (await board.lastState()).questions.filter(
    (question: { status: string }) => question.status === "answered",
  ).length;
const dialog = (board: Board) => board.page.locator('[data-shell="list-dialog"]');
const listed = (board: Board) =>
  dialog(board)
    .locator('[data-shell="row"]')
    .evaluateAll((rows) => rows.map((row) => row.getAttribute("data-question")));

/** A board with one answer from a page and one typed in the shell, both ready and past the hold. */
async function boardWithTwoReady(label: string) {
  const ask = await newAsk(world, label);
  const board = await Board.open(world, ask);
  await board.select("retention");
  await board.page.click('[data-option="d30"]');
  await board.row("retention").waitFor();
  // The page's question is shown last, so its frame stays for the test to post from.
  await board.select("rollout");
  const frame = await board.readyFrame("rollout");
  await post(frame, answer({ order: ["canary", "all"] }));
  await board.row("rollout").waitFor();
  await until(
    async () => (await board.text("send-all")) === "Send 2 answers",
    "the header to count two answers",
  );
  await sleep(1_100);
  return { ask, board, frame };
}

describe("the look under the board page's policy", () => {
  test("the style sheets and both fonts load, and the policy is not broken", async () => {
    const board = await Board.open(world, await newAsk(world, "look-fonts"));
    const fonts = await board.page.evaluate(async () => {
      await document.fonts.load('16px "Hanken Grotesk"');
      await document.fonts.load('12px "Spline Sans Mono"');
      return {
        sans: document.fonts.check('16px "Hanken Grotesk"'),
        mono: document.fonts.check('12px "Spline Sans Mono"'),
        brand: getComputedStyle(document.querySelector('[data-shell="wordmark"]') as Element)
          .fontFamily,
        label: getComputedStyle(document.querySelector('[data-shell="page-head"]') as Element)
          .fontFamily,
        radius: getComputedStyle(document.querySelector('[data-shell="close"]') as Element)
          .borderRadius,
      };
    });
    expect(fonts.sans).toBe(true);
    expect(fonts.mono).toBe(true);
    expect(fonts.brand).toContain("Hanken Grotesk");
    expect(fonts.label).toContain("Spline Sans Mono");
    expect(fonts.radius).toBe("6px");
    expect(await board.violations()).toEqual([]);
    expect(world.requested.filter((url) => /\.woff2|fonts\./.test(url))).toEqual([]);
    await board.close();
  });
});

describe("themes and modes (FR-16)", () => {
  test("the selector lists the five themes; a choice and the switch change the root and reach the page", async () => {
    const board = await Board.open(world, await newAsk(world, "look-theme"));
    const frame = await board.readyFrame("guarantee");
    const options = await board
      .part("theme")
      .locator("option")
      .evaluateAll((all) => all.map((option) => option.textContent));
    expect(options).toEqual(["Neutral", "Violet", "Blue", "Green", "Rose"]);
    expect(await rootAttribute(board.page, "data-theme")).toBe("neutral");
    const system = await rootAttribute(board.page, "data-mode");

    await board.part("theme").selectOption("Violet");
    expect(await rootAttribute(board.page, "data-theme")).toBe("violet");
    const other = system === "dark" ? "light" : "dark";
    expect(await board.text("mode")).toBe(other === "dark" ? "Dark" : "Light");
    await board.part("mode").click();
    expect(await rootAttribute(board.page, "data-mode")).toBe(other);
    const ink = await board.page.evaluate(() =>
      getComputedStyle(document.documentElement).getPropertyValue("--ink-1").trim(),
    );
    await until(async () => {
      const last = (await shellSaid(frame)).filter((message) => message.type === "state").at(-1);
      const theme = last?.theme as { mode: string; tokens: Record<string, string> } | undefined;
      return theme?.mode === other && theme.tokens["ink-1"] === ink;
    }, "the page to be told the new theme");
    expect(await board.violations()).toEqual([]);
    await board.close();
  });

  test("the page is told the fonts, the radii and the spaces with the colours, and nothing the shell keeps fixed (Issue #61)", async () => {
    noTokens();
    const board = await Board.open(world, await newAsk(world, "look-tokens-default"));
    const frame = await board.readyFrame("guarantee");
    const tokens = await pageTokens(frame);
    expect(Object.keys(tokens).sort()).toEqual(
      [
        ...[
          "ground",
          "surface",
          "line",
          "edge",
          "text",
          "body",
          "muted",
          "warn",
          "ink-1",
          "on-ink",
        ],
        ...["font-sans", "font-mono", "font-brand", "radius-control", "radius-panel"],
        ...["space-1", "space-2", "space-3", "space-4", "space-5", "space-6"],
      ].sort(),
    );
    expect(tokens["font-sans"]).toBe('"Inter", system-ui, -apple-system, "Segoe UI", sans-serif');
    expect(tokens["font-mono"]).toBe(
      '"Spline Sans Mono", ui-monospace, "SFMono-Regular", "Menlo", monospace',
    );
    expect(tokens["font-brand"]).toBe('"Hanken Grotesk", system-ui, sans-serif');
    expect(tokens["radius-control"]).toBe("6px");
    expect(tokens["radius-panel"]).toBe("8px");
    expect([1, 2, 3, 4, 5, 6].map((n) => tokens[`space-${n}`])).toEqual([
      "4px",
      "8px",
      "12px",
      "16px",
      "20px",
      "24px",
    ]);
    // The font names, nothing that loads: no address, no file, no rule.
    for (const name of ["font-sans", "font-mono", "font-brand"]) {
      expect(tokens[name]).not.toMatch(/[(){};:@/\\]/);
    }
    await board.close();
  });
});

describe("the token files (FR-17)", () => {
  test("the project's file changes tokens and adds a theme; what it got wrong is said; without the file the look is the default again", async () => {
    writeTokens({
      tokens: { "radius-control": "2px", "radius-panel": "crimson" },
      themes: { Amber: { dark: { "ink-1": "#F5B942", "on-ink": "#18181B" } } },
    });
    try {
      const ask = await newAsk(world, "look-tokens");
      const board = await Board.open(world, ask);
      await until(
        async () => (await board.part("theme").locator("option").count()) === 6,
        "the added theme in the selector",
      );
      const radius = () =>
        board.page.evaluate(
          () =>
            getComputedStyle(document.querySelector('[data-shell="close"]') as Element)
              .borderRadius,
        );
      expect(await radius()).toBe("2px");
      expect(await board.shown("look-note")).toBe(true);
      expect(await board.text("look-note-summary")).toBe("Token files: 1 problem");
      const problem = await board.part("look-note-list").textContent();
      expect(problem).toContain("The project's token file, tokens.radius-panel");
      expect(problem).not.toContain("crimson");

      await board.part("theme").selectOption("Amber");
      await board.page.emulateMedia({ colorScheme: "dark" });
      await until(
        async () =>
          (await board.page.evaluate(() =>
            getComputedStyle(document.documentElement).getPropertyValue("--ink-1").trim(),
          )) === "#F5B942",
        "the added theme's ink",
      );
      expect(await board.violations()).toEqual([]);

      noTokens();
      await board.page.reload();
      await board.page.waitForSelector('[data-shell="question"]');
      await until(async () => (await radius()) === "6px", "the default radius back");
      expect(await board.shown("look-note")).toBe(false);
      await board.close();
    } finally {
      noTokens();
    }
  });

  test("a project file's fonts, radii and spaces reach the page, checked; a value that fails does not (Issue #61)", async () => {
    writeTokens({
      tokens: {
        "radius-control": "4px",
        "space-2": "12px",
        "font-sans": "Verdana",
        "space-3": "40px",
        "font-mono": "Courier New; color: red",
      },
    });
    try {
      const board = await Board.open(world, await newAsk(world, "look-tokens-page"));
      const frame = await board.readyFrame("guarantee");
      await until(
        async () => (await pageTokens(frame))["radius-control"] === "4px",
        "the file's radius",
      );
      const tokens = await pageTokens(frame);
      expect(tokens["space-2"]).toBe("12px");
      expect(tokens["font-sans"]).toBe('"Verdana"');
      // What the file got wrong never reached the shell's root, so the page has the default.
      expect(tokens["space-3"]).toBe("12px");
      expect(tokens["font-mono"]).toBe(
        '"Spline Sans Mono", ui-monospace, "SFMono-Regular", "Menlo", monospace',
      );
      expect(tokens["radius-panel"]).toBe("8px");
      expect(await board.violations()).toEqual([]);

      // The file goes and the board loads again: the page has the defaults.
      noTokens();
      await board.page.reload();
      await board.page.waitForSelector('[data-shell="question"]');
      const fresh = await board.readyFrame("guarantee");
      await until(
        async () => (await pageTokens(fresh))["radius-control"] === "6px",
        "the default radius back in the page",
      );
      expect((await pageTokens(fresh))["font-sans"]).toBe(
        '"Inter", system-ui, -apple-system, "Segoe UI", sans-serif',
      );
      await board.close();
    } finally {
      noTokens();
    }
  });

  test("the page is told again when a token changes on the root, with no other change (Issue #61)", async () => {
    noTokens();
    const board = await Board.open(world, await newAsk(world, "look-tokens-change"));
    const frame = await board.readyFrame("guarantee");
    await board.page.evaluate(() => {
      document.documentElement.style.setProperty("--radius-panel", "14px");
      document.documentElement.style.setProperty("--space-5", "22px");
      document.documentElement.style.setProperty("--font-brand", "Georgia, serif");
      // A value no file could set: the page is not told it.
      document.documentElement.style.setProperty("--space-6", "99px");
    });
    await until(
      async () => (await pageTokens(frame))["radius-panel"] === "14px",
      "the page to be told the new radius",
    );
    const tokens = await pageTokens(frame);
    expect(tokens["space-5"]).toBe("22px");
    expect(tokens["font-brand"]).toBe('"Georgia", serif');
    expect(tokens).not.toHaveProperty("space-6");
    await board.close();
  });
});

describe("the question list's two forms (FR-7)", () => {
  test("three topics show as a rail; the switch gives the strip and back, and a step selects", async () => {
    const board = await Board.open(world, await newAsk(world, "look-list"));
    expect(await rootAttribute(board.page, "data-list")).toBe("rail");
    expect(await board.shown("list")).toBe(true);
    expect(await board.text("list-form")).toBe("Strip");

    await board.part("list-form").click();
    expect(await rootAttribute(board.page, "data-list")).toBe("strip");
    expect(await board.shown("strip")).toBe(true);
    expect(await board.shown("list")).toBe(false);
    expect(await board.part("strip").locator('[data-shell="question"]').count()).toBe(4);
    await board.select("retention");
    expect(await board.text("page-head")).toContain("Plain question");
    expect(
      await board.part("strip").locator('[aria-current="true"]').getAttribute("data-question"),
    ).toBe("retention");

    await board.part("list-form").click();
    expect(await rootAttribute(board.page, "data-list")).toBe("rail");
    expect(await board.part("list").locator('[data-shell="question"]').count()).toBe(4);
    await board.close();
  });

  test("one topic and two questions show as a strip by the shell's own choice", async () => {
    const ask = await world.session.ask({
      askId: "look-few-1",
      questions: [
        { id: "a", title: "First", plain: { text: "One?", free: true } },
        { id: "b", title: "Second", plain: { text: "Two?", free: true } },
      ],
    });
    const board = await Board.open(world, ask);
    await defaults(board);
    await until(
      async () => (await rootAttribute(board.page, "data-list")) === "strip",
      "the strip by the shell's own choice",
    );
    expect(await board.text("list-form")).toBe("Rail");
    await board.close();
  });

  test("the steps of the questions the shown page answers are marked together", async () => {
    const board = await Board.open(world, await newAsk(world, "look-shown"));
    await board.part("list-form").click();
    const shown = () =>
      board
        .part("strip")
        .locator("[data-shown]")
        .evaluateAll((steps) => steps.map((step) => step.getAttribute("data-question")));
    await board.select("retries");
    expect(await shown()).toEqual(["guarantee", "retries"]);
    await board.select("retention");
    expect(await shown()).toEqual(["retention"]);
    await board.close();
  });
});

describe("the first showing", () => {
  test("the board is hidden until its look is known, and shown from then on", async () => {
    const board = await Board.open(world, await newAsk(world, "look-first"));
    await until(
      () => board.page.evaluate(() => !document.body.hasAttribute("data-starting")),
      "the board to show",
    );
    expect(await board.shown("close")).toBe(true);
    await board.close();
  });

  test("with no board at all, what the shell has to say still shows", async () => {
    const ask = await newAsk(world, "look-no-socket");
    const page = await world.context.newPage();
    // The session process does not answer: the socket closes before any board comes.
    await page.routeWebSocket(/\/ws\//, (socket) => socket.close());
    await page.goto(ask.board);
    const hidden = () =>
      page.evaluate(
        () =>
          getComputedStyle(document.querySelector('[data-shell="root"]') as HTMLElement)
            .visibility === "hidden",
      );
    expect(await hidden()).toBe(true);
    await until(async () => !(await hidden()), "the page to show", 5_000);
    await page.close();
  });
});

// ---- The header at every width (threat model, T-4, T-8; shell-seams.md, Layout rule) ----
//
// One rule for this machine and for a board reached over the network: the header wraps by the
// window and the controls alone, so no control moves when a text changes and none leaves the window.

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
// A font that is far wider than any text face; where it is missing the face falls back, harmlessly.
const WIDEST_ZAPFINO = { ...WIDEST, tokens: { ...WIDEST.tokens, "font-sans": '"Zapfino"' } };
const NARROWEST = {
  tokens: { "space-1": "0px", "space-2": "0px", "space-3": "0px", "space-4": "0px" },
};

const SWEEP_WIDTHS = [
  ...Array.from({ length: 33 }, (_, step) => 320 + step * 40),
  479,
  481,
  699,
  701,
  899,
  901,
].sort((a, b) => a - b);
const SWEEP_HEIGHTS = [720, 420];

type SweepReport = {
  readonly moved: readonly string[];
  readonly out: readonly string[];
  readonly shown: readonly string[];
  readonly notice: string;
  readonly header: number;
};

/**
 * One synchronous run in the page at its present size: the header's controls as they are, then
 * again after each text that may change (the connection's words, the status, the title, the
 * progress, the count of ready answers) and after all of them at once. Reports what moved, what is
 * not wholly in the window, and which controls show or not.
 */
function sweepHeader(lan: boolean): SweepReport {
  const part = (name: string) => document.querySelector<HTMLElement>(`[data-shell="${name}"]`);
  const names = ["theme", "mode", "list-form", "send-all", "chat-toggle", "help", "close"];
  const box = (name: string) => {
    const rect = part(name)?.getBoundingClientRect();
    return rect === undefined || rect.width === 0 || rect.height === 0
      ? null
      : [rect.x, rect.y, rect.width, rect.height].map((n) => Math.round(n * 10) / 10);
  };
  const boxes = () => names.map((name) => JSON.stringify(box(name)));
  const connection = part("connection");
  const statusText = part("status-text");
  const title = part("title");
  const progress = part("progress");
  const sendAll = part("send-all");
  const saved = {
    connection: connection?.textContent ?? "",
    hidden: connection?.hidden ?? true,
    status: statusText?.textContent ?? "",
    title: [...(title?.childNodes ?? [])].map((node) => node.cloneNode(true)),
    progress: progress?.textContent ?? "",
    send: sendAll?.textContent ?? "",
    unread: part("chat-toggle")?.hasAttribute("data-unread") ?? false,
  };
  const LONG = "Long words from the agent ".repeat(8);
  const bdi = (text: string) => Object.assign(document.createElement("bdi"), { textContent: text });
  const reset = () => {
    if (connection) {
      connection.hidden = saved.hidden;
      connection.textContent = saved.connection;
    }
    if (statusText) statusText.textContent = saved.status;
    title?.replaceChildren(...saved.title.map((node) => node.cloneNode(true)));
    if (progress) progress.textContent = saved.progress;
    if (sendAll) sendAll.textContent = saved.send;
    part("chat-toggle")?.toggleAttribute("data-unread", saved.unread);
  };
  const say = {
    connection: () => {
      if (!connection) return;
      connection.hidden = false;
      connection.textContent = "Connection lost: trying again…";
    },
    status: () => {
      if (statusText) statusText.textContent = LONG;
    },
    statusShort: () => {
      if (statusText) statusText.textContent = "W";
    },
    title: () => title?.replaceChildren(bdi(LONG)),
    titleShort: () => title?.replaceChildren(bdi("T")),
    progress: () => {
      if (progress) progress.textContent = LONG;
    },
    count: () => {
      if (sendAll) sendAll.textContent = "Send 12 answers";
    },
    unread: () => part("chat-toggle")?.toggleAttribute("data-unread", true),
    one: () => {
      if (sendAll) sendAll.textContent = "Send 1 answer";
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
  const moved: string[] = [];
  const out: string[] = [];
  const problems: string[] = [];
  const inWindow = () => {
    for (const name of names) {
      const at = box(name);
      if (at === null) continue;
      const [x = 0, y = 0, width = 0, height = 0] = at;
      if (x < 0 || y < 0 || x + width > innerWidth + 0.5 || y + height > innerHeight + 0.5) {
        out.push(name);
      }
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
    ["count", say.count],
    ["one", say.one],
    ["unread", say.unread],
    ["all", all],
  ];
  for (const [label, change] of runs) {
    reset();
    change();
    const now = boxes();
    const differing = names.filter((_, index) => now[index] !== base[index]);
    if (differing.length > 0) moved.push(`${label}: ${differing.join(" ")}`);
    inWindow();
    const bad = noticeProblem();
    if (bad !== "") problems.push(`${label}: ${bad}`);
  }
  reset();
  return {
    moved,
    out: [...new Set(out)],
    shown: names.filter((name) => box(name) !== null),
    notice: problems.join("; "),
    header: Math.round(part("header")?.getBoundingClientRect().height ?? 0),
  };
}

/** The controls that show at a size (EXPERIENCE.md, "A narrow or short window"). */
const controlsShownAt = (width: number, height: number): string[] =>
  [
    ...(width < 480 || (width < 700 && height < 520) ? [] : ["theme", "mode"]),
    ...(width < 480 ? [] : ["list-form"]),
    "send-all",
    ...(width < 700 ? ["chat-toggle"] : []),
    "help",
    "close",
  ].sort();

describe("the header at every width (threat model, T-4, T-8)", () => {
  for (const network of ["loopback", "lan"] as const) {
    for (const [name, tokens] of [
      ["the default tokens", undefined],
      ["no spacing", NARROWEST],
      ["the widest tokens (Verdana, 24 letters in a theme name)", WIDEST],
      ["the widest tokens with a wider font", WIDEST_ZAPFINO],
    ] as const) {
      test(`on ${network} with ${name}, no text moves a control, every control is wholly in the window, and the network notice is whole`, async () => {
        if (tokens !== undefined) writeTokens(tokens);
        try {
          const board = await Board.open(world, await newAsk(world, `header-${network}`));
          if (tokens !== undefined && "themes" in tokens) {
            await until(
              async () => (await board.part("theme").locator("option").count()) === 6,
              "the added theme in the selector",
            );
            await board.part("theme").selectOption("W".repeat(24));
          }
          if (network === "lan") await reachedOverNetwork(board.page);
          const failures: string[] = [];
          for (const height of SWEEP_HEIGHTS) {
            for (const width of SWEEP_WIDTHS) {
              await board.page.setViewportSize({ width, height });
              const report = await board.page.evaluate(sweepHeader, network === "lan");
              const at = `${width}x${height}`;
              if (report.moved.length > 0)
                failures.push(`${at} moved: ${report.moved.join(" | ")}`);
              if (report.out.length > 0) failures.push(`${at} outside: ${report.out.join(" ")}`);
              if (report.notice !== "") failures.push(`${at} notice: ${report.notice}`);
              const wanted = controlsShownAt(width, height).join(" ");
              if ([...report.shown].sort().join(" ") !== wanted) {
                failures.push(`${at} shows ${[...report.shown].sort().join(" ")}, not ${wanted}`);
              }
              // A header of one row where the controls fit in one: the title and the progress
              // do not push the controls down (loopback, default tokens, from 901 px up).
              if (
                network === "loopback" &&
                tokens === undefined &&
                width >= 1001 &&
                height === 720
              ) {
                if (report.header >= 70) failures.push(`${at} header ${report.header}px high`);
              }
            }
          }
          expect(failures).toEqual([]);
          await board.close();
        } finally {
          noTokens();
        }
      });
    }
  }
});

describe("resizing (FR-8)", () => {
  test("a splitter moves with the arrow keys, 16 px a press, within its range", async () => {
    const board = await Board.open(world, await newAsk(world, "look-split"));
    await board.page.setViewportSize({ width: 1600, height: 800 });
    await defaults(board);
    await until(
      async () => (await rootAttribute(board.page, "data-list")) === "rail",
      "the rail of the defaults",
    );
    const width = async () => Math.round((await board.part("list").boundingBox())?.width ?? 0);
    const before = await width();
    await board.part("list-splitter").focus();
    await board.page.keyboard.press("ArrowRight");
    await board.page.keyboard.press("ArrowRight");
    expect(await width()).toBe(before + 32);
    expect(await board.part("list-splitter").getAttribute("aria-valuenow")).toBe(
      String(before + 32),
    );
    // By the pointer: the list follows the drag, and the splitter says the width it has.
    const grip = await board.part("list-splitter").boundingBox();
    if (grip === null) throw new Error("no splitter");
    const from = { x: grip.x + grip.width / 2, y: grip.y + grip.height / 2 };
    await board.page.mouse.move(from.x, from.y);
    await board.page.mouse.down();
    await board.page.mouse.move(from.x + 40, from.y, { steps: 4 });
    await board.page.mouse.up();
    expect(await width()).toBe(before + 72);
    expect(await board.part("list-splitter").getAttribute("aria-valuenow")).toBe(
      String(before + 72),
    );
    for (let press = 0; press < 20; press += 1) await board.page.keyboard.press("ArrowLeft");
    expect(await width()).toBe(190);
    const chat = async () => Math.round((await board.part("chat").boundingBox())?.width ?? 0);
    const chatBefore = await chat();
    await board.part("chat-splitter").focus();
    await board.page.keyboard.press("ArrowLeft");
    expect(await chat()).toBe(chatBefore + 16);
    await board.close();
  });
});

describe('"Send n answers" in the header (Issue #24; threat model, T-4)', () => {
  test("it lists every ready answer with its mark of origin and its value, and sends what it listed", async () => {
    const { board } = await boardWithTwoReady("look-send");
    await board.part("send-all").click();
    await dialog(board).waitFor();
    expect(await listed(board)).toEqual(["rollout", "retention"]);
    const origins = await dialog(board)
      .locator('[data-shell="origin"]')
      .evaluateAll((marks) => marks.map((mark) => mark.textContent));
    expect(origins).toEqual(["Produced by the page", "Typed in the shell"]);
    await dialog(board).locator('[data-question="rollout"] summary').click();
    expect(
      await dialog(board)
        .locator('[data-question="rollout"] [data-shell="value-text"]')
        .textContent(),
    ).toContain('"canary"');
    expect(await dialog(board).locator('[data-shell="list-held"]').isVisible()).toBe(false);
    expect(await answered(board)).toBe(0);
    await dialog(board).locator('[data-shell="list-send"]').click();
    await until(async () => (await answered(board)) === 2, "both answers sent");
    expect(await board.text("send-all")).toBe("Send 0 answers");
    expect(await board.part("send-all").isDisabled()).toBe(true);
    await board.close();
  });

  test("an answer a page changed a moment ago is left out and named; Cancel sends nothing", async () => {
    const { board, frame } = await boardWithTwoReady("look-hold");
    await post(frame, answer({ order: ["all"] }, "Everyone at once"));
    await until(
      async () => (await board.draftOf("rollout"))?.summary === "Everyone at once",
      "the new answer",
    );
    await board.part("send-all").click();
    await dialog(board).waitFor();
    expect(await listed(board)).toEqual(["retention"]);
    const held = await dialog(board).locator('[data-shell="list-held"]').textContent();
    expect(held).toContain("a page changed them a moment ago");
    expect(held).toContain("Rollout order");
    expect(await dialog(board).locator('[data-shell="list-send"]').textContent()).toBe(
      "Send 1 answer",
    );
    await dialog(board).locator('[data-shell="list-cancel"]').click();
    await sleep(300);
    expect(await answered(board)).toBe(0);
    await board.close();
  });

  test("a tab that comes back into view holds a page's answers again, in the bar and in the header's Send (T-4)", async () => {
    const { board } = await boardWithTwoReady("look-tab-back");
    const held = () => board.part("send").getAttribute("aria-disabled");
    expect(await held()).not.toBe("true");
    // The tab was hidden and is in view again: what a page handed over was not seen meanwhile.
    await board.page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
    expect(await held()).toBe("true");
    await board.part("send-all").click();
    await dialog(board).waitFor();
    // The answer typed in the shell is listed; the page's is left out and named.
    expect(await listed(board)).toEqual(["retention"]);
    expect(await board.shown("list-held")).toBe(true);
    await dialog(board).locator('[data-shell="list-cancel"]').click();
    await sleep(1_100);
    expect(await held()).not.toBe("true");
    await board.close();
  });

  test("an answer that changes while the list is open is not sent: the session refuses the stale one and nothing goes", async () => {
    const { board, frame } = await boardWithTwoReady("look-stale");
    await board.part("send-all").click();
    await dialog(board).waitFor();
    await post(frame, answer({ order: ["nobody"] }, "Swapped under the list"));
    await until(
      async () => (await board.draftOf("rollout"))?.summary === "Swapped under the list",
      "the swapped answer",
    );
    // The list does not change under the user's eyes.
    expect(await dialog(board).locator('[data-question="rollout"]').textContent()).toContain(
      "Canary first",
    );
    await dialog(board).locator('[data-shell="list-send"]').click();
    await until(async () => (await board.text("send-note")).includes("Not sent"), "the notice");
    expect(await board.text("send-note")).toContain("changed while the list was open");
    expect(await answered(board)).toBe(0);
    await board.close();
  });
});

describe("closing with answers ready and not sent asks first (Issue #3)", () => {
  test("Cancel keeps the session; Close without sending closes it and the answers are discarded", async () => {
    const { board } = await boardWithTwoReady("look-close");
    await board.part("close").click();
    await dialog(board).waitFor();
    expect(await dialog(board).locator(".as-dialog-title").textContent()).toBe(
      "Send 2 ready answers before closing?",
    );
    expect(await listed(board)).toEqual(["rollout", "retention"]);
    // Focus starts on Cancel, and Escape means Cancel.
    expect(
      await board.page.evaluate(() => document.activeElement?.getAttribute("data-shell")),
    ).toBe("list-cancel");
    await board.page.keyboard.press("Escape");
    await sleep(300);
    expect((await board.lastState()).closed).toBeUndefined();

    await board.part("close").click();
    await dialog(board).locator('[data-shell="list-close"]').click();
    await until(async () => (await board.lastState()).closed !== undefined, "the session closed");
    expect((await board.lastState()).closed).toMatchObject({ by: "user", discardedDrafts: 2 });
    expect(await answered(board)).toBe(0);
    await board.close();
  });

  test("Send and close sends the listed answers, then closes", async () => {
    const { board } = await boardWithTwoReady("look-send-close");
    await board.part("close").click();
    await dialog(board).locator('[data-shell="list-send"]').click();
    await until(async () => (await board.lastState()).closed !== undefined, "the session closed");
    expect(await answered(board)).toBe(2);
    expect((await board.lastState()).closed).toMatchObject({ by: "user", discardedDrafts: 0 });
    // The closing screen counts what was sent: two answers, and the two pages of the ask.
    const figures = board.page.locator('.as-brand[data-screen="closing"] .as-figure');
    await figures.first().waitFor();
    expect(
      await figures.evaluateAll((all) =>
        all.slice(0, 2).map((each) => each.querySelector(".as-figure-value")?.textContent),
      ),
    ).toEqual(["2", "2"]);
    await board.close();
  });

  test("a Send the session refuses closes nothing", async () => {
    const { board, frame } = await boardWithTwoReady("look-refused-close");
    await board.part("close").click();
    await dialog(board).waitFor();
    await post(frame, answer({ order: ["nobody"] }, "Swapped under the question"));
    await until(
      async () => (await board.draftOf("rollout"))?.summary === "Swapped under the question",
      "the swapped answer",
    );
    await dialog(board).locator('[data-shell="list-send"]').click();
    await until(async () => (await board.text("send-note")).includes("Not sent"), "the notice");
    await sleep(300);
    expect((await board.lastState()).closed).toBeUndefined();
    expect(await answered(board)).toBe(0);
    await board.close();
  });

  test("with nothing ready, Close closes at once", async () => {
    const board = await Board.open(world, await newAsk(world, "look-close-empty"));
    await board.part("close").click();
    await until(async () => (await board.lastState()).closed !== undefined, "the session closed");
    expect(await dialog(board).count()).toBe(0);
    await board.close();
  });
});

describe("the closing screen (FR-13, FR-14)", () => {
  test("the user closes: the screen says why, counts what was sent, and the board under it is inert", async () => {
    const board = await Board.open(world, await newAsk(world, "look-closing"));
    await board.part("close").click();
    await board.page.locator('.as-brand[data-screen="closing"]').waitFor();
    const screen = board.page.locator('.as-brand[data-screen="closing"]');
    expect(await screen.locator(".as-reason").textContent()).toBe(
      "You closed the session. 4 questions stay open: your agent knows they are not answered.",
    );
    expect(
      await screen.locator("a").evaluateAll((links) => links.map((a) => a.getAttribute("href"))),
    ).toEqual(["https://github.com/MrBogomips/askstage", "https://mrbogomips.github.io/askstage/"]);
    expect(
      await board.page.evaluate(
        () => (document.querySelector('[data-shell="root"]') as HTMLElement).inert,
      ),
    ).toBe(true);
    const raised = await board.page.evaluate(
      () =>
        new Promise<string>((resolve) => {
          document
            .querySelector('[data-shell="root"]')
            ?.addEventListener("askstage:help", (event) =>
              resolve((event as CustomEvent<{ action: string }>).detail.action),
            );
          const buttons = [...document.querySelectorAll(".as-brand button")] as HTMLElement[];
          buttons.find((button) => button.textContent === "Report a bug")?.click();
        }),
    );
    expect(raised).toBe("bug");
    expect(await board.violations()).toEqual([]);
    await board.close();
  });

  test("the agent closes while the list of answers is open: the list goes and nothing is sent", async () => {
    const { ask, board } = await boardWithTwoReady("look-close-under-list");
    await board.part("send-all").click();
    await dialog(board).waitFor();
    await world.session.update(ask.askId, [{ action: "close", reason: "Enough." }]);
    await until(async () => (await dialog(board).count()) === 0, "the list to go");
    expect(await answered(board)).toBe(0);
    expect(board.sent("send")).toBe(0);
    await board.close();
  });

  test("the closing screen counts the board as last drawn, not as it was when the countdown began", async () => {
    const ask = await newAsk(world, "look-late-state");
    const board = await Board.open(world, ask);
    await world.session.update(ask.askId, [{ action: "close", reason: "I have what I need." }]);
    await until(() => board.shown("closing-bar"), "the countdown");
    // A later drawing of the closed board, with one answer more counted as sent.
    const state = board.lastState();
    board.tell({
      ...state,
      questions: state.questions.map((question: { id: string }) =>
        question.id === "retention"
          ? {
              ...question,
              status: "answered",
              answer: { value: "d30", summary: "30 days", source: "plain" },
            }
          : question,
      ),
    });
    await until(async () => (await board.text("progress")).startsWith("1 of 4"), "the later state");
    await board.part("closing-now").click();
    const first = board.page.locator('.as-brand[data-screen="closing"] .as-figure-value').first();
    await first.waitFor();
    expect(await first.textContent()).toBe("1");
    await board.close();
  });

  test("the agent closes: the notice stays with a countdown; Keep it on screen stops it, Close now shows the screen", async () => {
    const ask = await newAsk(world, "look-agent-closes");
    const board = await Board.open(world, ask);
    await world.session.update(ask.askId, [{ action: "close", reason: "I have what I need." }]);
    await until(() => board.shown("closing-bar"), "the countdown");
    expect(await board.text("closing-countdown")).toMatch(/^Closing in 1[45] s$/);
    expect(await board.text("notice")).toContain("I have what I need.");
    expect(await screens(board.page, "closing")).toBe(0);
    await board.part("closing-keep").click();
    expect(await board.text("closing-countdown")).toBe("Kept on screen");
    expect(await board.shown("closing-keep")).toBe(false);
    await sleep(1_300);
    expect(await board.text("closing-countdown")).toBe("Kept on screen");
    await board.part("closing-now").click();
    await board.page.locator('.as-brand[data-screen="closing"]').waitFor();
    expect(
      await board.page.locator('.as-brand[data-screen="closing"] .as-reason').textContent(),
    ).toBe("Your agent has what it needs and is back at work.");
    await board.close();
  });
});

// ---- Paths of the brand screens that end differently (Issue #36) ----

// The page's clock of a board is driven by the test: the countdown of 15 s and the activation screen's
// 1.4 s are not waited for. A clock is the context's, so each of these boards has a context of its own.
const clockedBoard = async (label: string, motion: "reduce" | "no-preference") => {
  const context = await recordingContext(world.browser, motion);
  const board = await Board.open({ ...world, context }, await newAsk(world, label), {
    before: (page) => page.clock.install(),
  });
  // Stopped a moment on: from here the page's time moves only when the test says so. The moment
  // must still be ahead when the call lands, which on a slow machine takes longer: try further on.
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

/** The board ends in this tab: another tab takes it over (`moved`) or the session discards it. */
const endBoard = async (board: Board, how: "moved" | "discarded") => {
  if (how === "discarded") {
    board.tell({ version: BOARD_PROTOCOL_VERSION, type: "discarded", reason: "session-exit" });
  } else {
    const other = await world.context.newPage();
    await other.goto(board.ask.board);
    await other.waitForSelector('[data-shell="question"]', { state: "attached" });
    await other.close();
  }
  await until(
    async () => (await board.part("root").getAttribute("data-ended")) === how,
    `the board to end as ${how}`,
  );
};

const NOTICES = {
  moved: "This board is open in another tab.",
  discarded: "This session is over",
} as const;

describe("the closing countdown reaches zero (FR-13)", () => {
  test("it counts down by itself and the closing screen shows at zero, with no click", async () => {
    const { board, context } = await clockedBoard("look-countdown", "reduce");
    await world.session.update(board.ask.askId, [{ action: "close", reason: "All set." }]);
    await until(() => board.shown("closing-bar"), "the countdown");
    expect(await board.text("closing-countdown")).toBe("Closing in 15 s");
    await board.page.clock.runFor(1_000);
    expect(await board.text("closing-countdown")).toBe("Closing in 14 s");
    await board.page.clock.runFor(13_000);
    expect(await board.text("closing-countdown")).toBe("Closing in 1 s");
    expect(await screens(board.page, "closing")).toBe(0);
    await board.page.clock.runFor(1_000);
    await board.page.locator('.as-brand[data-screen="closing"]').waitFor();
    expect(await board.shown("closing-bar")).toBe(false);
    expect(await board.page.locator(".as-reason").textContent()).toBe(
      "Your agent has what it needs and is back at work.",
    );
    // Nobody clicked: the countdown alone did it.
    expect(board.sent("close")).toBe(0);
    await context.close();
  });
});

describe("a close by askstage itself (FR-13)", () => {
  test("the agent that asked finishes: the board says so, and the closing screen follows the countdown", async () => {
    const agent = { agent_id: "c4d1e9a07b3f2685", agent_type: "code-reviewer" };
    const ask = await world.session.askAsSubagent(
      {
        askId: "look-agent-finished-1",
        title: "A reviewer asks",
        questions: [
          { id: "a", title: "First", plain: { text: "One?", free: true } },
          { id: "b", title: "Second", plain: { text: "Two?", free: true } },
        ],
      },
      agent,
    );
    const board = await Board.open(world, ask);
    await world.session.subagentFinishes(agent);
    await until(async () => (await board.lastState()).closed !== undefined, "the session closed");
    expect((await board.lastState()).closed).toMatchObject({ by: "askstage" });
    // As built, a close the user did not make runs the countdown first, whoever made it.
    await until(() => board.shown("closing-bar"), "the countdown");
    expect(await board.text("closing-countdown")).toMatch(/^Closing in 1[45] s$/);
    expect(await screens(board.page, "closing")).toBe(0);
    await board.part("closing-now").click();
    await board.page.locator('.as-brand[data-screen="closing"]').waitFor();
    expect(await board.page.locator(".as-reason").textContent()).toBe(
      "The agent that asked has finished: the session is over.",
    );
    await board.close();
  });
});

describe("a board that ends under a screen or a list (EXPERIENCE.md, Closing)", () => {
  for (const how of ["moved", "discarded"] as const) {
    test(`${how} while the activation screen is up: the screen goes and the notice shows alone`, async () => {
      const { board, context } = await clockedBoard(`look-end-activation-${how}`, "no-preference");
      expect(await screens(board.page, "activation")).toBe(1);
      await endBoard(board, how);
      expect(await screens(board.page, "activation")).toBe(0);
      expect(await board.page.locator(".as-brand").count()).toBe(0);
      expect(await board.text("ended")).toContain(NOTICES[how]);
      expect(await board.shown("ended")).toBe(true);
      expect(
        await board.page.evaluate(
          () => (document.querySelector('[data-shell="root"]') as HTMLElement).inert,
        ),
      ).toBe(false);
      // The screen does not come back when the time it was waiting for passes.
      await board.page.clock.runFor(3_000);
      expect(await board.page.locator(".as-brand").count()).toBe(0);
      expect(board.sent("send")).toBe(0);
      await context.close();
    });

    test(`${how} while the closing countdown runs: no countdown, no closing screen, the notice alone`, async () => {
      const { board, context } = await clockedBoard(`look-end-countdown-${how}`, "reduce");
      await world.session.update(board.ask.askId, [{ action: "close", reason: "All set." }]);
      await until(() => board.shown("closing-bar"), "the countdown");
      await endBoard(board, how);
      expect(await board.shown("closing-bar")).toBe(false);
      expect(await board.text("ended")).toContain(NOTICES[how]);
      await board.page.clock.runFor(20_000);
      expect(await screens(board.page, "closing")).toBe(0);
      expect(await board.page.locator(".as-brand").count()).toBe(0);
      expect(await board.shown("ended")).toBe(true);
      await context.close();
    });

    test(`${how} while the list of answers is open: the list is closed and nothing is sent`, async () => {
      const { board } = await boardWithTwoReady(`look-end-list-${how}`);
      await board.part("send-all").click();
      await dialog(board).waitFor();
      await endBoard(board, how);
      await until(async () => (await dialog(board).count()) === 0, "the list to go");
      expect(await board.text("ended")).toContain(NOTICES[how]);
      expect(await board.page.locator(".as-brand").count()).toBe(0);
      expect(board.sent("send")).toBe(0);
      expect(await answered(board)).toBe(0);
      await board.close();
    });
  }
});

describe("the activation screen and motion (FR-15; Issue #4)", () => {
  const openWithMotion = async (label: string) => {
    const context = await recordingContext(world.browser, "no-preference");
    const ask = await newAsk(world, label);
    const board = await Board.open({ ...world, context }, ask);
    return { board, context };
  };

  test("with motion it shows the prompt, and a key lifts it at once, leaving focus on the list", async () => {
    const { board, context } = await openWithMotion("look-activation");
    expect(await screens(board.page, "activation")).toBe(1);
    expect(await board.page.locator(".as-brand .as-visually-hidden").first().textContent()).toBe(
      "~/askstage $ 4 questions from your agent",
    );
    await board.page.keyboard.press("Space");
    await until(async () => (await screens(board.page, "activation")) === 0, "the screen to lift");
    const focus = await board.page.evaluate(() => ({
      part: document.activeElement?.getAttribute("data-shell"),
      current: document.activeElement?.getAttribute("aria-current"),
    }));
    expect(focus).toEqual({ part: "question", current: "true" });
    // The key that lifted the screen did nothing else: nothing closed, nothing was sent.
    expect((await board.lastState()).closed).toBeUndefined();
    expect(board.sent("close")).toBe(0);
    expect(board.sent("send")).toBe(0);
    expect(await board.violations()).toEqual([]);
    await context.close();
  });

  test("a second click while the screen lifts reaches no control of the board (threat model, T-4)", async () => {
    for (const target of ["close", "decline"]) {
      const { board, context } = await openWithMotion(`look-activation-${target}`);
      const box = await board.part(target).boundingBox();
      if (box === null) throw new Error(`no ${target}`);
      const inert = () =>
        board.page.evaluate(
          () => (document.querySelector('[data-shell="root"]') as HTMLElement).inert,
        );
      expect(await screens(board.page, "activation")).toBe(1);
      expect(await inert()).toBe(true);
      // The first click lifts the screen; the second, at once and where the control is, is the
      // one a user makes who clicks twice to get past the screen.
      const at = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
      await board.page.mouse.click(at.x, at.y);
      await board.page.mouse.click(at.x, at.y);
      await sleep(150);
      await board.page.mouse.click(at.x, at.y);
      expect(await inert()).toBe(true);
      await until(async () => (await screens(board.page, "activation")) === 0, "the screen gone");
      expect(await inert()).toBe(false);
      await sleep(300);
      expect((await board.lastState()).closed).toBeUndefined();
      expect(board.sent("close")).toBe(0);
      expect(board.sent("decline")).toBe(0);
      await context.close();
    }
  });

  test("an answer a page hands over under the screen is held from when the board comes into view", async () => {
    const context = await recordingContext(world.browser, "no-preference");
    const file = world.session.copyPage("hold-probe.html", `${import.meta.dir}/pages/probe.html`);
    const ask = await world.session.ask({
      askId: "look-activation-hold-1",
      questions: [
        { id: "rollout", title: "Rollout order", topic: "Planning" },
        { id: "other", title: "Another", topic: "Data", plain: { text: "Which?", free: true } },
      ],
      pages: [{ file, questions: ["rollout"] }],
    });
    const board = await Board.open({ ...world, context }, ask);
    const frame = await board.readyFrame("rollout");
    await post(frame, answer({ order: ["canary", "all"] }));
    await board.row("rollout").waitFor({ state: "attached" });
    const painted = Date.now();
    await until(async () => (await screens(board.page, "activation")) === 0, "the screen gone");
    // Past the hold counted from the painting under the screen, and inside the one counted from
    // the showing: Send is still held, and the header's Send leaves the answer out and names it.
    await sleep(Math.max(0, painted + 1_100 - Date.now()));
    const seen = await board.page.evaluate(() => {
      const part = (name: string) => document.querySelector(`[data-shell="${name}"]`);
      const held = part("send")?.getAttribute("aria-disabled");
      (part("send-all") as HTMLButtonElement).click();
      return {
        held,
        leftOut: (part("list-held") as HTMLElement | null)?.hidden === false,
        listed: document.querySelectorAll('[data-shell="list-dialog"] [data-shell="row"]').length,
      };
    });
    expect(seen).toEqual({ held: "true", leftOut: true, listed: 0 });
    expect(board.sent("send")).toBe(0);
    await context.close();
  });

  test("a look that comes after the 300 ms wait and says animation off lifts the screen at once (Issue #35)", async () => {
    writeTokens({ tokens: { animation: "off" } });
    try {
      const context = await recordingContext(world.browser, "no-preference");
      const file = world.session.copyPage(
        "late-look-probe.html",
        `${import.meta.dir}/pages/probe.html`,
      );
      const ask = await world.session.ask({
        askId: "look-late-look-1",
        questions: [
          { id: "rollout", title: "Rollout order", topic: "Planning" },
          { id: "other", title: "Another", topic: "Data", plain: { text: "Which?", free: true } },
        ],
        pages: [{ file, questions: ["rollout"] }],
      });
      // The session's look is held back: the board starts with the default look after its wait.
      const board = await Board.open({ ...world, context }, ask, { held: ["look"] });
      expect(await screens(board.page, "activation")).toBe(1);
      expect(await rootAttribute(board.page, "data-animation")).not.toBe("off");
      const frame = await board.readyFrame("rollout");
      await post(frame, answer({ order: ["canary", "all"] }));
      await board.row("rollout").waitFor({ state: "attached" });
      const painted = Date.now();
      expect(await screens(board.page, "activation")).toBe(1);
      const phase = () =>
        board.page.locator('.as-brand[data-screen="activation"]').getAttribute("data-phase");
      expect(await phase()).toBe("run");

      board.release();
      // The screen was due to play for more than a second more: it lifts now, without a key or a click.
      await until(
        async () => (await screens(board.page, "activation")) === 0 || (await phase()) !== "run",
        "the screen to lift as the look comes",
        300,
      );
      await until(
        async () => (await screens(board.page, "activation")) === 0,
        "the screen gone",
        900,
      );
      expect(await rootAttribute(board.page, "data-animation")).toBe("off");
      const focus = await board.page.evaluate(() => ({
        part: document.activeElement?.getAttribute("data-shell"),
        current: document.activeElement?.getAttribute("aria-current"),
      }));
      expect(focus).toEqual({ part: "question", current: "true" });
      expect(
        await board.page.evaluate(
          () => (document.querySelector('[data-shell="root"]') as HTMLElement).inert,
        ),
      ).toBe(false);
      // The answer the page handed over under the screen is held from the lift, not from its painting.
      await sleep(Math.max(0, painted + 1_100 - Date.now()));
      expect(await board.part("send").getAttribute("aria-disabled")).toBe("true");
      expect(board.sent("send")).toBe(0);
      expect(board.sent("close")).toBe(0);
      await context.close();
    } finally {
      noTokens();
    }
  });

  test("left alone it is gone within two seconds and a half", async () => {
    const { board, context } = await openWithMotion("look-activation-time");
    expect(await screens(board.page, "activation")).toBe(1);
    await until(
      async () => (await screens(board.page, "activation")) === 0,
      "the screen to end",
      2_500,
    );
    await context.close();
  });

  test("under reduced motion it is not shown, and the closing screen is whole at once", async () => {
    const board = await Board.open(world, await newAsk(world, "look-reduced"));
    expect(await screens(board.page, "activation")).toBe(0);
    await board.part("close").click();
    await board.page.locator('.as-brand[data-screen="closing"][data-phase="still"]').waitFor();
    const figures = await board.page
      .locator(".as-brand .as-figure-value")
      .evaluateAll((all) => all.map((figure) => figure.textContent));
    expect(figures).toEqual(["0", "2", "1"]);
    await board.close();
  });

  test("with animation off in a token file it is not shown, motion or not", async () => {
    writeTokens({ tokens: { animation: "off" } });
    try {
      const { board, context } = await openWithMotion("look-animation-off");
      await sleep(400);
      expect(await screens(board.page, "activation")).toBe(0);
      expect(await rootAttribute(board.page, "data-animation")).toBe("off");
      await context.close();
    } finally {
      noTokens();
    }
  });
});
