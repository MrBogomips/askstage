// The page's zoom model (EXPERIENCE.md, section 1, "Page frame"): the steps, the ends, both fits with
// the overflow rule, and a size that never changes the scale by itself.

import { describe, expect, test } from "bun:test";
import {
  atEnd,
  canFit,
  type FrameBox,
  fitPercent,
  fitted,
  HOME,
  homed,
  loaded,
  type ReportedSize,
  reported,
  SIZE_PER_SECOND,
  SizeRate,
  stepAbove,
  stepBelow,
  stepped,
  ZOOM_STEPS,
  type ZoomState,
} from "../src/shell/zoom-model.ts";

const BOX: FrameBox = { width: 1000, height: 600 };

/** What a page reports at `percent`: its content's size, never less than the viewport it is laid out in. */
const sizeAt = (percent: number, intrinsic: { width: number; height: number }) => ({
  width: Math.max(intrinsic.width, BOX.width / (percent / 100)),
  height: Math.max(intrinsic.height, BOX.height / (percent / 100)),
});
const at = (percent: number, intrinsic: { width: number; height: number }): ZoomState =>
  reported({ percent }, sizeAt(percent, intrinsic));

describe("D13: the steps", () => {
  test("− and + go to the next step and stop at the ends", () => {
    expect(ZOOM_STEPS).toEqual([40, 50, 67, 75, 80, 90, 100, 110, 125, 150, 175, 200]);
    let state = HOME;
    const ups: number[] = [];
    for (let i = 0; i < 8; i++) {
      state = stepped(state, 1);
      ups.push(state.percent);
    }
    expect(ups).toEqual([110, 125, 150, 175, 200, 200, 200, 200]);
    expect(atEnd(state, 1)).toBe(true);
    expect(atEnd(state, -1)).toBe(false);
    for (let i = 0; i < 20; i++) state = stepped(state, -1);
    expect(state.percent).toBe(40);
    expect(atEnd(state, -1)).toBe(true);
    expect(atEnd(state, 1)).toBe(false);
  });

  test("from a fitted value that is no step, they go to the nearest step strictly beyond it", () => {
    expect([stepBelow(71), stepAbove(71)]).toEqual([67, 75]);
    expect([stepBelow(67), stepAbove(67)]).toEqual([50, 75]);
    expect([stepBelow(41), stepAbove(199)]).toEqual([40, 200]);
    expect(stepped({ percent: 71 }, -1).percent).toBe(67);
    expect(stepped({ percent: 71 }, 1).percent).toBe(75);
  });

  test("the percentage goes back to 100", () => {
    expect(homed({ percent: 43 }).percent).toBe(100);
  });
});

describe("D13: Width and Whole page", () => {
  const FIXED = { width: 1400, height: 2000 };
  const FLUID = { width: 300, height: 400 };

  test("a page that reports no size cannot fit, and a fit changes nothing", () => {
    expect(canFit(HOME)).toBe(false);
    expect(fitted({ percent: 80 }, "page", BOX)).toEqual({ percent: 80 });
    expect(canFit(at(100, FIXED))).toBe(true);
  });

  test("a page 1400 px wide: Width fits it from 100% and from 200%, and from 40% it first goes to 100%", () => {
    expect(fitted(at(100, FIXED), "width", BOX).percent).toBe(71);
    expect(fitted(at(200, FIXED), "width", BOX).percent).toBe(71);
    // At 40% the viewport is 2500 wide: the width does not overflow, so the page already fits it.
    expect(fitted(at(40, FIXED), "width", BOX).percent).toBe(100);
  });

  test("the same page, Whole page: the taller axis decides, down to the floor of 40%", () => {
    expect(fitted(at(100, FIXED), "page", BOX).percent).toBe(40);
    expect(fitted(at(200, FIXED), "page", BOX).percent).toBe(40);
    expect(fitted(at(40, FIXED), "page", BOX).percent).toBe(40);
  });

  test("a page whose height alone overflows: Whole page scales to it, Width leaves 100%", () => {
    const tall = { width: 300, height: 900 };
    expect(fitted(at(100, tall), "page", BOX).percent).toBe(67);
    expect(fitted(at(100, tall), "width", BOX).percent).toBe(100);
    expect(fitted(at(150, tall), "page", BOX).percent).toBe(67);
  });

  test("a fluid page fits at any scale: both fits go to 100%, except where it grows past the viewport", () => {
    for (const percent of [40, 100]) {
      expect(fitted(at(percent, FLUID), "width", BOX).percent).toBe(100);
      expect(fitted(at(percent, FLUID), "page", BOX).percent).toBe(100);
    }
    // At 200% the viewport is 500 x 300 and the page's 400 high overflows it: it fits at 150%.
    expect(fitted(at(200, FLUID), "width", BOX).percent).toBe(100);
    expect(fitted(at(200, FLUID), "page", BOX).percent).toBe(150);
  });

  test("a content a pixel over its viewport is rounding, not overflow", () => {
    const state = (width: number): ReportedSize => ({ width, height: 100, percent: 100 });
    expect(fitPercent("width", BOX, state(1001))).toBe(100);
    expect(fitPercent("width", BOX, state(1200))).toBe(83);
  });

  test("the fit is clamped to 40-200% and is a whole percent, not a step", () => {
    expect(fitPercent("width", BOX, { width: 1e5, height: 1, percent: 100 })).toBe(40);
    expect(fitPercent("width", BOX, { width: 1234, height: 1, percent: 100 })).toBe(81);
    expect(fitPercent("page", BOX, { width: 1, height: 1, percent: 40 })).toBe(100);
  });

  test("the size describes the scale it arrived at, not the one chosen after", () => {
    // Reported at 100%, then the user zooms to 200% before the page lays out again: the fit still
    // reads the old layout, whose viewport was the box.
    const old = at(100, FIXED);
    const later = { ...old, percent: 200 };
    expect(fitted(later, "width", BOX).percent).toBe(71);
  });

  test("a size reported later replaces the last and never refits the scale", () => {
    let state: ZoomState = { percent: 80 };
    state = reported(state, { width: 3000, height: 5000 });
    expect(state.percent).toBe(80);
    state = reported(state, { width: 10, height: 10 });
    expect(state.percent).toBe(80);
    expect(state.size).toEqual({ width: 10, height: 10, percent: 80 });
  });

  test("a new frame forgets the size and keeps the scale", () => {
    const state = loaded(at(100, FIXED));
    expect(state).toEqual({ percent: 100 });
    expect(canFit(state)).toBe(false);
    expect(loaded({ percent: 67, size: { width: 1, height: 1, percent: 67 } })).toEqual({
      percent: 67,
    });
  });
});

describe("D13: the count of sizes", () => {
  test("a frame is told to the console after ten a second, and the second after is clean", () => {
    const rate = new SizeRate();
    const took: boolean[] = [];
    for (let i = 0; i < 25; i++) took.push(rate.within(i * 10));
    expect(took.filter(Boolean)).toHaveLength(SIZE_PER_SECOND);
    expect(took.slice(0, SIZE_PER_SECOND).every(Boolean)).toBe(true);
    expect(rate.within(1005)).toBe(true);
  });
});
