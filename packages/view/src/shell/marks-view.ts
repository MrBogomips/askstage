// The shell's marks on one answer (threat model, T-4; DESIGN.md, "Marks"): where it came from,
// which is never left out, then the marks that ask for a second look. A card of the answers drawer
// and a row of the list of "Send n answers" draw the same ones, first in the item, before any text
// of the agent or a page.

import { el } from "./dom.ts";

export type Origin = "plain" | "page" | "outdated";

const ORIGIN_TEXT: Readonly<Record<Origin, string>> = {
  plain: "Typed in the shell",
  page: "Produced by the page",
  outdated: "Produced by an earlier version of the page",
};

/** The mark of origin as the look names it (DESIGN.md, section 6). */
const ORIGIN_MARK = { plain: "shell", page: "page", outdated: "earlier" } as const;

/** What the "changed" mark says in full: its title and its name for a screen reader. */
export const CHANGED_SENTENCE = "changed since you read the value: read it again";

/** What the "changed" mark shows: short, so that a card keeps its room. */
export const CHANGED_WORDS = "changed · read again";

export type MarkFacts = {
  readonly origin: Origin;
  readonly changedSinceRead: boolean;
  readonly fresh: boolean;
  /** The value holds characters that do not show. */
  readonly hiddenText: boolean;
};

/** The marks, in a span of their own: the origin first, then those that ask for a second look. */
export const marksView = (facts: MarkFacts): HTMLElement => {
  const marks = el(
    "span",
    { "data-shell": "marks", class: "as-answer-marks" },
    el(
      "span",
      {
        "data-shell": "origin",
        class: "as-mark",
        "data-mark": ORIGIN_MARK[facts.origin],
        "data-origin": facts.origin,
      },
      ORIGIN_TEXT[facts.origin],
    ),
  );
  if (facts.changedSinceRead) {
    marks.append(
      el(
        "span",
        {
          "data-shell": "mark",
          class: "as-mark",
          "data-mark": "changed",
          role: "img",
          title: CHANGED_SENTENCE,
          "aria-label": CHANGED_SENTENCE,
        },
        CHANGED_WORDS,
      ),
    );
  } else if (facts.fresh) {
    marks.append(
      el("span", { "data-shell": "mark", class: "as-mark", "data-mark": "fresh" }, "just changed"),
    );
  }
  if (facts.hiddenText) {
    marks.append(
      el(
        "span",
        { "data-shell": "mark", class: "as-mark as-warn", "data-mark": "hidden-text" },
        "the value holds characters that do not show: they are spelled out in the value",
      ),
    );
  }
  return marks;
};

/** The origin of a draft, from where it came and whether an earlier version of the page made it. */
export const originOf = (draft: {
  readonly source: string;
  readonly outdated?: boolean | undefined;
}): Origin => (draft.source === "plain" ? "plain" : draft.outdated ? "outdated" : "page");
