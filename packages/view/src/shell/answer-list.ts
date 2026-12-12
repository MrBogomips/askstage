// The review, the place that sends but for the silent Send (threat model, T-4, Rules and R-15; EXPERIENCE.md, Answering, step 4),
// and the question before closing: each answer with the shell's marks and its value on request, and
// the ones left out because a page changed them a moment ago. It is drawn once and does not change
// while it is open: what the user reads is what the click sends, by draft number, and the session
// refuses an answer it no longer holds. A button that sends does nothing for a second from the
// opening and stays off until every row has been in view (`review-proof.ts`).

import type { AnswerMarks, BarRow } from "./answers.ts";
import { el, say, theirs } from "./dom.ts";
import { leavePage } from "./leave-page.ts";
import { type Board, questionOf } from "./model.ts";
import { type NoteOptions, type NoteView, noteView } from "./note-field.ts";
import { UNSHOWN_NOTE } from "./notes.ts";
import { type ProofDeps, SendProof } from "./review-proof.ts";
import { barView } from "./views.ts";

export type ListAction = {
  readonly value: string;
  readonly label: string;
  readonly primary?: boolean;
  /**
   * A button that sends: greyed out when there is nothing to send, and held for a second from the
   * opening and off until every row has been in view.
   */
  readonly needsAnswers?: boolean;
  /** The key that does the same, as a chip after the words and as `aria-keyshortcuts`. */
  readonly key?: { readonly chip: string; readonly aria: string };
};

export type ListOptions = {
  readonly title: string;
  /** How many answers it lists, beside the title; none leaves the title alone. */
  readonly count?: string;
  /** A paragraph under the title; none draws none. */
  readonly intro?: string;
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
  /** Called when the list closed, however it did: it was a modal over the board. */
  readonly closed: () => void;
  /**
   * Cmd+Enter (Ctrl+Enter) confirms the first Send by its own click, so the hold and the rows in
   * view decide as they do for a pointer. Only the review asks for it.
   */
  readonly confirmByKey?: boolean;
  /**
   * A note for the agent under the rows, which the Send carries (Issue #231); only the review has
   * one. Its text is the caller's, told at each change, so that closing the list without sending
   * loses nothing.
   */
  readonly note?: NoteOptions;
  /** The clock and the measures of what is in view: the browser's own unless a test gives them. */
  readonly proof?: ProofDeps;
};

/** What the list open now offers the shell to close it by: the shell's own closes go through it. */
let current:
  | {
      readonly dialog: HTMLDialogElement;
      readonly tell: () => void;
      readonly confirm: (() => void) | undefined;
    }
  | undefined;

/** Whether the review, which a key may confirm, is the list that is open. */
export const reviewOpen = (): boolean => current?.confirm !== undefined;

/** The key that confirms the review: the Send button's own click. */
export const confirmReview = (): void => current?.confirm?.();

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
  const dialog = el("dialog", {
    "data-shell": "list-dialog",
    class: "as-dialog as-list-dialog",
    "aria-labelledby": "as-list-title",
  });
  // Why a click on a Send did nothing. Its line is kept from the opening, so that it never moves
  // a button under the pointer.
  const note = el("p", {
    "data-shell": "list-note",
    class: "as-warn as-list-note",
    role: "status",
  });
  note.hidden = true;
  // The board hears of the close in the same task as the click or the key, not at the dialog's
  // `close` event, which the browser queues: Send must be held from the moment the list goes. Once
  // for each opening, whichever of the three comes first.
  let told = false;
  const tell = (): void => {
    if (told) return;
    told = true;
    options.closed();
  };
  const rowsBox = el("section", { class: "as-answers", "aria-label": "Answers" }, list);
  const sends: HTMLButtonElement[] = [];
  let proof: SendProof | undefined;
  // The note holds a character that does not show: the session would refuse the whole Send, so a
  // button that sends is off until the user removes it (Issue #231).
  const noted: NoteView | undefined =
    options.note === undefined ? undefined : noteView(options.note, () => draw());
  const noteHeld = (): boolean => noted?.problem() !== undefined;
  // A button that sends stays clickable while it waits, so that the click can be answered; it keeps
  // its ink, dimmed.
  const draw = (): void => {
    const waiting = noteHeld() || (proof !== undefined && (proof.held() || proof.unshown() > 0));
    for (const button of sends) button.setAttribute("aria-disabled", String(waiting));
    const standing = proof !== undefined && proof.unshown() > 0;
    if (!standing && note.textContent === UNSHOWN_NOTE) say(note, undefined);
  };
  const actions = options.actions.map((action) => {
    const button = el(
      "button",
      {
        type: "button",
        class: "as-btn",
        "data-shell": `list-${action.value}`,
        ...(action.primary ? { "data-variant": "primary" } : {}),
        ...(action.key === undefined ? {} : { "aria-keyshortcuts": action.key.aria }),
      },
      action.label,
      ...(action.key === undefined
        ? []
        : [el("kbd", { class: "as-key", "aria-hidden": "true" }, action.key.chip)]),
    );
    button.disabled = action.needsAnswers === true && rows.length === 0;
    if (action.needsAnswers === true) {
      sends.push(button);
      // A held key never acts: the repeat of Enter would click again, after the hold.
      button.addEventListener("keydown", (event) => {
        if (event.repeat) event.preventDefault();
      });
    }
    button.addEventListener("click", () => {
      // The note's own line says why: nothing happens, and nothing is sent.
      if (action.needsAnswers === true && noteHeld()) return;
      if (action.needsAnswers === true && proof !== undefined) {
        // The second after the opening: the click does nothing at all, as it looks.
        if (proof.held()) return;
        proof.recheck();
        if (proof.unshown() > 0) {
          say(note, UNSHOWN_NOTE);
          return;
        }
      }
      dialog.close(action.value);
      tell();
    });
    return button;
  });
  dialog.append(
    el(
      "div",
      { class: "as-dialog-body" },
      el(
        "div",
        { class: "as-dialog-head" },
        el("h2", { id: "as-list-title", class: "as-dialog-title" }, options.title),
        ...(options.count === undefined
          ? []
          : [el("span", { "data-shell": "list-count", class: "as-dialog-count" }, options.count)]),
      ),
      ...(options.intro === undefined ? [] : [el("p", {}, options.intro)]),
      rowsBox,
      leftOut,
      ...(noted === undefined ? [] : [noted.element]),
      note,
      el("div", { class: "as-dialog-actions" }, ...actions),
    ),
  );
  return new Promise((resolve) => {
    dialog.addEventListener("cancel", tell);
    dialog.addEventListener("close", () => {
      proof?.dispose();
      dialog.remove();
      if (current?.dialog === dialog) current = undefined;
      tell();
      resolve(dialog.returnValue === "" ? CANCEL : dialog.returnValue);
    });
    current = {
      dialog,
      tell,
      confirm: options.confirmByKey === true ? () => sends[0]?.click() : undefined,
    };
    document.body.append(dialog);
    leavePage();
    dialog.showModal();
    actions[0]?.focus();
    if (sends.length > 0) {
      proof = new SendProof(options.proof ?? {}, dialog, rowsBox, draw);
      proof.start();
      draw();
    }
  });
};
