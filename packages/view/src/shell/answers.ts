// The answers drawer's hold and marks (page contract, section 5.2; threat model, T-4): after a page
// hands over or changes an answer, "Send" is held for a moment and the card says it just changed;
// once the user has opened an answer's value, every later answer for that question is marked as
// changed since it was read. Pure: the caller passes the time.

/** How long "Send" stays held after a page hands over or changes an answer. */
export const SEND_HOLD_MS = 1_000;

/** How long a row says that it just changed: longer than the hold, so the mark outlasts the wait. */
export const FRESH_MS = 5_000;

/** A row of the drawer or of a list of answers: the question, the draft number the session gave, and where it came from. */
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

type Painted = { readonly number: number; readonly changedAt: number };

export class AnswerMarks {
  #painted = new Map<string, Painted>();
  /** For each question, the draft number whose value the user last opened. Outlives the row. */
  readonly #read = new Map<string, number>();

  /**
   * The rows the drawer shows now. A row new to the drawer, or with another draft number, changed now;
   * only a page's answer is held: an answer typed in the shell changed under the user's own hand.
   */
  paint(rows: readonly BarRow[], now: number): void {
    const before = this.#painted;
    this.#painted = new Map(
      rows.map(({ questionId, number, source }) => {
        const was = before.get(questionId);
        if (was !== undefined && was.number === number) return [questionId, was];
        return [questionId, { number, changedAt: source === "page" ? now : -Infinity }];
      }),
    );
  }

  /**
   * The board came into view (its first showing, or the activation screen is gone): a page's
   * answer painted while it was out of sight counts as changed now, so its hold runs in view.
   */
  shown(now: number): void {
    this.#painted = new Map(
      [...this.#painted].map(([id, painted]) => [
        id,
        painted.changedAt === -Infinity ? painted : { ...painted, changedAt: now },
      ]),
    );
  }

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
   * the list says "Ready · changed" of them, and the drawer's tab counts them (Issue #154).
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

  marksOf(questionId: string, now: number): RowMarks {
    const painted = this.#painted.get(questionId);
    const read = this.#read.get(questionId);
    const changedSinceRead = painted !== undefined && read !== undefined && read !== painted.number;
    const fresh = painted !== undefined && painted.changedAt + FRESH_MS > now;
    return { changedSinceRead, fresh };
  }

  /** Whether "Send" is held now. */
  held(now: number): boolean {
    return this.#holdUntil() > now;
  }

  /** When the drawer next needs drawing again (a hold or a fresh mark ending), or none. */
  nextTurn(now: number): number | undefined {
    const turns = [...this.#painted.values()]
      .flatMap(({ changedAt }) => [changedAt + SEND_HOLD_MS, changedAt + FRESH_MS])
      .filter((at) => at > now);
    return turns.length === 0 ? undefined : Math.min(...turns);
  }

  #holdUntil(): number {
    let until = -Infinity;
    for (const { changedAt } of this.#painted.values()) {
      until = Math.max(until, changedAt + SEND_HOLD_MS);
    }
    return until;
  }
}
