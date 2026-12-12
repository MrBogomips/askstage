// Next question after an answer (EXPERIENCE.md, section 1, "View"; FR-25; Issue #230). Pure: the shell
// calls `nextQuestionAfterAnswer` with the board before and after each `state` while the user's
// preference is on, and moves the selection a moment later.

import {
  type Board,
  isOpenToAnswer,
  listStateOf,
  pageOf,
  questionOf,
  shownWith,
  statusOf,
  topicsOf,
} from "./model.ts";

/** Whether a question's draft is a plain answer from one click: one option, no text. */
const isOneClick = (board: Board, id: string): boolean => {
  const plain = questionOf(board, id)?.plain;
  const draft = statusOf(board, id)?.draft;
  if (plain === undefined || plain.multiple === true || draft?.source !== "plain") return false;
  const value = draft.value as { readonly options?: unknown; readonly text?: unknown } | null;
  return Array.isArray(value?.options) && value.options.length === 1 && value.text === "";
};

/**
 * The next question in the list's order (the rail's and the strip's: by topic), after `active`, that
 * is open or postponed, wrapping to the first; never one shown with `active` (its page's other
 * questions). Undefined when there is none.
 */
export const nextOpenAfter = (board: Board, active: string): string | undefined => {
  const entries = topicsOf(board).flatMap((group) => group.entries);
  const at = entries.findIndex((entry) => entry.question.id === active);
  if (at === -1) return undefined;
  const shown = shownWith(board, active);
  const after = [...entries.slice(at + 1), ...entries.slice(0, at)];
  return after.find(
    (entry) =>
      (entry.state === "open" || entry.state === "postponed") && !shown.includes(entry.question.id),
  )?.question.id;
};

/**
 * Whether what `active` shows holds an answer that one act gave: a question shown with it is ready,
 * and, for a plain question, that answer is one option and no text; for a page, no question of it is
 * left open. Read again when the move falls due, so an answer taken back or a text typed meanwhile
 * stops it.
 */
export const answeredByOneAct = (board: Board, active: string): boolean => {
  if (board.state.closed !== undefined) return false;
  const shown = shownWith(board, active);
  if (!shown.some((id) => statusOf(board, id)?.draft !== undefined && isOpenToAnswer(board, id))) {
    return false;
  }
  return pageOf(board, active) === undefined
    ? isOneClick(board, active)
    : !shown.some((id) => listStateOf(board, id) === "open");
};

/**
 * The question to select after the answer the shell has just seen, or undefined when the selection
 * stays. `before` is the board of the last `state`, `board` the one now; `moved` holds the questions
 * whose answer already moved the board, which never move it again (only the first time a question
 * becomes ready does). It moves only when a question shown with `active` became ready between the
 * two for the first time, that is, it held no answer before (an answer changed again stays), and
 * that answer is the whole of what the user does for it (`answeredByOneAct`). A closed session moves
 * nowhere.
 */
export const nextQuestionAfterAnswer = (
  before: Board | undefined,
  board: Board,
  active: string,
  moved: ReadonlySet<string> = new Set(),
): string | undefined => {
  if (before === undefined || board.state.closed !== undefined || moved.has(active)) {
    return undefined;
  }
  const shown = shownWith(board, active);
  const became = shown.filter((id) => {
    const was = statusOf(before, id);
    return (
      was !== undefined &&
      was.draft === undefined &&
      isOpenToAnswer(before, id) &&
      statusOf(board, id)?.draft !== undefined &&
      isOpenToAnswer(board, id)
    );
  });
  if (became.length === 0 || !answeredByOneAct(board, active)) return undefined;
  return nextOpenAfter(board, active);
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
