// The notices ask-core keeps for the agents (Issue #14; threat model, T-15). A notice about an
// owned ask goes only to a call bound to the ask's owner, so another agent of the session never
// carries it and the owner always does; once the owner has finished, it goes to the next call,
// whoever makes it. A notice about an unchecked ask goes to the next call.

import type { Binding } from "./push/ports.ts";

/** How many calls' bindings are remembered until their result takes its notices. */
const BOUND_CALLS_HELD = 256;

type Held = { readonly text: string; readonly ownerKey?: string };

export class AgentNotices {
  #held: readonly Held[] = [];
  // The binding of each call that carried a `tool_use_id`, until its result takes its notices.
  readonly #bound = new Map<string, Binding | undefined>();
  // The owners that finished: a notice about one of their asks goes to the next call.
  readonly #finished = new Set<string>();

  /**
   * Keeps `text` for `ownerKey`'s next call, or for any call when the ask has no owner or its
   * owner has finished.
   */
  add(text: string, ownerKey: string | undefined): void {
    if (this.#held.some((held) => held.text === text)) return;
    const owned = ownerKey !== undefined && !this.#finished.has(ownerKey);
    this.#held = [...this.#held, owned ? { text, ownerKey } : { text }];
  }

  /** Remembers what the call with `toolUseId` was bound to. */
  bound(toolUseId: string | undefined, binding: Binding | undefined): void {
    if (toolUseId === undefined) return;
    this.#bound.delete(toolUseId);
    this.#bound.set(toolUseId, binding);
    if (this.#bound.size > BOUND_CALLS_HELD) {
      const oldest = this.#bound.keys().next().value;
      if (oldest !== undefined) this.#bound.delete(oldest);
    }
  }

  /** The notices the call with `toolUseId` may carry, oldest first; each is taken once. */
  take(toolUseId: string | undefined): readonly string[] {
    const caller = toolUseId === undefined ? undefined : this.#bound.get(toolUseId);
    if (toolUseId !== undefined) this.#bound.delete(toolUseId);
    const mine = (held: Held) => held.ownerKey === undefined || held.ownerKey === caller?.ownerKey;
    const taken = this.#held.filter(mine);
    this.#held = this.#held.filter((held) => !mine(held));
    return taken.map((held) => held.text);
  }

  /** `ownerKey` finished: its notices go to the next call, whoever makes it. */
  finished(ownerKey: string): void {
    this.#finished.add(ownerKey);
    this.#held = this.#held.map((held) =>
      held.ownerKey === ownerKey ? { text: held.text } : held,
    );
  }
}
