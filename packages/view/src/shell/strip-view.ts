// The strip of steps (FR-7), drawn from the board.

import { el, theirs } from "./dom.ts";
import { type Board, shownWith, topicsOf } from "./model.ts";
import { stateLine } from "./question-state.ts";

/**
 * The strip: one step per question, in the ask's order. A step is the same part as a question of
 * the rail (`question`), so whatever finds a question finds it in either form. The questions the
 * shown page answers are marked together (`data-shown`); the selected one is `aria-current`. A
 * question with a change asked shows that in place of its state; an open one has no state. A step
 * is its number and title, then the state's icon and words (`question-state.ts`).
 */
export const stripView = (
  board: Board,
  active: string,
  select: (questionId: string) => void,
  changeAsked: ReadonlySet<string> = new Set(),
  /** The ready answers the page changed after the user read their value: "Ready · changed". */
  changed: ReadonlySet<string> = new Set(),
): readonly HTMLElement[] => {
  const shown = shownWith(board, active);
  return topicsOf(board, changed).flatMap((group) =>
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
      const state = stateLine(entry, changeAsked.has(entry.question.id), false);
      button.append(
        el(
          "span",
          { "data-shell": "question-title", class: "as-step-title" },
          el("span", { class: "as-q-no" }, `${entry.number}`),
          theirs(entry.question.title),
        ),
        ...(state === undefined ? [] : [state]),
      );
      button.addEventListener("click", () => select(entry.question.id));
      return button;
    }),
  );
};
