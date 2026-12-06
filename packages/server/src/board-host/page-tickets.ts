// Page tickets (page contract, section 4.2): what lets a frame that holds no token load one revision
// of one page, once. The shell asks for one with its token; the frame presents it at `/p/<ticket>`.
// A ticket that was used, was not used within its lifetime, names a revision an `update` has
// replaced, or was never issued opens nothing, and the caller gives each the same refusal. The
// tickets live in the store they share with launch links (`ticket-store.ts`).

import { PAGE_TICKET_LIFETIME_MS } from "@askstage/contract";
import { TicketStore } from "./ticket-store.ts";

/** Live tickets one ask may hold at once: two for each of its 50 pages. */
export const PAGE_TICKETS_PER_ASK = 100;

/** What a live ticket opens: one revision of one page of one ask. */
export type PageTicket = { readonly askId: string; readonly file: string; readonly rev: number };

export type PageTicketsOptions = {
  /** The store shared with launch links; one of its own, from `make` and `now`, by default. */
  readonly store?: TicketStore;
  /** Makes a ticket; 16 random bytes in base64url by default. */
  readonly make?: () => string;
  /** Milliseconds, for the lifetime. */
  readonly now: () => number;
  /** How long an unused ticket lives; `PAGE_TICKET_LIFETIME_MS` by default. */
  readonly lifetimeMs?: number;
  /** Live tickets an ask may hold; `PAGE_TICKETS_PER_ASK` by default. */
  readonly perAsk?: number;
};

export class PageTickets {
  readonly #store: TicketStore;
  readonly #lifetimeMs: number;
  readonly #perAsk: number;

  constructor(options: PageTicketsOptions) {
    this.#store =
      options.store ??
      new TicketStore({ ...(options.make ? { make: options.make } : {}), now: options.now });
    this.#lifetimeMs = options.lifetimeMs ?? PAGE_TICKET_LIFETIME_MS;
    this.#perAsk = options.perAsk ?? PAGE_TICKETS_PER_ASK;
  }

  /** A new ticket for the page's revision, or none when the ask already holds its share of live ones. */
  mint(page: PageTicket): string | undefined {
    this.#store.sweep();
    let held = 0;
    for (const entry of this.#store.of("page")) if (entry.askId === page.askId) held += 1;
    if (held >= this.#perAsk) return undefined;
    return this.#store.issue({ kind: "page", ...page }, this.#lifetimeMs);
  }

  /**
   * Spends a ticket: what it opens if it is live, else none. The caller still checks that the
   * revision is the page's current one.
   */
  redeem(presented: string): PageTicket | undefined {
    const entry = this.#store.find("page", presented);
    if (entry === undefined) return undefined;
    this.#store.drop((each) => each === entry);
    const { askId, file, rev } = entry;
    if (this.#store.now() > entry.expires || file === undefined || rev === undefined) {
      return undefined;
    }
    return { askId, file, rev };
  }

  /** Forgets every ticket of an ask, as when it ends. */
  forget(askId: string): void {
    this.#store.drop((entry) => entry.kind === "page" && entry.askId === askId);
  }

  /** How many tickets are live, for tests. */
  get size(): number {
    this.#store.sweep();
    return [...this.#store.of("page")].length;
  }
}
