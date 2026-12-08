// The Markdown view's builder: the parser's token list turned into nodes (EXPERIENCE.md, "Links",
// 5; page contract, 3.1, claim F3; threat model, T-16). A file is the agent's text and may hold
// anything, so the builder reads the token list and writes nodes, never a markup string:
//
// - every element is made by `node`, from a closed set of tags, and a document's text only ever
//   becomes the text of a node, never an attribute;
// - markup written in the file (`html` tokens, block and inline) and a picture are shown as text;
// - a link is a button that opens nothing: the view decides what its press shows;
// - nesting stops at `MAX_DEPTH`: what lies deeper shows as its raw text;
// - when the lexer or the builder throws, the file's own text is shown, unformatted.
//
// Only the lexer of the parser is used: no renderer, no function that returns HTML.

import { Lexer, type Token, type Tokens } from "marked";
import { el } from "../dom.ts";
import { splitFrontMatter } from "./front-matter.ts";
import { Headings } from "./slug.ts";
import { childrenOf, decodeEntities, plainOf } from "./tokens.ts";
import { FORMAT_FAILED, PICTURE_NOT_SHOWN, TASK_DONE, TASK_OPEN } from "./words.ts";

/** How deep a document may nest (quotations, lists, emphasis, links) before its raw text is shown. */
export const MAX_DEPTH = 32;

/** The only elements a document can become. */
type Tag =
  | "p"
  | "h1"
  | "h2"
  | "h3"
  | "h4"
  | "h5"
  | "h6"
  | "ul"
  | "ol"
  | "li"
  | "blockquote"
  | "pre"
  | "code"
  | "em"
  | "strong"
  | "del"
  | "br"
  | "hr"
  | "table"
  | "thead"
  | "tbody"
  | "tr"
  | "th"
  | "td"
  | "span"
  | "button"
  | "bdi";

type Child = Node | string;

/** The one place that makes an element of a document. */
const node = (
  tag: Tag,
  attributes: Readonly<Record<string, string | undefined>> = {},
  ...children: readonly Child[]
): HTMLElement => el(tag, attributes, ...children);

// The document's text sets its own direction: a right-to-left override cannot reorder the shell's words.
const AUTO = { dir: "auto" } as const;

export type Lex = (text: string) => Token[];

const lexWithMarked: Lex = (text) => new Lexer({ gfm: true }).lex(text);

export type RenderedDocument = {
  /** What to put in the view's body. */
  readonly nodes: readonly Child[];
  /** The headings a link of the document can name. */
  readonly headings: Headings;
};

type Context = {
  readonly onLink: (target: string) => void;
  readonly headings: Headings;
};

// ---- Inline ----

const inlines = (tokens: readonly Token[], depth: number, ctx: Context): Child[] =>
  tokens.flatMap((token) => inline(token, depth, ctx));

const wrapper = (
  tag: "em" | "strong" | "del",
  token: Token,
  depth: number,
  ctx: Context,
): Child[] => [node(tag, {}, ...inlines(childrenOf(token) ?? [], depth + 1, ctx))];

const picture = (token: Tokens.Image): Child[] => {
  const words = token.text === "" ? [] : [": ", node("bdi", {}, token.text)];
  return [
    node(
      "span",
      { class: "as-doc-picture" },
      PICTURE_NOT_SHOWN,
      ...words,
      " (",
      node("bdi", {}, token.href),
      ")",
    ),
  ];
};

// A link opens nothing: the view shows the bar for it. A link with no words shows its address.
const link = (token: Tokens.Link, depth: number, ctx: Context): Child[] => {
  const words = inlines(token.tokens, depth + 1, ctx);
  const button = node(
    "button",
    { type: "button", class: "as-doc-link" },
    ...(words.length === 0 ? [token.href] : words),
  );
  button.addEventListener("click", () => ctx.onLink(token.href));
  return [button];
};

const inline = (token: Token, depth: number, ctx: Context): Child[] => {
  if (depth > MAX_DEPTH) return [token.raw];
  switch (token.type) {
    case "text": {
      const inner = childrenOf(token);
      return inner === undefined
        ? [decodeEntities((token as Tokens.Text).text)]
        : inlines(inner, depth + 1, ctx);
    }
    case "escape":
      return [(token as Tokens.Escape).text];
    case "codespan":
      return [node("code", {}, (token as Tokens.Codespan).text)];
    case "br":
      return [node("br")];
    case "em":
    case "strong":
    case "del":
      return wrapper(token.type, token, depth, ctx);
    case "link":
      return link(token as Tokens.Link, depth, ctx);
    case "image":
      return picture(token as Tokens.Image);
    case "checkbox":
      // A task item draws its box itself.
      return [];
    default:
      // Markup written in the file, and anything the builder does not know: its text.
      return [token.raw];
  }
};

// ---- Blocks ----

const HEADINGS = ["h1", "h2", "h3", "h4", "h5", "h6"] as const;

const blocks = (tokens: readonly Token[], depth: number, ctx: Context): Child[] =>
  tokens.flatMap((token) => block(token, depth, ctx));

const codeBlock = (text: string): HTMLElement =>
  node("pre", AUTO, node("code", {}, text.replace(/\n+$/, "")));

const heading = (token: Tokens.Heading, depth: number, ctx: Context): Child[] => {
  const tag = HEADINGS[Math.min(Math.max(token.depth, 1), 6) - 1] ?? "h6";
  // The heading can take the focus when a link of the document scrolls to it.
  const made = node(tag, { ...AUTO, tabindex: "-1" }, ...inlines(token.tokens, depth + 1, ctx));
  ctx.headings.add(plainOf(token.tokens), made);
  return [made];
};

const task = (checked: boolean): HTMLElement =>
  node("span", {
    class: "as-doc-task",
    role: "img",
    "aria-label": checked ? TASK_DONE : TASK_OPEN,
    "data-checked": String(checked),
  });

const item = (token: Tokens.ListItem, depth: number, ctx: Context): HTMLElement => {
  const box = token.task ? [task(token.checked === true)] : [];
  return node("li", AUTO, ...box, ...blocks(token.tokens, depth + 1, ctx));
};

const list = (token: Tokens.List, depth: number, ctx: Context): Child[] => {
  const made = node(
    token.ordered ? "ol" : "ul",
    {},
    ...token.items.map((entry) => item(entry, depth, ctx)),
  );
  // The number is the parser's, a number; it is set as a property, never written as text.
  if (token.ordered && typeof token.start === "number" && token.start !== 1) {
    (made as HTMLOListElement).start = token.start;
  }
  return [made];
};

const cell = (value: Tokens.TableCell, depth: number, ctx: Context): HTMLElement =>
  node(
    value.header ? "th" : "td",
    { ...AUTO, "data-align": value.align ?? undefined },
    ...inlines(value.tokens, depth + 1, ctx),
  );

const table = (token: Tokens.Table, depth: number, ctx: Context): Child[] => [
  node(
    "table",
    {},
    node("thead", {}, node("tr", {}, ...token.header.map((value) => cell(value, depth, ctx)))),
    node(
      "tbody",
      {},
      ...token.rows.map((row) => node("tr", {}, ...row.map((value) => cell(value, depth, ctx)))),
    ),
  ),
];

// What lies deeper than the bound: its text as the file wrote it.
const raw = (token: Token): Child[] => [node("pre", AUTO, token.raw.replace(/\n+$/, ""))];

const block = (token: Token, depth: number, ctx: Context): Child[] => {
  // Blank lines and definitions draw nothing, nor does the task item's box here: the item draws it.
  if (token.type === "space" || token.type === "def" || token.type === "checkbox") return [];
  if (depth > MAX_DEPTH) return raw(token);
  switch (token.type) {
    case "heading":
      return heading(token as Tokens.Heading, depth, ctx);
    case "paragraph":
      return [node("p", AUTO, ...inlines(childrenOf(token) ?? [], depth + 1, ctx))];
    case "text":
      // A tight list item's own text: it stands in the item, with no paragraph around it.
      return inline(token, depth, ctx);
    case "code":
      return [codeBlock((token as Tokens.Code).text)];
    case "blockquote":
      return [node("blockquote", AUTO, ...blocks(childrenOf(token) ?? [], depth + 1, ctx))];
    case "list":
      return list(token as Tokens.List, depth, ctx);
    case "table":
      return table(token as Tokens.Table, depth, ctx);
    case "hr":
      return [node("hr")];
    default:
      // Markup written in the file shows as text, in the mono font.
      return raw(token);
  }
};

// ---- The document ----

/**
 * The nodes for `text`, and the map from slugs to headings. `onLink` is called with the target of a
 * link of the document, as the document wrote it, when the user presses it. `lex` is the parser's
 * lexer; a throw from it or from the builder leaves the file's own text.
 */
export const renderMarkdown = (
  text: string,
  onLink: (target: string) => void,
  lex: Lex = lexWithMarked,
): RenderedDocument => {
  try {
    const { front, rest } = splitFrontMatter(text);
    const ctx: Context = { onLink, headings: new Headings() };
    const nodes: Child[] = [];
    if (front !== undefined && front.trim() !== "") nodes.push(codeBlock(front));
    nodes.push(...blocks(lex(rest), 0, ctx));
    return { nodes, headings: ctx.headings };
  } catch {
    // Whatever was built is discarded: the text is shown as the file has it.
    return {
      nodes: [node("p", { class: "as-doc-trouble" }, FORMAT_FAILED), node("pre", AUTO, text)],
      headings: new Headings(),
    };
  }
};
