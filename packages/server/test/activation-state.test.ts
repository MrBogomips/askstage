import { describe, expect, test } from "bun:test";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { activationRule, decideActivation, parseActivationState } from "../src/activation-state.ts";

// Local noon of a day, so the machine's zone cannot move it across midnight.
const day = (d: number, hour = 12) => new Date(2026, 11, d, hour, 0, 0).getTime();

describe("the activation screen's once-a-day rule (#171)", () => {
  test("the first of the day shows, the second does not, the next day shows", () => {
    const first = decideActivation({}, day(10, 9));
    expect(first.show).toBe(true);
    const second = decideActivation(first.next, day(10, 20));
    expect(second.show).toBe(false);
    expect(second.next.lastShown).toBe(day(10, 9));
    expect(second.next.lastStart).toBe(day(10, 20));
    expect(decideActivation(second.next, day(11, 0)).show).toBe(true);
  });

  test("a showing in the future of the local day shows again", () => {
    expect(decideActivation({ lastShown: day(12) }, day(10)).show).toBe(true);
  });

  test("the reader keeps each valid field and drops the rest, never throwing", () => {
    const iso = new Date(day(10)).toISOString();
    expect(parseActivationState(JSON.stringify({ lastStart: iso, lastShown: iso }))).toEqual({
      lastStart: day(10),
      lastShown: day(10),
    });
    expect(
      parseActivationState(JSON.stringify({ lastShown: iso, lastStart: "yesterday" })),
    ).toEqual({
      lastShown: day(10),
    });
    for (const text of [
      "",
      "{",
      "[]",
      "null",
      '"x"',
      '{"lastShown":5}',
      '{"lastShown":"2026-12-10"}',
    ]) {
      expect(parseActivationState(text)).toEqual({});
    }
  });

  test("through the file: it shows once, a malformed file shows and is rewritten, no folder shows", () => {
    const home = mkdtempSync(join(tmpdir(), "askstage-activation-"));
    let now = day(10, 9);
    const errors: unknown[] = [];
    const env = { XDG_CONFIG_HOME: home } as never;
    const rule = activationRule({
      env,
      clock: { now: () => now, after: () => () => {} },
      report: (e) => errors.push(e),
    });
    expect(rule()).toBe(true);
    // The write is not awaited by the rule: wait for the rename.
    const file = () => {
      for (const folder of [home, join(home, "askstage")]) {
        try {
          return readFileSync(join(folder, "state.json"), "utf8");
        } catch {}
      }
      return undefined;
    };
    return new Promise<void>((done) =>
      setTimeout(() => {
        expect(parseActivationState(file() ?? "").lastShown).toBe(day(10, 9));
        now = day(10, 18);
        expect(rule()).toBe(false);
        writeFileSync(join(home, "askstage", "state.json"), "{ nope");
        expect(rule()).toBe(true);
        expect(errors).toEqual([]);
        const none = activationRule({
          env: {} as never,
          clock: { now: () => now, after: () => () => {} },
          report: () => {},
        });
        expect(none()).toBe(true);
        expect(none()).toBe(true);
        done();
      }, 100),
    );
  });
});
