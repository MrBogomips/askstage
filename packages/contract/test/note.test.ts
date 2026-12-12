import { describe, expect, test } from "bun:test";
import {
  hiddenInText,
  noteProblem,
  PAGE_LIMITS,
  SCHEMA_IDS,
  userTextProblem,
} from "../src/index.ts";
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
    // A subdivision flag: England, Scotland and Wales are a black flag and its tag sequence.
    "\u{1F3F4}\u{E0067}\u{E0062}\u{E0065}\u{E006E}\u{E0067}\u{E007F} \u{1F3F4}\u{E0067}\u{E0062}\u{E0073}\u{E0063}\u{E0074}\u{E007F}",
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
    ["a tag character after a word", "ok\u{E0041}"],
    ["tag characters after a flag with no cancel tag", "\u{1F3F4}\u{E0067}\u{E0062}"],
    ["tag characters after another emoji, with a cancel tag", "\u{1F600}\u{E0067}\u{E007F}"],
    ["tag characters after a flag's own sequence", "\u{1F3F4}\u{E0067}\u{E007F}\u{E0041}"],
    [
      "a made-up subdivision flag that spells words",
      "\u{1F3F4}\u{E0068}\u{E0069}\u{E0064}\u{E0065}\u{E007F}",
    ],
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

describe("hiddenInText", () => {
  test("names each character that does not show once, in order, and none that a note keeps", () => {
    expect(hiddenInText("a\u200bb\u202ec\u200b")).toEqual(["\u200b", "\u202e"]);
    // A stray joiner or selector is named, so that the shell can show it.
    expect(hiddenInText("ok\u200c\u200d\ufe0fok")).toEqual(["\u200c", "\u200d", "\ufe0f"]);
    expect(hiddenInText("\u{1f469}\u200d\u{1f4bb} and a\u200db")).toEqual(["\u200d"]);
    expect(hiddenInText("line\n\tbreak \u2764\ufe0f \u{1f469}\u200d\u{1f4bb}")).toEqual([]);
    // A real emoji passes, keycap included.
    expect(hiddenInText("1\ufe0f\u20e3 \u{1f469}\u200d\u{1f4bb} \u2764\ufe0f")).toEqual([]);
  });

  test("a joiner or a selector beside a line break or a tab is not inside an emoji", () => {
    const smile = "\u{1f600}";
    for (const [text, named] of [
      [`ok ${smile}\n\u200d${smile}`, "\u200d"],
      [`${smile}\t\u200d${smile}\t${smile}\t\u200d${smile}`, "\u200d"],
      [`ok ${smile}\n\ufe0f`, "\ufe0f"],
      [`${smile}\u200d\n${smile}`, "\u200d"],
      ["1\t\ufe0f\u20e3", "\ufe0f"],
    ] as const) {
      expect(hiddenInText(text)).toEqual([named]);
      expect(userTextProblem(text, 2_000, "a message")).toMatch(/holds a character/);
    }
  });
});

describe("userTextProblem", () => {
  test("is one rule for a note, a message and a reason, naming the text in its sentence", () => {
    const { chatChars, noteChars, reasonChars } = PAGE_LIMITS;
    expect(userTextProblem("ok", chatChars, "a message")).toBeUndefined();
    expect(userTextProblem("", chatChars, "a message")).toBe(
      `a message is 1 to ${chatChars} characters`,
    );
    expect(userTextProblem("a\u200bb", chatChars, "a message")).toBe(
      "a message holds a character that does not show or that reorders the text",
    );
    expect(userTextProblem("\u{e0041}ok", reasonChars, "a reason")).toMatch(/^a reason holds/);
    expect(userTextProblem(" \n", reasonChars, "a reason")).toBe(
      "a reason holds nothing that shows",
    );
    // The note is the same rule with its own noun.
    for (const text of ["a\u200bb", "line\nbreak \u2764\ufe0f", "\u200c", " "]) {
      expect(noteProblem(text, noteChars)).toBe(userTextProblem(text, noteChars, "a note"));
    }
  });
});
