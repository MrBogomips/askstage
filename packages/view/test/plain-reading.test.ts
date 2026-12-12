import { describe, expect, test } from "bun:test";
import { PAGE_LIMITS, type PlainQuestion } from "@askstage/contract";
import { readPlain } from "../src/shell/plain-answer.ts";

// Issue #29: the form hands over only an answer whose value the session would take, so a refusal for
// length never has to erase what the user typed, and no board message passes the socket's limit.

const plain: PlainQuestion = { text: "?", options: [{ id: "eu", label: "EU" }], free: true };
const limit = PAGE_LIMITS.valueChars;
// The value is {"options":[],"text":"..."}: 22 characters around the text, 2 of them the quotes.
const fits = (text: string, chosen: readonly string[] = []) =>
  !("tooLong" in readPlain(plain, new Set(chosen), text));
const ROOM = limit - JSON.stringify({ options: [], text: "" }).length;

describe("readPlain: what the form may hand over", () => {
  test("an answer within the limit is the answer, and none is none", () => {
    expect(readPlain(plain, new Set(["eu"]), "near")).toMatchObject({
      answer: { value: { options: ["eu"], text: "near" } },
    });
    expect(readPlain(plain, new Set(), "  ")).toEqual({ answer: null });
  });

  test("a text the session would refuse for what does not show is named, with options chosen or not", () => {
    for (const chosen of [[], ["eu"]]) {
      expect(readPlain(plain, new Set(chosen), "ok\u{E0041}")).toMatchObject({
        hidden: expect.stringContaining("U+E0041"),
      });
      expect(readPlain(plain, new Set(chosen), "\u2800")).toMatchObject({
        hidden: expect.stringContaining("nothing that shows"),
      });
    }
    // Line breaks, tabs and an emoji with its joiner are the user's to type; no free answer, no text.
    expect(readPlain(plain, new Set(), "a\n\tb \u{1F469}\u200D\u{1F4BB}")).toHaveProperty("answer");
    expect(readPlain({ ...plain, free: false }, new Set(["eu"]), "\u200B")).toHaveProperty(
      "answer",
    );
  });

  test("a text whose value is exactly the limit is taken, one character more is too long", () => {
    expect(fits("x".repeat(ROOM))).toBe(true);
    expect(readPlain(plain, new Set(), "x".repeat(ROOM + 1))).toEqual({ tooLong: true });
  });

  test("characters that JSON escapes count as the session counts them", () => {
    // Each quote is two characters in the value, so half the room is too much.
    expect(fits('"'.repeat(Math.floor(ROOM / 2)))).toBe(true);
    expect(readPlain(plain, new Set(), '"'.repeat(Math.floor(ROOM / 2) + 1))).toEqual({
      tooLong: true,
    });
  });

  test("a huge paste is too long without being read through", () => {
    expect(readPlain(plain, new Set(["eu"]), "y".repeat(5_000_000))).toEqual({ tooLong: true });
  });

  test("the chosen options count toward the limit", () => {
    expect(fits("x".repeat(ROOM - 4), ["eu"])).toBe(true);
    expect(readPlain(plain, new Set(["eu"]), "x".repeat(ROOM - 3))).toEqual({ tooLong: true });
  });
});
