// Launch tickets: what the system opener receives in place of a board's token. A process's
// arguments can be read by other local accounts, so the opener gets a random ticket that is used
// once, lives `LAUNCH_TICKET_LIFETIME_MS`, and is redirected to the board's link. One ticket is live
// per ask; issuing another replaces it. A used ticket stays known until it expires, even once
// replaced, so that a second presentation, the sign that another process won the race to it, reads
// as used the first time and is reported once. The store holds an entry per ask, and the used
// tickets of the last lifetime.

import { LAUNCH_TICKET_LIFETIME_MS } from "@askstage/contract";
import { newToken, sameToken } from "./tokens.ts";

/** What a presented ticket reads as. */
export type Redeemed =
  | { readonly kind: "opened"; readonly askId: string }
  /** `first` on its first presentation after the use, and only then. */
  | { readonly kind: "used"; readonly askId: string; readonly first: boolean }
  | { readonly kind: "expired"; readonly askId: string }
  | { readonly kind: "unknown" };

export type LaunchTicketsOptions = {
  /** Makes a ticket; 16 random bytes in base64url by default, drawn apart from every token. */
  readonly make?: () => string;
  /** Milliseconds, for the lifetime. */
  readonly now: () => number;
  /** How long a ticket opens its board; `LAUNCH_TICKET_LIFETIME_MS` by default. */
  readonly lifetimeMs?: number;
};

type Entry = {
  readonly askId: string;
  readonly ticket: string;
  readonly expires: number;
  spent: boolean;
  seenAgain: boolean;
};

export class LaunchTickets {
  readonly #make: () => string;
  readonly #now: () => number;
  readonly #lifetimeMs: number;
  readonly #entries = new Map<string, Entry>();
  /** Used tickets a newer one replaced, kept until they expire. */
  #replaced: Entry[] = [];

  constructor(options: LaunchTicketsOptions) {
    this.#make = options.make ?? newToken;
    this.#now = options.now;
    this.#lifetimeMs = options.lifetimeMs ?? LAUNCH_TICKET_LIFETIME_MS;
  }

  /** A new ticket for the ask's board, replacing any earlier one. */
  issue(askId: string): string {
    const now = this.#now();
    const earlier = this.#entries.get(askId);
    this.#replaced = this.#replaced.filter(({ expires }) => expires >= now);
    if (earlier?.spent && earlier.expires >= now) this.#replaced.push(earlier);
    const ticket = this.#make();
    this.#entries.set(askId, {
      askId,
      ticket,
      expires: now + this.#lifetimeMs,
      spent: false,
      seenAgain: false,
    });
    return ticket;
  }

  /** Spends a live ticket and names its ask; a spent, expired or unknown one opens nothing. */
  redeem(presented: string): Redeemed {
    let found: Entry | undefined;
    for (const entry of [...this.#entries.values(), ...this.#replaced]) {
      // Every ticket is compared, so the time does not say which one matched.
      if (sameToken(presented, entry.ticket)) found = entry;
    }
    if (found === undefined) return { kind: "unknown" };
    const { askId } = found;
    if (found.spent) {
      const first = !found.seenAgain;
      found.seenAgain = true;
      return { kind: "used", askId, first };
    }
    if (this.#now() > found.expires) return { kind: "expired", askId };
    found.spent = true;
    return { kind: "opened", askId };
  }
}
