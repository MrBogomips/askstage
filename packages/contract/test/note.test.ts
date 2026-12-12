import { describe, expect, test } from "bun:test";
import { hiddenInNote, noteProblem, PAGE_LIMITS, SCHEMA_IDS } from "../src/index.ts";
import { validateAgainst } from "../src/validate.ts";

// The note that goes with a Send (Issue #231): the user's own text, so a line break, a tab and what
// an emoji needs are kept, and what does not show is not.

const problem = (text: unknown) => noteProblem(text, PAGE_LIMITS.noteChars);

describe("noteProblem", () => {
  test.each([
    "Thanks.",
    "a space beside \ta tab",
    "line one\nline two\n\tindented",
    "Done ❤️",
    "\u{1f469}‍\u{1f4bb} wrote it",
    "n".repeat(2_000),
    "日本語のメモ",
  ])("accepts %j", (text) => {
    expect(problem(text)).toBeUndefined();
  });

  test.each([
    ["not a string", 3],
    ["empty", ""],
    ["over 2,000 units", "n".repeat(2_001)],
    ["nothing that shows", " \n\t "],
    ["a blank letter only", "ㅤ"],
    ["a zero-width space", "a​b"],
    ["a direction control", "a‮b"],
    ["a control character", "a\u0000b"],
    ["a carriage return", "a\r\nb"],
    ["a line separator", "a b"],
    ["a private-use character", "ab"],
    ["a lone surrogate", "a\ud800b"],
    ["joiners and a selector outside an emoji", "ok\u200c\u200d\ufe0fok"],
    ["a joiner between letters", "a\u200db"],
    ["a selector after a letter", "a\ufe0f"],
    ["a joiner after an emoji and no emoji after it", "\u{1f469}\u200d"],
  ])("refuses %s", (_name, text) => {
    expect(typeof problem(text)).toBe("string");
  });
});

describe("the note event", () => {
  const event = {
    cursor: "abc12345.3",
    type: "note",
    text: "Ship it, then tell me.",
    questionIds: ["database", "region"],
    who: "Ada",
    when: "2026-12-12T10:00:00Z",
  };

  test("validates, and is one of the events of a log", () => {
    expect(validateAgainst(SCHEMA_IDS.noteEvent, event).ok).toBe(true);
    expect(validateAgainst(SCHEMA_IDS.event, event).ok).toBe(true);
  });

  test.each([
    ["no text", { ...event, text: "" }],
    ["text over 2,000", { ...event, text: "n".repeat(2_001) }],
    ["no questions", { ...event, questionIds: [] }],
    [
      "more than 100 questions",
      { ...event, questionIds: Array.from({ length: 101 }, (_, i) => `q${i}`) },
    ],
    ["a question that is no ID", { ...event, questionIds: ["a b"] }],
    ["a field it does not define", { ...event, questionId: "database" }],
  ])("refuses %s", (_name, bad) => {
    expect(validateAgainst(SCHEMA_IDS.noteEvent, bad).ok).toBe(false);
  });
});

describe("hiddenInNote", () => {
  test("names each character that does not show once, in order, and none that a note keeps", () => {
    expect(hiddenInNote("a\u200bb\u202ec\u200b")).toEqual(["\u200b", "\u202e"]);
    // A stray joiner or selector is named, so that the shell can show it.
    expect(hiddenInNote("ok\u200c\u200d\ufe0fok")).toEqual(["\u200c", "\u200d", "\ufe0f"]);
    expect(hiddenInNote("\u{1f469}\u200d\u{1f4bb} and a\u200db")).toEqual(["\u200d"]);
    expect(hiddenInNote("line\n\tbreak \u2764\ufe0f \u{1f469}\u200d\u{1f4bb}")).toEqual([]);
  });
});
