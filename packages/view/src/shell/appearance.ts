import { applyLook, DEFAULT_LOOK, type Look, motionOn } from "../look/index.ts";
import { themeNamed } from "./look-of.ts";
import { DEFAULT_PREFERENCES, type Preferences, preferenceStore } from "./preferences.ts";

const DARK = "(prefers-color-scheme: dark)";
const REDUCED = "(prefers-reduced-motion: reduce)";

export class Appearance {
  #look: Look = DEFAULT_LOOK;
  #preferences: Preferences = DEFAULT_PREFERENCES;
  readonly #root: HTMLElement;
  readonly #changed: () => void;

  /**
   * The theme, the mode and the animation are chosen in the View menu (`view-menu.ts`), through the
   * preferences; `changed` is called each time what the board shows of them changed.
   */
  constructor(root: HTMLElement, changed: () => void = () => {}) {
    this.#root = root;
    this.#changed = changed;
    matchMedia(DARK).addEventListener("change", () => this.#apply());
    preferenceStore.subscribe((now) => {
      this.#preferences = now;
      this.#apply();
    });
    // Until the session says what is kept, the menu shows the defaults: never blank.
    this.#apply();
  }

  /** The token files' look arrived, or changed. */
  look(look: Look): void {
    this.#look = look;
    this.#apply();
  }

  /** The look now: the presets, and the themes the token files added. */
  get current(): Look {
    return this.#look;
  }

  /** What the user kept, or the defaults until the session says. */
  get preferences(): Preferences {
    return this.#preferences;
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
    this.#changed();
  }
}
