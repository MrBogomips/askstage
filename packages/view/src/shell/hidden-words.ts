// The one warning of every text the user writes for the agent (the note of the review, the chat
// message, the decline reason): the session refuses a text holding a character that does not show,
// so the shell says which, live, and keeps Send off. It never edits the text (threat model, T-4).

import { hiddenInText, spelledOut } from "@askstage/contract";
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

/** A field that holds its text, and the line that warns about it. */
type Guarded = HTMLTextAreaElement | HTMLInputElement;

/**
 * Watches a composer's field: while its text holds a character that does not show, the line says
 * which, `Send` is `aria-disabled` and the field is invalid. `blocked` is what the handlers of Send
 * and of Enter ask before they send. The line is the composer's own note (also the place of a
 * refusal): the guard clears it only when it put the words there itself, so a refusal stays until the
 * next edit that warns or the next send. `changed` runs after each edit, for a caller that has more
 * to keep in step (the Decline dialog's hold).
 */
export const guardHidden = (
  field: Guarded,
  line: HTMLElement,
  send: HTMLElement | undefined,
  changed: () => void = () => undefined,
): { readonly blocked: () => boolean; readonly refresh: () => void } => {
  let warning = false;
  const blocked = (): boolean => hiddenWords(field.value) !== undefined;
  const refresh = (): void => {
    const words = hiddenWords(field.value);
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
    changed();
  };
  field.addEventListener("input", refresh);
  return { blocked, refresh };
};
