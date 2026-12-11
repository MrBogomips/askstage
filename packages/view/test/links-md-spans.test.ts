import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { Window } from "happy-dom";
import { Lexer } from "marked";
import { renderMarkdown } from "../src/shell/links/markdown.ts";
import { markLines, stampSpans, touching } from "../src/shell/links/md-lines.ts";

// The lines each top-level block of a document stands for (Issue #197): a citation's lines are
// mapped to the blocks that touch them, a block cited in part is whole, the lines around them are
// context and the rest is folded. The spans come from the raw text of the parser's tokens, so the
// front matter and the file's line ends must not move them.

const window = new Window();
const globals = globalThis as unknown as { document?: unknown };
beforeAll(() => {
  globals.document = window.document;
});
afterAll(() => {
  delete globals.document;
});

const spansOf = (text: string) =>
  renderMarkdown(text, () => undefined).spans.map((span) => [
    span.from,
    span.to,
    span.nodes[0]?.tagName,
  ]);

describe("the lines of each block", () => {
  const body = [
    "# Top", // 1
    "", // 2
    "para one", // 3
    "line two", // 4
    "", // 5
    "- a", // 6
    "- b", // 7
    "", // 8
    "| x | y |", // 9
    "|---|---|", // 10
    "| 1 | 2 |", // 11
    "", // 12
    "```", // 13
    "code", // 14
    "```", // 15
    "", // 16
    "> quoted", // 17
  ];
  const EXPECTED = [
    [1, 1, "H1"],
    [3, 4, "P"],
    [6, 7, "UL"],
    [9, 11, "TABLE"],
    [13, 15, "PRE"],
    [17, 17, "BLOCKQUOTE"],
  ];

  test("start at the first line of the source and end at its last", () => {
    expect(spansOf(body.join("\n"))).toEqual(EXPECTED);
  });

  test("hold with Windows line ends, and with front matter, which is a block of its own", () => {
    expect(spansOf(body.join("\r\n"))).toEqual(EXPECTED);
    const front = ["---", "title: x", "draft: true", "---"];
    const shifted = EXPECTED.map(([from, to, tag]) => [Number(from) + 4, Number(to) + 4, tag]);
    expect(spansOf([...front, ...body].join("\n"))).toEqual([[1, 4, "PRE"], ...shifted]);
    expect(spansOf([...front, ...body].join("\r\n"))).toEqual([[1, 4, "PRE"], ...shifted]);
  });

  test("the newlines of the tokens' raw text add up to the text's: nothing moves a later block", () => {
    const text = `${body.join("\n")}\n\n\n\nend\n`;
    const lexed = new Lexer({ gfm: true }).lex(text);
    expect(lexed.map((token) => token.raw).join("")).toBe(text);
    expect(spansOf(text).at(-1)).toEqual([21, 21, "P"]);
  });

  test("a text shown as written has no blocks to map", () => {
    const boom = () => {
      throw new Error("no");
    };
    expect(renderMarkdown("# a", () => undefined, boom).spans).toEqual([]);
  });
});

describe("the blocks of cited lines", () => {
  const text = [
    "# Top",
    "",
    "one",
    "",
    "two",
    "",
    "| x | y |",
    "|---|---|",
    "| 1 | 2 |",
    "| 3 | 4 |",
    "",
    "three",
    "",
    "four",
    "",
    "five",
    "",
    "six",
  ].join("\n");
  const drawn = () => {
    const rendered = renderMarkdown(text, () => undefined);
    const box = window.document.createElement("div") as unknown as HTMLElement;
    box.append(...(rendered.nodes as Node[]));
    return { box, spans: rendered.spans };
  };
  const states = (box: HTMLElement) =>
    [...box.children].map((node) =>
      node.hasAttribute("hidden")
        ? "hidden"
        : node.hasAttribute("data-hit")
          ? "hit"
          : node.hasAttribute("data-context")
            ? "context"
            : node.hasAttribute("data-fold")
              ? "fold"
              : "plain",
    );

  test("two rows of a table touch the table, which is whole", () => {
    const { spans } = drawn();
    expect(touching(spans, 9, 10).map((span) => span.nodes[0]?.tagName)).toEqual(["TABLE"]);
  });

  test("the blocks with the lines are marked, those within three lines dimmed, the rest folded with the lines said", () => {
    const { box, spans } = drawn();
    const placed = markLines(spans, { from: 9, to: 10 }, 18, true);
    expect(placed.beyond).toBe(false);
    expect(placed.hit?.tagName).toBe("TABLE");
    expect(states(box)).toEqual([
      "hidden", // # Top
      "hidden", // one
      "hidden", // two
      "fold",
      "hit", // the table, lines 7 to 10
      "context", // three, line 12
      "fold",
      "hidden", // four
      "hidden", // five
      "hidden", // six
    ]);
    const shown = [...box.children].filter((node) => !node.hasAttribute("hidden"));
    expect(shown.map((node) => node.textContent?.slice(0, 40))).toEqual([
      "⋯ lines 1–6 folded",
      "xy1234",
      "three",
      "⋯ lines 13–18 folded",
    ]);
  });

  test("the whole file keeps every block and marks the cited ones", () => {
    const { box, spans } = drawn();
    markLines(spans, { from: 3, to: 3 }, 18, false);
    expect([...box.children].some((node) => node.hasAttribute("hidden"))).toBe(false);
    expect(box.querySelectorAll("[data-hit]")).toHaveLength(1);
    expect(box.querySelector("[data-fold]")).toBeNull();
    // The whole file is all in view: nothing is dimmed.
    expect(box.querySelector("[data-context]")).toBeNull();
  });

  test("lines past the end of the file are no citation: nothing is marked or folded", () => {
    const { box, spans } = drawn();
    expect(markLines(spans, { from: 40, to: 50 }, 18, true)).toEqual({
      hit: undefined,
      beyond: true,
    });
    expect(box.querySelector("[data-hit], [hidden], [data-fold]")).toBeNull();
  });

  test("stamps each block's lines on its elements, for a selection to be mapped back", () => {
    const { box, spans } = drawn();
    stampSpans(spans);
    const table = box.querySelector("table");
    expect([table?.getAttribute("data-from"), table?.getAttribute("data-to")]).toEqual(["7", "10"]);
  });
});
