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
  /** Called when the list closed, however it did: it was a modal over the answers drawer. */
  readonly closed: () => void;
};

/** What the list open now offers the shell to close it by: the shell's own closes go through it. */
let current: { readonly dialog: HTMLDialogElement; readonly tell: () => void } | undefined;

/** The shell closes the list that is open, if one is: the board hears of it in the same task. */
export const closeListDialog = (): void => {
  const open = current;
  if (open === undefined) return;
  open.dialog.close(CANCEL);
  open.tell();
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
  // The board hears of the close in the same task as the click or the key, not at the dialog's
  // `close` event, which the browser queues: Send must be held from the moment the list goes. Once
  // for each opening, whichever of the three comes first.
  let told = false;
  const tell = (): void => {
    if (told) return;
    told = true;
    options.closed();
  };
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
    button.addEventListener("click", () => {
      dialog.close(action.value);
      tell();
    });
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
    dialog.addEventListener("cancel", tell);
    dialog.addEventListener("close", () => {
      dialog.remove();
      if (current?.dialog === dialog) current = undefined;
      tell();
      resolve(dialog.returnValue === "" ? CANCEL : dialog.returnValue);
    });
    current = { dialog, tell };
    document.body.append(dialog);
    dialog.showModal();
    actions[0]?.focus();
  });
};
