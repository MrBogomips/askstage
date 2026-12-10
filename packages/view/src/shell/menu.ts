// One behaviour for the board's menus, View and Help (EXPERIENCE.md, section 5; DESIGN.md, section
// 1, "Menus"). A click on the button toggles the menu; Down on the button opens it on its first
// item and Up on its last; inside, Down and Right go to the next item, Up and Left to the one
// before, both wrapping, Home and End to the first and the last; Escape closes it and gives the
// focus back to the button; Tab closes it and lets the focus move on; a press of the pointer
// outside closes it, and so does the focus moving out of it, a press inside the page's frame
// included. One menu of a group is open at a time. A menu opens on a click or a key, never
// when pointed at. Items are `[role^="menuitem"]` that are not hidden.

const ITEMS = '[role^="menuitem"]:not([hidden])';

/** The menus of one board: opening one closes the others. */
export class MenuGroup {
  readonly #menus = new Set<Menu>();

  add(menu: Menu): void {
    this.#menus.add(menu);
  }

  /** Shuts every open menu; true when one was open, and so may have covered the answers drawer. */
  closeAll(): boolean {
    let was = false;
    for (const menu of this.#menus) {
      if (!menu.isOpen) continue;
      was = true;
      menu.close();
    }
    return was;
  }

  /** Shuts every menu but `keep`. */
  closeOthers(keep: Menu): void {
    for (const menu of this.#menus) if (menu !== keep) menu.close();
  }
}

export type MenuParts = {
  /** The element that holds the button and the menu: a key of either reaches it. */
  readonly host: HTMLElement;
  readonly button: HTMLElement;
  readonly menu: HTMLElement;
  readonly group: MenuGroup;
  /** Called after the menu closed, whatever closed it. */
  readonly closed?: () => void;
};

export class Menu {
  readonly #parts: MenuParts;

  constructor(parts: MenuParts) {
    this.#parts = parts;
    const { host, button, menu, group } = parts;
    group.add(this);
    // A click with no pointer behind it (Enter or Space on the button) puts the focus in the menu.
    button.addEventListener("click", (event) => {
      if (this.isOpen) this.close();
      else this.open(event.detail === 0 ? "first" : undefined);
    });
    button.addEventListener("keydown", (event) => {
      if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
      event.preventDefault();
      this.open(event.key === "ArrowUp" ? "last" : "first");
    });
    // The host takes the keys of the button too: after a click the focus stays on it.
    host.addEventListener("keydown", (event) => {
      if (!this.isOpen) return;
      if (event.key === "Escape") {
        // One key closes one thing: the chat and the dialogs behind it do not hear this one.
        event.stopPropagation();
        this.close();
        button.focus();
      } else if (event.key === "Tab") this.close();
      else if (menu.contains(event.target as Node | null)) this.#move(event);
    });
    // The menu takes the focus itself, so a press on a bare part of it (a label, the version line)
    // leaves the focus inside the host: its keys are still heard, and a Tab out closes it.
    menu.setAttribute("tabindex", "-1");
    // The focus leaving the host for a part of the shell closes the menu (a Tab, a script); so does
    // the window losing the focus, which is what a press inside the page's frame does: that press
    // never reaches this document. A focus that goes nowhere this document can name is left alone:
    // it may be on its way into the page's frame, and taking it back would keep it from the page.
    host.addEventListener("focusout", (event) => {
      if (!this.isOpen) return;
      const next = event.relatedTarget as Node | null;
      if (next !== null && !host.contains(next)) this.close();
    });
    button.ownerDocument.defaultView?.addEventListener("blur", () => this.close());
    button.ownerDocument.addEventListener("pointerdown", (event) => {
      const target = event.target as Node | null;
      if (!this.isOpen || (target !== null && host.contains(target))) return;
      this.close();
    });
  }

  get isOpen(): boolean {
    return !this.#parts.menu.hidden;
  }

  /** Opens the menu, and puts the focus on an item when asked to. */
  open(focus?: "first" | "last"): void {
    const { menu, button, group } = this.#parts;
    group.closeOthers(this);
    menu.hidden = false;
    button.setAttribute("aria-expanded", "true");
    const items = this.#items();
    (focus === "last" ? items.at(-1) : focus === "first" ? items[0] : undefined)?.focus();
  }

  /** Closes the menu; `closed` is called when it was open. */
  close(): void {
    if (!this.isOpen) return;
    this.#parts.menu.hidden = true;
    this.#parts.button.setAttribute("aria-expanded", "false");
    this.#parts.closed?.();
  }

  #items(): HTMLElement[] {
    return [...this.#parts.menu.querySelectorAll<HTMLElement>(ITEMS)];
  }

  #move(event: KeyboardEvent): void {
    const items = this.#items();
    const at = items.indexOf(this.#parts.menu.ownerDocument.activeElement as HTMLElement);
    const go = (index: number): void => {
      event.preventDefault();
      items[(index + items.length) % items.length]?.focus();
    };
    if (event.key === "ArrowDown" || event.key === "ArrowRight") go(at + 1);
    else if (event.key === "ArrowUp" || event.key === "ArrowLeft")
      go(at < 0 ? items.length - 1 : at - 1);
    else if (event.key === "Home") go(0);
    else if (event.key === "End") go(items.length - 1);
  }
}

/** The menus of the board: View and Help. */
export const boardMenus = new MenuGroup();
