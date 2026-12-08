// Next question after Send (EXPERIENCE.md, section 1, "View"; FR-25). Pure: the shell calls it when
// the user's preference is on and a Send has been applied.

import { type Board, isOpenToAnswer, shownWith, topicsOf } from "./model.ts";

/**
 * The question to select after a Send, or undefined when the selection stays. It stays while any
 * question shown with the selected one (its page's) is still open to an answer, and when no other
 * question is open or postponed. Otherwise it is the next question in the list's order (the rail's
 * and the strip's: by topic) that is open or postponed, wrapping to the first.
 */
export const nextQuestionAfterSend = (board: Board, active: string): string | undefined => {
  const entries = topicsOf(board).flatMap((group) => group.entries);
  const at = entries.findIndex((entry) => entry.question.id === active);
  if (at === -1) return undefined;
  if (shownWith(board, active).some((id) => isOpenToAnswer(board, id))) return undefined;
  const after = [...entries.slice(at + 1), ...entries.slice(0, at)];
  return after.find((entry) => entry.state === "open" || entry.state === "postponed")?.question.id;
};
