// The count of an ask's requests for linked files (threat model T-16, F9; board protocol 1.4):
// each `read` and `picture` makes the session process read every document on the way and scan each
// for the target, so a client that asks faster than a reader would keeps the event loop busy. The
// count is a bucket that fills with time on the session's clock. A request takes one token before
// anything is read, and is refused as `link-busy` when there is none; once it has read, it takes
// more in proportion to the bytes it read, so that a request that cost much delays the next more.
// The board host keeps one for each ask, shared by its connections and handed on at a takeover.

/** The most requests an ask may make at once: a document's 32 pictures and its reads fit. */
export const LINK_BUDGET_CAPACITY = 64;

/** How many tokens come back each second: a document's 32 pictures a second, one after another. */
export const LINK_BUDGET_REFILL_PER_SECOND = 32;

/** The bytes of documents and pictures read that cost one token more. */
export const LINK_BUDGET_BYTES_PER_TOKEN = 256 * 1024;

export class LinkBudget {
  readonly #now: () => number;
  #tokens = LINK_BUDGET_CAPACITY;
  #at: number;
  // The bytes read that do not yet make a whole token: only whole tokens are taken, so a request
  // that read a few bytes costs nothing more and the capacity is exactly the requests it allows.
  #owed = 0;

  constructor(now: () => number) {
    this.#now = now;
    this.#at = now();
  }

  // Brings the tokens up to the clock; a clock that went back changes nothing.
  #fill(): void {
    const now = this.#now();
    if (now > this.#at) {
      const gained = ((now - this.#at) / 1000) * LINK_BUDGET_REFILL_PER_SECOND;
      this.#tokens = Math.min(LINK_BUDGET_CAPACITY, this.#tokens + gained);
    }
    this.#at = Math.max(this.#at, now);
  }

  /** Takes one token for a request: false, with nothing taken, when the connection has none. */
  take(): boolean {
    this.#fill();
    if (this.#tokens < 1) return false;
    this.#tokens -= 1;
    return true;
  }

  /** Takes what a request that read `bytes` cost besides its own token; the count may go below none. */
  spend(bytes: number): void {
    if (bytes <= 0) return;
    this.#owed += bytes;
    const whole = Math.floor(this.#owed / LINK_BUDGET_BYTES_PER_TOKEN);
    this.#owed -= whole * LINK_BUDGET_BYTES_PER_TOKEN;
    this.#tokens -= whole;
  }
}
