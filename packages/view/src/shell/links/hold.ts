// The hold on a control that opens something (threat model, T-16, claim F7; T-4's principle on
// controls that move under the pointer): after the screen under the pointer changed by itself, the
// controls of what came do nothing for one second, in their handler and in how they look and read,
// so a click or a key aimed at what was there never lands on what is there now. The length is the
// answers drawer's hold on "Send". A pointer and a key are both held: the handler of the click is,
// and a press with Enter or Space ends as a click.

import { SEND_HOLD_MS } from "../answers.ts";

/** How long a control that opens something is held. */
export const LINK_HOLD_MS = SEND_HOLD_MS;

/** The time the hold reads: the system's, or a test's. */
export type HoldClock = {
  readonly now: () => number;
  /** Runs `run` after `ms`; returns what cancels it. */
  readonly after: (ms: number, run: () => void) => () => void;
};

export const systemHoldClock: HoldClock = {
  now: () => performance.now(),
  after: (ms, run) => {
    const timer = setTimeout(run, ms);
    return () => clearTimeout(timer);
  },
};

export class Hold {
  readonly #clock: HoldClock;
  #until = Number.NEGATIVE_INFINITY;
  #cancel: () => void = () => undefined;
  #controls: readonly HTMLElement[] = [];

  constructor(clock: HoldClock = systemHoldClock) {
    this.#clock = clock;
  }

  /** Whether the controls are held now. */
  get active(): boolean {
    return this.#clock.now() < this.#until;
  }

  /** Holds `controls` for the hold's length from now; an earlier hold is lifted first. */
  start(controls: readonly HTMLElement[]): void {
    this.clear();
    this.#until = this.#clock.now() + LINK_HOLD_MS;
    this.#controls = controls;
    for (const control of controls) control.setAttribute("aria-disabled", "true");
    this.#cancel = this.#clock.after(LINK_HOLD_MS, () => this.clear());
  }

  /** Lifts the hold, in how the controls look and read too. */
  clear(): void {
    this.#cancel();
    this.#cancel = () => undefined;
    this.#until = Number.NEGATIVE_INFINITY;
    for (const control of this.#controls) control.removeAttribute("aria-disabled");
    this.#controls = [];
  }

  /**
   * Holds the opening of a link the browser follows by itself: a click, and a middle click, which
   * arrives as `auxclick` and opens the address in a tab too, are cancelled while the hold runs.
   */
  guard(link: HTMLElement): void {
    for (const type of ["click", "auxclick"]) {
      link.addEventListener(type, (event) => void this.blocks(event));
    }
  }

  /**
   * For a control's handler: true, with the event's own action cancelled (a link's, for one), while
   * the hold runs, and the handler does nothing more.
   */
  blocks(event: Event): boolean {
    if (!this.active) return false;
    event.preventDefault();
    return true;
  }
}
