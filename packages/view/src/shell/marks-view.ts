// The shell's marks on one answer (threat model, T-4; DESIGN.md, "Marks"): where it came from,
// which is never left out, then the marks that ask for a second look. A row of the review draws the
// origin first in the item, before any text of the agent or a page; the origin is an icon and a
// word, and its whole sentence is its name and its tooltip.

import { el } from "./dom.ts";
import { icon } from "./icon.ts";
import type { IconName } from "./icons.ts";

export type Origin = "plain" | "page" | "outdated";

/** What a mark of origin says in full: its title and its name for a screen reader. */
export const ORIGIN_TEXT: Readonly<Record<Origin, string>> = {
  plain: "Typed in the shell",
  page: "Produced by the page",
  outdated: "Produced by an earlier version of the page",
};

/** What a mark of origin shows: an icon and one short word. */
const ORIGIN_WORD: Readonly<Record<Origin, string>> = {
  plain: "typed",
  page: "page",
  outdated: "earlier page",
};

const ORIGIN_ICON: Readonly<Record<Origin, IconName>> = {
  plain: "origin-typed",
  page: "origin-page",
  outdated: "origin-page",
};

/** The mark of origin as the look names it (DESIGN.md, section 6). */
const ORIGIN_MARK = { plain: "shell", page: "page", outdated: "earlier" } as const;

/** What the "changed" mark says in full: its title and its name for a screen reader. */
export const CHANGED_SENTENCE = "changed since you read the value: read it again";

/** What the "changed" mark shows: short, so that a row keeps its room. */
export const CHANGED_WORDS = "changed · read again";

/** The mark of origin: never optional. The icon and the word show; the sentence is the name. */
export const originMark = (origin: Origin): HTMLElement =>
  el(
    "span",
    {
      "data-shell": "origin",
      class: "as-origin",
      "data-mark": ORIGIN_MARK[origin],
      "data-origin": origin,
      role: "img",
      title: ORIGIN_TEXT[origin],
      "aria-label": ORIGIN_TEXT[origin],
    },
    icon(ORIGIN_ICON[origin], "s"),
    ORIGIN_WORD[origin],
  );

/** The "changed" mark: a tag after the title, with its whole sentence as its title and its name. */
export const changedMark = (): HTMLElement =>
  el(
    "span",
    {
      "data-shell": "mark",
      class: "as-mark as-row-changed",
      "data-mark": "changed",
      role: "img",
      title: CHANGED_SENTENCE,
      "aria-label": CHANGED_SENTENCE,
    },
    CHANGED_WORDS,
  );

/** The warning of a value that holds characters that do not show. */
export const hiddenTextMark = (): HTMLElement =>
  el(
    "span",
    { "data-shell": "mark", class: "as-mark as-warn as-row-hidden", "data-mark": "hidden-text" },
    "the value holds characters that do not show: they are spelled out in the value",
  );

/** The origin of a draft, from where it came and whether an earlier version of the page made it. */
export const originOf = (draft: {
  readonly source: string;
  readonly outdated?: boolean | undefined;
}): Origin => (draft.source === "plain" ? "plain" : draft.outdated ? "outdated" : "page");
