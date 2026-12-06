// The ask's state, derived from its questions' states. Only `closed` and `discarded` are stored, on
// the aggregate; each question stores its own state, since an answer the agent records is no event
// and a deleted ID may come back as a new wording.

import type { AskState, QuestionState } from "@askstage/contract";

export type AskFacts = {
  /** The stored state, once the ask is closed or discarded. */
  readonly stored?: "closed" | "discarded";
  /** Whether the user has answered, declined or postponed anything in this ask. */
  readonly acted: boolean;
  /** The states of the questions the ask holds now. */
  readonly questions: readonly QuestionState[];
};

const GIVEN: ReadonlySet<QuestionState> = new Set(["answered", "declined"]);

/**
 * An ask's state: `waiting` until the user's first answer, decline or postpone, or an answer the
 * agent records; then `answered` once no question is open and at least one is answered or declined,
 * and `partly-answered` otherwise. Postpones alone never make it `answered`, since the state never
 * claims more than the user has given. Nothing leads back to `waiting`.
 */
export const askStateOf = ({ stored, acted, questions }: AskFacts): AskState => {
  if (stored !== undefined) return stored;
  if (!acted && questions.every((state) => state === "open")) return "waiting";
  const answered =
    questions.every((state) => state !== "open") && questions.some((state) => GIVEN.has(state));
  return answered ? "answered" : "partly-answered";
};
