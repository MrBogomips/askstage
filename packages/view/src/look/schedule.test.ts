import { describe, expect, test } from "bun:test";
import {
  ACTIVATION,
  BOARD_ENTRANCE,
  CLOSING,
  countAt,
  endOf,
  fallenAt,
  HOVER_MS,
  KEYFRAMES,
  STATUS_PULSE_MS,
  travelledAt,
} from "./schedule.ts";

const SCREEN_LIMIT = 2000;
const ACTIVATION_LIMIT = 2350;
const OTHER_LIMIT = 1000;

describe("the screens' timing (Q17, D6)", () => {
  test("the activation, lift included, ends within 2.35 s", () => {
    const total = ACTIVATION.liftAt + ACTIVATION.lift;
    expect(total).toBe(2350);
    expect(total).toBeLessThanOrEqual(ACTIVATION_LIMIT);
  });

  test("the question is written and its dot has fallen before the lift starts", () => {
    const { write, fall, liftAt } = ACTIVATION;
    expect(write.delay + write.duration).toBeLessThanOrEqual(fall.delay);
    expect(fall.delay + fall.duration).toBeLessThan(liftAt);
    expect([fallenAt(0, 250), fallenAt(250, 250)]).toEqual([0, 1]);
  });

  test("the closing screen's entrance ends under 2 s, its wall open before the dot is far", () => {
    const total = CLOSING.travel.delay + CLOSING.travel.duration;
    expect(total).toBe(1700);
    expect(total).toBeLessThan(SCREEN_LIMIT);
    expect(CLOSING.steps).toEqual([
      { selector: "", keyframes: "as-wall", delay: 0, duration: 300 },
    ]);
    expect(endOf(CLOSING.steps)).toBeLessThan(total);
  });

  test("every other animation stays under 1 s", () => {
    expect(endOf(BOARD_ENTRANCE)).toBe(600);
    expect(endOf(BOARD_ENTRANCE)).toBeLessThan(OTHER_LIMIT);
    expect(ACTIVATION.lift).toBeLessThan(OTHER_LIMIT);
    expect(HOVER_MS).toBe(150);
    for (const step of [...CLOSING.steps, ...BOARD_ENTRANCE]) {
      expect(step.duration).toBeLessThan(OTHER_LIMIT);
    }
  });

  test("the status dot is the one loop, 1.6 s long", () => {
    expect(STATUS_PULSE_MS).toBe(1600);
  });

  test("every step names keyframes that exist, and no keyframes go unused", () => {
    const used = new Set([...CLOSING.steps, ...BOARD_ENTRANCE].map((step) => step.keyframes));
    used.add("as-pulse");
    expect([...used].sort()).toEqual(Object.keys(KEYFRAMES).sort());
  });
});

describe("the dot's way and the figures that count with it", () => {
  const { duration } = CLOSING.travel;

  test("the dot starts at 0, ends at 1, never goes back and never passes the end", () => {
    expect(travelledAt(-50, duration)).toBe(0);
    expect(travelledAt(duration * 5, duration)).toBe(1);
    expect(travelledAt(10, 0)).toBe(1);
    let last = 0;
    for (let elapsed = 0; elapsed <= duration; elapsed += 16) {
      const now = travelledAt(elapsed, duration);
      expect(now).toBeGreaterThanOrEqual(last);
      last = now;
    }
  });

  test.each([0, 1, 3, 12, 100, 12345])("%i counts from 0 and is itself only at the end", (n) => {
    expect(countAt(n, 0)).toBe(0);
    expect(countAt(n, 0.999)).toBeLessThanOrEqual(n);
    expect(countAt(n, 1)).toBe(n);
  });
});
