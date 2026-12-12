// The page's zoom in Chromium, against the real session process and the real shell (page contract,
// 5.8, claim D13; docs/threat-model.md, T-4; EXPERIENCE.md, section 1, "Page frame"): "Whole page" scales the
// frame to the size the page reported, the percentage goes back to 100%, and Postpone, Decline… and
// Links stand where they stood; a page that reports no size has both fits off, with the reason.

import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { Board, startWorld, stopWorld, until, type World } from "./harness.ts";
import { PAGES_FOLDER } from "./session.ts";

const FIXTURES = join(import.meta.dir, "pages");
let world: World;
beforeAll(async () => {
  world = await startWorld();
  mkdirSync(join(world.session.project, "docs"), { recursive: true });
  writeFileSync(join(world.session.project, "docs", "notes.md"), "# Notes\n");
  world.session.copyPage("sizing.html", join(FIXTURES, "sizing.html"));
  world.session.copyPage("confirming.html", join(FIXTURES, "confirming.html"));
});
afterAll(async () => {
  await stopWorld(world);
});

let count = 0;
const open = async (): Promise<Board> => {
  count += 1;
  const ask = await world.session.ask({
    askId: `page-zoom-${count}`,
    title: "A page that reports its size",
    questions: [
      { id: "sized", title: "Sized", links: [{ name: "Notes", file: "docs/notes.md" }] },
      { id: "first", title: "No size" },
    ],
    pages: [
      { file: `${PAGES_FOLDER}/sizing.html`, questions: ["sized"] },
      { file: `${PAGES_FOLDER}/confirming.html`, questions: ["first"] },
    ],
  });
  const board = await Board.open(world, ask);
  await board.page.setViewportSize({ width: 1400, height: 900 });
  return board;
};

const boxOf = async (board: Board, name: string) => {
  const box = await board.part(name).boundingBox();
  if (box === null) throw new Error(`${name} has no box`);
  return { x: Math.round(box.x), y: Math.round(box.y), w: Math.round(box.width) };
};
const commands = (board: Board) =>
  Promise.all(["postpone", "decline", "links-open"].map((name) => boxOf(board, name)));

describe("D13: the page's zoom", () => {
  test("D13: Whole page scales the frame to the size the page reported, the percentage goes back, and the commands do not move", async () => {
    const board = await open();
    await board.pageFrame("sized");
    const group = board.part("zoom");
    expect(await group.isVisible()).toBe(true);
    await until(
      async () => (await board.part("zoom-whole").getAttribute("aria-disabled")) === "false",
      "the fits to be on, once the page reported its size",
    );
    const before = await commands(board);
    const frame = board.part("frame");
    const unscaled = await frame.boundingBox();
    expect(await board.text("zoom-percent")).toBe("100%");

    await board.part("zoom-whole").click();
    // 1400 x 2000 in a box of about 1000 x 600 is 30%, which the floor of 40% holds.
    await until(async () => (await board.text("zoom-percent")) === "40%", "the scale to change");
    const scaled = await frame.boundingBox();
    // The frame keeps its box: it is laid out at box/scale and drawn at the box's size.
    expect(Math.round(scaled?.width ?? 0)).toBe(Math.round(unscaled?.width ?? -1));
    expect(Math.round(scaled?.height ?? 0)).toBe(Math.round(unscaled?.height ?? -1));
    const layout = await board.page.evaluate(() => {
      const frame = document.querySelector('[data-shell="frame"]') as HTMLElement;
      return { wide: frame.offsetWidth, shown: frame.getBoundingClientRect().width };
    });
    expect(Math.round(layout.wide * 0.4)).toBe(Math.round(layout.shown));
    expect(await commands(board)).toEqual(before);

    await board.part("zoom-percent").click();
    await until(async () => (await board.text("zoom-percent")) === "100%", "back to 100%");
    expect(await commands(board)).toEqual(before);
    const back = await frame.boundingBox();
    expect(Math.round(back?.width ?? 0)).toBe(Math.round(unscaled?.width ?? -1));
  });

  test("D13: the scale is kept for the page when the user leaves it and comes back", async () => {
    const board = await open();
    await board.pageFrame("sized");
    await board.part("zoom-out").click();
    await until(async () => (await board.text("zoom-percent")) === "90%", "one step out");
    await board.pageFrame("first");
    expect(await board.part("zoom-percent").getAttribute("aria-label")).not.toBeNull();
    await board.pageFrame("sized");
    expect(await board.text("zoom-percent")).toBe("90%");
  });

  test("D13: a page that reports no size has both fits off, with the reason, and the other controls work", async () => {
    const board = await open();
    await board.pageFrame("first");
    for (const name of ["zoom-width", "zoom-whole"]) {
      expect(await board.part(name).getAttribute("aria-disabled")).toBe("true");
      expect(await board.part(name).getAttribute("data-tip")).toBe(
        "This page does not report its size",
      );
      expect(await board.part(name).getAttribute("aria-label")).toContain(
        "This page does not report its size",
      );
    }
    await board.part("zoom-whole").click({ force: true });
    expect(await board.text("zoom-percent")).toBe("100%");
    await board.part("zoom-in").click();
    await until(async () => (await board.text("zoom-percent")) === "110%", "one step in");
  });
});
