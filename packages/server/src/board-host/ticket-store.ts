// The one store of single-use credentials (threat model, T-15, rules): launch links and page tickets
// are one mechanism and two kinds. One generator, one use, a short life, and a lookup whose time does
// not depend on how much of a presented value matches: values are kept by their SHA-256 digest. The
// kind is checked before a value is spent, so a page ticket presented at the launch route is refused
// and stays valid, and the reverse. What each kind opens and its own rules are in `tickets.ts` and
// `page-tickets.ts`.

import { createHash } from "node:crypto";
import { newToken } from "./tokens.ts";

export type TicketKind = "launch" | "page";

/** A ticket as the store keeps it. Only the store and the two kinds' classes see it. */
export type TicketEntry = {
  readonly kind: TicketKind;
  readonly askId: string;
  /** A page ticket's page and revision. */
  readonly file?: string;
  readonly rev?: number;
  readonly expires: number;
  spent: boolean;
  /** A spent launch link presented again, once reported. */
  seenAgain: boolean;
};

export type TicketStoreOptions = {
  /** Makes a value; 16 random bytes in base64url by default, drawn apart from every token. */
  readonly make?: () => string;
  /** Milliseconds, for the lifetimes. */
  readonly now: () => number;
};

const digestOf = (value: string): string => createHash("sha256").update(value).digest("hex");

export class TicketStore {
  readonly #make: () => string;
  readonly now: () => number;
  readonly #entries = new Map<string, TicketEntry>();

  constructor(options: TicketStoreOptions) {
    this.#make = options.make ?? newToken;
    this.now = options.now;
  }

  /** A new value for the entry, living `lifetimeMs` from now. */
  issue(entry: Omit<TicketEntry, "expires" | "spent" | "seenAgain">, lifetimeMs: number): string {
    this.sweep();
    const value = this.#make();
    this.#entries.set(digestOf(value), {
      ...entry,
      expires: this.now() + lifetimeMs,
      spent: false,
      seenAgain: false,
    });
    return value;
  }

  /** The entry of a presented value of this kind; one of the other kind is not found, nor touched. */
  find(kind: TicketKind, presented: string): TicketEntry | undefined {
    const entry = this.#entries.get(digestOf(presented));
    return entry?.kind === kind ? entry : undefined;
  }

  /** Every entry of a kind, for the kinds' own rules (one live launch link per ask, a cap on pages). */
  *of(kind: TicketKind): Iterable<TicketEntry> {
    for (const entry of this.#entries.values()) if (entry.kind === kind) yield entry;
  }

  /** Forgets the entries `drop` names. */
  drop(drop: (entry: TicketEntry) => boolean): void {
    for (const [digest, entry] of this.#entries) if (drop(entry)) this.#entries.delete(digest);
  }

  /** Forgets every entry past its lifetime. */
  sweep(): void {
    const now = this.now();
    this.drop((entry) => now > entry.expires);
  }
}
