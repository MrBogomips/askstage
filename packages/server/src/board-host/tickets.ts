// Launch tickets: what the system opener receives in place of a board's token. A process's
// arguments can be read by other local accounts, so the opener gets a random ticket that is used
// once, lives `LAUNCH_TICKET_LIFETIME_MS`, and is redirected to the board's link. One ticket is live
// per ask; issuing another replaces it. A used ticket stays known until it expires, even once
// replaced, so that a second presentation, the sign that another process won the race to it, reads
// as used the first time and is reported once. The tickets live in the store they share with page
// tickets (`ticket-store.ts`).

import { LAUNCH_TICKET_LIFETIME_MS } from "@askstage/contract";
import { TicketStore } from "./ticket-store.ts";

/** What a presented ticket reads as. */
export type Redeemed =
  | { readonly kind: "opened"; readonly askId: string }
  /** `first` on its first presentation after the use, and only then. */
  | { readonly kind: "used"; readonly askId: string; readonly first: boolean }
  | { readonly kind: "expired"; readonly askId: string }
  | { readonly kind: "unknown" };

export type LaunchTicketsOptions = {
  /** The store shared with page tickets; one of its own, from `make` and `now`, by default. */
  readonly store?: TicketStore;
  /** Makes a ticket; 16 random bytes in base64url by default, drawn apart from every token. */
  readonly make?: () => string;
  /** Milliseconds, for the lifetime. */
  readonly now: () => number;
  /** How long a ticket opens its board; `LAUNCH_TICKET_LIFETIME_MS` by default. */
  readonly lifetimeMs?: number;
};

export class LaunchTickets {
  readonly #store: TicketStore;
  readonly #lifetimeMs: number;

  constructor(options: LaunchTicketsOptions) {
    this.#store =
      options.store ??
      new TicketStore({ ...(options.make ? { make: options.make } : {}), now: options.now });
    this.#lifetimeMs = options.lifetimeMs ?? LAUNCH_TICKET_LIFETIME_MS;
  }

  /** A new ticket for the ask's board, replacing any earlier one that is not spent. */
  issue(askId: string): string {
    // A spent ticket stays until it expires: presented again, it is the sign of a replay.
    this.#store.drop((entry) => entry.kind === "launch" && entry.askId === askId && !entry.spent);
    return this.#store.issue({ kind: "launch", askId }, this.#lifetimeMs);
  }

  /** Spends a live ticket and names its ask; a spent, expired or unknown one opens nothing. */
  redeem(presented: string): Redeemed {
    const found = this.#store.find("launch", presented);
    if (found === undefined) return { kind: "unknown" };
    const { askId } = found;
    if (found.spent) {
      const first = !found.seenAgain;
      found.seenAgain = true;
      return { kind: "used", askId, first };
    }
    if (this.#store.now() > found.expires) return { kind: "expired", askId };
    found.spent = true;
    return { kind: "opened", askId };
  }
}
