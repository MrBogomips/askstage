// A card of the answers drawer for each ready answer of the page shown (EXPERIENCE.md, Layout,
// "Answers drawer"; threat model, T-4). The shell's own marks come first; the page's summary, in a
// recessed well, and the agent's title follow, each in an element of its own. The value view, which
// shows the exact value the agent will receive, is where Send is: the open or pinned drawer only.

import type { AnswerMarks, BarRow } from "./answers.ts";
import { el, theirs } from "./dom.ts";
import { marksView, originOf } from "./marks-view.ts";
import { type Board, questionOf, statusOf } from "./model.ts";
import { valueView } from "./value-view.ts";

export type CardOptions = {
  readonly board: Board;
  readonly rows: readonly BarRow[];
  readonly marks: Pick<AnswerMarks, "marksOf">;
  readonly now: number;
  /** The questions whose value view the user left open. */
  readonly open: ReadonlySet<string>;
  /** Pinned: the value view is there; a preview shows the cards without it. */
  readonly pinned: boolean;
  /** The user opened or closed a value view: the user's own act of reading it. */
  readonly toggled: (questionId: string, number: number, open: boolean) => void;
};

/** One card for each row; a row whose question has no draft is an empty item. */
export const cardView = (options: CardOptions): readonly HTMLElement[] =>
  options.rows.map((row) => {
    const { board, marks, now } = options;
    const draft = statusOf(board, row.questionId)?.draft;
    const question = questionOf(board, row.questionId);
    if (draft === undefined || question === undefined) return el("li");
    const origin = originOf(draft);
    const { changedSinceRead, fresh } = marks.marksOf(row.questionId, now);
    const value = valueView(draft.value);
    const number = board.document.questions.findIndex((entry) => entry.id === row.questionId) + 1;
    const card = el(
      "li",
      {
        "data-shell": "row",
        class: "as-answer as-card",
        "data-question": row.questionId,
        // The draft the card shows: what the user is shown is told by it (`drawer-seen.ts`).
        "data-draft": String(row.number),
        "data-origin": origin,
      },
      marksView({ origin, changedSinceRead, fresh, hiddenText: value.found }),
      el(
        "span",
        { class: "as-card-title" },
        el("span", { class: "as-answer-no" }, String(number)),
        el("bdi", { "data-shell": "row-title" }, question.title),
      ),
      el(
        "span",
        {
          "data-shell": "row-summary",
          class: "as-answer-summary as-well",
          ...(draft.summary === "" ? { "data-empty": "" } : {}),
        },
        theirs(draft.summary),
      ),
    );
    if (!options.pinned) return card;
    const details = el("details", { "data-shell": "value", class: "as-value" });
    details.open = options.open.has(row.questionId);
    const opener = el("summary", {}, "Value the agent will receive");
    // The user's own click is what says "I have read this one".
    opener.addEventListener("click", () =>
      options.toggled(row.questionId, row.number, !details.open),
    );
    details.append(opener, el("pre", { "data-shell": "value-text" }, value.text));
    card.append(details);
    return card;
  });
