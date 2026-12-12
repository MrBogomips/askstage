// The shell's check of a page's `size` message (page contract, 5.8, claim D13; threat model, T-4 and
// T-5): the shape only. Every malformed shape is refused with the one reason `size`, which the shell
// counts in the console and tells nobody.

import { describe, expect, test } from "bun:test";
import { checkPageMessage, PAGE_LIMITS } from "../../src/page/index.ts";

const never = () => false;
const size = (fields: Record<string, unknown> = {}) => ({
  askstage: 1,
  type: "size",
  width: 1400,
  height: 900,
  ...fields,
});
const refused = (data: unknown) =>
  expect(checkPageMessage(data, never)).toEqual({ ok: false, reason: "size" });

describe("D13: a size message", () => {
  test("takes a width and a height and keeps them as whole pixels", () => {
    expect(checkPageMessage(size(), never)).toEqual({
      ok: true,
      message: { type: "size", width: 1400, height: 900 },
    });
    expect(checkPageMessage(size({ width: 812.6, height: 1.2 }), never)).toEqual({
      ok: true,
      message: { type: "size", width: 813, height: 1 },
    });
  });

  test("takes the ends of the range: 1 and 100,000", () => {
    const top = PAGE_LIMITS.sizeMax;
    expect(top).toBe(100_000);
    expect(checkPageMessage(size({ width: 1, height: top }), never)).toEqual({
      ok: true,
      message: { type: "size", width: 1, height: top },
    });
  });

  test("asks nothing of the questions it covers", () => {
    let asked = 0;
    checkPageMessage(size(), () => {
      asked += 1;
      return true;
    });
    expect(asked).toBe(0);
  });

  test("refuses a number outside 1 to 100,000, in either field", () => {
    for (const bad of [0, 0.99, -1, -1400, 100_001, 1e9, Number.MAX_VALUE, -0]) {
      refused(size({ width: bad }));
      refused(size({ height: bad }));
    }
  });

  test("refuses what is not a finite number", () => {
    for (const bad of [
      Number.NaN,
      Number.POSITIVE_INFINITY,
      Number.NEGATIVE_INFINITY,
      "1400",
      "",
      null,
      undefined,
      true,
      [],
      [1400],
      {},
      { valueOf: () => 1400 },
      1400n,
    ]) {
      refused(size({ width: bad }));
      refused(size({ height: bad }));
    }
  });

  test("refuses a size with a field missing", () => {
    refused({ askstage: 1, type: "size", width: 1400 });
    refused({ askstage: 1, type: "size", height: 900 });
    refused({ askstage: 1, type: "size" });
  });

  test("refuses a field it does not name, also one that is undefined or a future one", () => {
    refused(size({ scale: 1 }));
    refused(size({ dpr: undefined }));
    refused(size({ question: "guarantee" }));
    refused(size({ left: 0 }));
  });

  test("a hostile object does not get past the envelope or throw", () => {
    refused(size({ width: { toString: () => "1" } }));
    expect(checkPageMessage(Object.create({ ...size() }), never)).toEqual({
      ok: false,
      reason: "not-a-message",
    });
  });
});
