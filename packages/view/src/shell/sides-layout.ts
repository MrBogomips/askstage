// The shell's layout wiring for the sides and the reference pane (EXPERIENCE.md, section 1,
// "Layout"; Issue #163): what happens when the pane opens or closes, a side becomes a rail or a
// column, or the window crosses 700 px. Each of them moves the main area, so the holds on the
// answers start again (threat model, T-4) and the citations of the question shown are held again
// (T-16). The rules are in `collapse-model.ts`; the controls are in `sides.ts`.

import type { BoardExtras } from "./board-extras.ts";
import type { ChatColumn } from "./chat.ts";
import { el, part } from "./dom.ts";
import type { Links } from "./links/index.ts";
import { miniList } from "./list-mini.ts";
import { listView } from "./list-view.ts";
import type { Board } from "./model.ts";
import { mediaQueries } from "./narrow-model.ts";
import { SideControls } from "./sides.ts";
import { showCurrent } from "./strip-scroll.ts";

export type SidesLayoutDeps = {
  readonly chat: ChatColumn;
  readonly extras: () => BoardExtras;
  readonly links: () => Links;
  /** The user's click in the rail selects a question. */
  readonly select: (id: string) => void;
  /** The list is drawn again, in its form, for the board and the question shown. */
  readonly redrawList: () => void;
};

export class SidesLayout {
  readonly sides: SideControls;
  readonly #deps: SidesLayoutDeps;
  /** The question the rail was last brought to: a move of the selection brings it again. */
  #railAt: string | undefined;

  constructor(deps: SidesLayoutDeps) {
    this.#deps = deps;
    this.sides = new SideControls({
      changed: () => this.#sidesChanged(),
      askChanges: () => {
        if (this.sides.chatCollapsed) this.sides.toggle("chat");
        deps.chat.askChanges();
      },
    });
    this.sides.mountChat();
    addEventListener("resize", () => this.sides.refit());
    // The window crossed 700 px with a reference open: it moves between the pane and the dialog.
    matchMedia(mediaQueries.chat).addEventListener("change", () => {
      deps.links().view.widthChanged();
      this.#holdCitations();
    });
  }

  /** The pane's element and where it counts as wide (from 700 px: the width the chat is a column from). */
  get pane(): {
    readonly element: () => HTMLElement | undefined;
    readonly wide: () => boolean;
    readonly changed: (open: boolean) => void;
  } {
    return {
      element: () => document.querySelector<HTMLElement>('[data-shell="ref"]') ?? undefined,
      wide: () => !matchMedia(mediaQueries.chat).matches,
      changed: (open) => this.#referenceChanged(open),
    };
  }

  /** The list in its form, a rail of numbers or the full list. */
  drawList(
    board: Board,
    active: string,
    questions: Parameters<typeof listView>[3],
    changed: Parameters<typeof listView>[4],
  ): void {
    // The user's own click in the rail leaves the rail where the user put it.
    const select = (id: string): void => {
      this.#railAt = id;
      this.#deps.select(id);
    };
    const controls = this.sides.listControls;
    if (this.sides.listCollapsed) {
      part("list").replaceChildren(
        controls.expand,
        ...miniList(board, active, select, questions, changed),
      );
      return;
    }
    part("list").replaceChildren(
      el("div", { class: "as-list-top" }, controls.collapse),
      ...listView(board, active, select, questions, changed),
    );
  }

  /**
   * The shell or the meter moved the selection (never a click in the rail itself): the rail's own
   * box shows the selected question, and nothing outside it moves.
   */
  showSelected(active: string): void {
    if (this.#railAt === active) return;
    if (showCurrent(part("list"))) this.#railAt = active;
  }

  /** The reference pane opened or closed: the root says so, and the sides lay out for it. */
  #referenceChanged(open: boolean): void {
    const root = part("root");
    if (open) root.dataset.ref = "open";
    else delete root.dataset.ref;
    this.sides.reference(open);
    this.#holdCitations();
  }

  /**
   * A side became a rail or a column, by hand or by itself: the list is drawn in its form, the
   * agent's status stands where the chat's form says, and the holds start again.
   */
  #sidesChanged(): void {
    const chatCollapsed = this.sides.chatCollapsed;
    this.#deps.chat.collapsed(chatCollapsed);
    this.#deps.extras().sidesChanged(chatCollapsed);
    this.#deps.redrawList();
    this.#deps.extras().overlayClosed();
    this.#holdCitations();
  }

  /** A layout move put other controls where a citation stood: they do nothing for a second again. */
  #holdCitations(): void {
    this.#deps.links().citations.holdIn(part("page-body"));
  }
}
