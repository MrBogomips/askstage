// The message by which a page asks the shell to show one of its question's declared links beside the
// question (page contract, section 5.7, added in 1.5; threat model T-16): `{ askstage: 1, type: "cite",
// link: <the link's declared name>, anchor?: <a heading>, lines?: "12" or "12-25" }`. This is the
// shape check only: the shell then looks the name up among the declared links of the questions the
// shown page answers, and decides whether the user has just acted in the page. A page never learns a
// link's number, path or address, and is told nothing of what came of the message.
//
// The fields are exact: a field this message does not name refuses it (page contract, section 1, the
// clause on security). The anchor and the lines are held to the grammar of a citation's, by the same
// functions: the anchor is what a link's name is, and the lines are those of `resolveCitation`.

import { anchorShows } from "./inline-links.ts";
import { PAGE_LIMITS } from "./limits.ts";
import { type LinkLines, resolveCitation } from "./link-citation.ts";
import { isOneLine } from "./text.ts";

const FIELDS: ReadonlySet<string> = new Set(["askstage", "type", "link", "anchor", "lines"]);

// The lines as a page writes them, before the citation's own grammar looks at the numbers.
export const LINES_WRITTEN = /^[0-9]{1,7}(?:-[0-9]{1,7})?$/;

/** What the shell takes of a cite message: the name, and at most one of an anchor or lines. */
export type PageCite = {
  readonly link: string;
  readonly anchor?: string;
  readonly lines?: LinkLines;
};

/**
 * Reads a cite message that already passed the envelope's checks (a plain object of version 1 and
 * type `cite`). `ok: false` for every malformed shape: an unknown field, a field of the wrong type or
 * length, a name that is not one line of 1 to 120 characters, an anchor that is not one that
 * a link's name could be, lines past the grammar or the span, or both an anchor and lines.
 */
export const checkCiteMessage = (
  data: Readonly<Record<string, unknown>>,
): { readonly ok: true; readonly cite: PageCite } | { readonly ok: false } => {
  for (const key of Object.keys(data)) if (!FIELDS.has(key)) return { ok: false };
  const { link, anchor, lines } = data;
  if (!isOneLine(link, PAGE_LIMITS.linkNameChars)) return { ok: false };
  if (anchor !== undefined && lines !== undefined) return { ok: false };
  if (anchor !== undefined) {
    // The length first: a page's string can be as long as it likes, and nothing below should read it.
    if (typeof anchor !== "string" || anchor.length > PAGE_LIMITS.linkNameChars)
      return { ok: false };
    if (!anchorShows(anchor)) return { ok: false };
    // As a citation writes it: a Markdown target with an anchor, whose fragment is the anchor itself.
    const resolved = resolveCitation(`x.md#${anchor}`);
    if (!resolved.ok || resolved.fragment !== anchor) return { ok: false };
    return { ok: true, cite: { link: link as string, anchor } };
  }
  if (lines !== undefined) {
    if (typeof lines !== "string" || !LINES_WRITTEN.test(lines)) return { ok: false };
    const resolved = resolveCitation(`x.ts:${lines}`);
    if (!resolved.ok || resolved.lines === undefined) return { ok: false };
    return { ok: true, cite: { link: link as string, lines: resolved.lines } };
  }
  return { ok: true, cite: { link: link as string } };
};
