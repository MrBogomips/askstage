import { describe, expect, test } from "bun:test";
import {
  ACTIVATION,
  BOARD_ENTRANCE,
  CLOSING,
  countAt,
  endOf,
  HOVER_MS,
  KEYFRAMES,
  STATUS_PULSE_MS,
  travelledAt,
  typedAt,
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

  test("everything the activation shows has arrived before the lift starts", () => {
    expect(endOf(ACTIVATION.steps)).toBeLessThanOrEqual(ACTIVATION.liftAt);
    expect(ACTIVATION.prompt.delay + ACTIVATION.prompt.duration).toBeLessThanOrEqual(
      ACTIVATION.liftAt,
    );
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
    for (const step of [...ACTIVATION.steps, ...CLOSING.steps, ...BOARD_ENTRANCE]) {
      expect(step.duration).toBeLessThan(OTHER_LIMIT);
    }
  });

  test("the status dot is the one loop, 1.6 s long", () => {
    expect(STATUS_PULSE_MS).toBe(1600);
  });

  test("every step names keyframes that exist, and no keyframes go unused", () => {
    const used = new Set(
      [...ACTIVATION.steps, ...CLOSING.steps, ...BOARD_ENTRANCE].map((step) => step.keyframes),
    );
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

describe("the prompt types in a fixed time", () => {
  test("nothing at the start, everything at the end, whole characters in between", () => {
    const text = "5 questions from your agent";
    expect(typedAt(text, 0, 550)).toBe("");
    expect(typedAt(text, 550, 550)).toBe(text);
    expect(typedAt(text, 9999, 550)).toBe(text);
    expect(text.startsWith(typedAt(text, 275, 550))).toBe(true);
    expect(typedAt(text, 275, 550).length).toBeGreaterThan(0);
    expect(typedAt(text, 10, 0)).toBe(text);
  });

  test("a character outside the basic plane is never cut in two", () => {
    const text = "a😀b";
    for (let elapsed = 0; elapsed <= 90; elapsed += 10) {
      expect([...text].join("").startsWith(typedAt(text, elapsed, 90))).toBe(true);
      expect(typedAt(text, elapsed, 90)).not.toMatch(/[\uD800-\uDBFF]$/);
    }
  });
});
