// Item and ask states, derived: pure functions over an item's logged events and over the items'
// states. Only `closed` and `discarded` are stored, on the aggregate.

import type {
  AnswerEvent,
  AskState,
  DeclinedEvent,
  ItemState,
  PostponedEvent,
} from "@askstage/contract";
import type { Entry } from "./log.ts";

/** An item's state at its current revision, with the event that settled it, if any. */
export type ItemStatus =
  | { readonly state: "open"; readonly entry?: undefined }
  | { readonly state: "postponed"; readonly entry: Entry<PostponedEvent> }
  | { readonly state: "answered" | "declined"; readonly entry: Entry<AnswerEvent | DeclinedEvent> };

const OPEN: ItemStatus = { state: "open" };

/**
 * An item's state at revision `rev`: the latest answer, decline or postpone logged for that
 * revision decides it, and an item with none is `open`. A `change` raises the revision, so the item
 * is `open` again. Follow-ups change nothing. `entries` are the item's entries in log order.
 */
export const itemStatus = (rev: number, entries: readonly Entry[]): ItemStatus => {
  let status: ItemStatus = OPEN;
  for (const entry of entries) {
    const { event } = entry;
    if (!("rev" in event) || event.rev !== rev) continue;
    if (event.type === "answer") {
      status = { state: "answered", entry: entry as Entry<AnswerEvent> };
    } else if (event.type === "declined") {
      status = { state: "declined", entry: entry as Entry<DeclinedEvent> };
    } else if (event.type === "postponed") {
      status = { state: "postponed", entry: entry as Entry<PostponedEvent> };
    }
  }
  return status;
};

export type AskFacts = {
  /** The stored state, once the ask is closed or discarded. */
  readonly stored?: "closed" | "discarded";
  /** Whether the ask has had an answer, a decline or a postpone. */
  readonly acted: boolean;
  /** The states of the items the ask holds now; deleted ones are left out. */
  readonly items: readonly ItemState[];
};

const SETTLED: ReadonlySet<ItemState> = new Set(["answered", "declined", "postponed"]);
const GIVEN: ReadonlySet<ItemState> = new Set(["answered", "declined"]);

/**
 * An ask's state: `waiting` until its first answer, decline or postpone; then `answered` while
 * every item that is not postponed is answered or declined and at least one is, and
 * `partly-answered` otherwise. Postpones alone never make it `answered`, since the state never
 * claims more than the user has given. Nothing leads back to `waiting`. Closing and discarding are
 * stored.
 */
export const askStateOf = ({ stored, acted, items }: AskFacts): AskState => {
  if (stored !== undefined) return stored;
  if (!acted) return "waiting";
  const answered =
    items.every((state) => SETTLED.has(state)) && items.some((state) => GIVEN.has(state));
  return answered ? "answered" : "partly-answered";
};
