// The strip of steps (FR-7), drawn from the board.

import { el, theirs } from "./dom.ts";
import { type Board, LIST_STATE_LOOK, LIST_STATE_TEXT, shownWith, topicsOf } from "./model.ts";

/**
 * The strip: one step per question, in the ask's order. A step is the same part as a question of
 * the rail (`question`), so whatever finds a question finds it in either form. The questions the
 * shown page answers are marked together (`data-shown`); the selected one is `aria-current`. A
 * question with a change asked shows that in place of its state: a step keeps its two lines.
 */
/** As the rail says it (`views.ts`). */
export const CHANGE_ASKED_TEXT = "Change asked · being rewritten";

export const stripView = (
  board: Board,
  active: string,
  select: (questionId: string) => void,
  changeAsked: ReadonlySet<string> = new Set(),
): readonly HTMLElement[] => {
  const shown = shownWith(board, active);
  return topicsOf(board).flatMap((group) =>
    group.entries.map((entry) => {
      const button = el("button", {
        type: "button",
        "data-shell": "question",
        class: "as-step",
        "data-question": entry.question.id,
        "data-state": entry.state,
        "aria-current": String(entry.question.id === active),
        ...(shown.includes(entry.question.id) ? { "data-shown": "" } : {}),
      });
      button.append(
        el(
          "span",
          { "data-shell": "question-title", class: "as-step-title" },
          `${entry.number} · `,
          theirs(entry.question.title),
        ),
        changeAsked.has(entry.question.id)
          ? el(
              "span",
              { "data-shell": "question-change", class: "as-state", "data-state": "change" },
              CHANGE_ASKED_TEXT,
            )
          : el(
              "span",
              {
                "data-shell": "question-state",
                class: "as-state",
                "data-state": LIST_STATE_LOOK[entry.state],
              },
              LIST_STATE_TEXT[entry.state],
            ),
      );
      button.addEventListener("click", () => select(entry.question.id));
      return button;
    }),
  );
};
