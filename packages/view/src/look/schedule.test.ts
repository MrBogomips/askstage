import { describe, expect, test } from "bun:test";
import {
  ACTIVATION,
  BOARD_ENTRANCE,
  CLOSING,
  countAt,
  DRAWER_MS,
  endOf,
  HOVER_MS,
  KEYFRAMES,
  STATUS_PULSE_MS,
  TAB_PULSE_MS,
  TAB_PULSES,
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

  test("the closing screen's entrance, the fade included, ends under 2 s", () => {
    const total = Math.max(endOf(CLOSING.steps), CLOSING.count.delay + CLOSING.count.duration);
    expect(total).toBe(1800);
    expect(total).toBeLessThan(SCREEN_LIMIT);
    expect(CLOSING.steps[0]).toMatchObject({ keyframes: "as-fade", delay: 0 });
  });

  test("the figures start counting when they are on screen", () => {
    const figures = CLOSING.steps.find((step) => step.selector.includes("as-figures"));
    expect(figures).toBeDefined();
    expect(CLOSING.count.delay).toBeGreaterThanOrEqual(figures?.delay ?? Number.POSITIVE_INFINITY);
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

  test("the drawer opens in 0.2 s and its tab pulses twice, 0.9 s in all (DESIGN.md, section 5)", () => {
    expect(DRAWER_MS).toBe(200);
    expect(TAB_PULSE_MS * TAB_PULSES).toBe(900);
    expect(KEYFRAMES["as-tab-pulse"]?.[0]).toBe("50%");
  });

  test("every step names keyframes that exist, and no keyframes go unused", () => {
    const used = new Set(
      [...ACTIVATION.steps, ...CLOSING.steps, ...BOARD_ENTRANCE].map((step) => step.keyframes),
    );
    used.add("as-pulse");
    used.add("as-tab-pulse");
    expect([...used].sort()).toEqual(Object.keys(KEYFRAMES).sort());
  });
});

describe("the figures count up in a fixed time", () => {
  const duration = CLOSING.count.duration;

  test.each([0, 1, 3, 12, 100, 12345])("%i starts at 0 and ends at its value", (n) => {
    expect(countAt(n, 0, duration)).toBe(0);
    expect(countAt(n, duration, duration)).toBe(n);
    expect(countAt(n, duration * 5, duration)).toBe(n);
  });

  test("a large figure takes no longer than a small one", () => {
    expect(countAt(100000, duration, duration)).toBe(100000);
    expect(countAt(100000, duration / 2, duration)).toBeGreaterThan(50000);
  });

  test("it never goes down and never passes its value", () => {
    let last = 0;
    for (let elapsed = 0; elapsed <= duration; elapsed += 16) {
      const now = countAt(250, elapsed, duration);
      expect(now).toBeGreaterThanOrEqual(last);
      expect(now).toBeLessThanOrEqual(250);
      last = now;
    }
  });

  test("a time before the start, or no duration, gives a whole answer", () => {
    expect(countAt(7, -50, duration)).toBe(0);
    expect(countAt(7, 10, 0)).toBe(7);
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
