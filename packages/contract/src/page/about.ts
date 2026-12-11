// What the user's chat message says it is about (page contract, 6.2 and 6.3, added in 1.7; Issue
// #197; threat model, T-16): a file the ask declared a link to, the lines or the heading the user
// is reading, a passage the user selected, and the thread a question is pinned to. The shell names
// the link by its number, as `read` and `open` do, and the session process resolves it to the
// link's path before the agent hears of it: the agent never receives a number, and the shell never
// sends a path. The lines and the anchor are held to the grammar of a citation's (`cite-message.ts`),
// by the same functions. Pure ECMAScript.

import { LINES_WRITTEN } from "./cite-message.ts";
import { anchorShows } from "./inline-links.ts";
import { LINK_LINES_SPAN, PAGE_LIMITS } from "./limits.ts";
import { resolveCitation } from "./link-citation.ts";
import { HIDDEN_ALL } from "./text.ts";

/** The most characters (UTF-16 code units) of a passage the user selected that a message carries. */
export const ABOUT_QUOTE_CHARS = 1_000;

/** What the agent receives in a chat event, and what the board's thread shows of a message. */
export type About = {
  /** The path of the declared link the message is about. */
  readonly file: string;
  /** `"12"` or `"12-25"`; never together with `anchor`. */
  readonly lines?: string;
  /** A heading, as a citation's `#name` writes it. */
  readonly anchor?: string;
  /** The passage the user selected: text of the file, chosen by the user's own act. */
  readonly quote?: string;
  /** The thread a question is pinned to; a reply may name it. */
  readonly thread?: string;
};

/** What the shell sends: the link by its number. */
export type AboutRequest = Omit<About, "file"> & { readonly link: number };

// The controls a quote may hold: a passage runs over lines and has tabs.
const KEPT = new Set(["\n", "\t"]);

/** Whether a quote holds a character that does not show or that reorders what shows, other than a line break or a tab. */
export const quoteHidesCharacters = (quote: string): boolean =>
  new RegExp(HIDDEN_ALL.source, "u").test(
    quote.replace(HIDDEN_ALL, (char) => (KEPT.has(char) ? "" : char)),
  );

/**
 * The text of a selection as a message may carry it: line ends as `\n`, every character that does not
 * show or reorders what shows dropped (a line break and a tab stay), the ends trimmed, and cut at
 * `ABOUT_QUOTE_CHARS` without splitting a character. `cut` says whether it was cut. Empty when
 * nothing shows. The shell calls this on what the user selected, and on nothing else.
 */
export const quoteOf = (selected: string): { readonly text: string; readonly cut: boolean } => {
  const clean = selected
    .replace(/\r\n?/g, "\n")
    .replace(HIDDEN_ALL, (char) => (KEPT.has(char) ? char : ""))
    .trim();
  if (clean.length <= ABOUT_QUOTE_CHARS) return { text: clean, cut: false };
  let end = ABOUT_QUOTE_CHARS;
  // Never end between the two halves of a surrogate pair.
  const last = clean.charCodeAt(end - 1);
  if (last >= 0xd800 && last <= 0xdbff) end -= 1;
  return { text: clean.slice(0, end).trimEnd(), cut: true };
};

/**
 * The first problem of the optional parts of a message's `about`, as a sentence, or none: the lines
 * and the anchor are those a citation may name, not both, and the quote is one the shell could have
 * made (`quoteOf`).
 */
export const aboutProblem = (about: {
  readonly lines?: unknown;
  readonly anchor?: unknown;
  readonly quote?: unknown;
}): string | undefined => {
  const { lines, anchor, quote } = about;
  if (lines !== undefined && anchor !== undefined) {
    return "a message is about lines or about a heading, not both";
  }
  if (lines !== undefined) {
    if (typeof lines !== "string" || !LINES_WRITTEN.test(lines)) {
      return 'lines are written "12" or "12-25"';
    }
    const resolved = resolveCitation(`x.ts:${lines}`);
    if (!resolved.ok || resolved.lines === undefined) {
      return `lines are positive, in order and at most ${LINK_LINES_SPAN} apart`;
    }
  }
  if (anchor !== undefined) {
    if (typeof anchor !== "string" || anchor.length > PAGE_LIMITS.linkNameChars) {
      return `a heading is one line of 1 to ${PAGE_LIMITS.linkNameChars} characters`;
    }
    const resolved = resolveCitation(`x.md#${anchor}`);
    if (!anchorShows(anchor) || !resolved.ok || resolved.fragment !== anchor) {
      return "a heading is one line that shows something, with no control, format or invisible character";
    }
  }
  if (quote !== undefined) {
    if (typeof quote !== "string" || quote.length < 1 || quote.length > ABOUT_QUOTE_CHARS) {
      return `a quoted passage is 1 to ${ABOUT_QUOTE_CHARS} characters`;
    }
    if (quoteHidesCharacters(quote)) {
      return "a quoted passage holds a character that does not show or that reorders the text";
    }
    // As the shell makes it: trimmed, with something to read, line ends as `\n`.
    const made = quoteOf(quote);
    if (made.text !== quote || made.cut) {
      return "a quoted passage is trimmed, holds something that shows, and has \\n for line ends";
    }
  }
  return undefined;
};
