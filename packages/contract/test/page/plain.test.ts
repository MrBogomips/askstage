// The plain value `{ options, text }` and its one shape [E8].

import { describe, expect, test } from "bun:test";
import { type PlainQuestion, plainValueOf } from "../../src/page/index.ts";

const single: PlainQuestion = {
  text: "How long are payloads kept?",
  options: [
    { id: "d7", label: "7 days" },
    { id: "d30", label: "30 days", recommended: true },
  ],
};
const multiple: PlainQuestion = { ...single, multiple: true };
const noFree: PlainQuestion = { ...single, free: false };

describe("plainValueOf", () => {
  test("takes an option, a free text, or both", () => {
    expect(plainValueOf(single, { options: ["d7"], text: "" })).toEqual({
      options: ["d7"],
      text: "",
    });
    expect(plainValueOf(single, { options: [], text: "90 days" })).toEqual({
      options: [],
      text: "90 days",
    });
    expect(plainValueOf(single, { text: "why", options: ["d30"] })).toEqual({
      options: ["d30"],
      text: "why",
    });
  });

  test("orders the options as declared", () => {
    expect(plainValueOf(multiple, { options: ["d30", "d7"], text: "" })).toEqual({
      options: ["d7", "d30"],
      text: "",
    });
  });

  test("refuses every other shape", () => {
    const refused = [
      null,
      "d7",
      [],
      { options: ["d7"] },
      { text: "x" },
      { options: ["d7"], text: "", extra: 1 },
      { options: "d7", text: "" },
      { options: ["d7"], text: 3 },
      { options: ["d1"], text: "" },
      { options: ["d7", "d7"], text: "" },
      { options: [7], text: "" },
      { options: [], text: "" },
      { options: [], text: "   " },
    ];
    for (const value of refused)
      expect([value, plainValueOf(single, value)]).toEqual([value, null]);
  });

  test("allows one option unless multiple, and no text when free is false", () => {
    expect(plainValueOf(single, { options: ["d7", "d30"], text: "" })).toBeNull();
    expect(plainValueOf(noFree, { options: ["d7"], text: "more" })).toBeNull();
    expect(plainValueOf(noFree, { options: ["d7"], text: "" })).toEqual({
      options: ["d7"],
      text: "",
    });
  });

  test("takes a free text for a question with no options", () => {
    expect(plainValueOf({ text: "Name it" }, { options: [], text: "orders" })).toEqual({
      options: [],
      text: "orders",
    });
  });
});
