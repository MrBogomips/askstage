// The chat in a narrow window (EXPERIENCE.md, section 1; docs/shell-seams.md, parts `chat-toggle`
// and `root[data-chat]`): under 700 px wide the chat is not a column, and shows in place of the main
// area while the root has `data-chat="open"`. The header's "Chat" button and "Ask for a change" open
// it; the button, Escape and a window wide enough for the column close it. When the main area comes
// back, `back` runs: what a page handed over meanwhile was not seen, so its hold starts again (threat
// model, T-4). The button carries `data-unread` while the agent said something with the chat out of
// view. The decisions are in `narrow-model.ts`.

import { part } from "./dom.ts";
import type { Board } from "./model.ts";
import {
  agentKeys,
  type ChatEvent,
  type ChatSeen,
  chatOpenAfter,
  mediaQueries,
  seenAfter,
} from "./narrow-model.ts";

export class ChatPanel {
  readonly #narrow = matchMedia(mediaQueries.chat);
  readonly #back: () => void;
  #open = false;
  #seen: ChatSeen = { keys: undefined, unread: false };
  // The agent's messages in the board as last drawn; none before the first drawing.
  #keys: readonly string[] | undefined;

  /** `back` is called when the main area comes back into view. */
  constructor(back: () => void) {
    this.#back = back;
    part("chat-toggle").addEventListener("click", () => this.#event("toggle"));
    this.#narrow.addEventListener("change", () => this.#event("window"));
    document.addEventListener("keydown", (event) => {
      if (event.key !== "Escape" || !this.#open) return;
      // The Help menu and the dialogs take their own Escape first: one key closes one thing.
      if (!part("help-menu").hidden || document.querySelector("dialog[open]") !== null) return;
      this.#event("escape");
      part("chat-toggle").focus();
    });
  }

  /** "Ask for a change": the chat shows, so the composer it focuses is there to take the focus. */
  reveal(): void {
    this.#event("ask-change");
  }

  /** The board drew: the thread may have grown while the chat was out of view. */
  render(board: Board): void {
    this.#keys = agentKeys(board.state.thread);
    this.#draw();
  }

  #event(event: ChatEvent): void {
    const open = chatOpenAfter(this.#open, event, this.#narrow.matches);
    const wasOpen = this.#open;
    this.#open = open;
    const root = part("root");
    if (open) root.dataset.chat = "open";
    else delete root.dataset.chat;
    part("chat-toggle").setAttribute("aria-pressed", String(open));
    this.#draw();
    if (wasOpen && !open) this.#back();
  }

  #draw(): void {
    // In view: in a column, or in place of the main area.
    // Before the board is drawn there is no thread to have seen: the first drawing is the baseline.
    if (this.#keys === undefined) return;
    const inView = !this.#narrow.matches || this.#open;
    this.#seen = seenAfter(this.#seen, this.#keys, inView);
    part("chat-toggle").toggleAttribute("data-unread", this.#seen.unread);
  }
}
