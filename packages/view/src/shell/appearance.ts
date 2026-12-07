import { applyLook, DEFAULT_LOOK, type Look, motionOn } from "../look/index.ts";
import { el, part } from "./dom.ts";
import { themeNamed } from "./look-of.ts";
import { DEFAULT_PREFERENCES, type Preferences, preferenceStore } from "./preferences.ts";

const DARK = "(prefers-color-scheme: dark)";
const REDUCED = "(prefers-reduced-motion: reduce)";

export class Appearance {
  #look: Look = DEFAULT_LOOK;
  #preferences: Preferences = DEFAULT_PREFERENCES;
  readonly #root: HTMLElement;

  constructor(root: HTMLElement) {
    this.#root = root;
    const theme = part<HTMLSelectElement>("theme");
    theme.addEventListener("change", () => void preferenceStore.set({ theme: theme.value }));
    part("mode").addEventListener(
      "click",
      () => void preferenceStore.set({ mode: this.mode === "dark" ? "light" : "dark" }),
    );
    matchMedia(DARK).addEventListener("change", () => this.#apply());
    preferenceStore.subscribe((now) => {
      this.#preferences = now;
      this.#apply();
    });
    // Until the session says what is kept, the controls show the defaults: never blank.
    this.#apply();
  }

  /** The token files' look arrived, or changed. */
  look(look: Look): void {
    this.#look = look;
    this.#apply();
  }

  /** The mode shown: the user's, or the system's when the user left it to the system. */
  get mode(): "dark" | "light" {
    const { mode } = this.#preferences;
    return mode === "system" ? (matchMedia(DARK).matches ? "dark" : "light") : mode;
  }

  /**
   * Whether anything may move: not when the preference or a token file says off, nor when the
   * system asks for reduced motion (DESIGN.md, section 5; Issue #4).
   */
  get animate(): boolean {
    const on = this.#look.animation && this.#preferences.animation === "on";
    return motionOn(on, matchMedia(REDUCED).matches);
  }

  #apply(): void {
    const chosen = themeNamed(this.#look, this.#preferences.theme);
    const animation = this.#look.animation && this.#preferences.animation === "on";
    applyLook(this.#root, { ...this.#look, animation }, { theme: chosen.id, mode: this.mode });
    const select = part<HTMLSelectElement>("theme");
    select.replaceChildren(
      ...this.#look.themes.map((theme) => el("option", { value: theme.name }, theme.name)),
    );
    select.value = chosen.name;
    const mode = part("mode");
    const other = this.mode === "dark" ? "Light" : "Dark";
    mode.textContent = other;
    mode.setAttribute("aria-label", `Switch to ${other.toLowerCase()} mode`);
  }
}
