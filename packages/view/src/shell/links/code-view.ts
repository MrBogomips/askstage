// The code view (EXPERIENCE.md, "Links"; DESIGN.md, the code view): a source file, or a Markdown
// file's lines, drawn as numbered rows in the Markdown view's body. The cited lines are marked
// (`data-hit`, an edge of the ink) and shown with a few lines of context; the whole file is the
// other choice. Every row is built from text nodes of the lexer's segments, never from markup
// (threat model, T-10 and T-16). Pure DOM building: no request and no state.

import type { LinkLines } from "@askstage/contract";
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
};

const rowNode = (row: CodeRow, number: number, hit: boolean): HTMLElement =>
  el(
    "div",
    { "data-line": String(number), ...(hit ? { "data-hit": "" } : {}) },
    el("i", { "aria-hidden": "true" }, String(number)),
    el(
      "span",
      {},
      ...row.map((segment) =>
        segment.token === "plain"
          ? segment.text
          : el("span", { class: `tk-${segment.token}` }, segment.text),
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
  let hit: HTMLElement | undefined;
  if (window.from > 1) nodes.push(gap(1, window.from - 1));
  for (let number = window.from; number <= window.to; number += 1) {
    const marked = cited !== undefined && number >= cited.from && number <= cited.to;
    const node = rowNode(rows[number - 1] ?? [], number, marked);
    if (marked && hit === undefined) hit = node;
    nodes.push(node);
  }
  if (window.to < total) nodes.push(gap(window.to + 1, total));
  return { node: el("div", { class: "as-code" }, ...nodes), hit, beyond, total };
};
