import { afterAll, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import { type BoardLink, CODE_COLOUR_CHARS, CODE_LINE_CHARS } from "@askstage/contract";
import { Window } from "happy-dom";
import type { Reply } from "../src/shell/connection.ts";
import { lexCode } from "../src/shell/links/code-lex.ts";
import { MarkdownView } from "../src/shell/links/view.ts";
import { queueDialogClose } from "./queued-close.ts";

// A reference read beside a citation (Issue #163; page contract, 3.1, claim F12; threat model, T-16):
// a source file and a Markdown file's lines as numbered rows with the cited lines marked, the
// cited section of a Markdown file, the choice of the whole file, and the lexer's bounds.

const window = new Window();
const globals = globalThis as unknown as { document?: unknown };
let restoreClose = (): void => undefined;
beforeAll(() => {
  restoreClose = queueDialogClose(window);
  globals.document = window.document;
});
afterAll(() => {
  restoreClose();
  delete globals.document;
});
const doc = window.document as unknown as Document;
const later = () => new Promise<void>((done) => setTimeout(done, 0));
const one = <T extends HTMLElement = HTMLElement>(selector: string): T =>
  doc.querySelector(selector) as T;
const body = () => one(".as-doc-body");
const rows = () => [...doc.querySelectorAll(".as-code > div[data-line]")];
const marked = () => rows().filter((row) => row.hasAttribute("data-hit"));
const buttons = () =>
  [...doc.querySelectorAll(".as-doc-head button")]
    .filter((node) => !(node.closest(".as-doc-choice")?.hasAttribute("hidden") ?? false))
    .map((node) => node.textContent);

const code: BoardLink = { key: 3, name: "Retry", kind: "source", file: "src/delivery/retry.ts" };
const notes: BoardLink = { key: 7, name: "Notes", kind: "markdown", file: "docs/notes.md" };
const SOURCE = Array.from({ length: 40 }, (_, at) => `const line${at + 1} = ${at + 1};`).join("\n");

let reads: { key: number; settle: (reply: Reply) => void }[];
let asked: number;
let shown: MarkdownView;

beforeEach(() => {
  doc.body.innerHTML = "";
  reads = [];
  asked = 0;
  shown = new MarkdownView({
    read: (key) => new Promise<Reply>((settle) => reads.push({ key, settle })),
    picture: () => new Promise<Reply>(() => undefined),
    open: () => {
      asked += 1;
      return new Promise<Reply>(() => undefined);
    },
    overlayClosed: () => undefined,
    network: () => false,
    back: () => undefined,
  });
});

const reply = (key: number, text: string): Reply =>
  ({ type: "document", version: "1.7", id: 1, key, text }) as Reply;

const reading = async (
  link: BoardLink,
  cited: Parameters<MarkdownView["open"]>[1],
  text: string,
) => {
  shown.open(link, cited);
  reads[0]?.settle(reply(link.key, text));
  await later();
};

describe("a source file", () => {
  test("F12: cited lines are marked, with context, and the whole file is one control away, asked of nobody", async () => {
    await reading(code, { lines: { from: 12, to: 14 } }, SOURCE);
    expect(marked().map((row) => row.getAttribute("data-line"))).toEqual(["12", "13", "14"]);
    // Three lines of context each side, the rest said.
    expect(rows().map((row) => row.getAttribute("data-line"))).toEqual(
      Array.from({ length: 9 }, (_, at) => String(at + 9)),
    );
    expect(body().textContent).toContain("Lines 1 to 8 not shown");
    expect(body().textContent).toContain("Lines 18 to 40 not shown");
    expect(one(".as-doc-choice").hasAttribute("hidden")).toBe(false);
    expect(one('[data-action="cited"]').textContent).toBe("Cited lines");
    expect(one('[data-action="cited"]').getAttribute("aria-pressed")).toBe("true");
    one('[data-action="whole"]').click();
    expect(rows()).toHaveLength(40);
    expect(marked()).toHaveLength(3);
    expect(reads).toHaveLength(1);
    one('[data-action="cited"]').click();
    expect(rows()).toHaveLength(9);
  });

  test("F12: opened without a citation it is the whole file, with no choice", async () => {
    await reading(code, {}, SOURCE);
    expect(rows()).toHaveLength(40);
    expect(marked()).toHaveLength(0);
    expect(one(".as-doc-choice").hasAttribute("hidden")).toBe(true);
  });

  test("F12: never offers the application: no control to open it, no word of it for a file too large", async () => {
    await reading(code, { lines: { from: 1, to: 1 } }, SOURCE);
    expect(buttons()).not.toContain("Open in its application");
    expect(asked).toBe(0);
    doc.body.innerHTML = "";
    shown = new MarkdownView({
      read: () =>
        Promise.resolve({
          type: "refused",
          version: "1.7",
          id: 1,
          reason: "link-too-large",
          detail: "",
        } as Reply),
      picture: () => new Promise<Reply>(() => undefined),
      open: () => new Promise<Reply>(() => undefined),
      overlayClosed: () => undefined,
      network: () => false,
      back: () => undefined,
    });
    shown.open(code);
    await later();
    expect(body().textContent).toContain("larger than the 512 KiB");
    expect(body().textContent).not.toContain("application");
  });

  test("F12: lines beyond the file are no citation: the whole file is shown and the view says so", async () => {
    await reading(code, { lines: { from: 90, to: 99 } }, SOURCE);
    expect(rows()).toHaveLength(40);
    expect(marked()).toHaveLength(0);
    expect(body().textContent).toContain("This file has 40 lines");
  });

  test("F12: markup in a file is text: no element comes of it", async () => {
    const hostile = '<img src=x onerror="alert(1)"> <script>alert(1)</script> // </div>';
    await reading(code, {}, hostile);
    expect(body().querySelector("img, script")).toBeNull();
    expect(rows()[0]?.textContent).toBe(`1${hostile}`);
    const made = new Set([...(rows()[0]?.querySelectorAll("*") ?? [])].map((node) => node.tagName));
    expect([...made].every((tag) => tag === "I" || tag === "SPAN")).toBe(true);
  });

  test("T-16: a direction character in a comment is drawn as its code point and the head says the file holds such characters; a tab stays a tab", async () => {
    await reading(code, {}, "const ok = 1; // access\u202E granted\n\tindented();\n");
    const first = rows()[0];
    expect(first?.textContent).toContain("access⟨U+202E⟩ granted");
    expect(first?.textContent).not.toContain("\u202E");
    expect(first?.querySelector(".tk-h")?.textContent).toBe("⟨U+202E⟩");
    expect(one(".as-doc-file").textContent).toContain("Holds characters that do not show");
    expect(rows()[1]?.querySelector(".tk-h")).toBeNull();
    // A file without any says nothing.
    shown.shut();
    shown.open(code, {});
    reads[1]?.settle(reply(code.key, "plain();\n"));
    await later();
    expect(one(".as-doc-file").textContent).not.toContain("Holds characters");
  });
});

describe("a Markdown file's citation", () => {
  const TEXT =
    "# Top\n\nintro\n\n## Risks\n\nrisk text\n\n### Detail\n\ndetail text\n\n## Other\n\nother text\n";

  test("F12: lines show the blocks that hold them, formatted and marked, with context dimmed and the rest folded; Source shows the raw rows; the whole file is the formatted document, the cited blocks marked", async () => {
    await reading(notes, { lines: { from: 5, to: 7 } }, TEXT);
    const blocks = [...body().children].filter((node) => !node.hasAttribute("hidden"));
    expect(blocks.map((node) => node.tagName)).toEqual(["DIV", "P", "H2", "P", "H3", "DIV"]);
    expect(blocks.map((node) => node.textContent)).toEqual([
      "⋯ lines 1–2 folded",
      "intro",
      "Risks",
      "risk text",
      "Detail",
      "⋯ lines 10–15 folded",
    ]);
    // The blocks that hold lines 5 to 7 carry the edge; the lines around them are dimmed context.
    expect(
      blocks.filter((node) => node.hasAttribute("data-hit")).map((node) => node.tagName),
    ).toEqual(["H2", "P"]);
    expect(blocks.filter((node) => node.hasAttribute("data-context"))).toHaveLength(2);
    expect(rows()).toHaveLength(0);
    expect(buttons()).toContain("Open in its application");
    // Source: the file's own numbered rows, today's view.
    one('[data-action="rows"]').click();
    expect(marked().map((row) => row.getAttribute("data-line"))).toEqual(["5", "6", "7"]);
    expect(body().querySelector("h1")).toBeNull();
    one('[data-action="formatted"]').click();
    expect(rows()).toHaveLength(0);
    // The whole file, formatted, the cited blocks marked: nothing is read again.
    one('[data-action="whole"]').click();
    expect(body().querySelector("h1")?.textContent).toBe("Top");
    expect(body().querySelector("[data-hit]")?.tagName).toBe("H2");
    expect([...body().children].some((node) => node.hasAttribute("hidden"))).toBe(false);
    expect(reads).toHaveLength(1);
  });

  test("F12: a block cited in part is shown whole", async () => {
    const table = "intro\n\n| a | b |\n|---|---|\n| 1 | 2 |\n| 3 | 4 |\n\nafter\n";
    await reading(notes, { lines: { from: 5, to: 5 } }, table);
    const hit = body().querySelector("[data-hit]");
    expect(hit?.tagName).toBe("TABLE");
    expect(hit?.querySelectorAll("tr")).toHaveLength(3);
  });

  test("F12: the choice between formatted and source is for a Markdown file cited by lines only", async () => {
    await reading(notes, { anchor: "risks" }, TEXT);
    expect(one(".as-doc-choice[aria-label='How to show it']").hasAttribute("hidden")).toBe(true);
    shown.shut();
    shown.open(code, { lines: { from: 2, to: 3 } });
    expect(one(".as-doc-choice[aria-label='How to show it']").hasAttribute("hidden")).toBe(true);
  });

  test("F12: an anchor shows its section alone, marked, and the whole file shows every section", async () => {
    await reading(notes, { anchor: "risks" }, TEXT);
    expect(one('[data-action="cited"]').textContent).toBe("Cited section");
    const shownNow = [...body().children].filter((node) => !node.hasAttribute("hidden"));
    expect(shownNow.map((node) => node.tagName)).toEqual(["H2", "P", "H3", "P"]);
    expect(shownNow.every((node) => node.hasAttribute("data-hit"))).toBe(true);
    one('[data-action="whole"]').click();
    expect([...body().children].some((node) => node.hasAttribute("hidden"))).toBe(false);
    expect(body().querySelectorAll("[data-hit]")).toHaveLength(4);
    expect(reads).toHaveLength(1);
  });

  test("F12: an anchor the file has no heading for shows the whole file and says so", async () => {
    await reading(notes, { anchor: "nowhere" }, TEXT);
    expect([...body().children].some((node) => node.hasAttribute("hidden"))).toBe(false);
    expect(one(".as-doc-bar").hasAttribute("hidden")).toBe(false);
  });
});

describe("the lexer", () => {
  const tokens = (text: string, file = "a.ts") =>
    lexCode(text, file).map((row) => row.map((segment) => `${segment.token}:${segment.text}`));

  test("F12: keywords, comments and strings by the file's family; the rest is plain", () => {
    expect(tokens('const a = "x"; // note')).toEqual([
      ["k:const", "plain: a = ", 's:"x"', "plain:; ", "c:// note"],
    ]);
    expect(tokens("def f(): # c\n  return 'y'", "a.py")).toEqual([
      ["k:def", "plain: f(): ", "c:# c"],
      ["plain:  ", "k:return", "plain: ", "s:'y'"],
    ]);
    expect(tokens("const a = 1;", "notes.md")).toEqual([["plain:const a = 1;"]]);
    expect(tokens("const a = 1;", "a.unknown")).toEqual([["plain:const a = 1;"]]);
  });

  test("F12: a block comment and a template string carry over lines", () => {
    expect(tokens("/* a\nb */ const\n`x\ny` let")).toEqual([
      ["c:/* a"],
      ["c:b */", "plain: ", "k:const"],
      ["s:`x"],
      ["s:y`", "plain: ", "k:let"],
    ]);
  });

  test("F12: a segment's texts put together are the file's text, whatever it holds", () => {
    const text = "a \"b\n'c\\' /* d\n\\ `e\r\nf\n";
    const joined = lexCode(text, "a.ts").map((row) => row.map((segment) => segment.text).join(""));
    expect(joined).toEqual(['a "b', "'c\\' /* d", "\\ `e", "f"]);
  });

  test("F12: a file over the bound is not coloured, a line over the bound is plain", () => {
    const big = `const a = 1;\n${"x".repeat(CODE_COLOUR_CHARS)}`;
    expect(lexCode(big, "a.ts").every((row) => row.every((s) => s.token === "plain"))).toBe(true);
    const long = `const a = 1;\n// ${"y".repeat(CODE_LINE_CHARS)}\nlet b`;
    const rowsOf = lexCode(long, "a.ts");
    expect(rowsOf[0]?.[0]?.token).toBe("k");
    expect(rowsOf[1]).toEqual([{ token: "plain", text: `// ${"y".repeat(CODE_LINE_CHARS)}` }]);
    expect(rowsOf[2]?.[0]?.token).toBe("k");
  });

  test("F12: the cost is the text's length: input made to hurt a backtracking scanner takes no time", () => {
    const shapes = [
      '"'.repeat(CODE_COLOUR_CHARS),
      "/*".repeat(CODE_COLOUR_CHARS / 2),
      "\\".repeat(CODE_COLOUR_CHARS),
      `${"`".repeat(1000)}\n`.repeat(150),
      "a ".repeat(CODE_COLOUR_CHARS / 2),
    ];
    const start = performance.now();
    for (const shape of shapes) lexCode(shape, "a.ts");
    expect(performance.now() - start).toBeLessThan(2000);
  });
});
