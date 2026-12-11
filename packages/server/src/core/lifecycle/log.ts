// An ask's append-only event log: each entry with its `seq` and the number of the command that
// appended it, which `collect`'s pager keeps together and which never reaches the wire. A tombstone
// drops the entries the agent has acknowledged; `seq` numbering never restarts.

import type { OutputEvent } from "@askstage/contract";

export type Entry<E extends OutputEvent = OutputEvent> = {
  readonly seq: number;
  /** The command that appended it: every event of one command shares the number. */
  readonly group: number;
  readonly event: E;
};

const deepFreeze = <T>(value: T): T => {
  if (typeof value === "object" && value !== null && !Object.isFrozen(value)) {
    Object.freeze(value);
    for (const child of Object.values(value)) deepFreeze(child);
  }
  return value;
};

/** A deep copy that shares nothing with the caller, frozen. */
export const frozenCopy = <T>(value: T): T => deepFreeze(JSON.parse(JSON.stringify(value)) as T);

const ACTED: ReadonlySet<OutputEvent["type"]> = new Set(["answer", "declined", "postponed"]);

export class EventLog {
  #entries: Entry[] = [];
  // The `seq` before the first entry held; entries are never renumbered.
  #dropped = 0;
  #groups = 0;
  // The cursors of the user's chat messages, which a reply may answer; empty once a tombstone.
  #chats = new Set<string>();
  // The threads of the user's messages about a file (Issue #197), which a reply may answer.
  #threads = new Set<string>();

  /** The `seq` of the latest event, 0 before the first. */
  get latestSeq(): number {
    return this.#dropped + this.#entries.length;
  }

  /**
   * Appends events, already carrying their cursors, as one command: consecutive `seq`s and one
   * group number. Returns the entries, frozen.
   */
  append(events: readonly OutputEvent[]): readonly Entry[] {
    this.#groups += 1;
    const group = this.#groups;
    const entries = events.map((event, index) =>
      deepFreeze({ seq: this.latestSeq + index + 1, group, event: frozenCopy(event) }),
    );
    for (const entry of entries) {
      this.#entries.push(entry);
      if (entry.event.type === "chat") {
        this.#chats.add(entry.event.cursor);
        const thread = entry.event.about?.thread;
        if (thread !== undefined) this.#threads.add(thread);
      }
    }
    return entries;
  }

  /** The entries after `seq`, in order; dropped ones are gone. */
  after(seq: number): readonly Entry[] {
    return this.#entries.slice(Math.max(seq - this.#dropped, 0));
  }

  /** The entry at `seq`, unless it is dropped or not appended yet. */
  at(seq: number): Entry | undefined {
    return seq > this.#dropped ? this.#entries[seq - this.#dropped - 1] : undefined;
  }

  /** Whether a cursor is that of a user's chat message in this log. */
  isChat(cursor: string): boolean {
    return this.#chats.has(cursor);
  }

  /** Whether an ID is the thread of a user's chat message in this log. */
  isThread(thread: string): boolean {
    return this.#threads.has(thread);
  }

  /** Whether any entry is an answer, a decline or a postpone: the ask is no longer waiting. */
  hasActed(): boolean {
    return this.#entries.some(({ event }) => ACTED.has(event.type));
  }

  /** Drops every entry at or below `seq`, for a tombstone. */
  dropThrough(seq: number): void {
    const count = Math.min(seq, this.latestSeq) - this.#dropped;
    if (count <= 0) return;
    this.#entries = this.#entries.slice(count);
    this.#dropped += count;
  }

  /** Forgets the chat index, which only a live ask reads. */
  forgetChats(): void {
    this.#chats = new Set();
    this.#threads = new Set();
  }
}
