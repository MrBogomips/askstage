// Next question after Send (EXPERIENCE.md, section 1, "View"; FR-25). Pure: the shell calls it when
// the user's preference is on and a Send has been applied.

import { type Board, isOpenToAnswer, questionOf, shownWith, topicsOf } from "./model.ts";

/**
 * The question to select after a Send of the answers of `sent` (question IDs), or undefined when the
 * selection stays. It stays when the Send carried no answer of a question shown with the selected
 * one (its page's), while any of those is still open to an answer, and when no other question is
 * open or postponed. Otherwise it is the next question in the list's order (the rail's
 * and the strip's: by topic) that is open or postponed, wrapping to the first.
 */
export const nextQuestionAfterSend = (
  board: Board,
  active: string,
  sent: readonly string[],
): string | undefined => {
  const entries = topicsOf(board).flatMap((group) => group.entries);
  const at = entries.findIndex((entry) => entry.question.id === active);
  if (at === -1) return undefined;
  const shown = shownWith(board, active);
  if (!shown.some((id) => sent.includes(id))) return undefined;
  if (shown.some((id) => isOpenToAnswer(board, id))) return undefined;
  const after = [...entries.slice(at + 1), ...entries.slice(0, at)];
  return after.find((entry) => entry.state === "open" || entry.state === "postponed")?.question.id;
};

/**
 * What a screen reader hears when the selection moves by itself, "Question 2 · Which?" (Issue #111),
 * in two parts: the shell's words, and the agent's title, which the shell sets in a `bdi`.
 */
export const movedWords = (
  board: Board,
  id: string,
): { readonly lead: string; readonly title: string } | undefined => {
  const at = board.document.questions.findIndex((question) => question.id === id);
  const question = questionOf(board, id);
  return question === undefined
    ? undefined
    : { lead: `Question ${at + 1} · `, title: question.title };
};
