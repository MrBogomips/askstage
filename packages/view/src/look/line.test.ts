import { describe, expect, test } from "bun:test";
import { track } from "./line.ts";

describe("the drawn line", () => {
  const line = track([
    [0, 0],
    [100, 0],
    [100, 100],
  ]);

  test("its runs are joined by a quarter circle", () => {
    expect(line.d).toBe("M0 0 L76 0 A24 24 0 0 1 100 24 L100 100");
    expect(line.length).toBeCloseTo(76 + 12 * Math.PI + 76);
  });

  test("a point along it lies on the run, on the bend, and is held to the two ends", () => {
    expect(line.at(50)).toEqual([50, 0]);
    const [x, y] = line.at(76 + 6 * Math.PI);
    // The middle of the bend, 24 from its centre at (76, 24).
    expect(Math.hypot(x - 76, y - 24)).toBeCloseTo(24);
    expect(x - 76).toBeCloseTo(24 - y);
    expect(line.at(-10)).toEqual([0, 0]);
    expect(line.at(10_000)).toEqual([100, 100]);
  });

  test("one point is no line", () => {
    expect(() => track([[0, 0]])).toThrow(TypeError);
  });
});
