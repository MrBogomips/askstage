// The one-line rule (page contract, section 3) and the value view's spelling [D2, E7].

import { describe, expect, test } from "bun:test";
import { isOneLine, isText, spelledOut } from "../../src/page/index.ts";

describe("isOneLine", () => {
  test("takes ordinary text, emoji sequences and the three code points honest text needs", () => {
    for (const text of [
      "Delivery guarantee",
      "Ünïcödé · 30 days",
      "👩‍💻 rollout",
      "ZWNJ‌word",
      "❤️",
    ]) {
      expect(isOneLine(text, 200)).toBe(true);
    }
  });

  test("counts UTF-16 code units against the limit", () => {
    expect(isOneLine("a".repeat(200), 200)).toBe(true);
    expect(isOneLine("a".repeat(201), 200)).toBe(false);
    expect(isOneLine("😀".repeat(100), 200)).toBe(true);
    expect(isOneLine("😀".repeat(101), 200)).toBe(false);
  });

  test("refuses an empty text and anything that is not a string", () => {
    for (const value of ["", null, undefined, 3, ["x"], { text: "x" }])
      expect(isOneLine(value, 200)).toBe(false);
  });

  test("refuses controls, line breaks, format characters, separators, private use and ignorables", () => {
    const hidden = [
      "\n",
      "\r",
      "\t",
      "\u0000",
      "\u007f",
      "\u0085",
      " ",
      " ",
      "‮",
      "⁦",
      "​",
      "⁠",
      "﻿",
      "\u{e0041}",
      "­",
      "︎",
      "",
      "\u{f0000}",
      "\ud800",
    ];
    for (const char of hidden)
      expect([char, isOneLine(`safe${char}text`, 200)]).toEqual([char, false]);
  });

  test("needs something that shows: not white space, marks or the seven blank code points alone", () => {
    for (const text of [" ", "   ", "́́", "⠀", "ㅤ", "ᅟ", "ᅠ", "ﾠ", "￼", "\u{1d159}", "‍"]) {
      expect([text, isOneLine(text, 200)]).toEqual([text, false]);
    }
    expect(isOneLine(" x ", 200)).toBe(true);
  });

  test("lets through an unassigned code point: the categories, not the assignment, decide", () => {
    expect(isOneLine("x\u{2fffd}", 200)).toBe(true);
  });
});

describe("isText", () => {
  test("is a text of 1 to the given length, line breaks allowed", () => {
    expect(isText("line one\nline two", 4000)).toBe(true);
    expect(isText("", 4000)).toBe(false);
    expect(isText("x".repeat(4001), 4000)).toBe(false);
  });
});

describe("spelledOut", () => {
  test("writes out each code point that does not show, and leaves the rest", () => {
    expect(spelledOut("a‮b​c\nd")).toBe("a⟨U+202E⟩b⟨U+200B⟩c⟨U+000A⟩d");
    expect(spelledOut("plain text")).toBe("plain text");
    expect(spelledOut("\u{e0041}")).toBe("⟨U+E0041⟩");
  });
});
