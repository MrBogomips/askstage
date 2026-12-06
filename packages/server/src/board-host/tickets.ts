// Launch tickets: what the system opener receives in place of a board's token. A process's
// arguments can be read by other local accounts, so the opener gets a random ticket that is used
// once, lives `LAUNCH_TICKET_LIFETIME_MS`, and is redirected to the board's link. One ticket is live
// per ask; issuing another replaces it, so the store holds at most one entry per ask.

import { LAUNCH_TICKET_LIFETIME_MS } from "@askstage/contract";
import { newToken, sameToken } from "./tokens.ts";

/** What a presented ticket reads as. */
export type Redeemed =
  | { readonly kind: "opened"; readonly askId: string }
  | { readonly kind: "used"; readonly askId: string }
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

type Entry = { readonly ticket: string; readonly expires: number; spent: boolean };

export class LaunchTickets {
  readonly #make: () => string;
  readonly #now: () => number;
  readonly #lifetimeMs: number;
  readonly #entries = new Map<string, Entry>();

  constructor(options: LaunchTicketsOptions) {
    this.#make = options.make ?? newToken;
    this.#now = options.now;
    this.#lifetimeMs = options.lifetimeMs ?? LAUNCH_TICKET_LIFETIME_MS;
  }

  /** A new ticket for the ask's board, replacing any earlier one. */
  issue(askId: string): string {
    const ticket = this.#make();
    this.#entries.set(askId, {
      ticket,
      expires: this.#now() + this.#lifetimeMs,
      spent: false,
    });
    return ticket;
  }

  /** Spends a live ticket and names its ask; a spent, expired or unknown one opens nothing. */
  redeem(presented: string): Redeemed {
    let found: [string, Entry] | undefined;
    for (const [askId, entry] of this.#entries) {
      // Every ticket is compared, so the time does not say which one matched.
      if (sameToken(presented, entry.ticket)) found = [askId, entry];
    }
    if (found === undefined) return { kind: "unknown" };
    const [askId, entry] = found;
    if (entry.spent) return { kind: "used", askId };
    if (this.#now() > entry.expires) return { kind: "expired", askId };
    entry.spent = true;
    return { kind: "opened", askId };
  }
}
