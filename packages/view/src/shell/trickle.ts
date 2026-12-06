// The trickle (page contract, section 5.2; claim D9): a page's answers reach the session process one
// at a time, at most one every `DRAFT_GAP_MS` whatever the number of the page's questions. While the
// gap runs, each question keeps only its last answer, and the question that waited longest leaves
// first. A page that floods the shell reaches the session process as a trickle.

/** The least time between two answers of a page passed on to the session process. */
export const DRAFT_GAP_MS = 150;

export type Timers = {
  readonly set: (run: () => void, ms: number) => unknown;
  readonly clear: (handle: unknown) => void;
};

export class Trickle<T> {
  readonly #pass: (item: T) => void;
  readonly #timers: Timers;
  readonly #gapMs: number;
  readonly #waiting = new Map<string, T>();
  #timer: unknown;

  constructor(pass: (item: T) => void, timers: Timers, gapMs = DRAFT_GAP_MS) {
    this.#pass = pass;
    this.#timers = timers;
    this.#gapMs = gapMs;
  }

  /** The first item goes at once; while the gap runs, the item replaces the key's waiting one. */
  push(key: string, item: T): void {
    // A key keeps its place in the queue: a question that keeps changing does not starve the others.
    this.#waiting.set(key, item);
    if (this.#timer === undefined) this.#next();
  }

  /** Drops what waits, as when its frame goes. The gap already running still runs. */
  clear(): void {
    this.#waiting.clear();
  }

  /** How many items wait. */
  get waiting(): number {
    return this.#waiting.size;
  }

  #next(): void {
    const first = this.#waiting.entries().next();
    if (first.done === true) {
      this.#timer = undefined;
      return;
    }
    const [key, item] = first.value;
    this.#waiting.delete(key);
    this.#timer = this.#timers.set(() => this.#next(), this.#gapMs);
    this.#pass(item);
  }
}
