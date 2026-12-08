import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { Window } from "happy-dom";
import { MAX_ITEM_RUN_WORK, MAX_RUN_LINES, tooNested } from "../src/shell/links/lex.ts";
import { renderMarkdown } from "../src/shell/links/markdown.ts";
import { FORMAT_FAILED } from "../src/shell/links/words.ts";

// The block pass of the parser is bounded before it runs (threat model, T-16, R-13). Measured under
// Bun (JavaScriptCore, the engine of Safari) with files of 512 KiB made of one repeated line:
//
// - a run of consecutive lines that no blank line breaks (a paragraph, a block quotation, a table's
//   body, a definition's title) is matched by one regular expression; under JavaScriptCore it is
//   linear up to 65,536 lines for a quotation and 131,072 for a paragraph, and past that it does not
//   return in minutes;
// - plain lines of one list item's text (a bullet, then lines that go on, indented or lazy, with or
//   without a blank line before them) cost the square of the run's length: 2,000 lines 190 ms, 3,000
//   lines 1.1 s, 4,000 lines 4 s, and the same under V8 at a fifth of the cost.

const window = new Window();
const globals = globalThis as unknown as { document?: unknown };
beforeAll(() => {
  globals.document = window.document;
});
afterAll(() => {
  delete globals.document;
});
const doc = window.document as unknown as Document;

const KIB_512 = 512 * 1024;
const fill = (unit: string, bytes = KIB_512) =>
  unit.repeat(Math.ceil(bytes / unit.length)).slice(0, bytes);
const lines = (unit: string, count: number) => unit.repeat(count);

describe("a run of consecutive lines is capped", () => {
  test("10,000 lines pass and 10,001 do not, whatever the lines hold", () => {
    expect(MAX_RUN_LINES).toBe(10_000);
    for (const unit of ["a\n", "> a\n", "| a | b |\n", "- a\n", "[a]: b\n", "    a\n"]) {
      expect({ unit, over: tooNested(lines(unit, MAX_RUN_LINES + 1)) }).toEqual({
        unit,
        over: true,
      });
      expect({ unit, at: tooNested(lines(unit, MAX_RUN_LINES)) }).toEqual({ unit, at: false });
    }
  });

  test("a blank line, or a line of blanks, ends the run", () => {
    const run = lines("a\n", MAX_RUN_LINES);
    expect(tooNested(`${run}\n${run}\n${run}`)).toBe(false);
    expect(tooNested(`${run} \t \n${run}`)).toBe(false);
  });

  test("a line that holds only a quotation marker is not blank", () => {
    expect(tooNested(lines(">\n", MAX_RUN_LINES + 1))).toBe(true);
    expect(tooNested(lines("> a\n>\n", MAX_RUN_LINES))).toBe(true);
  });

  test("a line ending of \\r\\n, or of \\r, is one line end and not a blank line", () => {
    expect(tooNested(lines("a\r\n", MAX_RUN_LINES + 1))).toBe(true);
    expect(tooNested(lines("a\r", MAX_RUN_LINES + 1))).toBe(true);
    expect(tooNested(lines("a\r\n", MAX_RUN_LINES))).toBe(false);
  });
});

describe("the plain lines of a list item are capped by the sum of the squares of their runs", () => {
  const item = (marker: string, indent: string, plain: number) =>
    `${marker}a\n${lines(`${indent}b\n`, plain)}`;

  test("one run of 2,000 lines passes and 2,001 do not, indented or lazy, bullet or number", () => {
    expect(MAX_ITEM_RUN_WORK).toBe(2_000 * 2_000);
    for (const [marker, indent] of [
      ["- ", "  "],
      ["- ", ""],
      ["* ", "  "],
      ["+ ", "  "],
      ["1. ", "   "],
      ["1) ", ""],
    ] as const) {
      expect({ marker, indent, over: tooNested(item(marker, indent, 2_001)) }).toEqual({
        marker,
        indent,
        over: true,
      });
      expect({ marker, indent, at: tooNested(item(marker, indent, 2_000)) }).toEqual({
        marker,
        indent,
        at: false,
      });
    }
  });

  test("a run after a blank line, still inside the item, counts as well", () => {
    expect(tooNested(`- a\n\n${lines("  b\n", 2_001)}`)).toBe(true);
    expect(tooNested(`- a\n\n${lines("b\n", 2_001)}`)).toBe(false);
  });

  test("many short runs add up: 400 runs of 100 lines pass, 401 do not", () => {
    const runs = (count: number) => `- a\n\n${`${lines("  b\n", 100)}\n`.repeat(count)}`;
    expect(tooNested(runs(400))).toBe(false);
    expect(tooNested(runs(401))).toBe(true);
  });

  test("the file the bound is for: 512 KiB of one item's lines", () => {
    expect(tooNested(`- a\n${fill("  b\n")}`)).toBe(true);
    expect(tooNested(`- a\n${fill("b\n")}`)).toBe(true);
    expect(tooNested(`1. a\n${fill("b\n")}`)).toBe(true);
    expect(tooNested(`- a\n\n${fill("  b\n")}`)).toBe(true);
    expect(tooNested(`> - a\n>\n${fill(">   b\n")}`)).toBe(true);
    expect(tooNested(`- a\n\n  b\n${fill("b\n")}`)).toBe(true);
  });

  test("a bullet or a number line ends the run: lines between bullets are not one run", () => {
    // Each chunk is 8,000 lines under the cap of a run; as one run of plain lines it would be over.
    const chunks = (unit: string) =>
      `- a\n${`${lines(unit, 8_000 / unit.split("\n").length)}\n`.repeat(5)}`;
    expect(tooNested(chunks("  b\n  b\n  b\n  - c\n"))).toBe(false);
    expect(tooNested(chunks("  b\n  - c\n"))).toBe(false);
    expect(tooNested(chunks("- a\n  b\n"))).toBe(false);
    expect(tooNested(chunks("  b\n  b\n"))).toBe(true);
  });

  test("lines that are not in an item are not counted: after a blank, a line at the bullet's indent ends it", () => {
    expect(tooNested(`- a\n\nx\n${lines("y\n", 5_000)}`)).toBe(false);
    expect(tooNested(`- a\n\n${lines("| a | b |\n", 5_000)}`)).toBe(false);
    expect(tooNested(`  - a\n\n  x\n${lines("  y\n", 5_000)}`)).toBe(false);
    expect(tooNested(`# Title\n\n${lines("a\n", 5_000)}`)).toBe(false);
  });

  test("a nested item's lines count, and an item inside a quotation too", () => {
    expect(tooNested(`- a\n  - b\n${lines("    c\n", 2_001)}`)).toBe(true);
    expect(tooNested(`- a\n  - b\n\n  d\n${lines("    c\n", 2_001)}`)).toBe(true);
    expect(tooNested(`> - a\n${lines("> b\n", 2_001)}`)).toBe(true);
  });
});

describe("what an honest document holds is not caught", () => {
  test("a README, a long specification with long quotations, a table of 5,000 rows", () => {
    const readme = Array.from(
      { length: 300 },
      (_, n) =>
        `## Section ${n}\n\nSome words about it, ${"and more ".repeat(10)}\n\n- one\n- two with\n  a second line\n  and a third\n- three\n\n1. first\n2. second\n\n\`\`\`sh\n${lines("npm run x\n", 40)}\`\`\`\n`,
    ).join("\n");
    expect(tooNested(readme)).toBe(false);
    const spec = Array.from(
      { length: 200 },
      (_, n) =>
        `### ${n}\n\n${lines("> a long quotation, ten words or so in a line of it\n", 60)}\n- a\n  - b\n    - c\n`,
    ).join("\n");
    expect(tooNested(spec)).toBe(false);
    const table = `| h | i |\n| - | - |\n${lines("| a | b |\n", 5_000)}`;
    expect(tooNested(table)).toBe(false);
    expect(tooNested(`# T\n\n${table}\n\ntext\n`)).toBe(false);
    // A step list whose items each hold a code listing of 150 lines.
    const steps = Array.from(
      { length: 30 },
      (_, n) => `${n + 1}. Step\n\n   \`\`\`\n${lines("   code line\n", 150)}   \`\`\`\n`,
    ).join("\n");
    expect(tooNested(steps)).toBe(false);
  });
});

describe("the files that did not return are shown unformatted at once", () => {
  const render = (text: string) => {
    const out = renderMarkdown(text, () => undefined);
    const box = doc.createElement("div");
    box.append(...out.nodes);
    return box;
  };

  // The probe's files of 512 KiB each, by what the line is. Each took more than a minute under Bun
  // (more than ten under the cliff of the regular expressions), or minutes under V8 for the list ones.
  const hostile: [string, string][] = [
    ["a quotation, > a", fill("> a\n")],
    ["a paragraph, a", fill("a\n")],
    ["a paragraph with hard breaks", fill("a  \n")],
    ["a quotation with blank quoted lines", fill("> a\n>\n")],
    ["a quotation of nested quotations", fill("> > a\n")],
    ["a quotation of bullets", fill("> - a\n")],
    ["a quotation of numbers", fill("> 1. a\n")],
    ["a quotation, then lazy lines", `> a\n${fill("a\n")}`],
    ["a table's body of lines with no pipe", `| h | i |\n| - | - |\n${fill("a\n")}`],
    ["a setext heading after a paragraph", `${fill("a\n")}===\n`],
    ["a definition with a title of lines", `[a]: b "t\n${fill("t\n")}"\n`],
    ["one item's indented lines", `- a\n${fill("  b\n")}`],
    ["one item's lazy lines", `- a\n${fill("b\n")}`],
    ["one numbered item's lazy lines", `1. a\n${fill("b\n")}`],
    ["one item's lines after a blank", `- a\n\n${fill("  b\n")}`],
    ["one quoted item's lines", `> - a\n>\n${fill(">   b\n")}`],
  ];
  for (const [name, text] of hostile) {
    test(name, () => {
      const started = performance.now();
      const box = render(text);
      expect(performance.now() - started).toBeLessThan(5_000);
      expect([...box.querySelectorAll(".as-doc-trouble")].map((n) => n.textContent)).toEqual([
        FORMAT_FAILED,
      ]);
      expect(box.querySelector("pre")?.textContent === text).toBe(true);
    }, 8_000);
  }

  // Large files of short runs are not caught, and return at once.
  const passing: [string, string][] = [
    ["a loose list of 100,000 items", fill("- a\n\n")],
    ["a loose numbered list", fill("1. a\n\n")],
    ["items of two lines", fill("- a\n  b\n\n")],
    ["paragraphs", fill("a\n\n")],
    ["headings", fill("# a\n\n")],
    ["quotations", fill("> a\n\n")],
    ["definitions", fill("[a]: b\n\n")],
    ["items with children", fill("- a\n  - b\n\n")],
  ];
  for (const [name, text] of passing) {
    test(`still lexed, and quickly: ${name}`, () => {
      const started = performance.now();
      const box = render(text);
      expect(performance.now() - started).toBeLessThan(5_000);
      expect(box.querySelector(".as-doc-trouble")).toBeNull();
    }, 8_000);
  }
});
