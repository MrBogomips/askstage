// The answers drawer's modes, as one small machine (EXPERIENCE.md, Layout, "Answers drawer"; threat
// model, T-4, "Shown, pinned"). Closed, a preview (pointed at: the cards, no command) or pinned (the
// user's own click or key: the commands, held for a second from the pinning). Pure: the caller
// passes the time, and the DOM-bound part is `drawer.ts`.

import { SEND_HOLD_MS } from "./answers.ts";

/** Pointing at the tab for this long opens the preview. */
export const PREVIEW_OPEN_MS = 150;

/** Leaving the tab and the drawer for this long closes the preview. */
export const PREVIEW_CLOSE_MS = 450;

/** Every command is held this long from the pinning: Send, Postpone and Decline…. */
export const PIN_HOLD_MS = SEND_HOLD_MS;

export type DrawerMode = "closed" | "preview" | "pinned";

export class DrawerState {
  #mode: DrawerMode = "closed";
  #pinnedAt = Number.NEGATIVE_INFINITY;

  get mode(): DrawerMode {
    return this.#mode;
  }

  get open(): boolean {
    return this.#mode !== "closed";
  }

  get pinned(): boolean {
    return this.#mode === "pinned";
  }

  /** The pointer rested on the tab: a closed drawer becomes a preview. */
  preview(): void {
    if (this.#mode === "closed") this.#mode = "preview";
  }

  /** The pointer left, and nothing keeps the preview: a preview closes, a pinned drawer stays. */
  leave(): void {
    if (this.#mode === "preview") this.#mode = "closed";
  }

  /** A click, Enter or Space on the tab: it pins a closed drawer or a preview, and closes a pinned one. */
  press(now: number): void {
    if (this.#mode === "pinned") this.#mode = "closed";
    else this.pin(now);
  }

  /** Pin: pinned, it makes the drawer a preview again; a preview it pins. */
  togglePin(now: number): void {
    if (this.#mode === "pinned") this.#mode = "preview";
    else if (this.#mode === "preview") this.pin(now);
  }

  /** The header's Send, or a press: pinned from any mode; already pinned, the hold is not started again. */
  pin(now: number): void {
    if (this.#mode === "pinned") return;
    this.#mode = "pinned";
    this.#pinnedAt = now;
  }

  /** Escape, the close control, a Send, a Postpone, a Decline, another page shown. */
  close(): void {
    this.#mode = "closed";
  }

  /** Whether every command is held now: pinned, and not a second yet since the pinning. */
  commandsHeld(now: number): boolean {
    return this.#mode === "pinned" && now < this.#pinnedAt + PIN_HOLD_MS;
  }

  /** When the hold after the pinning ends, or none while there is none to wait for. */
  holdEnds(now: number): number | undefined {
    return this.commandsHeld(now) ? this.#pinnedAt + PIN_HOLD_MS : undefined;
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
