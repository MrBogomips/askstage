// The Help menu's contents and the legend on the real board (Issues #76 and #75; EXPERIENCE.md,
// "Feedback and bug reports" steps 1 and 2, and "Help and the legend"): four groups with an icon
// for each item, what the Feedback items do said before the click, the product's name in its own
// case, the confirmation in sentence case, and "What the marks mean" in a dialog that opens at its
// top, on a closed board and on an ended one as on an open one. The keys of the menu are in
// header.browser.ts; what the items send is in feedback.browser.ts.

import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { BOARD_PROTOCOL_VERSION } from "@askstage/contract";
import type { Locator, Page } from "playwright";
import { Board, newAsk, startWorld, stopWorld, until, type World } from "./harness.ts";

let world: World;
beforeAll(async () => {
  world = await startWorld();
});
afterAll(async () => {
  await stopWorld(world);
});

const HOW_OPEN =
  "Your agent asks you a few questions in the chat and drafts the Issue. You read it and post it yourself.";
const HOW_CLOSED = "Each opens GitHub’s form in a new tab.";

const open = async (label: string, width = 1280, height = 800) => {
  const board = await Board.open(world, await newAsk(world, label));
  await board.page.setViewportSize({ width, height });
  return board;
};

/** The text as drawn, with the case the style gives it: the product's name is never in capitals. */
const rendered = (locator: Locator): Promise<string> =>
  // biome-ignore lint/performance/useDomNodeTextContent: the rendered case is the claim
  locator.evaluate((node) => (node as HTMLElement).innerText);

const focusedId = (page: Page) =>
  page.evaluate(
    () => document.activeElement?.getAttribute("data-shell") ?? document.activeElement?.id,
  );

/** The focus is back on Help once the dialog's `close` event, which a browser queues, has run. */
const focusBackOnHelp = (page: Page) =>
  until(async () => (await focusedId(page)) === "help", "the focus back on Help");

const openLegend = async (board: Board) => {
  await board.part("help").click();
  await board.page.locator('[data-help="legend"]').click();
  await board.part("legend").waitFor({ state: "visible" });
};

const legendWords = (board: Board) =>
  board.part("legend").locator(".as-legend-word").allTextContents();

describe("what the Help menu holds (Issue #76)", () => {
  test("four groups, each item with an icon, the draft hidden without a draft", async () => {
    const board = await open("help-groups");
    await board.part("help").click();
    const menu = board.part("help-menu");
    expect(await menu.locator(".as-menu-label").allTextContents()).toEqual([
      "Learn",
      "Keyboard",
      "Feedback",
      "About",
    ]);
    const shown = await menu
      .locator('[data-shell="help-item"]')
      .evaluateAll((items) =>
        items
          .filter((item) => (item as HTMLElement).offsetParent !== null)
          .map((item) => item.getAttribute("data-help")),
      );
    expect(shown).toEqual(["docs", "legend", "bug", "feedback", "source"]);
    // An icon of the set, 16 px, before the words of every item.
    const icons = await menu
      .locator('[data-shell="help-item"]:visible > .as-icon:first-child')
      .evaluateAll((all) => all.map((icon) => icon.getBoundingClientRect().width));
    expect(icons).toEqual([16, 16, 16, 16, 16]);
    await board.close();
  });

  test("says what the Feedback items do before the click, and the same words once closed", async () => {
    const board = await open("help-how");
    await board.part("help").click();
    expect(await rendered(board.part("help-how"))).toBe(HOW_OPEN);
    await board.page.keyboard.press("Escape");
    await world.session.update(board.ask.askId, [{ action: "close", reason: "Done." }]);
    await board.part("notice").waitFor({ state: "visible" });
    await board.part("help").click();
    expect(await rendered(board.part("help-how"))).toBe(HOW_CLOSED);
    await board.close();
  });

  test("says the same on a board that ended in this tab", async () => {
    const ask = await newAsk(world, "help-how-ended");
    const board = await Board.open(world, ask);
    await board.part("help").click();
    expect(await rendered(board.part("help-how"))).toBe(HOW_OPEN);
    await board.page.keyboard.press("Escape");
    board.tell({ version: BOARD_PROTOCOL_VERSION, type: "discarded", reason: "session-exit" });
    await until(() => board.part("root").getAttribute("data-ended"), "the board to end");
    await board.part("help").click();
    expect(await rendered(board.part("help-how"))).toBe(HOW_CLOSED);
    await board.close();
  });

  test("never writes the product's name in capitals: the wordmark and the version, as they are", async () => {
    const board = await open("help-name");
    await board.part("help").click();
    expect(await rendered(board.part("help-version"))).toMatch(/^AskStage\s+\d+\.\d+\.\d+/);
    const weights = await board
      .part("help-version")
      .locator(".as-wordmark")
      .evaluate((mark) => [
        getComputedStyle(mark.querySelector("i") as Element).fontWeight,
        getComputedStyle(mark.querySelector("b") as Element).fontWeight,
      ]);
    expect(weights).toEqual(["200", "900"]);
    const name = board.page.locator('[data-help="docs"] .as-name');
    expect(await rendered(name)).toBe("AskStage");
    expect(await name.evaluate((node) => getComputedStyle(node).textTransform)).toBe("none");
    expect(await board.part("help-note").evaluate((n) => getComputedStyle(n).textTransform)).toBe(
      "none",
    );
    await board.close();
  });

  test("the confirmation is sentence case, with a tick, and goes when the menu closes", async () => {
    const board = await open("help-note");
    await board.part("help").click();
    await board.page.locator('[data-help="bug"]').click();
    await until(() => board.shown("help-note"), "the confirmation");
    const note = board.part("help-note");
    expect(await rendered(note)).toBe(
      "Sent to your agent. It will ask you a few questions in the chat.",
    );
    expect(await note.getAttribute("role")).toBe("status");
    expect(await note.locator(".as-icon").count()).toBe(1);
    await board.page.keyboard.press("Escape");
    await board.part("help").click();
    expect(await board.shown("help-note")).toBe(false);
    await board.close();
  });
});

describe("the legend (Issue #75)", () => {
  test("opens from Help at its top, the menu closed, the focus on its title", async () => {
    const board = await open("legend-open");
    await openLegend(board);
    expect(await board.shown("help-menu")).toBe(false);
    const dialog = board.part("legend");
    expect(await dialog.evaluate((node) => (node as HTMLDialogElement).open)).toBe(true);
    const title = await dialog.getAttribute("aria-labelledby");
    expect(await rendered(board.page.locator(`#${title}`))).toBe("What the marks mean");
    expect(await board.page.evaluate(() => document.activeElement?.id)).toBe(title ?? undefined);
    expect(await dialog.locator("thead th").allTextContents()).toEqual(["Meter", "List", "State"]);
    expect(await legendWords(board)).toEqual([
      "Sent",
      "Ready to send",
      "Ready · changed",
      "Open",
      "Postponed",
      "Declined",
      "Change asked",
    ]);
    expect(await rendered(board.part("legend-close"))).toBe("Close");
    await board.close();
  });

  test("Escape shuts it and the focus goes back to Help; so does Close", async () => {
    const board = await open("legend-close");
    await openLegend(board);
    await board.page.keyboard.press("Escape");
    expect(await board.part("legend").evaluate((n) => (n as HTMLDialogElement).open)).toBe(false);
    await focusBackOnHelp(board.page);
    await openLegend(board);
    await board.part("legend-close").click();
    expect(await board.part("legend").evaluate((n) => (n as HTMLDialogElement).open)).toBe(false);
    await focusBackOnHelp(board.page);
    await board.close();
  });

  test("draws the meter's segments and the list's icons by the board's own rules, in a small window too", async () => {
    for (const [width, height] of [
      [1280, 800],
      [360, 420],
    ] as const) {
      const board = await open(`legend-marks-${width}`, width, height);
      await openLegend(board);
      const marks = await board
        .part("legend")
        .locator(".as-legend-mark")
        .evaluateAll((all) =>
          all.map((mark) => {
            const segment = mark.querySelector("i") as HTMLElement;
            const box = segment.getBoundingClientRect();
            return {
              display: getComputedStyle(mark).display,
              width: Math.round(box.width),
              height: Math.round(box.height),
              state: segment.getAttribute("data-state"),
              background: getComputedStyle(segment).backgroundColor,
            };
          }),
        );
      expect(marks.map((mark) => mark.state)).toEqual([
        "sent",
        "ready",
        "open",
        "postponed",
        "declined",
      ]);
      for (const mark of marks) {
        expect(mark.display).not.toBe("none");
        expect(mark.width).toBeGreaterThanOrEqual(12);
        expect(mark.height).toBe(10);
      }
      // A sent segment is the ink; an open one is the bare track: they do not look alike.
      expect(marks[0]?.background).not.toBe(marks[2]?.background);
      const icons = await board
        .part("legend")
        .locator(".as-legend-icon .as-icon")
        .evaluateAll((all) => all.map((icon) => icon.getBoundingClientRect().width));
      expect(icons).toEqual([16, 16, 16, 16, 16, 16, 16]);
      await board.close();
    }
  });

  test("opens at its top in a window of 360x420, the title in view, and fits the window", async () => {
    const board = await open("legend-small", 360, 420);
    await openLegend(board);
    const where = await board.part("legend").evaluate((node) => {
      const dialog = node as HTMLDialogElement;
      const title = dialog.querySelector(".as-dialog-title") as HTMLElement;
      const box = dialog.getBoundingClientRect();
      const mark = title.getBoundingClientRect();
      return {
        scrollTop: dialog.scrollTop,
        titleIn: mark.top >= box.top && mark.bottom <= box.bottom,
        inWindow:
          box.left >= 0 && box.right <= innerWidth && box.top >= 0 && box.bottom <= innerHeight,
        active: document.activeElement === title,
      };
    });
    expect(where).toEqual({ scrollTop: 0, titleIn: true, inWindow: true, active: true });
    await board.close();
  });

  test("works on a board the agent closed: Not answered stands in place of Open", async () => {
    const board = await open("legend-closed");
    await world.session.update(board.ask.askId, [{ action: "close", reason: "Done." }]);
    await board.part("notice").waitFor({ state: "visible" });
    await openLegend(board);
    expect(await legendWords(board)).toEqual([
      "Sent",
      "Ready to send",
      "Ready · changed",
      "Not answered",
      "Postponed",
      "Declined",
      "Change asked",
    ]);
    await board.page.keyboard.press("Escape");
    await focusBackOnHelp(board.page);
    await board.close();
  });

  test("works on a board that ended in this tab", async () => {
    const board = await open("legend-ended");
    board.tell({ version: BOARD_PROTOCOL_VERSION, type: "discarded", reason: "session-exit" });
    await until(() => board.part("root").getAttribute("data-ended"), "the board to end");
    await openLegend(board);
    expect((await legendWords(board)).length).toBe(7);
    await board.part("legend-close").click();
    await focusBackOnHelp(board.page);
    await board.close();
  });

  test("goes when the closing screen comes over the board it explains", async () => {
    const ask = await newAsk(world, "legend-under-screen");
    const board = await Board.open(world, ask, { before: (page) => page.clock.install() });
    await world.session.update(ask.askId, [{ action: "close", reason: "All set." }]);
    await until(() => board.shown("closing-bar"), "the countdown");
    await openLegend(board);
    await board.page.clock.runFor(16_000);
    await board.page.locator('.as-brand[data-screen="closing"]').waitFor();
    expect(await board.part("legend").evaluate((n) => (n as HTMLDialogElement).open)).toBe(false);
    await board.close();
  });
});
