// An ask's items: opaque content with a revision each, in board order, and the agent's replies to
// the user's follow-ups. Deleted IDs are remembered and never reused.

import { ITEMS_MAX, type Item, REPLIES_MAX, type ThreadReply } from "@askstage/contract";
import { frozenCopy } from "./log.ts";

export type ItemRecord = {
  readonly content: Item;
  /** 1 when the item is added; a `change` raises it. */
  readonly rev: number;
  /** The agent's replies, in the order given, each naming the follow-up it answers. */
  readonly replies: readonly ThreadReply[];
};

/** Why an item change did not apply: a sentence the agent acts on. */
export type ItemRefusal = { readonly detail: string };

export class ItemModel {
  #order: string[];
  #items: Map<string, ItemRecord>;
  #deleted: Set<string>;

  private constructor(order: string[], items: Map<string, ItemRecord>, deleted: Set<string>) {
    this.#order = order;
    this.#items = items;
    this.#deleted = deleted;
  }

  /** The model of a new ask, every item at revision 1. */
  static of(items: readonly Item[]): ItemModel {
    const records = new Map(
      items.map((item): [string, ItemRecord] => [
        item.id,
        { content: frozenCopy(item), rev: 1, replies: [] },
      ]),
    );
    return new ItemModel(
      items.map(({ id }) => id),
      records,
      new Set(),
    );
  }

  /** A copy that shares no mutable state: an update applies to it and is kept only when whole. */
  clone(): ItemModel {
    return new ItemModel([...this.#order], new Map(this.#items), new Set(this.#deleted));
  }

  get(id: string): ItemRecord | undefined {
    return this.#items.get(id);
  }

  /** Whether the agent deleted the item. */
  isDeleted(id: string): boolean {
    return this.#deleted.has(id);
  }

  /** The items in board order, with their IDs. */
  entries(): readonly (readonly [string, ItemRecord])[] {
    return this.#order.map((id) => [id, this.#items.get(id) as ItemRecord] as const);
  }

  get size(): number {
    return this.#order.length;
  }

  /** Adds an item at revision 1, after `after` or at the end. */
  add(item: Item, after?: string): ItemRefusal | undefined {
    if (this.#items.has(item.id)) return { detail: `the ask already holds an item "${item.id}"` };
    if (this.#deleted.has(item.id)) {
      return { detail: `the ID "${item.id}" belonged to a deleted item; choose a new one` };
    }
    if (this.#order.length >= ITEMS_MAX)
      return { detail: `an ask holds at most ${ITEMS_MAX} items` };
    const at = after === undefined ? this.#order.length : this.#order.indexOf(after) + 1;
    if (at === 0) return { detail: `the ask has no item "${after}" to add after` };
    this.#order.splice(at, 0, item.id);
    this.#items.set(item.id, { content: frozenCopy(item), rev: 1, replies: [] });
    return undefined;
  }

  /** Replaces an item's content and raises its revision; its replies stay. */
  change(item: Item): ItemRefusal | undefined {
    const record = this.#items.get(item.id);
    if (record === undefined) return this.#missing(item.id);
    this.#items.set(item.id, { ...record, content: frozenCopy(item), rev: record.rev + 1 });
    return undefined;
  }

  /** Deletes an item; the last one stays, since an ask always holds an item. */
  delete(id: string): ItemRefusal | undefined {
    if (!this.#items.has(id)) return this.#missing(id);
    if (this.#order.length === 1) {
      return {
        detail: "an ask always holds an item: close the ask instead of deleting its last item",
      };
    }
    this.#order = this.#order.filter((each) => each !== id);
    this.#items.delete(id);
    this.#deleted.add(id);
    return undefined;
  }

  /**
   * Records the agent's reply to a follow-up on an item. An item keeps its latest `REPLIES_MAX`
   * replies: an older one leaves the board, so a board's state stays bounded and a follow-up can
   * always be answered.
   */
  reply(id: string, reply: ThreadReply): ItemRefusal | undefined {
    const record = this.#items.get(id);
    if (record === undefined) return this.#missing(id);
    const replies = [...record.replies, frozenCopy(reply)].slice(-REPLIES_MAX);
    this.#items.set(id, { ...record, replies });
    return undefined;
  }

  #missing(id: string): ItemRefusal {
    return this.#deleted.has(id)
      ? { detail: `the item "${id}" was deleted` }
      : { detail: `the ask has no item "${id}"` };
  }
}
