// The chat in a narrow window (EXPERIENCE.md, section 1; docs/shell-seams.md, parts `chat-toggle`
// and `root[data-chat]`): under 700 px wide the chat is not a column, and shows in place of the main
// area while the root has `data-chat="open"`. The header's "Chat" button opens
// it; the button, Escape and a window wide enough for the column close it. When the main area comes
// back, `back` runs: what a page handed over meanwhile was not seen, so its hold starts again (threat
// model, T-4). The button carries `data-unread` while the agent said something with the chat out of
// view, and says so in its name. A note about a Send or a Close the session did not take is in the
// main area: when one shows, the main area comes back, so it is never said out of view. The
// decisions are in `narrow-model.ts`.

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

/** The Chat button's name while the thread holds a message the user has not seen. */
const UNREAD_LABEL = "Chat, new message";

export class ChatPanel {
  readonly #narrow = matchMedia(mediaQueries.chat);
  readonly #back: () => void;
  #open = false;
  #ended = false;
  /** The chat is a rail beside the question (Issue #163): out of view as it is behind the button. */
  #collapsed = false;
  #unread: (unread: boolean) => void;
  #seen: ChatSeen = { keys: undefined, unread: false };
  // The agent's messages in the board as last drawn; none before the first drawing.
  #keys: readonly string[] | undefined;

  /**
   * `back` is called when the main area comes back into view; `unread` says whether the thread
   * holds a message the user has not seen, for the rail's dot.
   */
  constructor(back: () => void, unread: (unread: boolean) => void = () => undefined) {
    this.#back = back;
    this.#unread = unread;
    part("chat-toggle").addEventListener("click", () => this.#event("toggle"));
    this.#narrow.addEventListener("change", () => this.#event("window"));
    // What the shell says of a Send or a Close that was not taken (`send-note`) is read at once.
    new MutationObserver(() => {
      if (!this.#open || part("send-note").hidden) return;
      // Focus in the chat would be left on a hidden part: it goes to the button, as with Escape.
      const inChat = part("chat").contains(document.activeElement);
      this.#event("main-speaks");
      if (inChat) part("chat-toggle").focus();
    }).observe(part("send-note"), {
      attributes: true,
      attributeFilter: ["hidden"],
      childList: true,
      characterData: true,
      subtree: true,
    });
    document.addEventListener("keydown", (event) => {
      // An Escape that ends a composition of text is the input method's, not the chat's.
      if (event.key !== "Escape" || event.isComposing || !this.#open) return;
      // The menus and the dialogs take their own Escape first: one key closes one thing.
      if (
        document.querySelector('[role="menu"]:not([hidden])') !== null ||
        document.querySelector("dialog[open]") !== null
      ) {
        return;
      }
      this.#event("escape");
      part("chat-toggle").focus();
    });
  }

  /** The header's Send brings the main area back first: the answers are shown there (Issue #154). */
  showMain(): void {
    this.#event("send-all");
  }

  /** The board drew: the thread may have grown while the chat was out of view. */
  render(board: Board): void {
    this.#keys = agentKeys(board.state.thread);
    this.#draw();
  }

  /** The chat became a rail, or a column again: a rail is out of view, and what comes meanwhile is unread. */
  collapse(collapsed: boolean): void {
    this.#collapsed = collapsed;
    this.#draw();
  }

  /** The board ended: its notice shows alone, and there is no chat to show. */
  ended(): void {
    this.#ended = true;
    this.#event("ended");
    const toggle = part("chat-toggle");
    toggle.hidden = true;
    toggle.removeAttribute("data-unread");
    toggle.removeAttribute("aria-label");
  }

  #event(event: ChatEvent): void {
    const open = chatOpenAfter(this.#open, event, this.#narrow.matches);
    const wasOpen = this.#open;
    this.#open = open;
    const root = part("root");
    if (open) root.dataset.chat = "open";
    else delete root.dataset.chat;
    part("chat-toggle").setAttribute("aria-pressed", String(open));
    // The thread sticks to its foot only while it is laid out: shown again, it shows its newest.
    if (open && !wasOpen) {
      const thread = document.querySelector<HTMLElement>('[data-shell="thread"]');
      if (thread !== null) thread.scrollTop = thread.scrollHeight;
    }
    this.#draw();
    if (wasOpen && !open && !this.#ended) this.#back();
  }

  #draw(): void {
    // In view: in a column, or in place of the main area.
    // Before the board is drawn there is no thread to have seen: the first drawing is the baseline.
    if (this.#keys === undefined || this.#ended) return;
    const inView = this.#narrow.matches ? this.#open : !this.#collapsed;
    this.#seen = seenAfter(this.#seen, this.#keys, inView);
    const toggle = part("chat-toggle");
    toggle.toggleAttribute("data-unread", this.#seen.unread);
    this.#unread(this.#seen.unread);
    // The dot is said in words too.
    if (this.#seen.unread) toggle.setAttribute("aria-label", UNREAD_LABEL);
    else toggle.removeAttribute("aria-label");
  }
}
