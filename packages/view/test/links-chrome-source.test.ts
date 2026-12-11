import { describe, expect, test } from "bun:test";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

// The shell's own chrome for links (the dialog, the head's control, the Markdown view's dialog and
// its bar, the control that opens a web address; threat model, T-16, Rules): read as text, the files of `links/` write no markup string
// and no script opens a window. The `a` and its `href` are made in one file only, which the
// Markdown view's bar shares: this is the one file a test of the view's own source exempts. The `img`
// and its `src` are made in one file too, `picture.ts`, which has a test of its own below.

const FOLDER = join(import.meta.dir, "..", "src", "shell", "links");
// The chrome's files, by name. The Markdown view's builder has its own source test
// (links-markdown-source.test.ts): it reads a token list and must name `link`, `image` and `href`
// as the parser does. A file in neither list fails the first test below: it is a decision.
const CHROME = [
  "about-model.ts",
  "bar.ts",
  "cite.ts",
  "code-lex.ts",
  "code-view.ts",
  "dialog.ts",
  "enlarged.ts",
  "head.ts",
  "hold.ts",
  "index.ts",
  "link-kind.ts",
  "md-lines.ts",
  "model.ts",
  "outcome.ts",
  "pane.ts",
  "pictures.ts",
  "section.ts",
  "talk-parts.ts",
  "talk.ts",
  "tip-words.ts",
  "tip.ts",
  "view-parts.ts",
  "view.ts",
  "way.ts",
  "web-control.ts",
  "words.ts",
];
const BUILDER = ["front-matter.ts", "lex.ts", "markdown.ts", "slug.ts", "tokens.ts"];
// The one file that makes an `img`: the picture the session process answered for.
const IMAGE = "picture.ts";
const read = (name: string) => ({ name, text: readFileSync(join(FOLDER, name), "utf8") });
const sources = readdirSync(FOLDER)
  .filter((name) => CHROME.includes(name))
  .map(read);

// A comment may name what the code never does: only the code is read.
const code = (text: string): string =>
  text.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");

describe("the files of links/", () => {
  test("there are files to read: all twenty-six, and the folder holds no other than the picture's and the builder's five", () => {
    expect(sources.map((file) => file.name).sort()).toEqual([...CHROME].sort());
    expect(readdirSync(FOLDER).sort()).toEqual([...CHROME, IMAGE, ...BUILDER].sort());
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
      // The key may be quoted or not: the code writes them bare (`el("p", { style: "…" })`).
      expect({ name, found: /["'`]?\b(style|on[a-z]+)\b["'`]?\s*:/.exec(code(text))?.[0] }).toEqual(
        {
          name,
          found: undefined,
        },
      );
    }
  });

  test("make no img, by new Image or createElement, outside picture.ts: every file of the folder is read", () => {
    const makes =
      /\bnew\s+Image\b|\bImage\s*\(|createElement(NS)?\s*\([^)]*["'`]img["'`]|\bel\(\s*["'`]img["'`]/i;
    const everyFile = readdirSync(FOLDER)
      .filter((name) => name !== IMAGE)
      .map(read);
    expect(everyFile.map((file) => file.name).sort()).toEqual([...CHROME, ...BUILDER].sort());
    for (const { name, text } of everyFile) {
      expect({ name, found: makes.exec(code(text))?.[0] }).toEqual({ name, found: undefined });
    }
  });
});

describe("the file that makes an img", () => {
  const { text } = read(IMAGE);
  const only = code(text);

  test("writes no markup string, parses none and opens no window", () => {
    expect(
      /\b(innerHTML|outerHTML|insertAdjacentHTML|DOMParser|srcdoc|createContextualFragment|setHTMLUnsafe)\b|document\.write|window\.open|\bopen\(\s*["'`]/.exec(
        only,
      ),
    ).toBeNull();
  });

  test("makes one element, an img, with a class, an alt and a src, and sets no attribute by another way", () => {
    expect([...only.matchAll(/(?<![\w.])el\(\s*["'`]([a-z0-9]+)["'`]/g)].map((m) => m[1])).toEqual([
      "img",
    ]);
    expect(only.match(/(?<![\w.])el\(/g)).toHaveLength(1);
    expect(
      /setAttribute|setAttributeNS|setAttributeNode|\.(src|srcset|style|href)\s*=[^=]/.test(only),
    ).toBe(false);
    expect(/\b(srcset|style|href|on[a-z]+)\b\s*:/.test(only)).toBe(false);
    expect(/\bclass:\s*"as-doc-img"/.test(only)).toBe(true);
  });

  test("builds the src from a media type of the contract's list and from base64 text, both checked", () => {
    expect(only).toContain("LINK_PICTURE_TYPES");
    expect(/src:\s*`data:\$\{mime\};base64,\$\{data\}`/.test(only)).toBe(true);
    expect(only).toContain("MEDIA_TYPES.has(mime)");
    expect(only).toContain("isBase64(data)");
  });
});
