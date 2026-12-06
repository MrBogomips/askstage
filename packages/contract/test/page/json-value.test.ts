// An answer's value: plain JSON within 12,000 characters and 32 levels [D2, E6].

import { describe, expect, test } from "bun:test";
import { PAGE_LIMITS, readJsonValue } from "../../src/page/index.ts";

const nested = (depth: number): unknown => {
  let value: unknown = 0;
  for (let level = 0; level < depth; level += 1) value = [value];
  return value;
};

describe("readJsonValue", () => {
  test("takes plain JSON and returns its text", () => {
    const value = { attempts: 5, delays: [1, 2.5], name: "exp", on: true, none: null };
    expect(readJsonValue(value)).toEqual({ ok: true, text: JSON.stringify(value) });
    for (const scalar of [null, true, 0, -1.5, "", "text"]) {
      expect(readJsonValue(scalar)).toEqual({ ok: true, text: JSON.stringify(scalar) });
    }
  });

  test("counts every character of the JSON text, brackets and escapes too", () => {
    const fits = "x".repeat(PAGE_LIMITS.valueChars - 2);
    expect(readJsonValue(fits).ok).toBe(true);
    expect(readJsonValue(`${fits}x`)).toEqual({ ok: false, reason: "too-large" });
    expect(readJsonValue("\n".repeat(6_000))).toEqual({ ok: false, reason: "too-large" });
    const brackets = Array.from({ length: 4_000 }, () => []);
    expect(readJsonValue(brackets)).toEqual({ ok: false, reason: "too-large" });
  });

  test("takes 32 levels and refuses 33", () => {
    expect(readJsonValue(nested(32)).ok).toBe(true);
    expect(readJsonValue(nested(33))).toEqual({ ok: false, reason: "too-deep" });
  });

  test("refuses what is not JSON: NaN, infinities, undefined, functions, a Map, a Date, a cycle, a hole", () => {
    const cycle: Record<string, unknown> = {};
    cycle.self = cycle;
    // biome-ignore lint/suspicious/noSparseArray: the hole is what is tested
    const holes = [1, , 3];
    for (const value of [
      Number.NaN,
      Number.POSITIVE_INFINITY,
      undefined,
      () => 1,
      new Map(),
      new Date(0),
      cycle,
      holes,
      10n,
      Symbol("s"),
    ]) {
      expect(readJsonValue(value)).toEqual({ ok: false, reason: "not-json" });
    }
    expect(readJsonValue({ nested: { when: new Date(0) } })).toEqual({
      ok: false,
      reason: "not-json",
    });
  });

  test("takes the same object twice in a value: only a cycle is refused", () => {
    const shared = { a: 1 };
    expect(readJsonValue([shared, shared]).ok).toBe(true);
  });

  test("refuses an object with another prototype, and an object with no prototype", () => {
    expect(readJsonValue(Object.create(null)).ok).toBe(false);
    class Box {
      x = 1;
    }
    expect(readJsonValue(new Box()).ok).toBe(false);
  });

  test("stops at the first excess, so a huge value costs at most the limit", () => {
    const huge = Array.from({ length: 1_000_000 }, (_, index) => index);
    const started = performance.now();
    expect(readJsonValue(huge)).toEqual({ ok: false, reason: "too-large" });
    expect(performance.now() - started).toBeLessThan(200);
  });
});
