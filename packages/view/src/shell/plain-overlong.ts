// What the plain form keeps for an answer the session would not hold (page contract, section 6.3):
// one over the value limit, or whose text holds a character that does not show. The session holds no
// answer for it, so the shell remembers the text as typed, per question, in memory only, and shows
// it again with the notice when the form is drawn again. It goes when the question's
// wording changes, when the question is no longer open, and with the board.

export type OverLong = {
  readonly wording: number;
  readonly chosen: readonly string[];
  readonly free: string;
};

export class OverLongMemory {
  readonly #kept = new Map<string, OverLong>();

  /** Remembers the unsent text of a question, or forgets it when the form now holds an answer. */
  set(questionId: string, kept: OverLong | undefined): void {
    if (kept === undefined) this.#kept.delete(questionId);
    else this.#kept.set(questionId, kept);
  }

  /** The text kept for the question as it is worded now. */
  of(questionId: string, wording: number): OverLong | undefined {
    const kept = this.#kept.get(questionId);
    return kept?.wording === wording ? kept : undefined;
  }

  /** Keeps only what belongs to a question still open, under its present wording. */
  retain(open: readonly { readonly id: string; readonly wording: number }[]): void {
    for (const id of [...this.#kept.keys()]) {
      if (!open.some((question) => question.id === id && this.of(id, question.wording))) {
        this.#kept.delete(id);
      }
    }
  }
}
