import { describe, expect, test } from "bun:test";
import {
  ABOUT_QUOTE_CHARS,
  aboutProblem,
  BOARD_PROTOCOL_VERSION,
  quoteHidesCharacters,
  quoteOf,
  SCHEMA_IDS,
} from "../src/index.ts";
import { validateAgainst, validateBoardMessage, validateUpdateRequest } from "../src/validate.ts";

// A chat message about a file (page contract 6.2 and 6.3, 1.7; Issue #197): what the shell may send,
// what the agent receives, and what the thread of the state shows. The quote is text of a file that
// the user selected: capped, and free of what does not show.

const version = BOARD_PROTOCOL_VERSION;
const chat = (about: unknown) => ({ version, type: "chat", id: 1, text: "Is this right?", about });

describe("the board's chat request, with `about`", () => {
  test.each([
    { link: 3 },
    { link: 3, lines: "12" },
    { link: 3, lines: "12-25" },
    { link: 3, anchor: "retention" },
    { link: 3, lines: "4", quote: "a passage", thread: "t-9k2" },
    { link: 3, quote: "x".repeat(ABOUT_QUOTE_CHARS) },
  ])("takes %j", (about) => {
    expect(validateBoardMessage("toHost", chat(about)).ok).toBe(true);
  });

  test.each([
    ["no link", { lines: "12" }],
    ["a link that is no number", { link: "3" }],
    ["a link of 0", { link: 0 }],
    ["lines and a heading together", { link: 3, lines: "1", anchor: "a" }],
    ["lines that are not lines", { link: 3, lines: "12:25" }],
    ["lines of eight digits", { link: 3, lines: "12345678" }],
    ["an empty quote", { link: 3, quote: "" }],
    ["a quote over the cap", { link: 3, quote: "x".repeat(ABOUT_QUOTE_CHARS + 1) }],
    ["a thread that is no ID", { link: 3, thread: "a b" }],
    ["a path, which the shell never sends", { link: 3, file: "docs/spec.md" }],
  ])("refuses %s", (_case, about) => {
    expect(validateBoardMessage("toHost", chat(about)).ok).toBe(false);
  });
});

describe("what the agent receives and the thread shows", () => {
  const about = { file: "docs/spec.md", lines: "12-25", quote: "a passage", thread: "t-1" };

  test("the event carries the file's path, never a number", () => {
    const event = {
      cursor: "abc12345.4",
      type: "chat",
      text: "Is this right?",
      about,
      who: "Ada",
      when: "2026-12-11T10:00:00Z",
    };
    expect(validateAgainst(SCHEMA_IDS.chatEvent, event).ok).toBe(true);
    expect(validateAgainst(SCHEMA_IDS.chatEvent, { ...event, about: { link: 3 } }).ok).toBe(false);
    expect(
      validateAgainst(SCHEMA_IDS.chatEvent, { ...event, about: { ...about, anchor: "a" } }).ok,
    ).toBe(false);
  });

  test("an agent's reply may name the thread", () => {
    const reply = { action: "reply", text: "Yes.", to: "abc12345.4", thread: "t-1" };
    expect(validateUpdateRequest({ askId: "ask-1", actions: [reply] }).ok).toBe(true);
    expect(
      validateUpdateRequest({ askId: "ask-1", actions: [{ ...reply, thread: "t 1" }] }).ok,
    ).toBe(false);
  });
});

describe("the quote of a selection", () => {
  test("keeps line breaks and tabs, drops what does not show, and trims", () => {
    const { text, cut } = quoteOf("  one\r\n\ttwo‮​\u0000 three \n");
    expect(text).toBe("one\n\ttwo three");
    expect(cut).toBe(false);
    expect(quoteHidesCharacters(text)).toBe(false);
  });

  test("is cut at the cap without splitting a character", () => {
    const { text, cut } = quoteOf(`${"x".repeat(ABOUT_QUOTE_CHARS - 1)}😀 more`);
    expect(cut).toBe(true);
    expect(text.length).toBeLessThanOrEqual(ABOUT_QUOTE_CHARS);
    expect(text.endsWith("x")).toBe(true);
  });

  test("is empty when nothing shows", () => {
    expect(quoteOf("​ ‮\n").text).toBe("");
  });

  test("the session refuses what the shell would not have made", () => {
    for (const bad of ["a‮b", "a\u0000b", "a b", "a​b"]) {
      expect(quoteHidesCharacters(bad)).toBe(true);
      expect(aboutProblem({ quote: bad })).toBeDefined();
    }
    expect(aboutProblem({ quote: "one\n\ttwo" })).toBeUndefined();
    // Blank, untrimmed or with other line ends: nothing the shell would have made.
    for (const bad of ["   ", " ", " a", "a ", "a\n", "\ta", "a\r\nb"]) {
      expect(aboutProblem({ quote: bad })).toBeDefined();
    }
  });
});

describe("the lines and the heading", () => {
  test("are those of a citation, and never both", () => {
    expect(aboutProblem({ lines: "12-25" })).toBeUndefined();
    expect(aboutProblem({ anchor: "title-states" })).toBeUndefined();
    expect(aboutProblem({ lines: "5", anchor: "a" })).toBeDefined();
    expect(aboutProblem({ lines: "9-2" })).toBeDefined();
    expect(aboutProblem({ lines: "1-600" })).toBeDefined();
    expect(aboutProblem({ lines: 12 })).toBeDefined();
    expect(aboutProblem({ anchor: "a‮b" })).toBeDefined();
    expect(aboutProblem({ anchor: "h".repeat(121) })).toBeDefined();
  });
});
