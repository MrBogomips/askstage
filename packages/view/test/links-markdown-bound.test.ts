import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { Window } from "happy-dom";
import { Lexer, type Token } from "marked";
import {
  boundedLex,
  INLINE_BUDGET_MS,
  MAX_INDENT_COLUMNS,
  MAX_INLINE_CHARS,
  MAX_LINE_MARKERS,
  tooNested,
} from "../src/shell/links/lex.ts";
import { renderMarkdown } from "../src/shell/links/markdown.ts";
import { FORMAT_FAILED, PARTLY_UNFORMATTED } from "../src/shell/links/words.ts";

// The bound on the Markdown view's work (threat model, T-16, R-13): a file built to make the parser
// run for minutes is shown unformatted before it is lexed, or has its inline text left as it is,
// and the first four inputs below, which took 88.7 s, 12.7 s, 36.5 s and 7 s at 512 KiB with the
// parser alone, are handled in under five seconds.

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
const render = (text: string, lex?: (text: string) => Token[], now?: () => number) => {
  const out = renderMarkdown(text, () => undefined, lex, now);
  const box = doc.createElement("div");
  box.append(...out.nodes);
  return box;
};
const notice = (box: HTMLElement) =>
  [...box.querySelectorAll(".as-doc-trouble")].map((node) => node.textContent);

describe("the four hostile inputs of 512 KiB are handled in under five seconds each", () => {
  const nested = (depth: number, indent: number) =>
    Array.from({ length: depth }, (_, level) => `${" ".repeat(indent * level)}- a`).join("\n");
  // The same nesting written as markers on one line, which no indentation guard sees.
  const fill = (unit: string) => unit.repeat(Math.ceil(KIB_512 / unit.length)).slice(0, KIB_512);
  const inputs: [string, string, "unformatted" | "partly"][] = [
    ["_a repeated", "_a".repeat(KIB_512 / 2), "partly"],
    ["*a repeated", "*a".repeat(KIB_512 / 2), "partly"],
    ["a list nested 700 deep (512 KiB)", nested(700, 2), "unformatted"],
    ["a list nested 2,000 deep", nested(2_000, 2), "unformatted"],
    ["> repeated", ">".repeat(KIB_512), "unformatted"],
    [
      "a list nested 2,000 deep by markers, line after line",
      fill(`${"- ".repeat(2_000)}a\n`),
      "unformatted",
    ],
    ["- repeated on one line", fill("- "), "unformatted"],
    ["1. repeated on one line", fill("1. "), "unformatted"],
    ["> - alternating on one line", fill("> - "), "unformatted"],
    ["- > alternating on one line", fill("- > "), "unformatted"],
    ["> > > repeated on many lines", `${"> ".repeat(40)}x\n`.repeat(KIB_512 / 82), "unformatted"],
  ];
  for (const [name, text, how] of inputs) {
    test(`${name}`, () => {
      const started = performance.now();
      const box = render(text);
      expect(performance.now() - started).toBeLessThan(5_000);
      if (how === "unformatted") {
        expect(notice(box)).toEqual([FORMAT_FAILED]);
        // The text is shown as it is.
        expect(box.querySelector("pre")?.textContent).toBe(text);
      } else {
        expect(notice(box)).toEqual([PARTLY_UNFORMATTED]);
        expect(box.textContent).toContain("_a".slice(1));
      }
    }, 6_000);
  }
});

describe("before lexing: a nesting the builder would not draw is shown unformatted", () => {
  test("a line that starts with more than 128 columns of blanks, a tab counting as 4", () => {
    expect(MAX_INDENT_COLUMNS).toBe(128);
    expect(tooNested(`${" ".repeat(128)}- a`)).toBe(false);
    expect(tooNested(`${" ".repeat(129)}- a`)).toBe(true);
    expect(tooNested(`${"\t".repeat(32)}a`)).toBe(false);
    expect(tooNested(`${"\t".repeat(33)}a`)).toBe(true);
    expect(tooNested(`${" ".repeat(100)}\t\t\t\t\t\t\t\ta`)).toBe(true);
    expect(tooNested(`fine\n\n${" ".repeat(200)}deep\nfine`)).toBe(true);
    expect(tooNested(`fine\r${" ".repeat(200)}deep`)).toBe(true);
  });

  test("a line that starts with more than 32 quotation markers, blanks between them allowed", () => {
    expect(MAX_LINE_MARKERS).toBe(32);
    expect(tooNested(`${">".repeat(32)} a`)).toBe(false);
    expect(tooNested(`${">".repeat(33)} a`)).toBe(true);
    expect(tooNested(`${"> ".repeat(33)}a`)).toBe(true);
    expect(tooNested(`${" > \t".repeat(33)}a`)).toBe(true);
    expect(tooNested(`${"> ".repeat(32)}a`)).toBe(false);
    // A marker that is not at the line's start does not count.
    expect(tooNested(`a ${">".repeat(100)}`)).toBe(false);
    expect(tooNested("a\n> b\n> > c\n")).toBe(false);
  });

  test("list bullets and numbers count as markers too, alone or among quotation markers", () => {
    expect(tooNested(`${"- ".repeat(32)}a`)).toBe(false);
    expect(tooNested(`${"- ".repeat(33)}a`)).toBe(true);
    expect(tooNested(`${"1. ".repeat(33)}a`)).toBe(true);
    expect(tooNested(`${"2) ".repeat(33)}a`)).toBe(true);
    expect(tooNested(`${"* ".repeat(33)}a`)).toBe(true);
    expect(tooNested(`${"+ ".repeat(33)}a`)).toBe(true);
    expect(tooNested(`${"> - ".repeat(17)}a`)).toBe(true);
    expect(tooNested(`${"- > ".repeat(17)}a`)).toBe(true);
    // Not markers: a dash or a number with no blank after it, a number with no closer.
    expect(tooNested(`${"-".repeat(100)} a`)).toBe(false);
    expect(tooNested(`${"1.".repeat(100)}`)).toBe(false);
    expect(tooNested(`${"12 ".repeat(100)}`)).toBe(false);
    expect(tooNested(`${"-a ".repeat(100)}`)).toBe(false);
    expect(tooNested("-\n-\n-\n")).toBe(false);
  });

  test("an ordinary document is not caught: indented code, nested lists, quotations", () => {
    const text = [
      "# T",
      "",
      "- a",
      "  - b",
      "    - c",
      "",
      "    code",
      "",
      "> q",
      "> > q2",
      "",
    ].join("\n");
    expect(tooNested(text)).toBe(false);
  });

  test("the document then shows its own text under the line that says it could not be formatted", () => {
    const text = `# Title\n\n${" ".repeat(200)}- deep\n`;
    const box = render(text);
    expect(notice(box)).toEqual([FORMAT_FAILED]);
    expect(box.querySelector("pre")?.textContent).toBe(text);
    expect(box.querySelector("h1")).toBeNull();
  });
});

describe("the inline pass is the view's own: an item over 16 KiB, or after 1,500 ms, is its text", () => {
  test("the caps are 16 KiB and 1,500 ms", () => {
    expect(MAX_INLINE_CHARS).toBe(16 * 1024);
    expect(INLINE_BUDGET_MS).toBe(1_500);
  });

  test("an item over the cap shows as its text, the others are formatted, and the view says part is unformatted", () => {
    const big = `*${"x ".repeat(MAX_INLINE_CHARS)}*`;
    const box = render(`# Head\n\n${big}\n\nafter *this* one\n`);
    expect(notice(box)).toEqual([PARTLY_UNFORMATTED]);
    const paragraphs = [...box.querySelectorAll("p:not(.as-doc-trouble)")];
    expect(paragraphs).toHaveLength(2);
    // The item is its source, asterisks and all; no emphasis was made of it.
    expect(paragraphs[0]?.textContent).toBe(big);
    expect(paragraphs[0]?.querySelector("em")).toBeNull();
    expect(paragraphs[1]?.querySelector("em")?.textContent).toBe("this");
    expect(box.querySelector("h1")?.textContent).toBe("Head");
  });

  test("an item of exactly the cap is formatted", () => {
    const edge = `*${"x".repeat(MAX_INLINE_CHARS - 2)}*`;
    expect(edge).toHaveLength(MAX_INLINE_CHARS);
    const box = render(edge);
    expect(notice(box)).toEqual([]);
    expect(box.querySelector("em")).not.toBeNull();
  });

  test("the source of a capped item shows as written: ampersands and tags are text", () => {
    const big = `<b>&amp; &lt;</b> ${"y ".repeat(MAX_INLINE_CHARS)}`;
    const box = render(big);
    expect(box.querySelector("p:not(.as-doc-trouble)")?.textContent).toBe(big);
    expect(box.querySelector("b")).toBeNull();
  });

  test("when the inline pass has used more than 1,500 ms, every remaining item is its text", () => {
    // Each look at the clock is 400 ms later than the last.
    let ticks = 0;
    const now = () => ticks++ * 400;
    const text = Array.from({ length: 12 }, (_, index) => `item *${index}*`).join("\n\n");
    const box = render(text, undefined, now);
    expect(notice(box)).toEqual([PARTLY_UNFORMATTED]);
    const formatted = box.querySelectorAll("p em").length;
    expect(formatted).toBeGreaterThan(0);
    expect(formatted).toBeLessThan(12);
    // Every item is there, formatted or as its text, in order.
    const paragraphs = [...box.querySelectorAll("p:not(.as-doc-trouble)")];
    expect(paragraphs).toHaveLength(12);
    expect(paragraphs.at(-1)?.textContent).toBe("item *11*");
  });

  test("a clock that stays under the budget changes nothing", () => {
    const box = render("a *b*\n\nc *d*\n", undefined, () => 0);
    expect(notice(box)).toEqual([]);
    expect(box.querySelectorAll("em")).toHaveLength(2);
  });
});

describe("a normal document gives the nodes the parser's own lexer gave", () => {
  const DOCUMENT = [
    "---",
    "title: x",
    "---",
    "# Title with *emphasis* and `code`",
    "",
    "A paragraph with a [link](http://example.com/a), an ![image](http://example.com/i.png),",
    "a <b>tag</b>, an &amp; and a https://example.com/auto address.",
    "",
    "- [x] done",
    "- [ ] open",
    "  1. nested *item*",
    "  2. second",
    "",
    "> a quotation",
    "> > inside",
    "",
    "| a | b |",
    "|:--|--:|",
    "| *c* | `d` |",
    "",
    "Setext",
    "======",
    "",
    "```js",
    "code *not* parsed",
    "```",
    "",
    "[ref]: http://example.com/ref",
    "Use [ref] and \\*escaped\\*.\r",
    "",
  ].join("\n");

  test("the same HTML as the plain lexer, with no notice", () => {
    const plain = render(DOCUMENT, (text) => new Lexer({ gfm: true }).lex(text));
    const bounded = render(DOCUMENT);
    expect(bounded.innerHTML).toBe(plain.innerHTML);
    expect(notice(bounded)).toEqual([]);
  });

  test("the tokens are the same as the lexer's own, line endings included", () => {
    for (const text of [DOCUMENT, "a\r\nb\r\n\r\n*c*\rd", "", "\n\n", "x"]) {
      const own = boundedLex(text, () => 0);
      expect(own.trimmed).toBe(false);
      expect(JSON.stringify(own.tokens)).toBe(JSON.stringify(new Lexer({ gfm: true }).lex(text)));
    }
  });
});
