// The refusals of messages (page contract, section 5.2; threat model, T-5). A refusal of a message
// from the page's frame is told to the user, in words about what the page sent; a message that did not
// come from that frame (`foreign-source`: a browser extension, another window) is counted and written
// to the console, and never told to the user (Issue #93). A page may flood the shell: each refusal
// costs the same, however many came before it.

import type { BridgeRefusal } from "@askstage/contract";

const BREAKS_THE_RULES = "a message that breaks the page rules";
const EARLIER_VERSION = "an answer from an earlier version of the page or question";

/** What the user is told for each reason; a reason the session process returns is the last one. */
const PHRASES: Readonly<Record<string, string>> = {
  "not-a-message": BREAKS_THE_RULES,
  "wrong-version": BREAKS_THE_RULES,
  "unknown-type": BREAKS_THE_RULES,
  question: BREAKS_THE_RULES,
  summary: BREAKS_THE_RULES,
  "not-json": BREAKS_THE_RULES,
  "too-deep": BREAKS_THE_RULES,
  "too-large": "an answer too large to keep",
  "not-covered": "an answer to a question that is not this page's",
  locked: "an answer to a question already sent or declined",
  closed: "an answer after the session closed",
  "outdated-page": EARLIER_VERSION,
  "outdated-question": EARLIER_VERSION,
  // Not refusals of the page or the session: the shell's own connection (Issue #93's review).
  offline: "an answer lost when the connection dropped",
  unexpected: "an answer AskStage could not confirm it kept",
};

const OTHER = "an answer the session refused";

/** The plain words for one reason. */
export function refusalPhrase(reason: string): string {
  return Object.hasOwn(PHRASES, reason) ? (PHRASES[reason] as string) : OTHER;
}

/** The notice of refusals from the page: its form is fixed, so it cannot grow with a flood. */
export function refusalNotice(count: number, reasons: readonly string[]): string {
  const what = [...new Set(reasons.map(refusalPhrase))].join("; ");
  return `This page sent ${count} message(s) AskStage did not take: ${what}. The answers below are what AskStage holds.`;
}

/** What one burst of refusals was, for the console. */
export interface Burst {
  /** Every refusal of the burst, `foreign-source` included. */
  readonly total: number;
  /** Those of the page shown now. */
  readonly page: number;
  /** The console line, empty when the burst had none. */
  readonly line: string;
}

/**
 * The refusals of the board: the page's own are kept for the frame shown (`resetPage` when it goes),
 * those that are not the shown page's (`foreign-source`, and an answer refused after the user moved
 * on) only count, and every one is in the burst's line for the console.
 */
export class RefusalTally {
  #count = 0;
  #foreign = 0;
  readonly #reasons = new Set<BridgeRefusal>();
  readonly #burst = new Map<BridgeRefusal, number>();
  #burstPage = 0;

  /** How many messages of the page shown were refused. */
  get count(): number {
    return this.#count;
  }

  /** How many messages that did not come from the page's frame were refused, in all. */
  get foreign(): number {
    return this.#foreign;
  }

  /** The reasons for the shown page's refusals, each once, in the order first seen. */
  get reasons(): readonly BridgeRefusal[] {
    return [...this.#reasons];
  }

  /** A refusal of a message of the page shown, or `foreign-source`. */
  add(reason: BridgeRefusal): void {
    if (reason === "foreign-source") {
      this.#foreign += 1;
    } else {
      this.#count += 1;
      this.#burstPage += 1;
      this.#reasons.add(reason);
    }
    this.#tick(reason);
  }

  /** A refusal that is not of the page shown: only the console hears of it. */
  addElsewhere(reason: BridgeRefusal): void {
    this.#tick(reason);
  }

  /** The page shown goes: its count and reasons start again; the burst's line keeps what it had. */
  resetPage(): void {
    this.#count = 0;
    this.#burstPage = 0;
    this.#reasons.clear();
  }

  #tick(reason: BridgeRefusal): void {
    this.#burst.set(reason, (this.#burst.get(reason) ?? 0) + 1);
  }

  /** The refusals since the last burst, and a fresh start: the line names each reason, never a message's data. */
  takeBurst(): Burst {
    let total = 0;
    for (const count of this.#burst.values()) total += count;
    const reasons = [...this.#burst].map(([reason, count]) => `${reason} x${count}`).join(", ");
    const burst: Burst = {
      total,
      page: this.#burstPage,
      line: total === 0 ? "" : `AskStage refused ${total} message(s) in all: ${reasons}`,
    };
    this.#burst.clear();
    this.#burstPage = 0;
    return burst;
  }
}
