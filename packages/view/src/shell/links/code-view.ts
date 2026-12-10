// The code view (EXPERIENCE.md, "Links"; DESIGN.md, the code view): a source file, or a Markdown
// file's lines, drawn as numbered rows in the Markdown view's body. The cited lines are marked
// (`data-hit`, an edge of the ink) and shown with a few lines of context; the whole file is the
// other choice. Every row is built from text nodes of the lexer's segments, never from markup
// (threat model, T-10 and T-16). Pure DOM building: no request and no state.

import { HIDDEN, type LinkLines, spelledOut } from "@askstage/contract";
import { el } from "../dom.ts";
import { type CodeRow, lexCode } from "./code-lex.ts";

/** The lines of context shown above and below the cited lines. */
export const CODE_CONTEXT = 3;

/** The most rows the view draws for a whole file; the rest is said, not drawn. */
export const CODE_ROWS_MAX = 20_000;

export type CodeDrawn = {
  readonly node: HTMLElement;
  /** The first marked row, to scroll to; none when nothing is cited or the lines are not in the file. */
  readonly hit: HTMLElement | undefined;
  /** The file has fewer lines than the citation names: the whole file is shown instead. */
  readonly beyond: boolean;
  /** How many lines the file has. */
  readonly total: number;
  /** A row holds a character that does not show or reorders the text: it is drawn as a mark. */
  readonly hidden: boolean;
};

// What does not show, or reorders what shows around it (direction controls, zero-width and other
// format characters, line separators, controls), as the contract's one list has it; the tab is
// code's own and stays what it is. Each is drawn as its code point (Trojan Source, T-16).
const MARKED = new RegExp(`(?!\\t)(?:${HIDDEN.source})`, "gu");

/** The text as nodes: plain runs and, for each hidden character, a visible mark of its code point. */
const textNodes = (text: string, found: { hidden: boolean }): (string | HTMLElement)[] => {
  const nodes: (string | HTMLElement)[] = [];
  let from = 0;
  for (const match of text.matchAll(MARKED)) {
    found.hidden = true;
    if (match.index > from) nodes.push(text.slice(from, match.index));
    nodes.push(el("span", { class: "tk-h" }, spelledOut(match[0])));
    from = match.index + match[0].length;
  }
  if (from < text.length) nodes.push(text.slice(from));
  return nodes;
};

const rowNode = (
  row: CodeRow,
  number: number,
  hit: boolean,
  found: { hidden: boolean },
): HTMLElement =>
  el(
    "div",
    { "data-line": String(number), ...(hit ? { "data-hit": "" } : {}) },
    el("i", { "aria-hidden": "true" }, String(number)),
    el(
      "span",
      {},
      ...row.flatMap((segment) =>
        segment.token === "plain"
          ? textNodes(segment.text, found)
          : [el("span", { class: `tk-${segment.token}` }, ...textNodes(segment.text, found))],
      ),
    ),
  );

const gap = (from: number, to: number): HTMLElement =>
  el(
    "div",
    { class: "as-code-gap" },
    from === to ? `Line ${from} not shown` : `Lines ${from} to ${to} not shown`,
  );

/**
 * The rows of `text` for the file `file`'s type: with `lines` and not `whole`, the cited lines and
 * `CODE_CONTEXT` lines around them, the rest said in a line of words; otherwise the whole file, the
 * cited lines marked. Lines beyond the file are no citation: the whole file is drawn and `beyond` set.
 */
export const drawCode = (
  text: string,
  file: string,
  lines: LinkLines | undefined,
  whole: boolean,
): CodeDrawn => {
  const rows = lexCode(text, file);
  const total = rows.length;
  const beyond = lines !== undefined && lines.from > total;
  const cited =
    lines === undefined || beyond ? undefined : { from: lines.from, to: Math.min(lines.to, total) };
  const window =
    cited !== undefined && !whole
      ? {
          from: Math.max(1, cited.from - CODE_CONTEXT),
          to: Math.min(total, cited.to + CODE_CONTEXT),
        }
      : { from: 1, to: Math.min(total, CODE_ROWS_MAX) };
  const nodes: HTMLElement[] = [];
  const found = { hidden: false };
  let hit: HTMLElement | undefined;
  if (window.from > 1) nodes.push(gap(1, window.from - 1));
  for (let number = window.from; number <= window.to; number += 1) {
    const marked = cited !== undefined && number >= cited.from && number <= cited.to;
    const node = rowNode(rows[number - 1] ?? [], number, marked, found);
    if (marked && hit === undefined) hit = node;
    nodes.push(node);
  }
  if (window.to < total) nodes.push(gap(window.to + 1, total));
  return {
    node: el("div", { class: "as-code" }, ...nodes),
    hit,
    beyond,
    total,
    hidden: found.hidden,
  };
};
