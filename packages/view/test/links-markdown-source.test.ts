import { describe, expect, test } from "bun:test";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

// The Markdown view's builder, read as text (threat model, T-16, Rules; page contract, 3.1, claim
// F3): no markup string is written or parsed, every element comes from one helper with a closed set
// of tags, and no node of a document gets an address, a style, a handler or a tooltip. The builder
// names `link`, `image` and `href` as the parser's token fields, never as an element or an attribute
// it makes. The other files of `links/` have their own test (links-chrome-source.test.ts).

const FOLDER = join(import.meta.dir, "..", "src", "shell", "links");
const BUILDER = ["markdown.ts", "slug.ts", "front-matter.ts", "tokens.ts", "lex.ts"];
const sources = readdirSync(FOLDER)
  .filter((name) => BUILDER.includes(name))
  .map((name) => ({ name, text: readFileSync(join(FOLDER, name), "utf8") }));

// A comment may name what the code never does: only the code is read.
const code = (text: string): string =>
  text.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");

const TAGS = [
  "p",
  "h1",
  "h2",
  "h3",
  "h4",
  "h5",
  "h6",
  "ul",
  "ol",
  "li",
  "blockquote",
  "pre",
  "code",
  "em",
  "strong",
  "del",
  "br",
  "hr",
  "table",
  "thead",
  "tbody",
  "tr",
  "th",
  "td",
  "span",
  "button",
  "bdi",
];

describe("the builder's files", () => {
  test("there are files to read: all four", () => {
    expect(sources.map((file) => file.name).sort()).toEqual([...BUILDER].sort());
  });

  test("write no markup string, parse none, run nothing and open no window", () => {
    const banned =
      /\b(innerHTML|outerHTML|insertAdjacentHTML|DOMParser|srcdoc|createContextualFragment|setHTMLUnsafe|createElement|createElementNS|eval|Function)\b|document\.write|window\.open|\bopen\(\s*["'`]|marked\.parse|\bparser\b|\bRenderer\b|\bparseInline\b|\bmarked\(/;
    for (const { name, text } of sources) {
      expect({ name, found: banned.exec(code(text))?.[0] }).toEqual({ name, found: undefined });
    }
  });

  test("make elements in one helper: `el(` once, in markdown.ts, and no tag outside the closed set", () => {
    const calls = sources.flatMap(({ name, text }) =>
      [...code(text).matchAll(/(?<![\w.])el\(/g)].map(() => name),
    );
    expect(calls).toEqual(["markdown.ts"]);
    const markdown = code(sources.find((file) => file.name === "markdown.ts")?.text ?? "");
    const union = /type Tag =([^;]+);/.exec(markdown)?.[1] ?? "";
    expect([...union.matchAll(/"([a-z0-9]+)"/g)].map((found) => found[1])).toEqual(TAGS);
    // A literal tag handed to the helper is in the set (the compiler holds the rest to the union).
    for (const found of markdown.matchAll(/\bnode\(\s*"([a-z0-9]+)"/g)) {
      expect(TAGS).toContain(found[1] as string);
    }
  });

  test("set no address, style, handler, tooltip or source on a node, and write none to a property", () => {
    const attribute =
      /["'`]?\b(href|src|srcset|action|formaction|style|title|id|on[a-z]+)\b["'`]?\s*:/;
    const assigned = /\.(href|src|srcset|style|innerHTML|outerHTML|title|id)\s*=[^=]/;
    for (const { name, text } of sources) {
      expect({ name, found: attribute.exec(code(text))?.[0] }).toEqual({ name, found: undefined });
      expect({ name, found: assigned.exec(code(text))?.[0] }).toEqual({ name, found: undefined });
      expect({
        name,
        set: /setAttribute|setAttributeNS|setAttributeNode/.test(code(text)),
      }).toEqual({ name, set: false });
    }
  });

  test("import nothing of the parser but its lexer and its types, and nothing of the board", () => {
    const imports = sources.flatMap(({ text }) =>
      [...code(text).matchAll(/import\s+(type\s+)?\{([^}]*)\}\s+from\s+"marked"/g)].map((found) =>
        (found[2] ?? "")
          .split(",")
          .map((part) => part.trim().replace(/^type\s+/, ""))
          .filter(Boolean),
      ),
    );
    expect(imports.flat().sort()).toEqual(
      ["Lexer", "Token", "Token", "Token", "Tokens", "Tokens"].sort(),
    );
  });
});
