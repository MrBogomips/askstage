// Moving between questions from the keyboard (EXPERIENCE.md, section 5, "Keyboard"). Pure: the list's
// order is the rail's and the strip's (by topic), the same as "Next question after Send" walks.

import { type Board, type ListEntry, topicsOf } from "./model.ts";

/** The questions in the list's order. */
export const entriesOf = (board: Board): readonly ListEntry[] =>
  topicsOf(board).flatMap((group) => group.entries);

/** The question `by` steps from `active` in the list's order, wrapping; the first or last when none is shown. */
export const stepFrom = (
  entries: readonly ListEntry[],
  active: string | undefined,
  by: 1 | -1,
): string | undefined => {
  if (entries.length === 0) return undefined;
  const at = entries.findIndex((entry) => entry.question.id === active);
  if (at === -1) return (by === 1 ? entries[0] : entries.at(-1))?.question.id;
  return entries[(at + by + entries.length) % entries.length]?.question.id;
};

/** The question numbered `number` (as the list shows it), if there is one. */
export const numbered = (entries: readonly ListEntry[], number: number): string | undefined =>
  entries.find((entry) => entry.number === number)?.question.id;

/**
 * The next question after `active` that can still be answered, wrapping: open or postponed, never
 * sent, declined or ready (the set "Next question after Send" moves to). Not `active` itself.
 */
export const nextOpen = (
  entries: readonly ListEntry[],
  active: string | undefined,
): string | undefined => {
  const at = entries.findIndex((entry) => entry.question.id === active);
  const after = at === -1 ? entries : [...entries.slice(at + 1), ...entries.slice(0, at)];
  return after.find((entry) => entry.state === "open" || entry.state === "postponed")?.question.id;
};
