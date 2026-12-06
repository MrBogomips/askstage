// The Ask aggregate: the request as accepted, its items and their revisions, the append-only event
// log, the `received` watermark, its board connections and its stored state, `closed` with its
// reason or `discarded`; every other state is derived. A discard leaves a tombstone. Only its
// methods change it, and only ask-core holds it.

import {
  ANSWER_VALUE_MAX_CHARS,
  type AppliedAction,
  type AskState,
  type BoardDocument,
  type ItemStatus as BoardItemStatus,
  type ClosedEvent,
  type ClosedReason,
  type DiscardedEvent,
  type DiscardReason,
  type FetchItem,
  type Item,
  type ItemEvent,
  type Json,
  type UpdateAction,
} from "@askstage/contract";
import { jsonSizeProblem } from "@askstage/contract/validate";
import { Connections } from "./lifecycle/connections.ts";
import { ItemModel, type ItemRecord } from "./lifecycle/items.ts";
import { type Entry, EventLog, frozenCopy } from "./lifecycle/log.ts";
import { askStateOf, type ItemStatus, itemStatus } from "./lifecycle/states.ts";
import { applyActions, type UpdateEffects, type UpdateRefusal } from "./lifecycle/updates.ts";
import { cursorOf } from "./text.ts";

export { frozenCopy } from "./lifecycle/log.ts";
export type { UpdateEffects, UpdateRefusal } from "./lifecycle/updates.ts";

/** An item's full value as ask-core holds it now, or why there is none. */
export type FullValue =
  | {
      readonly kind: "item";
      readonly askId: string;
      readonly state: AskState;
      readonly item: FetchItem;
    }
  /** The agent deleted it. */
  | { readonly kind: "deleted"; readonly askId: string; readonly itemId: string }
  /** The ask never held it. */
  | { readonly kind: "missing"; readonly askId: string; readonly itemId: string }
  /** A discarded ask, or one this epoch does not hold. */
  | { readonly kind: "discarded"; readonly askId: string };

export type AskInit = {
  readonly epoch: string;
  readonly askId: string;
  /** The first accepted request, canonicalized (RFC 8785), for the resend rule. */
  readonly request: string;
  readonly title: string;
  readonly items: readonly Item[];
  readonly link: string;
  /** Who answers this ask, settled when it is created. */
  readonly who: string;
};

/** What the board page asks of an item: an answer, or one of its acts. */
export type BoardCommand =
  | {
      readonly kind: "answer";
      readonly itemId: string;
      readonly rev: number;
      readonly value: Json;
      readonly summary?: string;
    }
  | {
      readonly kind: "decline";
      readonly itemId: string;
      readonly rev: number;
      readonly note?: string;
    }
  | { readonly kind: "postpone"; readonly itemId: string; readonly rev: number }
  | {
      readonly kind: "follow-up";
      readonly itemId: string;
      readonly rev: number;
      readonly text: string;
    };

/** Why a board command appended nothing, as the board protocol names it. */
export type BoardRefusal = "not-open" | "unknown-item" | "stale-rev" | "too-large";

export type BoardOutcome =
  | { readonly ok: true; readonly event: ItemEvent }
  | { readonly ok: false; readonly refusal: BoardRefusal; readonly detail: string };

/** What the board shows of an ask: nothing of a tombstone. */
export type AskView =
  | { readonly askId: string; readonly state: "discarded" }
  | {
      readonly askId: string;
      readonly state: Exclude<AskState, "discarded">;
      readonly document: BoardDocument;
      readonly items: readonly BoardItemStatus[];
      readonly closed?: ClosedReason;
    };

/** An ask as the `ask` result names it. */
export type AskSummary = {
  readonly askId: string;
  readonly state: AskState;
  /** The ask's first cursor, `<epoch>.0`. */
  readonly cursor: string;
  readonly board: string;
};

/** What the agent's update did to the ask. */
export type AskUpdateOutcome =
  | {
      readonly kind: "updated";
      readonly askId: string;
      readonly state: AskState;
      readonly applied: readonly AppliedAction[];
    }
  | ({ readonly kind: "refused"; readonly askId: string } & UpdateRefusal);

const refused = (refusal: BoardRefusal, detail: string): BoardOutcome => ({
  ok: false,
  refusal,
  detail,
});

export class Ask {
  readonly epoch: string;
  readonly askId: string;
  readonly link: string;
  readonly who: string;
  #request: string;
  #title: string;
  // The ask's items; gone once it is discarded.
  #items: ItemModel | undefined;
  readonly #log = new EventLog();
  #received = 0;
  #stored: "closed" | "discarded" | undefined;
  #closed: ClosedReason | undefined;
  // The highest cursor a read named as already received: the agent has acknowledged up to it.
  #acknowledged = 0;
  readonly #connections = new Connections();

  constructor(init: AskInit) {
    this.epoch = init.epoch;
    this.askId = init.askId;
    this.#request = init.request;
    this.#title = init.title;
    this.link = init.link;
    this.who = init.who;
    this.#items = ItemModel.of(init.items);
  }

  /** The first accepted request, canonicalized; empty once the ask is discarded. */
  get request(): string {
    return this.#request;
  }

  /** The ask's title; empty once the ask is discarded. */
  get title(): string {
    return this.#title;
  }

  get state(): AskState {
    return askStateOf({
      ...(this.#stored === undefined ? {} : { stored: this.#stored }),
      acted: this.#log.hasActed(),
      items: (this.#items?.entries() ?? []).map(([id, record]) => this.#status(id, record).state),
    });
  }

  get summary(): AskSummary {
    return {
      askId: this.askId,
      state: this.state,
      cursor: cursorOf(this.epoch, 0),
      board: this.link,
    };
  }

  /** How many items the ask holds; none once discarded. */
  get itemCount(): number {
    return this.#items?.size ?? 0;
  }

  /** The items whose answer or decline at the current revision the agent has not received. */
  get openItems(): number {
    return (this.#items?.entries() ?? []).filter(([id, record]) => {
      const { state, entry } = this.#status(id, record);
      return !((state === "answered" || state === "declined") && entry.seq <= this.#received);
    }).length;
  }

  /** The `seq` of the latest event, 0 before the first. */
  get latestSeq(): number {
    return this.#log.latestSeq;
  }

  /** The cursor of the latest event, `<epoch>.0` before the first. */
  get cursor(): string {
    return cursorOf(this.epoch, this.latestSeq);
  }

  get received(): number {
    return this.#received;
  }

  /** The entries after `seq`: the events with their command's group number. */
  entriesAfter(seq: number): readonly Entry[] {
    return this.#log.after(seq);
  }

  /**
   * Raises `received` to `seq`, never past the latest event and never lower than it is. Returns
   * whether it rose.
   */
  markRead(seq: number): boolean {
    const raised = Math.min(seq, this.latestSeq);
    if (raised <= this.#received) return false;
    this.#received = raised;
    return true;
  }

  /** What the board shows of the ask: nothing of a tombstone. */
  get view(): AskView {
    const state = this.state;
    const items = this.#items;
    if (state === "discarded" || items === undefined)
      return { askId: this.askId, state: "discarded" };
    const document: BoardDocument = {
      askId: this.askId,
      title: this.#title,
      items: items.entries().map(([, { rev, content }]) => ({ rev, content })),
    };
    const statuses = items.entries().map(([id, record]) => this.#boardStatus(id, record));
    const closed = this.#closed === undefined ? {} : { closed: this.#closed };
    return frozenCopy({ askId: this.askId, state, document, items: statuses, ...closed });
  }

  /** An item's full value, from the ask as it is now. */
  fullValue(itemId: string): FullValue {
    const { askId } = this;
    const items = this.#items;
    if (items === undefined) return { kind: "discarded", askId };
    const record = items.get(itemId);
    if (record === undefined) {
      return { kind: items.isDeleted(itemId) ? "deleted" : "missing", askId, itemId };
    }
    const { state, entry } = this.#status(itemId, record);
    const answer = state === "answered" || state === "declined" ? { answer: entry.event } : {};
    const item: FetchItem = {
      id: itemId,
      rev: record.rev,
      state,
      content: record.content,
      ...answer,
    };
    return { kind: "item", askId, state: this.state, item: frozenCopy(item) };
  }

  /**
   * The board's command on one item: checked against the ask as it is, then appended as one event
   * stamped `when`, or refused with nothing appended. An answered or declined item takes no other
   * answer, decline or postpone at that revision; a follow-up is taken in any item state.
   */
  board(command: BoardCommand, when: string): BoardOutcome {
    if (this.#stored !== undefined) return refused("not-open", `the ask is ${this.#stored}`);
    const record =
      typeof command.itemId === "string" ? this.#items?.get(command.itemId) : undefined;
    if (record === undefined) return refused("unknown-item", "the ask has no such item");
    if (command.rev !== record.rev) {
      return refused("stale-rev", `the item is at revision ${record.rev}; reload it before acting`);
    }
    const { state } = this.#status(command.itemId, record);
    if (command.kind !== "follow-up" && (state === "answered" || state === "declined")) {
      return refused("not-open", `the item is already ${state}`);
    }
    if (command.kind === "answer") {
      const problem = jsonSizeProblem(command.value, ANSWER_VALUE_MAX_CHARS);
      if (problem !== undefined)
        return refused("too-large", `the answer's value is refused: ${problem}`);
    }
    const event = this.#eventOf(command, when);
    const [entry] = this.#log.append([event]);
    return { ok: true, event: entry?.event as ItemEvent };
  }

  /**
   * The agent's update: every action applied in order to a copy of the items, kept only when all
   * apply. Appends no event.
   */
  update(actions: readonly UpdateAction[]): { outcome: AskUpdateOutcome; effects?: UpdateEffects } {
    const model = this.#items?.clone();
    if (model === undefined || this.#stored !== undefined) {
      throw new Error(`update: the ask is ${this.state}`);
    }
    const applied = applyActions({ model, log: this.#log, received: this.#received }, actions);
    if (!applied.ok) {
      const { ok: _, ...refusal } = applied;
      return { outcome: { kind: "refused", askId: this.askId, ...refusal } };
    }
    this.#items = model;
    if (applied.effects.closed) this.close("agent");
    const outcome = {
      kind: "updated",
      askId: this.askId,
      state: this.state,
      applied: applied.applied,
    } as const;
    return { outcome, effects: applied.effects };
  }

  /**
   * Closes an open ask, the one closing path: it refuses every later act and update, keeps its data
   * until the session process exits, and is never discarded. Returns whether it closed now.
   */
  close(reason: ClosedReason): boolean {
    if (this.#stored !== undefined) return false;
    this.#stored = "closed";
    this.#closed = reason;
    this.#connections.stop();
    return true;
  }

  /**
   * Closes the open ask because the subagent that owns it finished: the final `closed` event is
   * appended, which the owner reads if it is resumed, then the ask closes with reason
   * `agent-finished`. Returns the log's event, or undefined for an ask already closed or discarded.
   */
  finish(): ClosedEvent | undefined {
    if (this.#stored !== undefined) return undefined;
    const event: ClosedEvent = {
      cursor: this.#nextCursor(),
      type: "closed",
      reason: "agent-finished",
    };
    const [entry] = this.#log.append([event]);
    this.close("agent-finished");
    return entry?.event as ClosedEvent;
  }

  /**
   * Appends the final `discarded` event, after which the ask takes no answer, and leaves the
   * tombstone: its ID, epoch, state, `received` and the events the agent has not acknowledged.
   * Returns the event, or undefined for an ask already discarded or closed, which is never
   * discarded.
   */
  discard(reason: DiscardReason): DiscardedEvent | undefined {
    if (this.#stored !== undefined) return undefined;
    const event: DiscardedEvent = { cursor: this.#nextCursor(), type: "discarded", reason };
    const [entry] = this.#log.append([event]);
    this.#stored = "discarded";
    this.#connections.stop();
    this.#items = undefined;
    this.#title = "";
    this.#request = "";
    this.#log.forgetItems();
    this.#log.dropThrough(this.#acknowledged);
    return entry?.event as DiscardedEvent;
  }

  /**
   * A read named `seq` as received: the agent has acknowledged the events up to it, which a
   * tombstone then drops.
   */
  acknowledge(seq: number): void {
    this.#acknowledged = Math.max(this.#acknowledged, Math.min(seq, this.latestSeq));
    if (this.#stored === "discarded") this.#log.dropThrough(this.#acknowledged);
  }

  /** A board connected; a running grace timer stops. */
  connected(): void {
    if (this.#stored !== "discarded") this.#connections.connected();
  }

  /** A live board closed. Returns whether the grace timer starts now. */
  disconnected(): boolean {
    return this.#connections.disconnected(this.#stored === undefined);
  }

  /** Keeps the cancel function of the grace timer that has just started. */
  armGrace(cancel: () => void): void {
    this.#connections.arm(cancel);
  }

  /** The grace timer ran out. Returns whether the ask is to be discarded now. */
  graceEnded(): boolean {
    return this.#connections.ended() && this.#stored === undefined;
  }

  #status(itemId: string, record: ItemRecord): ItemStatus {
    return itemStatus(record.rev, this.#log.ofItem(itemId));
  }

  #boardStatus(itemId: string, record: ItemRecord): BoardItemStatus {
    const { state, entry } = this.#status(itemId, record);
    const given =
      state === "answered" || state === "declined"
        ? { answer: entry.event, delivered: entry.seq <= this.#received }
        : {};
    const replies = record.replies.length === 0 ? {} : { replies: record.replies };
    return { itemId, rev: record.rev, state, ...given, ...replies };
  }

  #eventOf(command: BoardCommand, when: string): ItemEvent {
    const head = {
      cursor: this.#nextCursor(),
      itemId: command.itemId,
      rev: command.rev,
      who: this.who,
      when,
    };
    switch (command.kind) {
      case "answer":
        return {
          ...head,
          type: "answer",
          value: command.value,
          ...(command.summary === undefined ? {} : { summary: command.summary }),
        };
      case "decline":
        return {
          ...head,
          type: "declined",
          ...(command.note === undefined ? {} : { note: command.note }),
        };
      case "postpone":
        return { ...head, type: "postponed" };
      case "follow-up":
        return { ...head, type: "follow-up", text: command.text };
    }
  }

  #nextCursor(): string {
    return cursorOf(this.epoch, this.latestSeq + 1);
  }
}
