// The closing screen on the real board (Issue #77; EXPERIENCE.md, "Closing screen"; DESIGN.md,
// sections 4 and 5): the name above "That's a wrap.", the drawn line whole in the window at every
// width from 360 px, each label of the figures in the singular for one, and an entrance that ends inside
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

const drawingOf = (board: Board) =>
  board.page.evaluate(() => {
    const box = (selector: string) => {
      const { left, right, top, bottom } = (
        document.querySelector(selector) as Element
      ).getBoundingClientRect();
      return { left, right, top, bottom };
    };
    const style = (selector: string) =>
      getComputedStyle(document.querySelector(selector) as Element);
    const screen = document.querySelector(".as-brand") as HTMLElement;
    return {
      name: box(".as-brand p.as-brand-name"),
      text: document.querySelector(".as-brand p.as-brand-name")?.textContent,
      headline: box(".as-brand .as-headline"),
      line: box(".as-way-line"),
      end: box(".as-way-end"),
      dot: box(".as-way-dot"),
      family: style(".as-headline").fontFamily,
      colours: [style(".as-headline").color, style(".as-brand").color],
      overflow: screen.scrollWidth - screen.clientWidth,
      viewport: innerWidth,
    };
  });

describe("the closing screen in the line design", () => {
  for (const width of [1280, 700, 360]) {
    test(`the name, the headline and the line, whole in the window at ${width} px wide`, async () => {
      const board = await closed(`closing-line-${width}`, width, 700);
      const found = await drawingOf(board);
      expect(found.text).toBe("AskStage");
      expect(found.name.bottom).toBeLessThanOrEqual(found.headline.top);
      expect(found.headline.right).toBeLessThanOrEqual(found.viewport);
      // The line comes in from the wall's left edge and ends inside the window, the dot at its end.
      expect(found.line.left).toBeLessThanOrEqual(0);
      expect(found.end.right).toBeLessThanOrEqual(found.viewport);
      expect(found.dot.left).toBeGreaterThan(found.end.left);
      expect(found.dot.right).toBeLessThan(found.end.right);
      expect(found.overflow).toBe(0);
      expect(found.family).toContain("Funnel Display");
      expect(found.colours[0]).toBe(found.colours[1] as string);
      expect(await board.violations()).toEqual([]);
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

  test("without motion it is whole at once, the dot at the end", async () => {
    const board = await closed("closing-still");
    await board.page.locator(`${SCREEN}[data-phase="still"]`).waitFor();
    const running = await board.page
      .locator(".as-brand")
      .evaluate((screen) => screen.getAnimations({ subtree: true }).length);
    expect(running).toBe(0);
    const { dot, end } = await drawingOf(board);
    expect(dot.left).toBeGreaterThan(end.left);
    expect(dot.right).toBeLessThan(end.right);
    await board.close();
  });

  test("with motion the wall opens in under 2 s and the dot comes to rest at the end of the line", async () => {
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
    // The dot's way is a timer's: it is waited for, and never timed on a loaded machine.
    await board.page.waitForFunction(() => {
      const at = (name: string) => document.querySelector(name)?.getAttribute("cx");
      return at(".as-way-dot") === at(".as-way-end");
    });
    await context.close();
  });
});
