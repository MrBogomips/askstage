import { describe, expect, test } from "bun:test";
import {
  CHAT_AUTO_UNDER_PX,
  LIST_AUTO_UNDER_PX,
  referenceChanged,
  resized,
  type Sides,
  START,
  toggled,
} from "../src/shell/collapse-model.ts";

// The chat and the list that collapse (Issue #163, D1): by hand at any time, and by themselves while
// a reference is open: the chat under 1600 px, the list under 1280 px or when the chat is a column
// again under 1600 px; both come back when the reference closes unless the user set them meanwhile.

const collapsed = (state: Sides) => [state.chat.collapsed, state.list.collapsed];

describe("a reference opens", () => {
  test.each([
    [1800, [false, false]],
    [1600, [false, false]],
    [1599, [true, false]],
    [1300, [true, false]],
    [1279, [true, true]],
    [700, [true, true]],
    [699, [false, false]],
  ])("at %i px wide the sides stand as %p", (width, stands) => {
    expect(collapsed(referenceChanged(START, true, width))).toEqual(stands);
  });

  test("and closes: what the shell collapsed comes back", () => {
    const open = referenceChanged(START, true, 1000);
    expect(collapsed(referenceChanged(open, false, 1000))).toEqual([false, false]);
  });

  test("the window's limits are the PO's", () => {
    expect([CHAT_AUTO_UNDER_PX, LIST_AUTO_UNDER_PX]).toEqual([1600, 1280]);
  });
});

describe("by hand", () => {
  test("at any time, with no reference: a side collapses and stays so, also when a reference opens and closes", () => {
    let state = toggled(START, "chat", 1400);
    expect(collapsed(state)).toEqual([true, false]);
    state = referenceChanged(state, true, 1400);
    expect(collapsed(state)).toEqual([true, false]);
    state = referenceChanged(state, false, 1400);
    expect(collapsed(state)).toEqual([true, false]);
    expect(collapsed(toggled(state, "chat", 1400))).toEqual([false, false]);
  });

  test("the chat opened again under 1600 px sends the list to its rail, and closing the reference brings the list back", () => {
    let state = referenceChanged(START, true, 1400);
    expect(collapsed(state)).toEqual([true, false]);
    state = toggled(state, "chat", 1400);
    expect(collapsed(state)).toEqual([false, true]);
    // The user's chat stays as set; the list, the shell's own, returns.
    state = referenceChanged(state, false, 1400);
    expect(collapsed(state)).toEqual([false, false]);
  });

  test("a side the user set during the reference stays as set when it closes", () => {
    let state = referenceChanged(START, true, 1000);
    state = toggled(state, "list", 1000);
    expect(collapsed(state)).toEqual([true, false]);
    state = referenceChanged(state, false, 1000);
    expect(collapsed(state)).toEqual([false, false]);
    // The chat was the shell's: it came back; the list the user opened is a column.
    state = referenceChanged(START, true, 1000);
    state = toggled(state, "chat", 1000);
    state = referenceChanged(state, false, 1000);
    expect(collapsed(state)).toEqual([false, false]);
    // One the user collapsed during the reference stays collapsed.
    state = referenceChanged(START, true, 1700);
    state = toggled(state, "list", 1700);
    state = referenceChanged(state, false, 1700);
    expect(collapsed(state)).toEqual([false, true]);
  });

  test("a side opened by hand is not asked again by a resize while the reference is open", () => {
    let state = referenceChanged(START, true, 1400);
    state = toggled(state, "chat", 1400);
    state = resized(state, 1500);
    expect(state.chat.collapsed).toBe(false);
  });

  test("the next reference asks for the room again of a side the user opened during the last", () => {
    let state = referenceChanged(START, true, 1400);
    state = toggled(state, "chat", 1400);
    state = referenceChanged(state, false, 1400);
    expect(collapsed(referenceChanged(state, true, 1400))).toEqual([true, false]);
  });
});

describe("the window changes with a reference open", () => {
  test("a wider window gives the shell's own collapsed sides back, a narrower one takes them", () => {
    let state = referenceChanged(START, true, 1000);
    state = resized(state, 1700);
    expect(collapsed(state)).toEqual([false, false]);
    state = resized(state, 1400);
    expect(collapsed(state)).toEqual([true, false]);
    state = resized(state, 900);
    expect(collapsed(state)).toEqual([true, true]);
  });

  test("with no reference the window collapses nothing", () => {
    expect(collapsed(resized(START, 700))).toEqual([false, false]);
  });
});
