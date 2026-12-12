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
  "no-user-act": "an answer without a fresh act of yours in the page",
  "repeated-answer":
    "a second answer to the same question too soon after your last act (wait a few seconds, then confirm again)",
};

/**
 * The reasons of the page contract's table (section 5.2): the only ones the notice's counts and
 * `data-reasons` carry. A loss that is not in it is not the page's refusal (Issue #105).
 */
const PAGE_REASONS = new Set<string>([
  "foreign-source",
  "not-a-message",
  "wrong-version",
  "unknown-type",
  "question",
  "summary",
  "not-json",
  "too-deep",
  "too-large",
  "not-covered",
  "locked",
  "closed",
  "outdated-page",
  "outdated-question",
  "no-user-act",
  "repeated-answer",
] satisfies readonly BridgeRefusal[]);

/** Whether `reason` is one of the page contract's table. */
export function isPageReason(reason: string): reason is BridgeRefusal {
  return PAGE_REASONS.has(reason);
}

const KEPT_LINE = "What AskStage holds is in the question list and in Review and send.";

/** What the user is told of an answer AskStage could not keep for a cause that is not the page's. */
export const UNKEPT_NOTICE = `AskStage could not keep an answer of this page. ${KEPT_LINE}`;

const OTHER = "an answer the session refused";

/** The plain words for one reason. */
export function refusalPhrase(reason: string): string {
  return Object.hasOwn(PHRASES, reason) ? (PHRASES[reason] as string) : OTHER;
}

/**
 * The notice of refusals from the page, and of answers AskStage could not keep (`unkept`): its
 * form is fixed, so it cannot grow with a flood.
 */
export function refusalNotice(count: number, reasons: readonly string[], unkept = 0): string {
  const sentences: string[] = [];
  if (count > 0 || unkept === 0) {
    const what = [...new Set(reasons.map(refusalPhrase))].join("; ");
    sentences.push(`This page sent ${count} message(s) AskStage did not take: ${what}.`);
  }
  if (unkept > 0) sentences.push("AskStage could not keep an answer of this page.");
  return [...sentences, KEPT_LINE].join(" ");
}

/** A reason of the session in the console line: plain characters, bounded. */
const forConsole = (reason: string): string => reason.replace(/[^a-z0-9-]/gi, "?").slice(0, 40);

/** The least time between two console lines while bursts follow one another (Issue #107). */
export const LINE_GAP_MS = 1000;

/** What one burst of refusals was, for the notice and the console. */
export interface Burst {
  /** Every refusal of the burst, `foreign-source` included. */
  readonly total: number;
  /** Those of the page shown now. */
  readonly page: number;
  /** The console line to write now; empty when the burst had none or the line must wait (`lineDueIn`). */
  readonly line: string;
}

/**
 * The refusals of the board: the page's own are kept for the frame shown (`resetPage` when it goes),
 * those that are not the shown page's (`foreign-source`, and an answer refused after the user moved
 * on) only count, and every one is in the burst's line for the console.
 */
export class RefusalTally {
  #count = 0;
  #unkept = 0;
  #foreign = 0;
  readonly #reasons = new Set<BridgeRefusal>();
  readonly #burst = new Map<string, number>();
  /** What bursts have counted since the last line was written: the next line stands for all of it. */
  readonly #pending = new Map<string, number>();
  #lastLineAt = Number.NEGATIVE_INFINITY;
  #burstPage = 0;

  /** How many messages of the page shown were refused. */
  get count(): number {
    return this.#count;
  }

  /** How many answers of the page shown AskStage could not keep for a cause that is not the page's. */
  get unkept(): number {
    return this.#unkept;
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

  /**
   * An answer of the page shown that AskStage could not keep for a cause that is not the page's (a
   * reply it does not know, a session's reason outside the contract's table): the notice says so in
   * its own words, and the console names the session's reason. The page's counts do not move.
   */
  addUnkept(reason: string): void {
    this.#unkept += 1;
    this.#burstPage += 1;
    this.#tick(forConsole(reason));
  }

  /** A refusal or a loss that is not of the page shown: only the console hears of it. */
  addElsewhere(reason: string): void {
    this.#tick(forConsole(reason));
  }

  /** The page shown goes: its count and reasons start again; the burst's line keeps what it had. */
  resetPage(): void {
    this.#count = 0;
    this.#unkept = 0;
    this.#burstPage = 0;
    this.#reasons.clear();
  }

  #tick(reason: string): void {
    this.#burst.set(reason, (this.#burst.get(reason) ?? 0) + 1);
  }

  /**
   * The burst ends at `now` (ms): the notice's counts, and the console line when one may be written.
   * A burst after a quiet second writes its line at once; while bursts follow one another, at most
   * one line a `LINE_GAP_MS` is written and it stands for every refusal since the last one.
   */
  takeBurst(now: number): Burst {
    let total = 0;
    for (const [reason, count] of this.#burst) {
      total += count;
      this.#pending.set(reason, (this.#pending.get(reason) ?? 0) + count);
    }
    const page = this.#burstPage;
    this.#burst.clear();
    this.#burstPage = 0;
    return { total, page, line: this.flushLine(now) };
  }

  /** The pending console line if the gap since the last one has passed, else none (it stays pending). */
  flushLine(now: number): string {
    if (this.#pending.size === 0 || now - this.#lastLineAt < LINE_GAP_MS) return "";
    let total = 0;
    for (const count of this.#pending.values()) total += count;
    // The line names each reason, never a message's data.
    const reasons = [...this.#pending].map(([reason, count]) => `${reason} x${count}`).join(", ");
    this.#pending.clear();
    this.#lastLineAt = now;
    return `AskStage refused ${total} message(s) in all: ${reasons}`;
  }

  /** How long until the pending line may be written; none when nothing is pending. */
  lineDueIn(now: number): number | undefined {
    if (this.#pending.size === 0) return undefined;
    return Math.max(0, LINE_GAP_MS - (now - this.#lastLineAt));
  }
}
