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
