import { describe, expect, test } from "bun:test";
import { DRAFT_GAP_MS, Trickle } from "../src/shell/trickle.ts";

// The trickle (page contract, section 5.2), on a fake clock.

const clock = () => {
  let now = 0;
  let timers: { at: number; run: () => void; id: number }[] = [];
  let next = 0;
  return {
    timers: {
      set: (run: () => void, ms: number) => {
        next += 1;
        timers.push({ at: now + ms, run, id: next });
        return next;
      },
      clear: (id: unknown) => {
        timers = timers.filter((timer) => timer.id !== id);
      },
    },
    advance(ms: number) {
      const until = now + ms;
      for (;;) {
        const due = timers.filter((timer) => timer.at <= until).sort((a, b) => a.at - b.at)[0];
        if (due === undefined) break;
        timers = timers.filter((timer) => timer !== due);
        now = due.at;
        due.run();
      }
      now = until;
    },
  };
};

describe("D9: a page's answers reach the session process as a trickle", () => {
  test("the first goes at once, then one per gap, each question keeping its last", () => {
    const fake = clock();
    const passed: string[] = [];
    const trickle = new Trickle<string>((item) => passed.push(item), fake.timers);
    trickle.push("a", "a1");
    expect(passed).toEqual(["a1"]);
    trickle.push("a", "a2");
    trickle.push("b", "b1");
    trickle.push("a", "a3");
    expect(passed).toEqual(["a1"]);
    fake.advance(DRAFT_GAP_MS);
    expect(passed).toEqual(["a1", "a3"]);
    fake.advance(DRAFT_GAP_MS);
    expect(passed).toEqual(["a1", "a3", "b1"]);
    fake.advance(DRAFT_GAP_MS * 10);
    expect(passed).toHaveLength(3);
  });

  test("a flood of a thousand answers on fifty questions passes at most one per gap", () => {
    const fake = clock();
    const passed: string[] = [];
    const trickle = new Trickle<string>((item) => passed.push(item), fake.timers);
    for (let at = 0; at < 1_000; at += 1) trickle.push(`q${at % 50}`, `q${at % 50}:${at}`);
    expect(passed).toHaveLength(1);
    fake.advance(DRAFT_GAP_MS * 5);
    expect(passed).toHaveLength(6);
    fake.advance(DRAFT_GAP_MS * 100);
    // Each question's last answer, once.
    expect(passed).toHaveLength(51);
    expect(passed.slice(1).every((item) => Number(item.split(":")[1]) >= 950)).toBe(true);
  });

  test("the question that waited longest leaves first, even if it keeps changing", () => {
    const fake = clock();
    const passed: string[] = [];
    const trickle = new Trickle<string>((item) => passed.push(item), fake.timers);
    trickle.push("x", "x0");
    trickle.push("a", "a1");
    trickle.push("b", "b1");
    trickle.push("a", "a2");
    fake.advance(DRAFT_GAP_MS);
    expect(passed.at(-1)).toBe("a2");
  });

  test("D11: clearing drops what waits; what was passed stays passed", () => {
    const fake = clock();
    const passed: string[] = [];
    const trickle = new Trickle<string>((item) => passed.push(item), fake.timers);
    trickle.push("a", "a1");
    trickle.push("b", "b1");
    expect(trickle.waiting).toBe(1);
    trickle.clear();
    fake.advance(DRAFT_GAP_MS * 3);
    expect(passed).toEqual(["a1"]);
    trickle.push("c", "c1");
    expect(passed).toEqual(["a1", "c1"]);
  });
});
