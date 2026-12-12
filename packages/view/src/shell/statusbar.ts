// The status bar (EXPERIENCE.md, section 1, "Status bar"; Issue #229): at the left where the board
// is reached ("127.0.0.1 · local", or the network notice's words), at the right the version and
// whether a newer one is already installed on this machine. The session process found that by
// reading the names of the plugin's version folders (the opening state's `update`; nothing leaves
// the machine, NFR-5); the shell only draws it. A click on the version opens a popover that says how
// it was checked and links to the release notes and to the releases page: a plain link, which opens
// in a new tab on the user's click and at no other time (AD-18).

import type { PluginUpdate } from "@askstage/contract";
import { el, part } from "./dom.ts";
import { icon } from "./icon.ts";
import { boardMenus, Menu } from "./menu.ts";
import { isLoopbackName, NETWORK_TEXT } from "./network.ts";

/** What the update state says, by what the session process found. */
export const UPDATE_WORDS = {
  current: "up to date",
  tip: "Nothing newer on this machine",
  restart: (version: string) => `${version} installed · restart the session`,
  popover: (version: string) =>
    `Version ${version} is installed on this machine. Restart the session to run it.`,
} as const;

/** How the state was found, in the popover. */
export const CHECKED_WORDS = {
  compared:
    "Compared with the versions downloaded on this machine. Nothing is asked of the network.",
  unknown: "Not checked: the plugin's folder could not be read.",
} as const;

export type StatusBarDeps = {
  /** The page's host name: loopback says "local", any other the network notice's words. */
  readonly hostname: string;
  /** Called after the popover closed: it may have covered the page's head line. */
  readonly overlayClosed: () => void;
};

export class StatusBar {
  readonly #menu: Menu;

  constructor(deps: StatusBarDeps) {
    part("statusbar-where").textContent = isLoopbackName(deps.hostname)
      ? `${deps.hostname} · local`
      : NETWORK_TEXT;
    this.#menu = new Menu({
      host: part("version-host"),
      button: part("version"),
      menu: part("version-menu"),
      group: boardMenus,
      closed: () => deps.overlayClosed(),
    });
    for (const item of part("version-menu").querySelectorAll('[role="menuitem"]')) {
      // The link opens in its tab on this click; the popover has done its work.
      item.addEventListener("click", () => this.#menu.close());
    }
    this.update(undefined);
  }

  /** Draws the update state the opening state carried; `undefined` is "not known": no state is shown. */
  update(update: PluginUpdate | undefined): void {
    const state = part("update");
    state.replaceChildren();
    state.removeAttribute("title");
    state.removeAttribute("data-state");
    state.hidden = update === undefined;
    if (update?.status === "current") {
      state.dataset.state = "current";
      state.title = UPDATE_WORDS.tip;
      state.append(icon("check", "s"), ` ${UPDATE_WORDS.current}`);
    } else if (update?.status === "newer") {
      state.dataset.state = "newer";
      state.append(
        el("span", { "aria-hidden": "true" }, "●"),
        ` ${UPDATE_WORDS.restart(update.version)}`,
      );
    }
    // The bar may cut the restart message in a narrow window: the popover says it whole.
    const newer = part("version-newer");
    newer.hidden = update?.status !== "newer";
    newer.textContent = update?.status === "newer" ? UPDATE_WORDS.popover(update.version) : "";
    part("version-how").textContent =
      update === undefined ? CHECKED_WORDS.unknown : CHECKED_WORDS.compared;
  }
}
