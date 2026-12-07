// The list a Send shows before it sends answers that are not all on screen (threat model, T-4,
// Rules; EXPERIENCE.md, Answering, step 4): each answer with the shell's marks and its value on
// request, and the ones left out because a page changed them a moment ago. It is drawn once and does
// not change while it is open: what the user reads is what the click sends, by draft number, and the
// session refuses an answer it no longer holds.

import type { AnswerMarks, BarRow } from "./answers.ts";
import { el, theirs } from "./dom.ts";
import { type Board, questionOf } from "./model.ts";
import { barView } from "./views.ts";

export type ListAction = {
  readonly value: string;
  readonly label: string;
  readonly primary?: boolean;
  /** Greyed out when there is nothing to send. */
  readonly needsAnswers?: boolean;
};

export type ListOptions = {
  readonly title: string;
  readonly intro: string;
  readonly board: Board;
  /** The answers the Send covers, in the ask's order. */
  readonly rows: readonly BarRow[];
  /** The answers left out: a page changed them a moment ago. */
  readonly held: readonly BarRow[];
  /** What is said of the answers left out. */
  readonly heldNote: string;
  readonly marks: AnswerMarks;
  /** The first is where focus starts, and what Escape means is `cancel`. */
  readonly actions: readonly ListAction[];
};

export const CANCEL = "cancel";

/** Shows the list in a dialog over the board; settles with the chosen action's value. */
export const askWithList = (options: ListOptions): Promise<string> => {
  const { board, rows, held, marks } = options;
  const open = new Set<string>();
  const list = el(
    "ul",
    { "data-shell": "list-rows", class: "as-answer-list" },
    ...barView({
      board,
      rows,
      // The record of what the user read is the bar's own: a value read here counts there.
      marks: {
        marksOf: (questionId) => ({
          changedSinceRead: rows.some(
            (row) => row.questionId === questionId && marks.readAnother(questionId, row.number),
          ),
          fresh: false,
        }),
      },
      now: 0,
      open,
      toggled: (questionId, number) => marks.read(questionId, number),
    }),
  );
  const titles = held.map((row) => questionOf(board, row.questionId)?.title ?? row.questionId);
  const leftOut = el(
    "p",
    { "data-shell": "list-held", class: "as-warn", role: "status" },
    `${options.heldNote} `,
    ...titles.flatMap((title, index) => [index === 0 ? "" : ", ", theirs(title)]),
    ".",
  );
  leftOut.hidden = held.length === 0;
  const dialog = el("dialog", { "data-shell": "list-dialog", class: "as-dialog" });
  const actions = options.actions.map((action) => {
    const button = el(
      "button",
      {
        type: "button",
        class: "as-btn",
        "data-shell": `list-${action.value}`,
        ...(action.primary ? { "data-variant": "primary" } : {}),
      },
      action.label,
    );
    button.disabled = action.needsAnswers === true && rows.length === 0;
    button.addEventListener("click", () => dialog.close(action.value));
    return button;
  });
  dialog.append(
    el(
      "div",
      { class: "as-dialog-body" },
      el("h2", { class: "as-dialog-title" }, options.title),
      el("p", {}, options.intro),
      el("section", { class: "as-answers", "aria-label": "Answers" }, list),
      leftOut,
      el("div", { class: "as-dialog-actions" }, ...actions),
    ),
  );
  return new Promise((resolve) => {
    dialog.addEventListener("close", () => {
      dialog.remove();
      resolve(dialog.returnValue === "" ? CANCEL : dialog.returnValue);
    });
    document.body.append(dialog);
    dialog.showModal();
    actions[0]?.focus();
  });
};
