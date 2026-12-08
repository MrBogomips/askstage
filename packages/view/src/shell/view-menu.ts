// The View menu (EXPERIENCE.md, section 1, "View"): the themes, the mode, the question list and the
// animation and the next question after a Send, in one menu with the board's one menu behaviour. Every value of a group is in view and
// the kept one is checked (`aria-checked`); a choice goes to the preferences at once and the menu
// stays open. The markup is the header's (`header-markup.ts`); here are the themes, which the look
// gives, and the state of every item. A redraw patches the items and never replaces them, so the
// focus stays where the user put it. A dot's colour is a custom property set through the CSSOM,
// from the look's validated values.

import type { Look, Mode } from "../look/index.ts";
import { el, part } from "./dom.ts";
import type { ListForm } from "./list-form.ts";
import { themeNamed } from "./look-of.ts";
import { Menu, type MenuGroup } from "./menu.ts";
import type { PreferencePatch, Preferences } from "./preferences.ts";
import { listNote, swatchInk, viewLabel } from "./view-menu-model.ts";

export type ViewState = {
  readonly preferences: Preferences;
  readonly look: Look;
  /** The mode shown: the user's, or the system's when the user left it to the system. */
  readonly mode: Mode;
  /** The form the list takes by the shell's reckoning; unknown before the board is drawn. */
  readonly form: ListForm | undefined;
};

export type ViewDeps = {
  readonly group: MenuGroup;
  /** Applies a choice at once and keeps it. */
  readonly set: (patch: PreferencePatch) => void;
  /** Called after the menu closed, whatever closed it. */
  readonly closed: () => void;
};

const all = <T extends HTMLElement>(selector: string): T[] => [
  ...document.querySelectorAll<T>(`[data-shell="view-menu"] ${selector}`),
];

const check = (item: HTMLElement, on: boolean): void => {
  item.setAttribute("aria-checked", String(on));
};

export class ViewMenu {
  readonly menu: Menu;
  readonly #set: (patch: PreferencePatch) => void;
  /** The names of the themes the items stand for. */
  #themes = "";

  constructor(deps: ViewDeps) {
    this.#set = deps.set;
    this.menu = new Menu({
      host: part("view-host"),
      button: part("view"),
      menu: part("view-menu"),
      group: deps.group,
      closed: deps.closed,
    });
    part("view-menu").addEventListener("click", (event) => this.#chose(event));
  }

  /** Shows the state: what is kept, the look's themes, and which form the list took. */
  draw(state: ViewState): void {
    const { preferences, look, mode } = state;
    this.#drawThemes(look);
    const chosen = themeNamed(look, preferences.theme);
    for (const item of all<HTMLElement>('[data-shell="theme-item"]')) {
      const name = item.dataset.theme ?? "";
      check(item, name === chosen.name);
      item
        .querySelector<HTMLElement>(".as-swatch")
        ?.style.setProperty("--swatch", swatchInk(look, name, mode));
    }
    for (const item of all<HTMLElement>('[data-shell="mode-item"]')) {
      check(item, item.dataset.mode === preferences.mode);
    }
    for (const item of all<HTMLElement>('[data-shell="list-form-item"]')) {
      check(item, item.dataset.list === preferences.list);
    }
    part("list-note").textContent = listNote(preferences.list, state.form);
    check(part("animation"), preferences.animation === "on");
    check(part("advance"), preferences.advance === "on");
    part("view").setAttribute("aria-label", viewLabel(chosen.name, preferences.mode));
  }

  /** The items of the themes: made again only when the look's themes are not the ones shown. */
  #drawThemes(look: Look): void {
    const names = look.themes.map((theme) => theme.name);
    const signature = JSON.stringify(names);
    if (signature === this.#themes) return;
    this.#themes = signature;
    part("theme").replaceChildren(
      ...names.map((name) =>
        el(
          "button",
          {
            "data-shell": "theme-item",
            "data-theme": name,
            class: "as-menu-item",
            role: "menuitemradio",
            "aria-checked": "false",
            type: "button",
          },
          el("span", { class: "as-swatch", "aria-hidden": "true" }),
          // A theme's name is a token file's text, as text and in its own cell, cut when long.
          el("bdi", { class: "as-theme-name" }, name),
        ),
      ),
    );
  }

  #chose(event: Event): void {
    const item = (event.target as Element | null)?.closest<HTMLElement>('[role^="menuitem"]');
    if (item === null || item === undefined) return;
    const { theme, mode, list } = item.dataset;
    if (theme !== undefined) this.#set({ theme });
    else if (mode === "light" || mode === "dark" || mode === "system") this.#set({ mode });
    else if (list === "rail" || list === "strip" || list === "auto") this.#set({ list });
    else if (item.dataset.shell === "animation") {
      this.#set({ animation: item.getAttribute("aria-checked") === "true" ? "off" : "on" });
    } else if (item.dataset.shell === "advance") {
      this.#set({ advance: item.getAttribute("aria-checked") === "true" ? "off" : "on" });
    }
  }
}
