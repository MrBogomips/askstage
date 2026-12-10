// The answers drawer's modes, as one small machine (EXPERIENCE.md, Layout, "Answers drawer"; threat
// model, T-4, "Shown, pinned"). Closed, a preview (pointed at: the cards, no command), open (the
// user's own click or key: the commands, held for a second from the opening, closed by the first click in the
// page) or pinned (open, and kept while the user works on the page). Pure: the caller
// passes the time, and the DOM-bound part is `drawer.ts`.

import { SEND_HOLD_MS } from "./answers.ts";

/** Pointing at the tab for this long opens the preview. */
export const PREVIEW_OPEN_MS = 150;

/** Leaving the tab and the drawer for this long closes the preview. */
export const PREVIEW_CLOSE_MS = 450;

/** Every command is held this long from the opening: Send, Postpone and Decline…. */
export const PIN_HOLD_MS = SEND_HOLD_MS;

export type DrawerMode = "closed" | "preview" | "open" | "pinned";

export class DrawerState {
  #mode: DrawerMode = "closed";
  #openedAt = Number.NEGATIVE_INFINITY;

  get mode(): DrawerMode {
    return this.#mode;
  }

  get open(): boolean {
    return this.#mode !== "closed";
  }

  get pinned(): boolean {
    return this.#mode === "pinned";
  }

  /** Whether the commands show: open by a click or a key, pinned or not. A preview holds none. */
  get live(): boolean {
    return this.#mode === "open" || this.#mode === "pinned";
  }

  /** The pointer rested on the tab: a closed drawer becomes a preview. */
  preview(): void {
    if (this.#mode === "closed") this.#mode = "preview";
  }

  /** The pointer left, and nothing keeps the preview: a preview closes, an open drawer stays. */
  leave(): void {
    if (this.#mode === "preview") this.#mode = "closed";
  }

  /** A click, Enter or Space on the tab: closed or a preview opens, open pins, pinned closes. */
  press(now: number): void {
    if (this.#mode === "pinned") this.#mode = "closed";
    else if (this.#mode === "open") this.#mode = "pinned";
    else this.#open(now, "open");
  }

  /** The header's Send: pinned from any mode; the hold runs from the opening, not from the pinning. */
  pin(now: number): void {
    if (this.#mode === "pinned") return;
    if (this.#mode === "open") this.#mode = "pinned";
    else this.#open(now, "pinned");
  }

  /** The first click in the page: an open drawer that is not pinned closes. Returns whether it did. */
  pageClicked(): boolean {
    if (this.#mode !== "open") return false;
    this.#mode = "closed";
    return true;
  }

  /** Escape, a Send, a Postpone, a Decline, another page shown. */
  close(): void {
    this.#mode = "closed";
  }

  /** Whether every command is held now: open, and not a second yet since the opening. */
  commandsHeld(now: number): boolean {
    return this.live && now < this.#openedAt + PIN_HOLD_MS;
  }

  /** When the hold after the opening ends, or none while there is none to wait for. */
  holdEnds(now: number): number | undefined {
    return this.commandsHeld(now) ? this.#openedAt + PIN_HOLD_MS : undefined;
  }

  #open(now: number, mode: "open" | "pinned"): void {
    this.#mode = mode;
    this.#openedAt = now;
  }
}

export type TabDot = "none" | "ready" | "changed";

export type TabState = { readonly dot: TabDot; readonly text: string };

/**
 * What the tab says: how many answers of the shown page are ready and how many changed since the
 * user read them, or that none is ready, or that nothing of the page is left to answer.
 */
export const tabOf = (counts: {
  readonly ready: number;
  readonly changed: number;
  /** The questions of the page shown that are still open to an answer. */
  readonly openQuestions: number;
}): TabState => {
  const { ready, changed, openQuestions } = counts;
  if (ready === 0) {
    return {
      dot: "none",
      text: openQuestions === 0 ? "Nothing left to answer" : "No answers ready",
    };
  }
  return {
    dot: changed > 0 ? "changed" : "ready",
    text: changed > 0 ? `${ready} ready · ${changed} changed` : `${ready} ready`,
  };
};
