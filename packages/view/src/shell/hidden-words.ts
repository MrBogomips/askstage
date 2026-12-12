// The one warning of every text the user writes for the agent (the note of the review, the chat
// message, the decline reason, the free answer of a plain question): the session refuses a text
// holding a character that does not show, so the shell says which, live, and keeps Send off. It
// never edits the text (threat model, T-4).

import { hiddenInText, showsSomething, spelledOut } from "@askstage/contract";
import { say } from "./dom.ts";

/** How many characters that do not show the line names; the rest are counted. */
const NAMED = 2;

/**
 * What a field says while its text holds a character that does not show, naming each as the value
 * view spells it, or none: the session refuses such a text whole, so the shell does not send it.
 * One line, whatever the text holds: the first two, then how many more.
 */
export const hiddenWords = (text: string): string | undefined => {
  const hidden = hiddenInText(text);
  if (hidden.length === 0) return undefined;
  const named = spelledOut(hidden.slice(0, NAMED).join(" "));
  const more = hidden.length > NAMED ? ` and ${hidden.length - NAMED} more` : "";
  return `Holds a character that does not show: ${named}${more}. Remove it to send.`;
};

/** The whole list, for a pointer resting on the line. */
export const hiddenTitle = (text: string): string => spelledOut(hiddenInText(text).join(" "));

/**
 * What a text says while it has nothing that shows (blank letters only, say): the session refuses it
 * whole. Spaces and line breaks alone are no text: the composers send nothing for them, and the
 * Decline dialog declines with no reason.
 */
export const nothingShows = (text: string, emptyAllowed: boolean): string | undefined =>
  text.trim() === "" || showsSomething(text)
    ? undefined
    : `Holds nothing that shows. ${emptyAllowed ? "Type some words, or leave it empty." : "Type some words to send."}`;

/** A field that holds its text, and the line that warns about it. */
type Guarded = HTMLTextAreaElement | HTMLInputElement;

export type GuardOptions = {
  /** Called after each edit, for a caller that has more to keep in step (the Decline dialog's hold). */
  readonly changed?: () => void;
  /** An empty field is fine (a decline's reason): the line then says to leave it empty. */
  readonly emptyAllowed?: boolean;
};

/**
 * Watches a composer's field: while its text holds a character that does not show, or nothing that
 * shows, the line says so, `Send` is `aria-disabled` and the field is invalid: the session would
 * refuse the text whole. `blocked` is what the handlers of Send and of Enter ask before they send.
 * The line is the composer's own note (also the place of a refusal): the guard clears it only when
 * it put the words there itself, so a refusal stays until the next edit that warns or the next send.
 */
export const guardHidden = (
  field: Guarded,
  line: HTMLElement,
  send: HTMLElement | undefined,
  options: GuardOptions = {},
): { readonly blocked: () => boolean; readonly refresh: () => void } => {
  let warning = false;
  const wordsOf = (): string | undefined =>
    hiddenWords(field.value) ?? nothingShows(field.value, options.emptyAllowed === true);
  const blocked = (): boolean => wordsOf() !== undefined;
  const refresh = (): void => {
    const words = wordsOf();
    if (words !== undefined) {
      say(line, words);
      line.title = hiddenTitle(field.value);
      warning = true;
    } else if (warning) {
      say(line, undefined);
      line.title = "";
      warning = false;
    }
    field.setAttribute("aria-invalid", String(words !== undefined));
    send?.setAttribute("aria-disabled", String(words !== undefined));
    options.changed?.();
  };
  field.addEventListener("input", refresh);
  return { blocked, refresh };
};
