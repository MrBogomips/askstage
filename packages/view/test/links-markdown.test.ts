import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { Window } from "happy-dom";
import { Lexer, type Token } from "marked";
import { MAX_DEPTH, renderMarkdown } from "../src/shell/links/markdown.ts";
import { FORMAT_FAILED } from "../src/shell/links/words.ts";

// The Markdown view's builder: the parser's token list turned into nodes, every token type of GFM,
// markup and pictures as text, links as buttons, front matter as code, the depth bound and the
// fallback when the parser throws (EXPERIENCE.md, "Links", 5; page contract, 3.1, claim F3).

const window = new Window();
const globals = globalThis as unknown as { document?: unknown };
beforeAll(() => {
  globals.document = window.document;
});
afterAll(() => {
  delete globals.document;
});
const doc = window.document as unknown as Document;

let pressed: string[] = [];
const build = (text: string, lex?: (text: string) => Token[]) => {
  pressed = [];
  const out = renderMarkdown(text, (target) => void pressed.push(target), lex);
  const box = doc.createElement("div");
  box.append(...out.nodes);
  return { box, headings: out.headings };
};
const html = (text: string): string => build(text).box.innerHTML;
const first = (text: string, selector: string): HTMLElement =>
  build(text).box.querySelector(selector) as HTMLElement;

describe("blocks", () => {
  test("headings keep their level, take focus by script, and follow the text's direction", () => {
    const { box } = build("# One\n\n###### Six\n\nSetext\n===");
    const heads = [...box.querySelectorAll("h1, h2, h3, h4, h5, h6")];
    expect(heads.map((node) => node.tagName)).toEqual(["H1", "H6", "H1"]);
    for (const node of heads) {
      expect(node.getAttribute("tabindex")).toBe("-1");
      expect(node.getAttribute("dir")).toBe("auto");
    }
  });

  test("a paragraph, emphasis, strong, strikethrough, a code span and a line break", () => {
    const { box } = build("a *b* **c** ~~d~~ `e`  \nf");
    const p = box.querySelector("p") as HTMLElement;
    expect(p.getAttribute("dir")).toBe("auto");
    expect(p.querySelector("em")?.textContent).toBe("b");
    expect(p.querySelector("strong")?.textContent).toBe("c");
    expect(p.querySelector("del")?.textContent).toBe("d");
    expect(p.querySelector("code")?.textContent).toBe("e");
    expect(p.querySelectorAll("br")).toHaveLength(1);
  });

  test("a fenced and an indented code block are text in a pre, not parsed", () => {
    const { box } = build("```js\n<b>*x*</b>\n```\n\n    indented <i>\n");
    const blocks = [...box.querySelectorAll("pre")];
    expect(blocks.map((node) => node.textContent)).toEqual(["<b>*x*</b>", "indented <i>"]);
    expect(box.querySelector("b, i, em")).toBeNull();
  });

  test("a quotation, nested, and a rule", () => {
    const { box } = build("> one\n>\n> > two\n\n---\n");
    expect(box.querySelectorAll("blockquote")).toHaveLength(2);
    expect(box.querySelectorAll("hr")).toHaveLength(1);
  });

  test("unordered and ordered lists, nested, the ordered one from its own number", () => {
    const { box } = build("- a\n  - b\n- c\n\n3. x\n4. y\n\ntext\n\n1. z\n");
    expect(box.querySelectorAll("ul")).toHaveLength(2);
    const ordered = [...box.querySelectorAll("ol")] as HTMLOListElement[];
    expect(ordered.map((list) => list.start)).toEqual([3, 1]);
    expect(box.querySelector("ul ul li")?.textContent).toBe("b");
  });

  test("a loose list keeps its paragraphs", () => {
    const { box } = build("- a\n\n  b\n- c\n");
    expect(box.querySelectorAll("li p")).toHaveLength(3);
  });

  test("task items show a box, checked or not, never an input", () => {
    for (const source of ["- [ ] open\n- [x] done\n", "- [ ] open\n\n- [x] done\n\n  more\n"]) {
      const { box } = build(source);
      const marks = [...box.querySelectorAll(".as-doc-task")];
      expect(marks.map((node) => node.getAttribute("data-checked"))).toEqual(["false", "true"]);
      expect(marks.map((node) => node.getAttribute("aria-label"))).toEqual(["Not done", "Done"]);
      expect(box.querySelector("input")).toBeNull();
      expect(box.querySelector("li")?.textContent).toBe("open");
    }
  });

  test("a table with its alignment as data, headers in th, a cell with inline markup", () => {
    const { box } = build("| a | b | c |\n|:--|:-:|--:|\n| 1 | **2** | 3 |\n");
    expect([...box.querySelectorAll("th")].map((node) => node.getAttribute("data-align"))).toEqual([
      "left",
      "center",
      "right",
    ]);
    expect(box.querySelectorAll("tbody td")).toHaveLength(3);
    expect(box.querySelector("td strong")?.textContent).toBe("2");
    expect(build("|a|\n|-|\n|b|\n").box.querySelector("th")?.hasAttribute("data-align")).toBe(
      false,
    );
  });

  test("definitions and blank lines draw nothing", () => {
    expect(html('[r]: http://example.com/x "t"\n\n\n\n')).toBe("");
  });

  test("a hard escape shows the character", () => {
    expect(first("a \\* b \\<c", "p").textContent).toBe("a * b <c");
  });

  test("the character references the parser leaves are text, the numeric ones too", () => {
    expect(first("a &amp; b &lt;i&gt; &quot;q&quot; &#65; &nbsp;|", "p").textContent).toBe(
      'a & b <i> "q" A  |',
    );
    expect(first("`&amp;`", "code").textContent).toBe("&amp;");
  });
});

describe("what stays text", () => {
  test("markup in the file, a block and inline, shows as its raw text", () => {
    const { box } = build(
      '<div onclick="x()">\nblock\n</div>\n\nA <b>bold</b> and <script>alert(1)</script>.',
    );
    expect(box.querySelector("div, b, script")).toBeNull();
    expect(box.querySelector("pre")?.textContent).toBe('<div onclick="x()">\nblock\n</div>');
    expect(box.querySelector("p")?.textContent).toBe(
      "A <b>bold</b> and <script>alert(1)</script>.",
    );
  });

  test("a picture is its words and its address, as text", () => {
    const { box } = build('![A chart](http://sink.test/a.png "t")');
    const picture = box.querySelector(".as-doc-picture") as HTMLElement;
    expect(picture.textContent).toBe("Picture not shown: A chart (http://sink.test/a.png)");
    expect(box.querySelector("img")).toBeNull();
    expect(build("![](x.png)").box.querySelector(".as-doc-picture")?.textContent).toBe(
      "Picture not shown (x.png)",
    );
  });

  test("front matter is a code block, then the rest is formatted", () => {
    const { box } = build("---\ntitle: <b>x</b>\n---\n# After\n");
    expect(box.querySelector("pre")?.textContent).toBe("title: <b>x</b>");
    expect(box.querySelector("h1")?.textContent).toBe("After");
    expect(box.querySelector("pre")?.nextElementSibling?.tagName).toBe("H1");
    expect(build("---\n---\nbody").box.querySelector("pre")).toBeNull();
  });
});

describe("links", () => {
  test("a link is a button with its words, no href and no title, and opens nothing", () => {
    const { box } = build('[words *here*](http://example.com/a "tip")');
    const button = box.querySelector("button") as HTMLButtonElement;
    expect(button.type).toBe("button");
    expect(button.className).toBe("as-doc-link");
    expect(button.textContent).toBe("words here");
    expect(button.querySelector("em")).not.toBeNull();
    expect(button.getAttributeNames().sort()).toEqual(["class", "type"]);
    expect(box.querySelector("a, [href], [title]")).toBeNull();
    expect(pressed).toEqual([]);
  });

  test("pressing it hands its target, as the document wrote it, to the view", () => {
    const { box } = build("[x](http://example.com/a?b=1#c)");
    (box.querySelector("button") as HTMLButtonElement).click();
    expect(pressed).toEqual(["http://example.com/a?b=1#c"]);
  });

  test("an autolink, a link by reference and a link with no words are buttons too", () => {
    const { box } = build(
      "<http://a.example/x> and [ref][r] and [](http://e.example/)\n\n[r]: javascript:alert(1)",
    );
    const buttons = [...box.querySelectorAll("button")] as HTMLButtonElement[];
    expect(buttons.map((node) => node.textContent)).toEqual([
      "http://a.example/x",
      "ref",
      "http://e.example/",
    ]);
    buttons[1]?.click();
    expect(pressed).toEqual(["javascript:alert(1)"]);
  });

  test("a link to a heading finds it in the map, in document order, with a repeated one numbered", () => {
    const { box, headings } = build(
      "[go](#second-1)\n\n## Second\n\n## Second\n\n#### `Code` & *em* [l](http://x)",
    );
    const heads = [...box.querySelectorAll("h2, h4")];
    expect(headings.find("#second")).toBe(heads[0] as HTMLElement);
    expect(headings.find("#second-1")).toBe(heads[1] as HTMLElement);
    expect(headings.find("#code--em-l")).toBe(heads[2] as HTMLElement);
    expect(box.querySelector("[id]")).toBeNull();
  });
});

describe("hostile text", () => {
  const HOSTILE = [
    "# T <img src=x onerror=alert(1)>",
    "<script>window.pwned = 1</script>",
    '<iframe src="http://sink.test/"></iframe>',
    "![p](http://sink.test/p.png) ![q][img]",
    "[a](javascript:alert(1)) [b](data:text/html,<b>) <javascript:alert(1)> [c](vbscript:x)",
    '<a href="javascript:x">raw</a>',
    "| <img src=x> | `<script>` |\n|-|-|\n| [d](x) | ![e](y) |",
    "> <style>*{display:none}</style>",
    "- [x] <input> <svg onload=x>",
    "‮ right-to-left override",
    "[img]: http://sink.test/ref.png",
  ].join("\n\n");

  const ELEMENTS = new Set([
    "P",
    "H1",
    "H2",
    "H3",
    "H4",
    "H5",
    "H6",
    "UL",
    "OL",
    "LI",
    "BLOCKQUOTE",
    "PRE",
    "CODE",
    "EM",
    "STRONG",
    "DEL",
    "BR",
    "HR",
    "TABLE",
    "THEAD",
    "TBODY",
    "TR",
    "TH",
    "TD",
    "SPAN",
    "BUTTON",
    "BDI",
  ]);
  const ATTRIBUTES = new Set([
    "type",
    "class",
    "dir",
    "tabindex",
    "data-align",
    "data-checked",
    "role",
    "aria-label",
    "start",
  ]);

  test("builds only the elements and the attributes the builder knows", () => {
    const { box } = build(HOSTILE);
    expect(box.querySelectorAll("*").length).toBeGreaterThan(20);
    for (const node of box.querySelectorAll("*")) {
      expect(ELEMENTS.has(node.tagName)).toBe(true);
      for (const name of node.getAttributeNames()) expect(ATTRIBUTES.has(name)).toBe(true);
    }
  });

  test("keeps every piece of markup as text, nothing that runs, nothing that loads", () => {
    const { box } = build(HOSTILE);
    const text = box.textContent ?? "";
    for (const piece of [
      "<script>window.pwned = 1</script>",
      "<iframe",
      "onerror=alert(1)",
      "<svg onload=x>",
    ]) {
      expect(text).toContain(piece);
    }
    expect(box.innerHTML).not.toContain("<script");
    expect((globalThis as { pwned?: unknown }).pwned).toBeUndefined();
  });

  test("every link of it is a button that opens nothing", () => {
    const { box } = build(HOSTILE);
    const buttons = [...box.querySelectorAll("button")] as HTMLButtonElement[];
    expect(buttons.length).toBe(5);
    for (const button of buttons) button.click();
    expect(pressed).toContain("javascript:alert(1)");
    expect(pressed).toContain("data:text/html,<b>");
  });
});

describe("the bounds", () => {
  const nested = (depth: number): string => `${"> ".repeat(depth)}deep`;

  test("nesting past the bound shows as raw text, and the tree stays that deep and no deeper", () => {
    // The parser's own lexer is given, so the view's bound before lexing (lex.ts) does not apply:
    // this is the builder's own bound.
    const { box } = build(nested(MAX_DEPTH + 10), (text) => new Lexer({ gfm: true }).lex(text));
    expect(box.querySelectorAll("blockquote").length).toBeGreaterThan(0);
    expect(box.querySelectorAll("blockquote").length).toBeLessThanOrEqual(MAX_DEPTH + 1);
    expect(box.textContent).toContain("deep");
  });

  test("a file nested past the lexer's bound, 42 quotation markers on a line, is shown unformatted before it is lexed", () => {
    const { box } = build(nested(MAX_DEPTH + 10));
    expect(box.querySelectorAll("blockquote")).toHaveLength(0);
    expect(box.children[0]?.textContent).toBe(FORMAT_FAILED);
    expect(box.children[1]?.textContent).toBe(nested(MAX_DEPTH + 10));
  });

  test("nesting that fits is built whole", () => {
    expect(build(nested(5)).box.querySelectorAll("blockquote")).toHaveLength(5);
  });

  test("inline nesting past the bound shows as raw text", () => {
    const text = `${"*a ".repeat(40)}x${" a*".repeat(40)}`;
    const { box } = build(text);
    expect(box.textContent).toContain("x");
    expect(box.querySelectorAll("em").length).toBeLessThanOrEqual(MAX_DEPTH + 1);
  });

  test("a parser that throws leaves the file's text, unformatted, under a line that says so", () => {
    const { box, headings } = build("# Title\n\n*text*\n", () => {
      throw new RangeError("Maximum call stack size exceeded");
    });
    expect(box.children).toHaveLength(2);
    expect(box.children[0]?.textContent).toBe(FORMAT_FAILED);
    expect(box.children[0]?.className).toBe("as-doc-trouble");
    expect(box.children[1]?.tagName).toBe("PRE");
    expect(box.children[1]?.textContent).toBe("# Title\n\n*text*\n");
    expect(headings.size).toBe(0);
  });

  test("a tree half built when it throws is discarded", () => {
    let calls = 0;
    const { box } = build("x", () => {
      calls += 1;
      return [
        { type: "paragraph", raw: "x", text: "x", tokens: [{ type: "text", raw: "x", text: "x" }] },
        {
          get type(): string {
            throw new Error("hostile token");
          },
        } as never,
      ];
    });
    expect(calls).toBe(1);
    expect(box.querySelector("p:not(.as-doc-trouble)")).toBeNull();
    expect(box.children[0]?.textContent).toBe(FORMAT_FAILED);
  });

  test("a document of thousands of nested quotes ends in a view, formatted or as text", () => {
    const { box } = build(nested(20_000));
    expect(box.textContent?.length).toBeGreaterThan(0);
  });
});
