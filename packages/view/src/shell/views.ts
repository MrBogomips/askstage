// The rows of the review, drawn from the board (the question list is `list-view.ts`). The shell's
// own words and marks come first in the item; the agent's and the page's text follow, each in an
// element of its own. A row is compact (Issue #231): the question's number, its title and, at the
// right, the origin; the summary, plain, on a line of its own; and the value on request. The look
// places the parts; the order here is the one a screen reader reads.

import type { BarRow, RowMarks } from "./answers.ts";
import { el, theirs } from "./dom.ts";
import { changedMark, hiddenTextMark, originMark, originOf } from "./marks-view.ts";
import { type Board, numberOf, questionOf, statusOf } from "./model.ts";
import { valueView } from "./value-view.ts";

export type BarOptions = {
  readonly board: Board;
  readonly rows: readonly BarRow[];
  readonly marks: { readonly marksOf: (questionId: string, now: number) => RowMarks };
  readonly now: number;
  /** The questions whose value view the user left open. */
  readonly open: ReadonlySet<string>;
  /** The user opened or closed a value view. */
  readonly toggled: (questionId: string, number: number, open: boolean) => void;
};

/** One row per draft of the questions shown: the marks, the title, the summary, and the value on request. */
export const barView = (options: BarOptions): readonly HTMLElement[] =>
  options.rows.map((row) => {
    const { board, marks, now } = options;
    const draft = statusOf(board, row.questionId)?.draft;
    const question = questionOf(board, row.questionId);
    if (draft === undefined || question === undefined) return el("li");
    const origin = originOf(draft);
    const { changedSinceRead } = marks.marksOf(row.questionId, now);
    const value = valueView(draft.value);
    // The mark of origin and the value view are not optional (threat model, T-4).
    const shellMarks = el(
      "span",
      { "data-shell": "marks", class: "as-answer-marks" },
      originMark(origin),
      ...(value.found ? [hiddenTextMark()] : []),
    );
    const details = el("details", { "data-shell": "value", class: "as-value" });
    details.open = options.open.has(row.questionId);
    const opener = el("summary", {}, "Value the agent will receive");
    // The user's own click is what says "I have read this one".
    opener.addEventListener("click", () =>
      options.toggled(row.questionId, row.number, !details.open),
    );
    // The row cuts the summary to a line; the whole of it is here, above the value, as text.
    const whole =
      draft.summary === ""
        ? []
        : [
            el(
              "p",
              { "data-shell": "value-summary", class: "as-value-summary" },
              el("span", { class: "as-value-label" }, "Summary"),
              theirs(draft.summary),
            ),
          ];
    details.append(opener, ...whole, el("pre", { "data-shell": "value-text" }, value.text));
    return el(
      "li",
      {
        "data-shell": "row",
        class: "as-answer",
        "data-question": row.questionId,
        // The draft the row shows: what the user is shown is told by it (`shown-record.ts`).
        "data-draft": String(row.number),
        "data-origin": origin,
      },
      shellMarks,
      el(
        "span",
        { "data-shell": "row-no", class: "as-row-no" },
        `Q${numberOf(board, row.questionId)}`,
      ),
      el(
        "span",
        { "data-shell": "row-head", class: "as-row-head" },
        el("strong", { "data-shell": "row-title", class: "as-row-title" }, theirs(question.title)),
        ...(changedSinceRead ? [changedMark()] : []),
      ),
      el(
        "span",
        {
          "data-shell": "row-summary",
          class: "as-answer-summary",
          // The cut line holds its whole text for a pointer resting on it.
          title: draft.summary === "" ? undefined : draft.summary,
          ...(draft.summary === "" ? { "data-empty": "" } : {}),
        },
        theirs(draft.summary),
      ),
      details,
    );
  });
