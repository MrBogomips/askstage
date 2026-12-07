// The two forms of the question list (FR-7): the rail by topic, which `views.ts` draws, and the
// strip of steps, which `strip-view.ts` draws. The shell picks the strip for one topic and up to six questions, the
// rail otherwise; the user's choice wins.

import { type Board, topicsOf } from "./model.ts";
import type { Preferences } from "./preferences.ts";

export type ListForm = "rail" | "strip";

/** The most questions the shell shows as a strip by its own choice. */
export const STRIP_MAX_QUESTIONS = 6;

/** The shell's own choice of form for a board. */
export const chosenForm = (board: Board): ListForm => {
  const topics = topicsOf(board);
  const questions = board.document.questions.length;
  return topics.length <= 1 && questions <= STRIP_MAX_QUESTIONS ? "strip" : "rail";
};

/** The form to show: the user's choice, or the shell's when the user left it to the shell. */
export const formOf = (board: Board, preference: Preferences["list"]): ListForm =>
  preference === "auto" ? chosenForm(board) : preference;
