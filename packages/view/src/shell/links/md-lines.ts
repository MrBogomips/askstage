// The cited lines of a Markdown file, formatted (EXPERIENCE.md, "Links", 7; DESIGN.md, the Markdown
// view; Issue #197): the document's blocks that touch the lines a citation names are marked with the
// ink edge (`data-hit`), the blocks within a few lines either side stay, dimmed (`data-context`),
// and the rest is folded under a line that says which lines. A block cited in part (two rows of a
// table) is shown whole. Nothing is cut out of the document: the other blocks are hidden, so the
// headings, the pictures and the links stay as the builder made them. The lines a block stands for
// are the builder's (`BlockSpan`).

import type { LinkLines } from "@askstage/contract";
import { el } from "../dom.ts";
import { CODE_CONTEXT } from "./code-view.ts";
import type { BlockSpan } from "./markdown.ts";

export type Placed = {
  /** The first cited block's first element, to scroll to; none when no block holds a cited line. */
  readonly hit: HTMLElement | undefined;
  /** The file has fewer lines than the citation names: nothing is marked and nothing is folded. */
  readonly beyond: boolean;
};

/** The blocks that touch the lines `from` to `to`. */
export const touching = (
  spans: readonly BlockSpan[],
  from: number,
  to: number,
): readonly BlockSpan[] => spans.filter((span) => span.to >= from && span.from <= to);

/** What stands where blocks are folded away: the lines they held. */
export const foldWords = (from: number, to: number): string =>
  from === to ? `⋯ line ${from} folded` : `⋯ lines ${from}–${to} folded`;

const fold = (from: number, to: number): HTMLElement =>
  el("div", { class: "as-doc-fold", "data-fold": "" }, foldWords(from, to));

/**
 * Marks the blocks of `spans` for the cited `lines` of a file of `total` lines: the blocks that touch
 * them `data-hit`, those within `CODE_CONTEXT` lines either side `data-context`; with `alone` every
 * other block is hidden and a line of words stands for the lines folded at either end. Lines past the
 * end of the file are no citation (`beyond`). When no block touches the lines or their context (they
 * lie in blank lines of a short file) nothing is hidden.
 */
export const markLines = (
  spans: readonly BlockSpan[],
  lines: LinkLines,
  total: number,
  alone: boolean,
): Placed => {
  if (lines.from > total) return { hit: undefined, beyond: true };
  const to = Math.min(lines.to, total);
  const hits = touching(spans, lines.from, to);
  const near = touching(spans, lines.from - CODE_CONTEXT, to + CODE_CONTEXT);
  const inside = new Set(hits);
  const shown = new Set(near);
  for (const span of spans) {
    for (const node of span.nodes) {
      if (inside.has(span)) node.setAttribute("data-hit", "");
      // The words of the whole file are all in view: no block is dimmed there.
      else if (alone && shown.has(span)) node.setAttribute("data-context", "");
      else if (alone && near.length > 0) node.setAttribute("hidden", "");
    }
  }
  const first = near[0];
  const last = near.at(-1);
  if (alone && first !== undefined && last !== undefined) {
    const before = first.nodes[0];
    if (before !== undefined && first.from > 1) before.before(fold(1, first.from - 1));
    const after = last.nodes.at(-1);
    if (after !== undefined && last.to < total) after.after(fold(last.to + 1, total));
  }
  return { hit: hits[0]?.nodes[0], beyond: false };
};

/**
 * Writes each block's lines on its elements, `data-from` and `data-to`: numbers the builder counted,
 * by which a selection or a click is mapped back to the lines of the file (the enlarged view).
 */
export const stampSpans = (spans: readonly BlockSpan[]): void => {
  for (const span of spans) {
    for (const node of span.nodes) {
      node.setAttribute("data-from", String(span.from));
      node.setAttribute("data-to", String(span.to));
    }
  }
};
