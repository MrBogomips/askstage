import { describe, expect, test } from "bun:test";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

// The shell's own chrome for links (the dialog, the head's control, the Markdown view's dialog and
// its bar, the control that opens a web address; threat model, T-16, Rules): read as text, the files of `links/` write no markup string
// and no script opens a window. The `a` and its `href` are made in one file only, which the
// Markdown view's bar shares: this is the one file a test of the view's own source exempts.

const FOLDER = join(import.meta.dir, "..", "src", "shell", "links");
// The chrome's files, by name. The Markdown view's builder has its own source test
// (links-markdown-source.test.ts): it reads a token list and must name `link`, `image` and `href`
// as the parser does. A file in neither list fails the first test below: it is a decision.
const CHROME = [
  "bar.ts",
  "dialog.ts",
  "head.ts",
  "hold.ts",
  "index.ts",
  "model.ts",
  "outcome.ts",
  "view.ts",
  "way.ts",
  "web-control.ts",
  "words.ts",
];
const BUILDER = ["front-matter.ts", "lex.ts", "markdown.ts", "slug.ts", "tokens.ts"];
const sources = readdirSync(FOLDER)
  .filter((name) => CHROME.includes(name))
  .map((name) => ({ name, text: readFileSync(join(FOLDER, name), "utf8") }));

// A comment may name what the code never does: only the code is read.
const code = (text: string): string =>
  text.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");

describe("the files of links/", () => {
  test("there are files to read: all eleven, and the folder holds no other than the builder's five", () => {
    expect(sources.map((file) => file.name).sort()).toEqual([...CHROME].sort());
    expect(readdirSync(FOLDER).sort()).toEqual([...CHROME, ...BUILDER].sort());
  });

  test("write no markup string, parse none and open no window", () => {
    const banned =
      /\b(innerHTML|outerHTML|insertAdjacentHTML|DOMParser|srcdoc|createContextualFragment|setHTMLUnsafe)\b|document\.write|window\.open|\bopen\(\s*["'`]/;
    for (const { name, text } of sources) {
      expect({ name, found: banned.exec(code(text))?.[0] }).toEqual({ name, found: undefined });
    }
  });

  test("make no element that fetches, and an a only in web-control.ts", () => {
    const fetching =
      /["'`](img|iframe|object|embed|form|style|script|link|video|audio|source|svg)["'`]/;
    for (const { name, text } of sources) {
      expect({ name, found: fetching.exec(code(text))?.[1] }).toEqual({ name, found: undefined });
      const anchor = /["'`]a["'`]|\bhref\b/.test(code(text));
      expect({ name, anchor }).toEqual({ name, anchor: name === "web-control.ts" });
    }
  });

  test("set no style or event attribute", () => {
    for (const { name, text } of sources) {
      expect({ name, found: /["'`](style|on[a-z]+)["'`]\s*:/.exec(code(text))?.[0] }).toEqual({
        name,
        found: undefined,
      });
    }
  });
});
