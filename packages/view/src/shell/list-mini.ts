// The question list collapsed to a rail of numbers (EXPERIENCE.md, section 1, "Layout"; Issue #163,
// D1): one button for each question, its number and its state's icon, in the ask's order, selecting
// the question as a question of the full rail does. The agent's title and the state in words are
// the button's text, hidden from the eye and read by a screen reader, so the name is the text and
// no text of the agent is in an attribute (as `list-view.ts` keeps it).

import { el, theirs } from "./dom.ts";
import { icon } from "./icon.ts";
import type { IconName } from "./icons.ts";
import { type Board, LIST_STATE_LOOK, LIST_STATE_TEXT, topicsOf } from "./model.ts";
import { CHANGE_ASKED_TEXT, READY_CHANGED_TEXT } from "./question-state.ts";

export const miniList = (
  board: Board,
  active: string,
  select: (questionId: string) => void,
  changeAsked: ReadonlySet<string> = new Set(),
  changed: ReadonlySet<string> = new Set(),
): readonly HTMLElement[] =>
  topicsOf(board, changed).flatMap((group) =>
    group.entries.map((entry) => {
      const asked = changeAsked.has(entry.question.id);
      const state = asked ? "change" : LIST_STATE_LOOK[entry.state];
      const words = asked
        ? CHANGE_ASKED_TEXT
        : entry.changed === true
          ? READY_CHANGED_TEXT
          : LIST_STATE_TEXT[entry.state];
      const button = el(
        "button",
        {
          type: "button",
          "data-shell": "question",
          class: "as-qmini",
          "data-question": entry.question.id,
          "data-state": entry.state,
          "aria-current": String(entry.question.id === active),
        },
        el("span", { class: "as-q-no" }, `${entry.number}`),
        icon(state as IconName, "s"),
        el("span", { class: "as-visually-hidden" }, theirs(entry.question.title), `, ${words}`),
      );
      button.addEventListener("click", () => select(entry.question.id));
      return button;
    }),
  );
