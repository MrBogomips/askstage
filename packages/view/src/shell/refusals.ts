// The notice of messages the shell refused (page contract, section 5.2; threat model, T-5): how many,
// and each reason once. A page may flood the shell: each refusal costs the same, however many came
// before it.

import type { BridgeRefusal } from "@askstage/contract";

export class RefusalTally {
  #count = 0;
  readonly #reasons = new Set<BridgeRefusal>();

  get count(): number {
    return this.#count;
  }

  add(reason: BridgeRefusal): void {
    this.#count += 1;
    this.#reasons.add(reason);
  }

  /** What the notice says. */
  text(): string {
    return `Askstage refused ${this.#count} message(s) from the page or another window: ${[...this.#reasons].join(", ")}.`;
  }
}
