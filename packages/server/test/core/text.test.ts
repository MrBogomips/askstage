import { describe, expect, test } from "bun:test";
import { CURSOR_PATTERN, NAME_MAX_CHARS, TITLE_MAX_CHARS } from "@askstage/contract";
import { cursorOf, EPOCH_LENGTH, isRealUtcTime, parseCursor } from "../../src/core/index.ts";
import { deriveTitle, makeEpoch, nameOf, timeOf } from "../../src/core/text.ts";

describe("the epoch", () => {
  test("is eight characters of lower-case letters and digits", () => {
    const epoch = makeEpoch({ bytes: (count) => Uint8Array.from({ length: count }, (_, i) => i) });
    expect(epoch).toHaveLength(EPOCH_LENGTH);
    expect(epoch).toBe("01234567");
  });

  test("a byte that would bias the alphabet is drawn again", () => {
    // 252 and above would make the first characters likelier: they are skipped.
    const draws = [
      Uint8Array.from([255, 252, 253, 254, 0, 1, 2, 3]),
      Uint8Array.from([4, 5, 6, 7]),
    ];
    const asked: number[] = [];
    const epoch = makeEpoch({
      bytes: (count) => {
        asked.push(count);
        return draws.shift() ?? new Uint8Array(count);
      },
    });
    expect(epoch).toBe("01234567");
    expect(asked).toEqual([8, 4]);
  });

  test("wraps a byte past the alphabet's size onto it", () => {
    const epoch = makeEpoch({ bytes: (count) => new Uint8Array(count).fill(36 + 10) });
    expect(epoch).toBe("aaaaaaaa");
  });
});

describe("cursors", () => {
  test("are `<epoch>.<seq>`, and read back", () => {
    expect(cursorOf("k3x9a1b2", 7)).toBe("k3x9a1b2.7");
    expect(parseCursor("k3x9a1b2.7")).toEqual({ epoch: "k3x9a1b2", seq: 7 });
    expect(parseCursor("k3x9a1b2.0")).toEqual({ epoch: "k3x9a1b2", seq: 0 });
  });

  test.each([
    "",
    "latest",
    "k3x9a1b2",
    "k3x9a1b2.",
    "k3x9a1b2.-1",
    "k3x9a1b2.01",
    "k3x9a1b2.1.2",
    "K3X9A1B2.1",
    "abc.1",
    "k3x9a1b2.99999999999999999",
  ])("%j is no cursor", (cursor) => {
    expect(parseCursor(cursor)).toBeUndefined();
  });

  test("a cursor of a number past the safe integers is refused although the pattern allows its length", () => {
    expect(new RegExp(CURSOR_PATTERN).test("k3x9a1b2.9999999999999999")).toBe(true);
    expect(parseCursor("k3x9a1b2.9999999999999999")).toBeUndefined();
  });
});

describe("times", () => {
  test("a clock reading is written in UTC without zero milliseconds", () => {
    expect(timeOf(Date.parse("2026-10-31T14:20:03Z"))).toBe("2026-10-31T14:20:03Z");
    expect(timeOf(Date.parse("2026-10-31T14:20:03.250Z"))).toBe("2026-10-31T14:20:03.250Z");
  });

  test.each([
    "2026-10-31T14:20:03Z",
    "2026-02-28T00:00:00Z",
    "2028-02-29T10:00:00Z",
    "2000-02-29T10:00:00Z",
    "2026-04-30T23:59:59Z",
    "2026-10-31T14:20:03.250Z",
  ])("%s names a real day", (when) => {
    expect(isRealUtcTime(when)).toBe(true);
  });

  test.each([
    "2026-02-30T10:00:00Z",
    "2026-02-29T10:00:00Z",
    "2100-02-29T10:00:00Z",
    "2026-04-31T10:00:00Z",
    "2026-10-31 14:20:03Z",
    "2026-10-31T14:20:03+02:00",
    "yesterday",
    "",
  ])("%j does not", (when) => {
    expect(isRealUtcTime(when)).toBe(false);
  });
});

describe("names and titles", () => {
  test("a name is trimmed, and none is left for blank or absent text", () => {
    expect(nameOf("  Ada Lovelace ")).toBe("Ada Lovelace");
    expect(nameOf("   ")).toBeUndefined();
    expect(nameOf(undefined)).toBeUndefined();
  });

  test("a name is cut to the contract's limit, counting characters, not code units", () => {
    const long = "😀".repeat(NAME_MAX_CHARS + 10);
    expect([...(nameOf(long) as string)]).toHaveLength(NAME_MAX_CHARS);
  });

  test("a title is kept when it fits, else cut with an ellipsis within the limit", () => {
    expect(deriveTitle("Which database?")).toBe("Which database?");
    const cut = deriveTitle(`${"word ".repeat(40)}end`);
    expect([...cut].length).toBeLessThanOrEqual(TITLE_MAX_CHARS);
    expect(cut.endsWith("…")).toBe(true);
    expect(cut).not.toContain(" …");
  });
});
