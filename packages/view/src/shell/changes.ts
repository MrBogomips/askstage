// When each unsent answer of the board last changed, whichever page shows it. The
// review that "Review and send (n)" opens covers answers that are not on screen: one a page changed a
// moment ago is left out of it and named (threat model, T-4, Rules).

import { type BarRow, SEND_HOLD_MS } from "./answers.ts";

/** Why an answer is held: a page changed it, or the board has only just come into view again. */
export type HeldWhy = "changed" | "shown";

type Seen = { readonly number: number; readonly changedAt: number; readonly why: HeldWhy };

export class BoardChanges {
  #seen = new Map<string, Seen>();

  /** Every unsent answer of the board, as the session holds them now. */
  paint(rows: readonly BarRow[], now: number): void {
    const before = this.#seen;
    this.#seen = new Map(
      rows.map(({ questionId, number, source }) => {
        const was = before.get(questionId);
        if (was !== undefined && was.number === number) return [questionId, was];
        // An answer typed in the shell changed under the user's own hand: it is not held.
        return [
          questionId,
          { number, changedAt: source === "page" ? now : -Infinity, why: "changed" },
        ];
      }),
    );
  }

  /** The board came into view: what a page changed out of sight counts as changed now. */
  shown(now: number): void {
    this.#seen = new Map(
      [...this.#seen].map(([id, seen]) => [
        id,
        seen.changedAt === -Infinity ? seen : { ...seen, changedAt: now, why: "shown" },
      ]),
    );
  }

  /** Whether this answer changed too short a time ago to be sent unseen. */
  held(questionId: string, now: number): boolean {
    const seen = this.#seen.get(questionId);
    return seen !== undefined && seen.changedAt + SEND_HOLD_MS > now;
  }

  /**
   * What the hold of this answer is for: a page changed it, or the board was out of view and came
   * back, when the page may have changed it unseen. The shell's words for a held answer say which.
   */
  why(questionId: string): HeldWhy {
    return this.#seen.get(questionId)?.why ?? "changed";
  }
}
