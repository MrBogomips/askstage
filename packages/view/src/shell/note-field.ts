// The note for the agent in the review (Issue #231): a quiet button that opens a field, up to 2,000
// characters with a counter. It is the user's own text and goes with the Send; the shell keeps what
// is typed while the review is closed without sending (the text is held by the caller), and never
// edits it. Enter in the field is a new line: Cmd+Enter or Ctrl+Enter is the review's own key and
// confirms through the Send button's click, with its hold and its rows in view (`answer-list.ts`).

import { hiddenInNote, noteProblem, PAGE_LIMITS, spelledOut } from "@askstage/contract";
import { el } from "./dom.ts";

export const NOTE_OPEN_WORDS = "＋ Add a note for the agent";
export const NOTE_LABEL = "Note for the agent (optional)";
export const NOTE_PLACEHOLDER = "Anything else the agent should know with these answers…";

export type NoteOptions = {
  /** What was typed and not sent: the field opens holding it. */
  readonly text: string;
  /** Called with the whole text at each change. */
  readonly changed: (text: string) => void;
};

/** The counter's words: the length in the unit the session counts, UTF-16 code units. */
export const noteCount = (text: string): string => `${text.length} / ${PAGE_LIMITS.noteChars}`;

/**
 * What the field says while the note holds a character that does not show, naming each as the value
 * view spells it, or none: the session refuses such a Send whole, so the review does not send it.
 */
export const noteHiddenWords = (text: string): string | undefined => {
  if (noteProblem(text, PAGE_LIMITS.noteChars) === undefined) return undefined;
  const hidden = hiddenInNote(text);
  if (hidden.length === 0) return undefined;
  // One line, whatever the note holds: the first two, then how many more.
  const named = spelledOut(hidden.slice(0, NAMED).join(" "));
  const more = hidden.length > NAMED ? ` and ${hidden.length - NAMED} more` : "";
  return `Holds a character that does not show: ${named}${more}. Remove it to send.`;
};

/** How many characters that do not show the line names; the rest are counted. */
const NAMED = 2;

/** The note's parts: the element to draw, and the words that keep Send off, if there are any. */
export type NoteView = {
  readonly element: HTMLElement;
  readonly problem: () => string | undefined;
};

/** The note's button and field, closed unless there is text to hold; `changed` follows each edit. */
export const noteView = (options: NoteOptions, changed: () => void): NoteView => {
  const open = el(
    "button",
    { type: "button", class: "as-note-open", "data-shell": "note-open" },
    NOTE_OPEN_WORDS,
  );
  const field = el("textarea", {
    id: "as-note-field",
    class: "as-field as-note-field",
    "data-shell": "note-field",
    maxlength: String(PAGE_LIMITS.noteChars),
    placeholder: NOTE_PLACEHOLDER,
    "aria-describedby": "as-note-count",
  });
  field.value = options.text;
  const count = el("span", { id: "as-note-count", class: "as-note-count" }, noteCount(field.value));
  const label = el(
    "label",
    { class: "as-note-label", for: "as-note-field" },
    el("span", {}, NOTE_LABEL),
    count,
  );
  const problem = el("span", {
    "data-shell": "note-problem",
    class: "as-note-problem as-warn",
    role: "status",
  });
  const box = el("div", { "data-shell": "note-box", class: "as-note-box" }, label, problem, field);
  const show = (): void => {
    open.hidden = true;
    box.hidden = false;
  };
  box.hidden = options.text === "";
  open.hidden = options.text !== "";
  open.addEventListener("click", () => {
    show();
    field.focus();
  });
  const warn = (): void => {
    const words = noteHiddenWords(field.value);
    problem.hidden = words === undefined;
    problem.textContent = words ?? "";
    // The whole list, for a pointer resting on the line.
    problem.title = words === undefined ? "" : spelledOut(hiddenInNote(field.value).join(" "));
    field.setAttribute("aria-invalid", String(words !== undefined));
  };
  field.addEventListener("input", () => {
    count.textContent = noteCount(field.value);
    options.changed(field.value);
    warn();
    changed();
  });
  warn();
  return {
    element: el("div", { class: "as-note", "data-shell": "note" }, open, box),
    problem: () => noteHiddenWords(field.value),
  };
};
