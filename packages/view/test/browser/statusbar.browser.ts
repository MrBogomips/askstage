// The status bar on the real board (Issue #229; EXPERIENCE.md, section 1, "Status bar"): where the
// board is reached and the version, the popover with its two links and Escape giving the focus back,
// and the bar not drawn in a window under 520 px high. The harness runs the built bundle from the
// checkout, which is no install layout, so the session process tells nothing of an update and no
// state is shown; the states are drawn by `statusbar.test.ts`. No request leaves for a link.

import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { Board, newAsk, startWorld, stopWorld, until, type World } from "./harness.ts";

let world: World;
beforeAll(async () => {
  world = await startWorld();
});
afterAll(async () => {
  await stopWorld(world);
});

const open = async (label: string, width = 1280, height = 800) => {
  const board = await Board.open(world, await newAsk(world, label));
  await board.page.setViewportSize({ width, height });
  return board;
};

describe("the status bar (Issue #229)", () => {
  test("shows where the board is reached and the version, 24 px high at the foot, and no update state here", async () => {
    const board = await open("statusbar-bar");
    expect(await board.text("statusbar-where")).toMatch(/· local$/);
    expect((await board.text("version")).replace(/\s+/g, " ").trim()).toMatch(
      /^AskStage \d+\.\d+\.\d+/,
    );
    expect(await board.shown("update")).toBe(false);
    const box = await board.part("statusbar").boundingBox();
    expect(box?.height).toBe(24);
    expect((box?.y ?? 0) + (box?.height ?? 0)).toBe(800);
    await board.close();
  });

  test("a click on the version opens the popover with the two links; Escape closes it and the focus returns", async () => {
    const board = await open("statusbar-popover");
    await board.part("version").click();
    const menu = board.part("version-menu");
    await menu.waitFor({ state: "visible" });
    // It stands above the bar, inside the window.
    const [menuBox, barBox] = await Promise.all([
      menu.boundingBox(),
      board.part("statusbar").boundingBox(),
    ]);
    expect((menuBox?.y ?? 0) + (menuBox?.height ?? 0)).toBeLessThanOrEqual(barBox?.y ?? 0);
    expect(await board.text("version-how")).toBe(
      "Not checked: the plugin's folder could not be read.",
    );
    const hrefs = await menu
      .locator("a")
      .evaluateAll((all) => all.map((a) => (a as HTMLAnchorElement).href));
    expect(hrefs[1]).toBe("https://github.com/MrBogomips/askstage/releases");
    expect(hrefs[0]).toMatch(
      /^https:\/\/github\.com\/MrBogomips\/askstage\/releases\/tag\/v\d+\.\d+\.\d+/,
    );
    const before = world.requested.length;
    await board.page.keyboard.press("Escape");
    await until(async () => !(await menu.isVisible()), "the popover closed");
    expect(
      await board.page.evaluate(() => document.activeElement?.getAttribute("data-shell")),
    ).toBe("version");
    // Opening and closing it asked for nothing: the links are plain addresses until clicked.
    expect(world.requested.slice(before).filter((url) => url.includes("github.com"))).toEqual([]);
    await board.close();
  });

  test("a window under 520 px high does not draw it; 520 px high does", async () => {
    const board = await open("statusbar-short", 1280, 519);
    expect(await board.shown("statusbar")).toBe(false);
    await board.page.setViewportSize({ width: 1280, height: 520 });
    await until(() => board.shown("statusbar"), "the bar drawn at 520 px high");
    await board.page.setViewportSize({ width: 360, height: 640 });
    expect(await board.shown("version")).toBe(true);
    // Under 480 px wide the popover is still above the bar and whole inside the window.
    await board.part("version").click();
    const menu = board.part("version-menu");
    await menu.waitFor({ state: "visible" });
    const [box, bar] = await Promise.all([
      menu.boundingBox(),
      board.part("statusbar").boundingBox(),
    ]);
    expect(box?.x ?? -1).toBeGreaterThanOrEqual(0);
    expect(box?.y ?? -1).toBeGreaterThanOrEqual(0);
    expect((box?.x ?? 0) + (box?.width ?? 0)).toBeLessThanOrEqual(360);
    expect((box?.y ?? 0) + (box?.height ?? 0)).toBeLessThanOrEqual(bar?.y ?? 0);
    await board.close();
  });
});
