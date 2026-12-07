// The look on the real board (Issue #31): the style sheets and fonts under the board page's policy,
// themes and modes, the token files, the list's two forms, the splitters, "Send n answers" (Issue
// #24), the question before closing (Issue #3), and the brand screens with and without motion
// (Issue #4). The T-4 layout rule with the look loaded is in authority-bar.browser.ts.

import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { Page } from "playwright";
import {
  Board,
  newAsk,
  post,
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

const answer = (value: unknown, summary = "Canary first") => ({
  askstage: 1,
  type: "answer",
  question: "rollout",
  value,
  summary,
});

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
    expect(await rootAttribute(board.page, "data-list")).toBe("strip");
    expect(await board.text("list-form")).toBe("Rail");
    await board.close();
  });
});

describe("resizing (FR-8)", () => {
  test("a splitter moves with the arrow keys, 16 px a press, within its range", async () => {
    const board = await Board.open(world, await newAsk(world, "look-split"));
    await board.page.setViewportSize({ width: 1600, height: 800 });
    const width = async () => Math.round((await board.part("list").boundingBox())?.width ?? 0);
    const before = await width();
    await board.part("list-splitter").focus();
    await board.page.keyboard.press("ArrowRight");
    await board.page.keyboard.press("ArrowRight");
    expect(await width()).toBe(before + 32);
    expect(await board.part("list-splitter").getAttribute("aria-valuenow")).toBe(
      String(before + 32),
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
    ).toEqual([
      "https://github.com/MrBogomips/askstage",
      "https://github.com/MrBogomips/askstage#readme",
    ]);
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
