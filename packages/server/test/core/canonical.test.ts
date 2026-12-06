import { describe, expect, test } from "bun:test";
import { canonicalize } from "../../src/core/index.ts";

// RFC 8785 for the resend rule: two requests that differ only in key order or spacing are the same
// request.

describe("canonicalize", () => {
  test("sorts object keys at every depth and writes no whitespace", () => {
    expect(canonicalize({ b: 1, a: { d: [2, 1], c: null } })).toBe(
      '{"a":{"c":null,"d":[2,1]},"b":1}',
    );
  });

  test("keeps arrays in order and writes the JSON scalars", () => {
    expect(canonicalize([3, "x", true, false, null, 1.5, -0, 1e21])).toBe(
      '[3,"x",true,false,null,1.5,0,1e+21]',
    );
  });

  test("sorts keys by UTF-16 code units, not by code points", () => {
    // U+1F600 is the surrogate pair D83D DE00, which sorts below U+FFFD.
    expect(canonicalize({ "�": 1, "😀": 2, a: 3 })).toBe('{"a":3,"😀":2,"�":1}');
  });

  test("escapes strings as JSON does", () => {
    expect(canonicalize({ 'k"ey': 'li\nne "q" \\ \u0001' })).toBe(
      '{"k\\"ey":"li\\nne \\"q\\" \\\\ \\u0001"}',
    );
  });

  test("two spellings of one request give one text", () => {
    const a = canonicalize({ askId: "x", items: [{ id: "a", text: "T", options: ["1", "2"] }] });
    const b = canonicalize({ items: [{ options: ["1", "2"], text: "T", id: "a" }], askId: "x" });
    expect(a).toBe(b);
  });

  test.each([
    ["undefined", undefined],
    ["a function", () => 1],
    ["a symbol", Symbol("s")],
    ["a bigint", 10n],
    ["NaN", Number.NaN],
    ["Infinity", Number.POSITIVE_INFINITY],
  ])("refuses %s, which JSON cannot hold", (_, value) => {
    expect(() => canonicalize(value)).toThrow(/RFC 8785/);
    expect(() => canonicalize({ nested: [value] })).toThrow(TypeError);
  });
});
