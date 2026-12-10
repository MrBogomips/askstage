import { describe, expect, test } from "bun:test";
import { SEND_HOLD_MS } from "../src/shell/answers.ts";
import {
  DrawerState,
  PIN_HOLD_MS,
  PREVIEW_CLOSE_MS,
  PREVIEW_OPEN_MS,
  tabOf,
} from "../src/shell/drawer-model.ts";

// The answers drawer's modes and the hold after the pinning (EXPERIENCE.md, Layout, Answers
// drawer; threat model, T-4, "Shown, pinned"). Pure: the caller passes the time.

describe("the numbers", () => {
  test("a preview opens after 150 ms and closes after 450 ms; the hold after the pinning is the hold of Send", () => {
    expect(PREVIEW_OPEN_MS).toBe(150);
    expect(PREVIEW_CLOSE_MS).toBe(450);
    expect(PIN_HOLD_MS).toBe(SEND_HOLD_MS);
    expect(PIN_HOLD_MS).toBe(1_000);
  });
});

describe("preview and pinned", () => {
  test("the drawer starts closed, with no commands and no hold", () => {
    const drawer = new DrawerState();
    expect(drawer.mode).toBe("closed");
    expect(drawer.open).toBe(false);
    expect(drawer.pinned).toBe(false);
    expect(drawer.commandsHeld(0)).toBe(false);
  });

  test("pointing at it opens a preview, which has no commands and is never held (it offers none)", () => {
    const drawer = new DrawerState();
    drawer.preview();
    expect(drawer.mode).toBe("preview");
    expect(drawer.open).toBe(true);
    expect(drawer.pinned).toBe(false);
    expect(drawer.commandsHeld(0)).toBe(false);
  });

  test("leaving closes a preview and nothing else", () => {
    const drawer = new DrawerState();
    drawer.preview();
    drawer.leave();
    expect(drawer.mode).toBe("closed");
    drawer.press(0);
    drawer.leave();
    expect(drawer.mode).toBe("open");
  });

  test("a press on the tab opens a closed drawer and a preview, pins an open one and closes a pinned one", () => {
    const drawer = new DrawerState();
    drawer.press(0);
    expect(drawer.mode).toBe("open");
    drawer.press(5_000);
    expect(drawer.mode).toBe("pinned");
    drawer.press(6_000);
    expect(drawer.mode).toBe("closed");
    drawer.preview();
    drawer.press(7_000);
    expect(drawer.mode).toBe("open");
  });

  test("a click in the page closes an open drawer, and nothing else", () => {
    const drawer = new DrawerState();
    expect(drawer.pageClicked()).toBe(false);
    drawer.preview();
    expect(drawer.pageClicked()).toBe(false);
    drawer.press(0);
    expect(drawer.pageClicked()).toBe(true);
    expect(drawer.mode).toBe("closed");
    drawer.press(0);
    drawer.press(1);
    expect(drawer.pageClicked()).toBe(false);
    expect(drawer.pinned).toBe(true);
  });

  test("Escape closes it from any mode", () => {
    const drawer = new DrawerState();
    drawer.press(0);
    drawer.close();
    expect(drawer.mode).toBe("closed");
    drawer.preview();
    drawer.close();
    expect(drawer.mode).toBe("closed");
  });

  test("the header's Send pins it from any mode, and does not start the hold again on a pinned one", () => {
    const drawer = new DrawerState();
    drawer.pin(100);
    expect(drawer.pinned).toBe(true);
    drawer.pin(5_000);
    expect(drawer.commandsHeld(5_000)).toBe(false);
    drawer.close();
    drawer.preview();
    drawer.pin(7_000);
    expect(drawer.pinned).toBe(true);
    expect(drawer.commandsHeld(7_000)).toBe(true);
  });
});

describe("the hold of every command for a second from the pinning", () => {
  test("every command is held from the pinning until a second after it, and not at the second", () => {
    const drawer = new DrawerState();
    drawer.press(2_000);
    expect(drawer.mode).toBe("open");
    expect(drawer.commandsHeld(2_000)).toBe(true);
    expect(drawer.commandsHeld(2_000 + PIN_HOLD_MS - 1)).toBe(true);
    expect(drawer.commandsHeld(2_000 + PIN_HOLD_MS)).toBe(false);
  });

  test("the hold runs from the opening, in both open states; pinning an open drawer does not start it again", () => {
    const drawer = new DrawerState();
    drawer.press(0);
    expect(drawer.commandsHeld(500)).toBe(true);
    drawer.press(500);
    expect(drawer.pinned).toBe(true);
    expect(drawer.commandsHeld(999)).toBe(true);
    expect(drawer.commandsHeld(1_000)).toBe(false);
  });

  test("a closed drawer holds nothing, and says when the hold ends", () => {
    const drawer = new DrawerState();
    drawer.press(1_000);
    expect(drawer.holdEnds(1_000)).toBe(2_000);
    expect(drawer.holdEnds(2_000)).toBeUndefined();
    drawer.close();
    expect(drawer.commandsHeld(1_001)).toBe(false);
    expect(drawer.holdEnds(1_001)).toBeUndefined();
  });
});

describe("the tab", () => {
  test("no answer ready: 'No answers ready' with a ring, or 'Nothing left to answer' once no question is open", () => {
    expect(tabOf({ ready: 0, changed: 0, openQuestions: 2 })).toEqual({
      dot: "none",
      text: "No answers ready",
    });
    expect(tabOf({ ready: 0, changed: 0, openQuestions: 0 })).toEqual({
      dot: "none",
      text: "Nothing left to answer",
    });
  });

  test("ready answers say how many, and a disc says it", () => {
    expect(tabOf({ ready: 3, changed: 0, openQuestions: 3 })).toEqual({
      dot: "ready",
      text: "3 ready",
    });
  });

  test("changed ones are counted beside them and change the dot", () => {
    expect(tabOf({ ready: 3, changed: 1, openQuestions: 3 })).toEqual({
      dot: "changed",
      text: "3 ready · 1 changed",
    });
  });
});
