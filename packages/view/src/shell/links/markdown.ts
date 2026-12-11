// The Markdown view's builder: the parser's token list turned into nodes (EXPERIENCE.md, "Links",
// 5; page contract, 3.1, claim F3; threat model, T-16). A file is the agent's text and may hold
// anything, so the builder reads the token list and writes nodes, never a markup string:
//
// - every element is made by `node`, from a closed set of tags, and a document's text only ever
//   becomes the text of a node, never an attribute;
// - markup written in the file (`html` tokens, block and inline) and a picture are shown as text; the
//   place of a picture whose address is a picture file of the project is listed for the view, which
//   asks the session process for it and puts the picture there (`picture.ts`); the builder makes no
//   `img` and sets no address;
// - a link is a button that opens nothing: the view decides what its press shows;
// - nesting stops at `MAX_DEPTH`: what lies deeper shows as its raw text;
// - when the lexer or the builder throws, or a line nests deeper than the builder draws, the file's
//   own text is shown, unformatted; an inline item too long to format is shown as its text, under a
//   line that says so (`lex.ts`: the bound on the work, threat model R-13).
//
// Only the lexer of the parser is used: no renderer, no function that returns HTML.

import {
  inlineLinkOf,
  resolveLinkTarget,
  scanInlineLinks,
  type WrittenLink,
} from "@askstage/contract";
import type { Token, Tokens } from "marked";
import { el } from "../dom.ts";
import { splitFrontMatter } from "./front-matter.ts";
import { boundedLex, tooNested } from "./lex.ts";
import { Headings } from "./slug.ts";
import { childrenOf, decodeEntities, plainOf } from "./tokens.ts";
import {
  FORMAT_FAILED,
  PARTLY_UNFORMATTED,
  PICTURE_NOT_SHOWN,
  TASK_DONE,
  TASK_OPEN,
} from "./words.ts";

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

/** A node or the text of one. */
export type Child = Node | string;

/** The one place that makes an element of a document. */
const node = (
  tag: Tag,
  attributes: Readonly<Record<string, string | undefined>> = {},
  ...children: readonly Child[]
): HTMLElement => el(tag, attributes, ...children);

// The document's text sets its own direction: a right-to-left override cannot reorder the shell's words.
const AUTO = { dir: "auto" } as const;

export type Lex = (text: string) => Token[];

/** The place of a picture of the project that the view may fill, in the document's order. */
export type PictureSlot = {
  /** The address as the document wrote it. */
  readonly target: string;
  /** The picture's words: its alt text, which may be empty. */
  readonly words: string;
  /** What stands for the picture until it is drawn; the view replaces it. */
  readonly place: HTMLElement;
};

/**
 * The source lines a top-level block of the document stands for (Issue #197), 1-based and inclusive,
 * with the elements it became: what a citation's lines and a selection are mapped by.
 */
export type BlockSpan = {
  readonly from: number;
  readonly to: number;
  readonly nodes: readonly HTMLElement[];
};

export type RenderedDocument = {
  /** What to put in the view's body. */
  readonly nodes: readonly Child[];
  /** The blocks of the document with their source lines; none for a text shown unformatted or as words. */
  readonly spans: readonly BlockSpan[];
  /** The pictures of the project the document names, to ask for; empty when the file's folder is not given. */
  readonly pictures: readonly PictureSlot[];
  /** The headings a link of the document can name. */
  readonly headings: Headings;
};

/**
 * How the plain question draws text of the agent with this renderer (Issue #162; page contract,
 * 3.1): the same builder, with its links made by the caller and, for an option's description, its
 * blocks turned into words.
 */
export type RenderOptions = {
  /**
   * Makes what stands for a link of the text, from its target as written and the nodes of its
   * label. The builder makes no control of its own for it: it never sets an address.
   */
  readonly link?: (target: string, label: readonly Child[]) => readonly Child[];
  /** Blocks become spans, so that the result may stand inside a button (an option's description). */
  readonly words?: boolean;
  /** A text that opens with `---` is not front matter: the plain question has none. */
  readonly noFrontMatter?: boolean;
};

type Context = {
  readonly onLink: (target: string) => void;
  readonly make: ((target: string, label: readonly Child[]) => readonly Child[]) | undefined;
  readonly headings: Headings;
  /** The path of the document from the project's root; without it no picture is listed. */
  readonly from: string | undefined;
  readonly pictures: PictureSlot[];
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

const picture = (token: Tokens.Image, ctx: Context): Child[] => {
  const words = token.text === "" ? [] : [": ", node("bdi", {}, token.text)];
  const place = node(
    "span",
    { class: "as-doc-picture" },
    PICTURE_NOT_SHOWN,
    ...words,
    " (",
    node("bdi", {}, token.href),
    ")",
  );
  if (ctx.from !== undefined) {
    const resolved = resolveLinkTarget(ctx.from, token.href);
    if (resolved.ok && resolved.kind === "picture") {
      ctx.pictures.push({ target: token.href, words: token.text, place });
    }
  }
  return [place];
};

/** The link `token` is, when its source is exactly `[label](target)` and the contract accepts it. */
const writtenLink = (token: Tokens.Link): WrittenLink | undefined => {
  const [first] = scanInlineLinks(token.raw);
  if (first === undefined || token.raw !== `[${first.label}](${first.target})`) return undefined;
  return inlineLinkOf(first).ok ? first : undefined;
};

/** A link that is no citation: its words, then its target, as text. */
const asText = (token: Tokens.Link, words: readonly Child[]): Child[] => {
  const shown = words.map((word) => (typeof word === "string" ? word : (word.textContent ?? "")));
  if (shown.join("") === token.href) return [...words];
  return [...words, " (", node("bdi", {}, token.href), ")"];
};

// A link opens nothing: the view shows the bar for it. A link with no words shows its address.
const link = (token: Tokens.Link, depth: number, ctx: Context): Child[] => {
  const words = inlines(token.tokens, depth + 1, ctx);
  if (ctx.make !== undefined) {
    // A plain question's text: a citation only for a link written `[label](target)` as the contract's
    // scanner reads it and whose label passes the label rule; every other link token (a reference, an
    // autolink, a bare address, one with a title) is its words and its target, as text.
    const written = writtenLink(token);
    if (written === undefined) return [...asText(token, words)];
    return [...ctx.make(written.target, words)];
  }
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
      return picture(token as Tokens.Image, ctx);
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
  if (token.type === "space" || token.type === "checkbox") return [];
  // A line shaped like a reference definition is text in a plain question, which has no use for one.
  if (token.type === "def") {
    return ctx.make === undefined ? [] : [node("p", AUTO, token.raw.replace(/\n+$/, ""))];
  }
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

// ---- Words ----

// What a block becomes where it must stand inside a control: a span, or a bold span for a heading,
// each marked by its old tag in a class, which the look styles (`as-w-li`, `as-w-h2`).
const AS_SPAN = new Set(["p", "ul", "ol", "li", "blockquote", "pre", "table", "thead", "tbody"]);
const AS_ROW = new Set(["tr", "th", "td"]);
const HEADING_TAG = /^h[1-6]$/;
// What the turned element keeps: its direction and its alignment, the task box's words.
const KEPT = ["dir", "data-align", "data-checked", "role", "aria-label"];

const asWords = (child: Child): Child => {
  if (typeof child === "string" || child.nodeType !== 1) return child;
  const source = child as HTMLElement;
  const tag = source.tagName.toLowerCase();
  const turned = HEADING_TAG.test(tag)
    ? "strong"
    : AS_SPAN.has(tag) || AS_ROW.has(tag)
      ? "span"
      : tag;
  const kept: Record<string, string | undefined> = {};
  for (const name of KEPT) kept[name] = source.getAttribute(name) ?? undefined;
  const cls = [source.getAttribute("class"), turned === tag ? undefined : `as-w-${tag}`]
    .filter((one) => one !== null && one !== undefined)
    .join(" ");
  if (turned === tag && cls === "" && source.children.length === 0 && tag !== "button")
    return child;
  return node(
    turned as Tag,
    { ...kept, ...(cls === "" ? {} : { class: cls }) },
    ...[...source.childNodes].map(asWords),
  );
};

// ---- The document ----

/** How many line ends a text holds: the lines a block's source runs past its first. */
const linesIn = (raw: string): number => raw.split("\n").length - 1;

const spanOf = (from: number, to: number, nodes: readonly HTMLElement[]): BlockSpan => ({
  from,
  to,
  nodes,
});

const unformatted = (text: string): RenderedDocument => ({
  nodes: [node("p", { class: "as-doc-trouble" }, FORMAT_FAILED), node("pre", AUTO, text)],
  spans: [],
  pictures: [],
  headings: new Headings(),
});

/**
 * The nodes for `text`, and the map from slugs to headings. `onLink` is called with the target of a
 * link of the document, as the document wrote it, when the user presses it. Without `lex` the
 * view's own bounded lexer runs (`lex.ts`), by `now`'s clock; a `lex` given stands for the parser's
 * and is not bounded. A throw from the lexer or the builder, or a nesting the builder would not
 * draw, leaves the file's own text. `from` is the document's path from the project's root: with it,
 * the places of the pictures of the project are listed.
 */
export const renderMarkdown = (
  text: string,
  onLink: (target: string) => void,
  lex?: Lex,
  now: () => number = () => performance.now(),
  from?: string,
  options: RenderOptions = {},
): RenderedDocument => {
  try {
    const { front, rest } =
      options.noFrontMatter === true ? { front: undefined, rest: text } : splitFrontMatter(text);
    if (lex === undefined && tooNested(rest)) return unformatted(text);
    const ctx: Context = {
      onLink,
      make: options.link,
      headings: new Headings(),
      from,
      pictures: [],
    };
    const nodes: Child[] = [];
    const spans: BlockSpan[] = [];
    const lexed = lex === undefined ? boundedLex(rest, now) : { tokens: lex(rest), trimmed: false };
    if (lexed.trimmed) nodes.push(node("p", { class: "as-doc-trouble" }, PARTLY_UNFORMATTED));
    // The lines the front matter took off the text: the lexer's first line is the one after them.
    const taken = text.split("\n").length - rest.split("\n").length;
    if (front !== undefined && front.trim() !== "") {
      const made = codeBlock(front);
      nodes.push(made);
      spans.push(spanOf(1, taken, [made]));
    }
    let line = taken + 1;
    for (const token of lexed.tokens) {
      const made = block(token, 0, ctx);
      nodes.push(...made);
      const shown = made.filter((child): child is HTMLElement => typeof child !== "string");
      if (shown.length > 0) spans.push(spanOf(line, line + linesIn(token.raw.trimEnd()), shown));
      line += linesIn(token.raw);
    }
    return {
      nodes: options.words === true ? nodes.map(asWords) : nodes,
      spans: options.words === true ? [] : spans,
      pictures: ctx.pictures,
      headings: ctx.headings,
    };
  } catch {
    // Whatever was built is discarded: the text is shown as the file has it.
    return unformatted(text);
  }
};
