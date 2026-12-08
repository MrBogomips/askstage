// Whether a document writes a target as an address (page contract, section 3.1; threat model T-16,
// F9): right after the `(` of a link or a picture or the `]:` of a reference, blanks and one `<`
// between, ended by `)`, `>`, `#`, a blank or the line's end. No parser runs.

import { describe, expect, test } from "bun:test";
import { documentWritesTarget } from "../../src/page/index.ts";

const writes = (text: string, target: string) => documentWritesTarget(text, target);

describe("an address written as one", () => {
  test("in a link, a picture and a reference", () => {
    expect(writes("[a](plan.md)", "plan.md")).toBe(true);
    expect(writes("![p](img/flow.png)", "img/flow.png")).toBe(true);
    expect(writes("[r]: plan.md", "plan.md")).toBe(true);
    expect(writes("[r]:plan.md", "plan.md")).toBe(true);
    expect(writes("[r]: <plan.md>", "plan.md")).toBe(true);
    expect(writes("[r]:   \t <plan.md>", "plan.md")).toBe(true);
  });

  test("with blanks, in angle brackets, with a title, a heading part, or a line break after the (", () => {
    expect(writes("[a]( plan.md )", "plan.md")).toBe(true);
    expect(writes("[a](<my plan.md>)", "my plan.md")).toBe(true);
    expect(writes("[a]( <my plan.md> )", "my plan.md")).toBe(true);
    expect(writes('[a](plan.md "title")', "plan.md")).toBe(true);
    expect(writes("[a](plan.md 'title')", "plan.md")).toBe(true);
    expect(writes("[a](plan.md#risks)", "plan.md")).toBe(true);
    expect(writes("[a](plan.md#risks)", "plan.md#risks")).toBe(true);
    expect(writes("[a](\nplan.md)", "plan.md")).toBe(true);
    expect(writes("[a](\r\n  plan.md\r\n)", "plan.md")).toBe(true);
  });

  test("at the end of the text or of a line, with CRLF line ends", () => {
    expect(writes("[a](plan.md", "plan.md")).toBe(true);
    expect(writes("[r]: plan.md\r\nnext line", "plan.md")).toBe(true);
    expect(writes("[r]: plan.md\nnext line", "plan.md")).toBe(true);
    expect(writes("x\r\n[r]: plan.md\r\n", "plan.md")).toBe(true);
  });

  test("a later occurrence counts when an earlier one does not", () => {
    expect(writes("see x/plan.md and plan.md.bak and [a](plan.md)", "plan.md")).toBe(true);
  });

  test("in a code block too: no parser runs", () => {
    expect(writes("```\n[a](plan.md)\n```", "plan.md")).toBe(true);
  });

  test("a target with characters a pattern would read: taken as written", () => {
    expect(writes("[a](<a+b (1).md>)", "a+b (1).md")).toBe(true);
    expect(writes("[a](a+b (1).md)", "a+b (1).md")).toBe(true);
    expect(writes("[a](<[x].md>)", "[x].md")).toBe(true);
    expect(writes("[a](a.*?^$|b.md)", "a.*?^$|b.md")).toBe(true);
    expect(writes("[a](aXb.md)", "a.b.md")).toBe(false);
    expect(writes("[a](ab.md)", "a+b.md")).toBe(false);
  });
});

describe("a piece of the text that is not an address", () => {
  test("the end of another address, after a slash or a name", () => {
    expect(writes("[m](archive/meeting-notes.md)", "notes.md")).toBe(false);
    expect(writes("https://host/x/SECURITY.md", "SECURITY.md")).toBe(false);
    expect(writes("![p](https://host/a.png)", "a.png")).toBe(false);
    expect(writes("[a](old/plan.md)", "plan.md")).toBe(false);
    expect(writes("[a](xplan.md)", "plan.md")).toBe(false);
  });

  test("the start of a longer name", () => {
    expect(writes("[a](plan.md.bak)", "plan.md")).toBe(false);
    expect(writes("[a](plan.mdx)", "plan.md")).toBe(false);
    expect(writes("[a](plan.md/more)", "plan.md")).toBe(false);
  });

  test("prose, a bare word, a different opening, two brackets", () => {
    expect(writes("open plan.md for the plan", "plan.md")).toBe(false);
    expect(writes("(plan.md is here", "plan.md")).toBe(true);
    expect(writes("[a]plan.md", "plan.md")).toBe(false);
    expect(writes("[a]: x plan.md", "plan.md")).toBe(false);
    expect(writes("[a](<<plan.md>)", "plan.md")).toBe(false);
    expect(writes("[a](x <plan.md>)", "plan.md")).toBe(false);
    expect(writes("<plan.md>", "plan.md")).toBe(false);
    expect(writes("] : plan.md", "plan.md")).toBe(false);
  });

  test("an empty target, a target with a blank at an end, an empty text", () => {
    expect(writes("[a]()", "")).toBe(false);
    expect(writes("[a]( plan.md )", " plan.md")).toBe(false);
    expect(writes("[a]( plan.md )", "plan.md ")).toBe(false);
    expect(writes("", "plan.md")).toBe(false);
  });
});

describe("the scan is bounded", () => {
  const timed = (run: () => boolean): { value: boolean; ms: number } => {
    const start = performance.now();
    const value = run();
    return { value, ms: performance.now() - start };
  };
  const MIB_HALF = 512 * 1024;

  test("512 KiB of ( is a scan, not a search for each", () => {
    const { value, ms } = timed(() => writes("(".repeat(MIB_HALF), "plan.md"));
    expect(value).toBe(false);
    expect(ms).toBeLessThan(250);
  });

  test("512 KiB of blanks after a (, of one target again and again, and of a near miss", () => {
    for (const text of [
      `(${" ".repeat(MIB_HALF)}`,
      "x/plan.md".repeat(MIB_HALF / 9),
      "(plan.mdx".repeat(MIB_HALF / 9),
      "( <".repeat(MIB_HALF / 3),
      "a".repeat(MIB_HALF),
    ]) {
      const { value, ms } = timed(() => writes(text, `${"a".repeat(1000)}b`));
      expect(value).toBe(false);
      expect(ms).toBeLessThan(500);
      const found = timed(() => writes(text, "plan.md"));
      expect(found.ms).toBeLessThan(500);
    }
  });

  test("a text and a target of one repeated letter, the worst for a search that goes back", () => {
    const { value, ms } = timed(() => writes("a".repeat(MIB_HALF), "a".repeat(1000)));
    expect(value).toBe(false);
    expect(ms).toBeLessThan(250);
  });

  test("agrees with the plain definition on every short text of a small alphabet", () => {
    const plain = (text: string, target: string): boolean => {
      for (let from = text.indexOf(target); from >= 0; from = text.indexOf(target, from + 1)) {
        const after = text[from + target.length];
        if (!(after === undefined || ")>#  \t\n\r".includes(after))) continue;
        const lead = /(\(|\]:)[ \t\n\r]*<?[ \t\n\r]*$/.test(text.slice(0, from));
        if (lead) return true;
      }
      return false;
    };
    const alphabet = ["(", ")", "]", ":", "<", ">", "#", " ", "\n", "a", "b"];
    const targets = ["a", "ab", "aa", "a b", "(a", "ba"];
    let checked = 0;
    const walk = (text: string, depth: number): void => {
      for (const target of targets) {
        expect({ text, target, got: writes(text, target) }).toEqual({
          text,
          target,
          got: plain(text, target) && target === target.trim(),
        });
        checked += 1;
      }
      if (depth === 0) return;
      for (const char of alphabet) walk(text + char, depth - 1);
    };
    walk("", 5);
    expect(checked).toBeGreaterThan(50_000);
  });
});
