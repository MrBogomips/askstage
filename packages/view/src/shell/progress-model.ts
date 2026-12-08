// What the header's progress says, derived from the model's states and never from text
// (EXPERIENCE.md, section 1, "Progress"): the count of sent answers, one segment for each question
// in the list's order (the rail's and the strip's: by topic, then the ask's order, each named by the
// number the list shows), and a figure for every other state that has a question. Pure: the drawing is
// in `progress.ts`.

import { type Board, type ListState, topicsOf } from "./model.ts";

/** A state as the progress names it: the list's, with "not answered" as the look calls it. */
export type ProgressState = "sent" | "ready" | "open" | "postponed" | "declined" | "unanswered";

/** Past this many questions a segment is too thin for a shape: the meter is one bar. */
export const DENSE_OVER = 16;

const STATE_OF: Readonly<Record<ListState, ProgressState>> = {
  sent: "sent",
  ready: "ready",
  open: "open",
  postponed: "postponed",
  declined: "declined",
  "not-answered": "unanswered",
};

/** A state in words, for the name of a segment. */
export const STATE_WORDS: Readonly<Record<ProgressState, string>> = {
  sent: "Sent",
  ready: "Ready to send",
  open: "Open",
  postponed: "Postponed",
  declined: "Declined",
  unanswered: "Not answered",
};

/** A state as the word beside its figure. */
const FIGURE_WORDS: Readonly<Record<Exclude<ProgressState, "sent">, string>> = {
  ready: "ready",
  open: "open",
  postponed: "postponed",
  declined: "declined",
  unanswered: "not answered",
};

/** The figures' order. */
const FIGURE_ORDER = ["ready", "open", "postponed", "declined", "unanswered"] as const;

export type Segment = {
  readonly state: ProgressState;
  readonly title: string;
  /** The question the segment stands for: a click on it selects that question (Issue #91). */
  readonly questionId: string;
};
export type Figure = {
  readonly state: (typeof FIGURE_ORDER)[number];
  readonly n: number;
  readonly word: string;
};

export type Progress = {
  readonly total: number;
  readonly sent: number;
  /** Every question is sent or declined. */
  readonly settled: boolean;
  readonly segments: readonly Segment[];
  readonly dense: boolean;
  /** Every state but sent that has a question, in a fixed order. */
  readonly rest: readonly Figure[];
  /** The whole of it as one sentence, for the part's name. */
  readonly sentence: string;
};

export const progressOf = (board: Board): Progress => {
  // The order and the numbers of the list, which groups the ask's questions by topic.
  const entries = topicsOf(board).flatMap((group) => group.entries);
  const states = entries.map((entry) => STATE_OF[entry.state]);
  const count = (state: ProgressState): number => states.filter((it) => it === state).length;
  const total = states.length;
  const sent = count("sent");
  const rest = FIGURE_ORDER.flatMap((state) => {
    const n = count(state);
    return n === 0 ? [] : [{ state, n, word: FIGURE_WORDS[state] }];
  });
  return {
    total,
    sent,
    settled: total > 0 && sent + count("declined") === total,
    segments: entries.map((entry) => {
      const state = STATE_OF[entry.state];
      return {
        state,
        title: `Question ${entry.number} · ${STATE_WORDS[state]}`,
        questionId: entry.question.id,
      };
    }),
    dense: total > DENSE_OVER,
    rest,
    sentence: [
      `${sent} of ${total} sent`,
      ...rest.map((figure) => `${figure.n} ${figure.word}`),
    ].join(", "),
  };
};
