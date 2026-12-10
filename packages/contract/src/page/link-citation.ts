// A citation's target: what a plain question's text writes after the file's path (page contract,
// section 3.1, added in 1.3 and 1.4; threat model T-16). Besides the file, a target may end in
// lines, `:12` or `:12-25`, or in an anchor, `#name`, never both. The lines and the anchor belong to
// the citation, never to the link: one file cited twice is one link. The session process holds a
// text's links to this, and the shell finds the link a citation names with the same function, so the
// two never read a target differently. Pure ECMAScript: no `URL`, no runtime API.

import { LINK_LINE_MAX, LINK_LINES_SPAN } from "./limits.ts";
import { type LinkTarget, resolveLinkTarget } from "./link-target.ts";

/** The lines a citation names, 1-based and inclusive: `from <= to`. */
export type LinkLines = { readonly from: number; readonly to: number };

/**
 * Why a target is refused beyond the reasons of `resolveLinkTarget`:
 * - `lines`: the range is not positive whole numbers with its start no later than its end;
 * - `span`: the range spans more than `LINK_LINES_SPAN` lines;
 * - `lines-and-anchor`: a target names lines and an anchor;
 * - `lines-kind`: lines on a file that is not a Markdown file or a source file.
 */
export type CitationReason = "lines" | "span" | "lines-and-anchor" | "lines-kind";

export type CitationTarget =
  | {
      readonly ok: true;
      readonly file: string;
      readonly kind: Extract<LinkTarget, { ok: true }>["kind"];
      readonly fragment?: string;
      readonly lines?: LinkLines;
    }
  | {
      readonly ok: false;
      readonly reason: Extract<LinkTarget, { ok: false }>["reason"] | CitationReason;
    };

// The lines a path part ends in: a colon, digits, and optionally a hyphen and digits.
const LINES_AT_END = /:([0-9]+)(?:-([0-9]+))?$/;

const linesOf = (from: string, to: string | undefined): LinkLines | CitationReason => {
  // Longer than the largest number is out of range whatever its value: nothing parses a huge digit run.
  if (from.length > 7 || (to?.length ?? 0) > 7) return "lines";
  const start = Number(from);
  const end = to === undefined ? start : Number(to);
  if (start < 1 || end < start || end > LINK_LINE_MAX) return "lines";
  return end - start + 1 > LINK_LINES_SPAN ? "span" : { from: start, to: end };
};

/**
 * The file a citation's target names, from the project's root: the path resolved as a Markdown
 * document at the root resolves it, its anchor (the text after the first `#`) or its lines (a
 * range of lines after the path), and what the file is to the view.
 */
export const resolveCitation = (target: string): CitationTarget => {
  const hash = target.indexOf("#");
  const path = hash < 0 ? target : target.slice(0, hash);
  const written = LINES_AT_END.exec(path);
  if (written === null) return resolveLinkTarget("x.md", target);
  if (hash >= 0) return { ok: false, reason: "lines-and-anchor" };
  const lines = linesOf(written[1] as string, written[2]);
  if (typeof lines === "string") return { ok: false, reason: lines };
  const resolved = resolveLinkTarget("x.md", path.slice(0, written.index));
  if (!resolved.ok) return resolved;
  if (resolved.kind !== "markdown" && resolved.kind !== "source") {
    return { ok: false, reason: "lines-kind" };
  }
  return { ...resolved, lines };
};
