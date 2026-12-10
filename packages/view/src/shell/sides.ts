// The chat and the question list that collapse (EXPERIENCE.md, section 1, "Layout"; Issue #163, D1):
// the controls, the rails and the root's seams. The rules are in `collapse-model.ts`; this holds
// the state for the session (no preference keeps it), draws the buttons the rails need, and tells
// the shell when a side changed so it draws the list and places the agent's status again.
//
// The seams for the look: `data-chatbox="collapsed"` and `data-listbox="collapsed"` on the root,
// the chat's rail (`chat-rail`, with `chat-expand` and `rail-ask`), the chat's `chat-collapse`, and
// the list's `list-collapse` and `list-expand`. A collapse changes the width of the main area, so
// the shell starts the holds on the answers again (threat model, T-4).

import {
  referenceChanged,
  resized,
  SIDES_FROM_PX,
  type Side,
  type Sides,
  START,
  toggled,
} from "./collapse-model.ts";
import { el, part } from "./dom.ts";
import { icon } from "./icon.ts";
import { LIST_STRIP_UNDER_PX } from "./narrow-model.ts";

export type SidesHooks = {
  /** The sides changed: the shell draws the list, the status and the splitters again. */
  readonly changed: () => void;
  /** The chat's rail asks for a change on the question shown: the chat opens and binds it. */
  readonly askChanges: () => void;
};

/** The words of the controls, one place. */
const WORDS = {
  collapseChat: "Collapse the chat",
  showChat: "Show the chat",
  showChatNew: "Show the chat, new message",
  askChanges: "Ask changes on the question on screen",
  collapseList: "Collapse the question list",
  showList: "Show the question list",
} as const;

const control = (
  name: string,
  label: string,
  glyph: Parameters<typeof icon>[0],
): HTMLButtonElement => {
  const button = el("button", {
    type: "button",
    "data-shell": name,
    class: `as-btn as-quiet as-${name}`,
    "aria-label": label,
  });
  button.append(icon(glyph));
  return button;
};

export class SideControls {
  readonly #hooks: SidesHooks;
  #state: Sides = START;
  /** How the sides were drawn last: a rail or a column, by the state and the window's width. */
  #chatRail = false;
  #listRail = false;
  readonly #chatCollapse = control("chat-collapse", WORDS.collapseChat, "fold-right");
  readonly #chatExpand = control("chat-expand", WORDS.showChat, "chat");
  readonly #railAsk = control("rail-ask", WORDS.askChanges, "change");
  readonly #listCollapse = control("list-collapse", WORDS.collapseList, "fold-left");
  readonly #listExpand = control("list-expand", WORDS.showList, "rail");

  constructor(hooks: SidesHooks) {
    this.#hooks = hooks;
    this.#chatCollapse.addEventListener("click", () => this.toggle("chat"));
    this.#chatExpand.addEventListener("click", () => this.toggle("chat"));
    this.#railAsk.addEventListener("click", () => this.#hooks.askChanges());
    this.#listCollapse.addEventListener("click", () => this.toggle("list"));
    this.#listExpand.addEventListener("click", () => this.toggle("list"));
    this.#chatExpand.setAttribute("aria-expanded", "false");
    this.#chatCollapse.setAttribute("aria-expanded", "true");
    this.#listExpand.setAttribute("aria-expanded", "false");
    this.#listCollapse.setAttribute("aria-expanded", "true");
  }

  /** Puts the chat's controls into the chat column, once it is built. */
  mountChat(): void {
    const rail = el(
      "div",
      { "data-shell": "chat-rail", class: "as-chat-rail" },
      this.#chatExpand,
      this.#railAsk,
    );
    part("chat").prepend(rail, this.#chatCollapse);
  }

  get state(): Sides {
    return this.#state;
  }

  /** Whether the chat is a rail: the user's choice or the shell's, in a window wide enough for a column. */
  get chatCollapsed(): boolean {
    return this.#state.chat.collapsed && this.#wide();
  }

  /** Whether the list is a rail of numbers: from 480 px wide, the width under which it is the strip (as `sides.css` says). */
  get listCollapsed(): boolean {
    return this.#state.list.collapsed && innerWidth >= LIST_STRIP_UNDER_PX;
  }

  /** The collapse control at the head of the full list, and the expand control at the head of the rail. */
  get listControls(): { readonly collapse: HTMLElement; readonly expand: HTMLElement } {
    return { collapse: this.#listCollapse, expand: this.#listExpand };
  }

  #wide(): boolean {
    return innerWidth >= SIDES_FROM_PX;
  }

  /** A reference opened or closed in the pane. */
  reference(open: boolean): void {
    this.#set(referenceChanged(this.#state, open, innerWidth));
  }

  /** The window's width changed. */
  refit(): void {
    this.#set(resized(this.#state, innerWidth));
  }

  /** The user's control for a side: collapsed or not, by hand. */
  toggle(side: Side): void {
    const was = this.#state[side].collapsed;
    const focused = part("work").contains(document.activeElement);
    this.#set(toggled(this.#state, side, innerWidth));
    if (!focused) return;
    // The control that was pressed went out of view: the focus goes to its counterpart.
    const to =
      side === "chat"
        ? was
          ? this.#chatCollapse
          : this.#chatExpand
        : was
          ? this.#listCollapse
          : this.#listExpand;
    to.focus({ preventScroll: true });
  }

  /** The chat has a message the user has not seen while it is a rail: the dot says so. */
  unread(unread: boolean): void {
    this.#chatExpand.toggleAttribute("data-unread", unread);
    this.#chatExpand.setAttribute("aria-label", unread ? WORDS.showChatNew : WORDS.showChat);
  }

  #set(next: Sides): void {
    const before = this.#state;
    const wasChat = this.#chatRail;
    const wasList = this.#listRail;
    this.#state = next;
    this.#chatRail = this.chatCollapsed;
    this.#listRail = this.listCollapsed;
    const root = part("root");
    for (const [side, name] of [
      ["chat", "chatbox"],
      ["list", "listbox"],
    ] as const) {
      if (next[side].collapsed) root.dataset[name] = "collapsed";
      else delete root.dataset[name];
    }
    this.#chatExpand.setAttribute("aria-expanded", "false");
    this.#chatCollapse.setAttribute("aria-expanded", "true");
    // A window crossing a rail's width changes what is drawn though the state did not change.
    if (
      next.chat.collapsed === before.chat.collapsed &&
      next.list.collapsed === before.list.collapsed &&
      this.#chatRail === wasChat &&
      this.#listRail === wasList
    ) {
      return;
    }
    this.#hooks.changed();
  }
}
