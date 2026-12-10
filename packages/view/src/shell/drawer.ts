// The answers drawer's mechanics in the document (EXPERIENCE.md, Layout, "Answers drawer", and
// Keyboard; threat model, T-4, "Shown, pinned"): the tab, which is the one control (closed, open, pinned,
// closed again), the preview a hover opens, the first click in the page that closes an open drawer,
// Escape, the hold of every command for a second from the opening, and the record of which cards
// have been in view while the commands showed. What the drawer holds (the
// cards, the commands) is `answers-drawer.ts`; the modes are `drawer-model.ts`, what counts as in
// view `drawer-seen.ts`.

import { part } from "./dom.ts";
import { DrawerState, PREVIEW_CLOSE_MS, PREVIEW_OPEN_MS } from "./drawer-model.ts";
import { type Rect, ShownRecord, visibleSpan } from "./drawer-seen.ts";
import { icon } from "./icon.ts";
import { type HoldClock, systemHoldClock } from "./links/hold.ts";

export type DrawerOptions = {
  readonly clock?: HoldClock;
  /** Something covers the board, so that no card counts as shown: see `coveredNow`. */
  readonly covered?: () => boolean;
  /** The mode, the hold or what was shown changed: what depends on them is drawn again. */
  readonly changed: () => void;
  /** The drawer closed, or went back to a preview: what it said about its cards is stale. */
  readonly stale: () => void;
};

/**
 * Whether something covers the board: the activation screen (the root is inert), the chat in the
 * main area's place, a hidden tab, a menu or a dialog of the shell. A card in view then does not count.
 */
export const coveredNow = (): boolean =>
  part("root").hasAttribute("inert") ||
  part("root").dataset.chat === "open" ||
  document.body.hasAttribute("data-starting") ||
  document.visibilityState === "hidden" ||
  document.querySelector('[role="menu"]:not([hidden])') !== null ||
  document.querySelector("dialog[open]") !== null;

/** What the next click on the tab does, by the step the drawer is in. */
const NEXT = {
  closed: { icon: "chevron", words: "Open the answers" },
  open: { icon: "pin", words: "Pin the answers" },
  pinned: { icon: "x", words: "Close the answers" },
} as const;

const rectOf = (node: Element): Rect => node.getBoundingClientRect();

export class Drawer {
  readonly state = new DrawerState();
  readonly #shown = new ShownRecord();
  readonly #options: DrawerOptions;
  readonly #clock: HoldClock;
  readonly #covered: () => boolean;
  #inside = false;
  #cancelEnter: () => void = () => undefined;
  #cancelLeave: () => void = () => undefined;
  #cancelHold: () => void = () => undefined;
  /** What listens on the document and the window goes with it: one drawer for a board's life, many for a test's. */
  readonly #listeners = new AbortController();

  constructor(options: DrawerOptions) {
    this.#options = options;
    this.#clock = options.clock ?? systemHoldClock;
    this.#covered = options.covered ?? coveredNow;
    this.#wire();
  }

  get pinned(): boolean {
    return this.state.pinned;
  }

  get open(): boolean {
    return this.state.open;
  }

  /** Whether the commands show: open by the user's act, pinned or not. */
  get live(): boolean {
    return this.state.live;
  }

  /** Whether something covers the board now, so that no card counts as shown. */
  covered(): boolean {
    return this.#covered();
  }

  /** Whether every command is held now: the second after the opening. */
  commandsHeld(): boolean {
    return this.state.commandsHeld(this.#clock.now());
  }

  /** How many of the cards drawn now have not been in view while the commands showed. */
  unshown(): number {
    return this.#shown.unshown(this.#cards());
  }

  /** Stops listening on the document and the window. */
  dispose(): void {
    this.#listeners.abort();
    this.#cancelEnter();
    this.#cancelLeave();
    this.#cancelHold();
  }

  /** The header's Send: the drawer opens pinned, with the focus in it. */
  pin(): void {
    this.state.pin(this.#clock.now());
    this.#sync();
    this.#startHold();
    part("drawer-panel").focus();
  }

  /** Closes it, the focus to the tab when asked: after a Send, Postpone or Decline, Escape, a page left. */
  close(focusTab: boolean): void {
    if (!this.state.open) return;
    if (focusTab) part("drawer-tab").focus();
    this.state.close();
    this.#shown.reset();
    this.#sync();
    this.#options.stale();
  }

  /** Another page is shown: pinned or not, the drawer goes back to the tab at rest. */
  pageChanged(): void {
    this.#shown.reset();
    if (this.state.open) this.close(false);
    else this.#options.changed();
  }

  /** The tab pulses twice: not under reduced motion or with animation off, where nothing runs. */
  pulse(): void {
    const tab = part("drawer-tab");
    tab.removeAttribute("data-pulse");
    void tab.offsetWidth;
    tab.setAttribute("data-pulse", "");
    const name = getComputedStyle(tab).animationName;
    if (name === "" || name === "none") tab.removeAttribute("data-pulse");
  }

  /** The cards were drawn: those in view count at once. */
  cardsDrawn(): void {
    this.recheck();
  }

  /**
   * Counts what is in view now, when the commands show, the main area shows and nothing covers the
   * board; called when something that decides it changed.
   */
  recheck(): void {
    this.#fit();
    if (!this.state.live || this.#covered()) return;
    const cards = cardsOf();
    if (cards.length === 0) return;
    const before = this.unshown();
    const windows = [
      rectOf(part("rows")),
      rectOf(part("drawer-panel")),
      rectOf(part("main")),
      { left: 0, top: 0, right: innerWidth, bottom: innerHeight },
    ];
    for (const card of cards) {
      const rect = rectOf(card);
      const span = visibleSpan(rect, windows);
      if (span !== undefined) this.#shown.add(keyOf(card), span);
    }
    if (this.unshown() !== before) this.#options.changed();
  }

  /**
   * What the open panel keeps when the cards give way to one line: one card line, the commands and
   * the room around them, as they are laid out now (a font that is taller than the
   * sheet expects makes them taller). The sheet's cap never takes less (threat model, T-4).
   */
  #fit(): void {
    const panel = part("drawer-panel");
    const style = getComputedStyle(panel);
    const actions = part("actions").getBoundingClientRect().height;
    if (actions === 0) return;
    const rows = Number.parseFloat(getComputedStyle(part("rows")).minHeight) || 0;
    const gap = Number.parseFloat(style.rowGap) || 0;
    const padding =
      (Number.parseFloat(style.paddingBottom) || 0) + (Number.parseFloat(style.paddingTop) || 0);
    const floor = Math.ceil(actions + rows + gap + padding);
    part("answers").style.setProperty("--drawer-fit", `${floor}px`);
  }

  // ---- The modes ----

  #cards(): { key: string; height: number }[] {
    return cardsOf().map((card) => ({
      key: keyOf(card),
      height: rectOf(card).bottom - rectOf(card).top,
    }));
  }

  /** The mode as the document shows it; what depends on it is drawn again. */
  #sync(): void {
    this.#apply();
    this.#options.changed();
    this.recheck();
  }

  #apply(): void {
    const { open, pinned, live } = this.state;
    const drawer = part("answers");
    drawer.toggleAttribute("data-open", open);
    drawer.toggleAttribute("data-pinned", pinned);
    drawer.toggleAttribute("data-cmds", live);
    const tab = part("drawer-tab");
    tab.setAttribute("aria-expanded", String(open));
    // The tab says what the next click does, in its icon and in its name.
    const step = pinned ? "pinned" : live ? "open" : "closed";
    const next = NEXT[step];
    tab.dataset.step = step;
    tab.title = next.words;
    part("drawer-tab-next").textContent = next.words;
    part("drawer-tab-act").replaceChildren(icon(next.icon, "s"));
    part("rows").toggleAttribute("inert", !open);
    part("actions").toggleAttribute("inert", !live);
  }

  #startHold(): void {
    this.#cancelHold();
    this.#awaitHold(false);
  }

  /**
   * Waits for the hold after the opening to end, then draws it as over. The clock is read once for
   * each decision: a timer may fire a hair before its time, and on a slow machine the hold may end
   * between two readings, where a check and a second reading would leave it drawn as still on with
   * nothing to draw it again.
   */
  #awaitHold(fired: boolean): void {
    this.#cancelHold = () => undefined;
    const now = this.#clock.now();
    const ends = this.state.holdEnds(now);
    if (ends === undefined) {
      if (fired) this.#options.changed();
      return;
    }
    this.#cancelHold = this.#clock.after(ends - now, () => this.#awaitHold(true));
  }

  #press(): void {
    const now = this.#clock.now();
    // The second click of a double click on the tab lands on the tab a moment later, while the page
    // is still moving: it must not step what the first one opened (the hold covers the commands).
    if (this.state.commandsHeld(now)) return;
    const wasPinned = this.state.pinned;
    this.state.press(now);
    if (wasPinned) {
      this.#shown.reset();
      this.#sync();
      this.#options.stale();
      part("drawer-tab").focus();
      return;
    }
    this.#sync();
    this.#startHold();
  }

  #pageClicked(): void {
    if (!this.state.pageClicked()) return;
    this.#shown.reset();
    this.#sync();
    this.#options.stale();
  }

  #focusInsideVisible(): boolean {
    const panel = part("drawer-panel");
    const active = document.activeElement;
    return active !== null && panel.contains(active) && active.matches(":focus-visible");
  }

  #scheduleLeave(): void {
    this.#cancelLeave();
    this.#cancelLeave = this.#clock.after(PREVIEW_CLOSE_MS, () => {
      if (this.state.mode !== "preview" || this.#inside || this.#focusInsideVisible()) return;
      if (document.querySelector("dialog[open]") !== null) return;
      this.state.leave();
      this.#sync();
      this.#options.stale();
    });
  }

  #wire(): void {
    const { signal } = this.#listeners;
    const drawer = part("answers");
    const tab = part("drawer-tab");
    const panel = part("drawer-panel");
    // The pointing is the tab's and the panel's, not the section's: the note in the section, under
    // the page, is neither (a pointer on it opens nothing), and a pointer that moves from the tab to
    // the panel is back before the preview's delay to close it has run.
    for (const zone of [tab, panel]) {
      zone.addEventListener(
        "pointerenter",
        (event) => {
          if (event.pointerType === "touch") return;
          this.#inside = true;
          this.#cancelLeave();
          if (this.state.open) return;
          this.#cancelEnter();
          this.#cancelEnter = this.#clock.after(PREVIEW_OPEN_MS, () => {
            if (!this.#inside || this.state.open || this.#covered()) return;
            this.state.preview();
            this.#sync();
          });
        },
        { signal },
      );
      zone.addEventListener(
        "pointerleave",
        (event) => {
          if (event.pointerType === "touch") return;
          this.#inside = false;
          this.#cancelEnter();
          if (this.state.mode === "preview") this.#scheduleLeave();
        },
        { signal },
      );
    }
    // A click anywhere in a preview (its head, its cards, its empty room) pins it, as a click on
    // the tab does, and does nothing else: the page moved under a pointer that rested on the tab,
    // so the click lands in the preview, not on the tab. Nothing in it acts on that click.
    panel.addEventListener(
      "click",
      (event) => {
        if (this.state.mode !== "preview") return;
        event.stopPropagation();
        event.preventDefault();
        this.#cancelEnter();
        this.#press();
      },
      { capture: true, signal },
    );
    // A press that begins on the tab is a pinning, not a pointing: the delay of the preview does not
    // run on under it, or the preview would open, and move the tab from under the button, between
    // its press and its release (a click that never comes), as on a busy or slow machine.
    tab.addEventListener("pointerdown", () => this.#cancelEnter(), { signal });
    tab.addEventListener(
      "click",
      () => {
        this.#cancelEnter();
        this.#press();
      },
      { signal },
    );
    // The first click in the page closes a drawer that is open and not pinned: in the shell's own
    // body (a plain question) it is a press there; in the page's frame, which no event of the shell
    // sees into, it is the focus going to the frame.
    const body = part("page-body");
    body.addEventListener("pointerdown", () => this.#pageClicked(), { capture: true, signal });
    addEventListener(
      "blur",
      () => {
        // One task later: at the blur itself Firefox still names the body as the focused element.
        setTimeout(() => {
          const active = document.activeElement;
          if (active instanceof HTMLIFrameElement && body.contains(active)) this.#pageClicked();
        }, 0);
      },
      { signal },
    );
    // A held key never acts (threat model, T-4): the repeat of Enter would click a button again,
    // after its hold, and would step the tab on or close.
    for (const name of ["drawer-tab", "send", "postpone", "decline"]) {
      part(name).addEventListener(
        "keydown",
        (event) => {
          if (event.repeat) event.preventDefault();
        },
        { signal },
      );
    }
    document.addEventListener(
      "keydown",
      (event) => {
        if (event.key !== "Escape" || event.defaultPrevented || event.isComposing) return;
        if (!this.state.open || this.#covered()) return;
        event.preventDefault();
        this.close(true);
      },
      { signal },
    );
    // What is in view changes with the scroll of the cards and with every resize that moves them.
    part("rows").addEventListener("scroll", () => this.recheck(), { signal });
    addEventListener("resize", () => this.recheck(), { signal });
    drawer.addEventListener("transitionend", () => this.recheck(), { signal });
    document.addEventListener("visibilitychange", () => this.recheck(), { signal });
    if (typeof ResizeObserver !== "undefined") {
      const watch = new ResizeObserver(() => this.recheck());
      for (const name of ["rows", "drawer-panel", "main"]) watch.observe(part(name));
      signal.addEventListener("abort", () => watch.disconnect());
    }
    tab.addEventListener("animationend", () => tab.removeAttribute("data-pulse"), { signal });
    this.#apply();
  }
}

/** The cards drawn now: an item with no draft (a row whose answer left) is no card. */
const cardsOf = (): HTMLElement[] =>
  ([...part("rows").children] as HTMLElement[]).filter((li) => li.dataset.question !== undefined);

const keyOf = (card: HTMLElement): string => `${card.dataset.question}:${card.dataset.draft}`;
