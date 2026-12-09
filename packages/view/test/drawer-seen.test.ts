import { describe, expect, test } from "bun:test";
import { ShownRecord, visibleSpan } from "../src/shell/drawer-seen.ts";

// "Send only what was shown" (EXPERIENCE.md, Answers drawer; threat model, T-4): a card counts as
// in view whole, or a part at a time for a card taller than the cards' box.

const rect = (left: number, top: number, right: number, bottom: number) => ({
  left,
  top,
  right,
  bottom,
});

describe("what of a card is in view", () => {
  const box = rect(0, 100, 600, 300);

  test("a card inside every window is in view whole", () => {
    expect(visibleSpan(rect(10, 110, 250, 200), [box])).toEqual({ from: 0, to: 90 });
  });

  test("a card cut by the box at the foot shows its upper part, in the card's own coordinates", () => {
    expect(visibleSpan(rect(10, 250, 250, 400), [box])).toEqual({ from: 0, to: 50 });
  });

  test("a card cut at the top shows its lower part", () => {
    expect(visibleSpan(rect(10, 40, 250, 160), [box])).toEqual({ from: 60, to: 120 });
  });

  test("every window cuts: the narrowest one counts", () => {
    const panel = rect(0, 0, 600, 150);
    expect(visibleSpan(rect(10, 110, 250, 200), [box, panel])).toEqual({ from: 0, to: 40 });
  });

  test("a card out of a window, with no height or cut at its side, shows nothing", () => {
    expect(visibleSpan(rect(10, 400, 250, 500), [box])).toBeUndefined();
    expect(visibleSpan(rect(10, 110, 250, 110), [box])).toBeUndefined();
    expect(visibleSpan(rect(0, 0, 0, 0), [box])).toBeUndefined();
    expect(visibleSpan(rect(300, 110, 700, 200), [box])).toBeUndefined();
  });
});

describe("the record of what was shown", () => {
  test("a card is shown once its whole height has been in view", () => {
    const record = new ShownRecord();
    record.add("a:1", { from: 0, to: 90 });
    expect(record.shown("a:1", 90)).toBe(true);
    expect(record.shown("b:1", 90)).toBe(false);
  });

  test("a part at a time: the parts of a tall card, in any order, add up", () => {
    const record = new ShownRecord();
    record.add("a:1", { from: 200, to: 300 });
    record.add("a:1", { from: 0, to: 120 });
    expect(record.shown("a:1", 300)).toBe(false);
    record.add("a:1", { from: 100, to: 210 });
    expect(record.shown("a:1", 300)).toBe(true);
  });

  test("a card that grew has to be shown again for what it grew by", () => {
    const record = new ShownRecord();
    record.add("a:1", { from: 0, to: 90 });
    expect(record.shown("a:1", 90)).toBe(true);
    expect(record.shown("a:1", 200)).toBe(false);
  });

  test("a sub-pixel gap is not a gap", () => {
    const record = new ShownRecord();
    record.add("a:1", { from: 0.4, to: 89.2 });
    expect(record.shown("a:1", 90)).toBe(true);
  });

  test("another draft is another card: its number is in the key, so a change has to be in view again", () => {
    const record = new ShownRecord();
    record.add("a:1", { from: 0, to: 90 });
    expect(record.shown("a:2", 90)).toBe(false);
  });

  test("every card of a list: all shown, or the first that is not", () => {
    const record = new ShownRecord();
    record.add("a:1", { from: 0, to: 90 });
    const cards = [
      { key: "a:1", height: 90 },
      { key: "b:1", height: 90 },
    ];
    expect(record.unshown(cards)).toBe(1);
    record.add("b:1", { from: 0, to: 90 });
    expect(record.unshown(cards)).toBe(0);
    expect(record.unshown([])).toBe(0);
  });

  test("starting over forgets everything: closing, unpinning and another page do it", () => {
    const record = new ShownRecord();
    record.add("a:1", { from: 0, to: 90 });
    record.reset();
    expect(record.shown("a:1", 90)).toBe(false);
  });
});
