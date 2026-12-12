// The page frame (page contract, sections 4.2 and 5.5): one revision of one page, loaded from its
// single-use ticket address in a sandboxed frame that holds no token. The frame must say `ready` in
// time, or the shell says the page did not start. A second load of the frame means the page reloaded
// or navigated: its ticket is spent, so the shell stops hearing it and offers to load it again.

import { FRAME_REFERRER_POLICY, FRAME_SANDBOX } from "@askstage/contract";
import { el } from "./dom.ts";
import { SizeRate } from "./zoom-model.ts";

/** How long a page has to say `ready` after its frame loaded. */
export const READY_TIMEOUT_MS = 10_000;

export type SlotTrouble = "did-not-start" | "navigated";

export type SlotEvents = {
  /** The page said nothing in time, or loaded a second time. */
  readonly trouble: (slot: PageSlot, trouble: SlotTrouble) => void;
};

export class PageSlot {
  readonly file: string;
  readonly rev: number;
  questions: readonly string[];
  readonly frame: HTMLIFrameElement;
  /** The page said `ready`: it receives `state`. */
  ready = false;
  /** The frame loaded a second time: nothing it posts is heard any more. */
  dead = false;
  /** The page was told the ask closed. */
  closedTold = false;
  /** How many sizes the page reported in the last second: for the console's line, never for what is kept. */
  readonly sizes = new SizeRate();
  #loads = 0;
  #timer: ReturnType<typeof setTimeout> | undefined;

  constructor(
    page: { readonly file: string; readonly rev: number; readonly questions: readonly string[] },
    path: string,
    events: SlotEvents,
  ) {
    this.file = page.file;
    this.rev = page.rev;
    this.questions = page.questions;
    // Exactly the contract's frame: no other sandbox keyword and no `allow` attribute.
    this.frame = el("iframe", {
      sandbox: FRAME_SANDBOX,
      referrerpolicy: FRAME_REFERRER_POLICY,
      title: `Page by the agent: ${page.file}`,
      "data-shell": "frame",
    });
    this.frame.addEventListener("load", () => {
      this.#loads += 1;
      if (this.#loads === 1) {
        this.#timer = setTimeout(() => {
          if (!this.ready && !this.dead) events.trouble(this, "did-not-start");
        }, READY_TIMEOUT_MS);
        return;
      }
      this.dead = true;
      this.ready = false;
      this.stop();
      events.trouble(this, "navigated");
    });
    this.frame.src = path;
  }

  /** The window the page's messages must come from. */
  get window(): Window | null {
    return this.frame.contentWindow;
  }

  /** Whether this slot shows `page` at its revision. */
  shows(page: { readonly file: string; readonly rev: number }): boolean {
    return this.file === page.file && this.rev === page.rev;
  }

  /** Posts a message to the page, if it said `ready` and still lives. */
  post(message: object): void {
    if (this.ready && !this.dead) this.window?.postMessage(message, "*");
  }

  stop(): void {
    clearTimeout(this.#timer);
  }
}
