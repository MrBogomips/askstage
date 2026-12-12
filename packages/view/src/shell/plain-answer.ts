// The built-in plain question's answer (page contract, section 6.3): what the form shows becomes the
// value `{ options, text }`, the options in the declaration's order, and a summary of the labels
// chosen and the text typed. The session process holds the value to the same shape.

import {
  HIDDEN_ALL,
  isOneLine,
  PAGE_LIMITS,
  type PlainQuestion,
  type PlainValue,
  readJsonValue,
} from "@askstage/contract";
import { hiddenWords, nothingShows } from "./hidden-words.ts";

export type PlainAnswer = { readonly value: PlainValue; readonly summary: string };

/** Cuts between characters, never inside one: half an emoji is a character that does not show. */
const cut = (text: string, max: number): string => {
  const letters = Array.from(text);
  while (letters.join("").length > max) letters.pop();
  return letters.join("");
};

/** Kept in a summary although the one-line rule names them: they join what shows (section 3). */
const JOINERS = new Set(["\u200c", "\u200d", "\ufe0f"]);

/**
 * The text on one line, without the characters the one-line rule refuses. A text that holds a
 * character that does not show never becomes a value (`readPlain` stops it and the form says so),
 * so what is left to take out is what a text may hold and a summary may not: a subdivision flag's
 * tag sequence, which the text rule keeps with its flag. The value keeps the text as typed, and the
 * value view spells such characters out.
 */
const shownOf = (text: string): string =>
  text
    .replace(/\s+/gu, " ")
    .replace(HIDDEN_ALL, (char) => (JOINERS.has(char) ? char : ""))
    .trim();

/**
 * The answer the form shows, or null when it shows none: nothing chosen and nothing typed that
 * shows. A free text is kept as typed; the summary takes what of it shows, on one line.
 */
export const plainAnswer = (
  plain: PlainQuestion,
  chosen: ReadonlySet<string>,
  free: string,
): PlainAnswer | null => {
  const options = (plain.options ?? []).filter((option) => chosen.has(option.id));
  const typed = plain.free === false ? "" : free;
  const shown = shownOf(typed);
  // A text with nothing that shows is no answer: its summary would be refused.
  const text = isOneLine(shown, Number.MAX_SAFE_INTEGER) ? typed : "";
  if (options.length === 0 && text === "") return null;
  const joined = [...options.map((option) => option.label), text === "" ? "" : shown]
    .filter((part) => part !== "")
    .join(" · ");
  return {
    value: { options: options.map((option) => option.id), text },
    summary: cut(joined, PAGE_LIMITS.summaryChars),
  };
};

/**
 * What the form may hand over: its answer, `tooLong` when the value would pass the limit the
 * session holds every value to (page contract, section 5.2), which also keeps the board message
 * under the socket's, or `hidden` with the line that names why the text cannot go: it holds a
 * character that does not show, or nothing that shows (section 3; the session refuses such a text
 * whole). The text is never cut or edited: the form keeps it and says so. A text longer than the
 * limit is too long without being read, whatever its size. A question with no free answer has no
 * text to read.
 */
export const readPlain = (
  plain: PlainQuestion,
  chosen: ReadonlySet<string>,
  free: string,
):
  | { readonly answer: PlainAnswer | null }
  | { readonly tooLong: true }
  | { readonly hidden: string } => {
  if (free.length > PAGE_LIMITS.valueChars) return { tooLong: true };
  const hidden = plain.free === false ? undefined : (hiddenWords(free) ?? nothingShows(free, true));
  if (hidden !== undefined) return { hidden };
  const answer = plainAnswer(plain, chosen, free);
  return answer !== null && !readJsonValue(answer.value).ok ? { tooLong: true } : { answer };
};

/** The choice the form starts from: the held draft's, if it is a plain value. */
export const chosenOf = (value: unknown): { chosen: Set<string>; free: string } => {
  const held = value as Partial<PlainValue> | null | undefined;
  return {
    chosen: new Set(Array.isArray(held?.options) ? held.options : []),
    free: typeof held?.text === "string" ? held.text : "",
  };
};
