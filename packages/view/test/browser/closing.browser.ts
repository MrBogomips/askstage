// The closing screen on the real board (Issue #77; EXPERIENCE.md, "Closing screen"; DESIGN.md,
// sections 4 and 5): the mark and the wordmark side by side above "That's a wrap.", at every width
// from 360 px, each label of the figures in the singular for one, and an entrance that ends inside
// 2 s, or a screen whole at once without motion.

import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { Board, newAsk, recordingContext, startWorld, stopWorld, type World } from "./harness.ts";

let world: World;
beforeAll(async () => {
  world = await startWorld();
});
afterAll(async () => {
  await stopWorld(world);
});

const SCREEN = '.as-brand[data-screen="closing"]';

/** The user closes a fresh ask with nothing ready: the closing screen shows at once. */
const closed = async (label: string, width = 1280, height = 800) => {
  const board = await Board.open(world, await newAsk(world, label));
  await board.page.setViewportSize({ width, height });
  await board.part("close").click();
  await board.page.locator(SCREEN).waitFor();
  return board;
};

const lockupOf = (board: Board) =>
  board.page.evaluate(() => {
    const box = (selector: string) => {
      const node = document.querySelector(selector) as HTMLElement;
      const { left, right, top, bottom, width } = node.getBoundingClientRect();
      return { left, right, top, bottom, width };
    };
    const name = document.querySelector(".as-lockup-name") as HTMLElement;
    const screen = document.querySelector(".as-brand") as HTMLElement;
    return {
      mark: box(".as-lockup > .as-mark-logo"),
      name: box(".as-lockup-name"),
      lockup: box(".as-lockup"),
      headline: box(".as-brand .as-display"),
      marks: document.querySelectorAll(".as-brand .as-mark-logo").length,
      text: name.textContent,
      transform: getComputedStyle(name).textTransform,
      weights: [
        getComputedStyle(name.querySelector("i") as Element).fontWeight,
        getComputedStyle(name.querySelector("b") as Element).fontWeight,
      ],
      family: getComputedStyle(name).fontFamily,
      colour: getComputedStyle(name).color,
      brandText: getComputedStyle(document.querySelector(".as-brand .as-display") as Element).color,
      overflow: screen.scrollWidth - screen.clientWidth,
      viewport: innerWidth,
    };
  });

describe("the lockup (Issue #77)", () => {
  for (const width of [1280, 700, 360]) {
    test(`the mark and the wordmark stand side by side above the headline at ${width} px wide`, async () => {
      const board = await closed(`closing-lockup-${width}`, width, 700);
      const found = await lockupOf(board);
      expect(found.marks).toBe(1);
      expect(Math.round(found.mark.width)).toBe(64);
      // Side by side: the wordmark starts where the mark ends, and is level with it.
      expect(found.name.left).toBeGreaterThanOrEqual(found.mark.right);
      expect(found.name.top).toBeGreaterThanOrEqual(found.mark.top - 2);
      expect(found.name.top).toBeLessThan(found.mark.bottom);
      // Above the headline, and whole inside the window.
      expect(found.lockup.bottom).toBeLessThanOrEqual(found.headline.top);
      expect(found.lockup.left).toBeGreaterThanOrEqual(0);
      expect(found.lockup.right).toBeLessThanOrEqual(found.viewport);
      expect(found.overflow).toBe(0);
      // "Ask" light and "Stage" black, in the brand's family and colour, as written.
      expect(found.text).toBe("AskStage");
      expect(found.transform).toBe("none");
      expect(found.weights).toEqual(["200", "900"]);
      expect(found.family).toContain("Hanken Grotesk");
      expect(found.colour).toBe(found.brandText);
      await board.close();
    });
  }

  test("each figure's label is singular for one: a first minute, and pages and answers in the plural", async () => {
    const board = await closed("closing-singular");
    const labels = await board.page
      .locator(`${SCREEN} .as-brand-label`)
      .evaluateAll((all) => all.map((label) => label.textContent));
    // Nothing sent, two pages built, the first minute: the plural stays where the figure is not 1.
    expect(labels).toEqual(["answers sent", "pages built for you", "minute, start to finish"]);
    await board.close();
  });

  test("without motion it is whole at once, the wordmark in view", async () => {
    const board = await closed("closing-still");
    await board.page.locator(`${SCREEN}[data-phase="still"]`).waitFor();
    const opacity = await board.page.locator(".as-lockup-name").evaluate((node) => {
      const own = getComputedStyle(node).opacity;
      const screen = getComputedStyle(node.closest(".as-brand") as Element).opacity;
      return [
        own,
        screen,
        (node.closest(".as-brand") as Element).getAnimations({ subtree: true }).length,
      ];
    });
    expect(opacity).toEqual(["1", "1", 0]);
    await board.close();
  });

  test("with motion the entrance, the lockup included, is over in under 2 s", async () => {
    const context = await recordingContext(world.browser, "no-preference");
    const board = await Board.open({ ...world, context }, await newAsk(world, "closing-motion"));
    // The activation screen lifts at a key; then the user closes.
    await board.page.keyboard.press("Escape");
    await board.page.locator(".as-brand[data-screen='activation']").waitFor({ state: "detached" });
    await board.part("close").click();
    await board.page.locator(`${SCREEN}[data-phase="run"]`).waitFor();
    // The animations' own timing, not the clock of a loaded machine: each ends inside 2 s.
    const ends = await board.page.evaluate(() =>
      (document.querySelector(".as-brand") as Element)
        .getAnimations({ subtree: true })
        .map((animation) => animation.effect?.getComputedTiming().endTime),
    );
    expect(ends.length).toBeGreaterThan(0);
    for (const end of ends) expect(Number(end)).toBeLessThan(2_000);
    await board.page.evaluate(() =>
      Promise.all(
        (document.querySelector(".as-brand") as Element)
          .getAnimations({ subtree: true })
          .map((animation) => animation.finished),
      ),
    );
    const name = await board.page
      .locator(".as-lockup-name")
      .evaluate((node) => getComputedStyle(node).opacity);
    expect(name).toBe("1");
    await context.close();
  });
});
