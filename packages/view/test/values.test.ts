import { describe, expect, test } from "bun:test";
import { chosenOf, plainAnswer } from "../src/shell/plain-answer.ts";
import { valueView } from "../src/shell/value-view.ts";

describe("D2: the value view", () => {
  test("is the value as indented JSON", () => {
    expect(valueView({ attempts: 5 })).toEqual({ text: '{\n  "attempts": 5\n}', found: false });
    expect(valueView("<b>bold</b>").text).toBe('"<b>bold</b>"');
  });

  test("spells out characters that do not show, and says it did", () => {
    const view = valueView({ note: "ok‮gnp.exe​" });
    expect(view.found).toBe(true);
    expect(view.text).toContain("⟨U+202E⟩");
    expect(view.text).toContain("⟨U+200B⟩");
    expect(view.text).not.toContain("‮");
  });

  test("JSON's own escapes of the controls show as escapes, and the indentation stays", () => {
    const view = valueView({ a: "line\nbreak\u0007" });
    expect(view.text).toBe('{\n  "a": "line\\nbreak\\u0007"\n}');
    expect(view.found).toBe(false);
  });
});

describe("E8: the plain form's answer", () => {
  const plain = {
    text: "Which region?",
    options: [
      { id: "eu", label: "Europe" },
      { id: "us", label: "United States" },
      { id: "ap", label: "Asia Pacific" },
    ],
    multiple: true,
  };

  test("takes the options in the declaration's order and the free text as typed", () => {
    expect(plainAnswer(plain, new Set(["ap", "eu"]), "  near users ")).toEqual({
      value: { options: ["eu", "ap"], text: "  near users " },
      summary: "Europe · Asia Pacific · near users",
    });
  });

  test("is none when nothing is chosen and nothing typed", () => {
    expect(plainAnswer(plain, new Set(), "   ")).toBeNull();
  });

  test("drops a free text where none is offered", () => {
    expect(plainAnswer({ ...plain, free: false }, new Set(["us"]), "x")).toEqual({
      value: { options: ["us"], text: "" },
      summary: "United States",
    });
  });

  test("cuts the summary between characters, never inside one", () => {
    const answer = plainAnswer({ text: "?" }, new Set(), "😀".repeat(150));
    expect(answer?.summary.length).toBeLessThanOrEqual(200);
    expect(answer?.summary).toBe("😀".repeat(100));
  });

  test("D11: the form starts from the held answer, or from nothing", () => {
    expect(chosenOf({ options: ["eu"], text: "x" })).toEqual({
      chosen: new Set(["eu"]),
      free: "x",
    });
    expect(chosenOf(undefined)).toEqual({ chosen: new Set(), free: "" });
    expect(chosenOf("odd")).toEqual({ chosen: new Set(), free: "" });
  });
});
