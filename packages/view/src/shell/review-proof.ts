// What stands between the user and a Send of the review (EXPERIENCE.md, Answering, "Send only what
// was shown"; threat model, T-4): the second from the dialog's opening, in which the Send does
// nothing, and the record of which rows have been in view, whole or a part at a time as the user
// scrolls through them, while the dialog was open and nothing covered it. The Send is off until the
// hold is over and every row has been in view. The DOM and the clock come in through the
// dependencies, so a test can say what is in view and what time it is.

import { type HoldClock, LINK_HOLD_MS, systemHoldClock } from "./links/hold.ts";
import { type Rect, ShownRecord, visibleSpan } from "./shown-record.ts";

export type ProofDeps = {
  readonly clock?: HoldClock;
  /** Something covers the dialog, so that no row counts as shown: see `coveredNow`. */
  readonly covered?: (dialog: HTMLElement) => boolean;
  /** The rectangle of an element: the browser's, or a test's. */
  readonly rectOf?: (node: Element) => Rect;
  /** The window's own rectangle. */
  readonly viewport?: () => Rect;
};

/**
 * Whether something covers the review: a hidden tab, the activation screen, a menu, or another
 * dialog over it. The review is itself a dialog, so only another one counts.
 */
export const coveredNow = (dialog: HTMLElement): boolean =>
  document.visibilityState === "hidden" ||
  document.body.hasAttribute("data-starting") ||
  document.querySelector('[role="menu"]:not([hidden])') !== null ||
  [...document.querySelectorAll("dialog[open]")].some((open) => open !== dialog);

const browserRect = (node: Element): Rect => node.getBoundingClientRect();
const browserViewport = (): Rect => ({ left: 0, top: 0, right: innerWidth, bottom: innerHeight });

/** The rows of the review: an item with no draft (a row whose answer left) is no row. */
const rowsOf = (box: HTMLElement): HTMLElement[] =>
  ([...box.querySelectorAll("li")] as HTMLElement[]).filter(
    (li) => li.dataset.question !== undefined,
  );

const keyOf = (row: HTMLElement): string => `${row.dataset.question}:${row.dataset.draft}`;

export class SendProof {
  readonly #clock: HoldClock;
  readonly #covered: (dialog: HTMLElement) => boolean;
  readonly #rectOf: (node: Element) => Rect;
  readonly #viewport: () => Rect;
  readonly #dialog: HTMLElement;
  readonly #box: HTMLElement;
  readonly #changed: () => void;
  readonly #shown = new ShownRecord();
  readonly #listeners = new AbortController();
  #until = Number.NEGATIVE_INFINITY;
  #cancelHold: () => void = () => undefined;

  /**
   * `box` is what holds the rows and scrolls; `changed` is called when the hold ends or the count
   * of rows not yet shown changes, for the dialog to draw its Send again.
   */
  constructor(deps: ProofDeps, dialog: HTMLElement, box: HTMLElement, changed: () => void) {
    this.#clock = deps.clock ?? systemHoldClock;
    this.#covered = deps.covered ?? coveredNow;
    this.#rectOf = deps.rectOf ?? browserRect;
    this.#viewport = deps.viewport ?? browserViewport;
    this.#dialog = dialog;
    this.#box = box;
    this.#changed = changed;
  }

  /** The dialog opened: the hold runs from now and the rows in view count at once. */
  start(): void {
    this.#until = this.#clock.now() + LINK_HOLD_MS;
    this.#cancelHold = this.#clock.after(LINK_HOLD_MS, () => {
      this.#cancelHold = () => undefined;
      this.#changed();
    });
    const { signal } = this.#listeners;
    this.#box.addEventListener("scroll", () => this.recheck(), { signal });
    // A value opened makes its row taller: what was not in view of it counts when it is.
    this.#box.addEventListener("toggle", () => this.recheck(), { capture: true, signal });
    addEventListener("resize", () => this.recheck(), { signal });
    document.addEventListener("visibilitychange", () => this.recheck(), { signal });
    if (typeof ResizeObserver !== "undefined") {
      const watch = new ResizeObserver(() => this.recheck());
      watch.observe(this.#box);
      watch.observe(this.#dialog);
      signal.addEventListener("abort", () => watch.disconnect());
    }
    this.recheck();
  }

  /** Whether the Send is held now: the second after the opening. */
  held(): boolean {
    return this.#clock.now() < this.#until;
  }

  /** How many of the rows have not been in view. */
  unshown(): number {
    return this.#shown.unshown(
      rowsOf(this.#box).map((row) => ({
        key: keyOf(row),
        height: this.#rectOf(row).bottom - this.#rectOf(row).top,
      })),
    );
  }

  /** Counts what is in view now, unless something covers the dialog. */
  recheck(): void {
    if (this.#covered(this.#dialog)) return;
    const before = this.unshown();
    const windows = [this.#rectOf(this.#box), this.#rectOf(this.#dialog), this.#viewport()];
    for (const row of rowsOf(this.#box)) {
      const span = visibleSpan(this.#rectOf(row), windows);
      if (span !== undefined) this.#shown.add(keyOf(row), span);
    }
    if (this.unshown() !== before) this.#changed();
  }

  /** The dialog closed: nothing listens any more. */
  dispose(): void {
    this.#listeners.abort();
    this.#cancelHold();
  }
}
