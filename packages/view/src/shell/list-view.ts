// The rail: the question list by topic, drawn from the board. The shell's own words come first; the
// agent's titles and summaries follow, each in an element of its own.

import { el, theirs } from "./dom.ts";
import { type Board, type ListEntry, topicsOf } from "./model.ts";
import { stateLine } from "./question-state.ts";

/**
 * One question of the rail: its number in a column of its own, then a body with the title and, under
 * it, one line of state (`question-state.ts`). The button's name is its text: the number, the title
 * and the state in words; no text of the agent is in an attribute.
 */
const questionItem = (
  entry: ListEntry,
  active: string,
  select: (questionId: string) => void,
  changeAsked: ReadonlySet<string>,
): HTMLButtonElement => {
  const state = stateLine(entry, changeAsked.has(entry.question.id), true);
  const button = el("button", {
    type: "button",
    "data-shell": "question",
    class: "as-question",
    "data-question": entry.question.id,
    "data-state": entry.state,
    "aria-current": String(entry.question.id === active),
  });
  button.append(
    el("span", { "data-shell": "question-number", class: "as-q-no" }, `${entry.number}`),
    el(
      "span",
      { class: "as-q-body" },
      el("bdi", { class: "as-q-title" }, entry.question.title),
      ...(state === undefined ? [] : [state]),
    ),
  );
  button.addEventListener("click", () => select(entry.question.id));
  return button;
};

/** The question list, grouped by topic, each topic with its count of sent answers. */
export const listView = (
  board: Board,
  active: string,
  select: (questionId: string) => void,
  /** The questions the user asked a change for and the agent is still rewriting. */
  changeAsked: ReadonlySet<string> = new Set(),
  /** The ready answers the page changed after the user read their value: "Ready · changed". */
  changed: ReadonlySet<string> = new Set(),
): readonly HTMLElement[] =>
  topicsOf(board, changed).map((group) => {
    const head = el(
      "h2",
      { "data-shell": "topic-head", class: "as-topic" },
      group.topic === undefined ? el("span", {}, "Questions") : theirs(group.topic),
      " ",
      el("span", { "data-shell": "topic-count" }, `${group.sent} / ${group.entries.length} sent`),
    );
    const items = group.entries.map((entry) =>
      el("li", {}, questionItem(entry, active, select, changeAsked)),
    );
    return el(
      "section",
      { "data-shell": "topic", "data-topic": group.topic },
      head,
      el("ol", {}, ...items),
    );
  });
