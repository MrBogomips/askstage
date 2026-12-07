// What the closing screen says of a closed board (EXPERIENCE.md, Closing; FR-14).

import type { Board } from "./model.ts";

/** The closing screen's line on why the session ended (EXPERIENCE.md, Closing). */
/** The question before closing: how many answers a Send would take, of those that are ready. */
export const closeQuestion = (sendable: number, ready: number): string => {
  if (sendable === ready) {
    return ready === 1
      ? "Send 1 ready answer before closing?"
      : `Send ${ready} ready answers before closing?`;
  }
  return `Send ${sendable} of ${ready} ready answers before closing?`;
};

export const closingLine = (board: Board): string => {
  const by = board.state.closed?.by;
  if (by === "agent") return "Your agent has what it needs and is back at work.";
  if (by === "askstage") return "The agent that asked has finished: the session is over.";
  const open = board.state.questions.filter(
    (question) => question.status !== "answered" && question.status !== "declined",
  ).length;
  if (open === 0) return "You closed the session. Every question has its answer.";
  return `You closed the session. ${open} question${open === 1 ? " stays" : "s stay"} open: your agent knows they are not answered.`;
};

/** The three figures: answers sent, pages built, whole minutes from the start, at least one. */
export const figuresOf = (board: Board, startedAt: number, now: number) => ({
  answers: board.state.questions.filter((question) => question.status === "answered").length,
  pages: board.document.pages.length,
  minutes: Math.max(1, Math.round((now - startedAt) / 60_000)),
});
