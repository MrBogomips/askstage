// The hold and the marks of the answers (page contract, section 5.2; threat model, T-4): after a
// page hands over or changes an answer, it is left out of a Send for a moment; once the user has
// opened an answer's value, every later answer for that question is marked as changed since it was
// read. Pure: the caller passes the time.

/** How long a page's change keeps an answer out of a Send. */
export const SEND_HOLD_MS = 1_000;

/** A row of the review: the question, the draft number the session gave, and where it came from. */
export type BarRow = {
  readonly questionId: string;
  readonly number: number;
  readonly source: "page" | "plain";
};

/** The shell's marks on one row, beside its mark of origin. */
export type RowMarks = {
  /** The user read an earlier answer's value: read this one again. */
  readonly changedSinceRead: boolean;
  /** A page handed it over a moment ago. */
  readonly fresh: boolean;
};

export class AnswerMarks {
  /** For each question, the draft number whose value the user last opened. Outlives the row. */
  readonly #read = new Map<string, number>();

  /** The user opened or closed the value of this draft: from now on, another draft is marked. */
  read(questionId: string, number: number): void {
    this.#read.set(questionId, number);
  }

  /** Whether the user read the value of another answer to this question than draft `number`. */
  readAnother(questionId: string, number: number): boolean {
    const read = this.#read.get(questionId);
    return read !== undefined && read !== number;
  }

  /**
   * The questions among these drafts whose value the user read, and whose draft is another one now:
   * the list says "Ready · changed" of them (Issue #154).
   */
  changedAmong(
    drafts: readonly { readonly questionId: string; readonly number: number }[],
  ): ReadonlySet<string> {
    return new Set(
      drafts
        .filter((draft) => this.readAnother(draft.questionId, draft.number))
        .map((d) => d.questionId),
    );
  }

  /** Forgets what the user read of questions that are no longer open to an answer. */
  forget(questionIds: Iterable<string>): void {
    for (const id of questionIds) this.#read.delete(id);
  }
}
