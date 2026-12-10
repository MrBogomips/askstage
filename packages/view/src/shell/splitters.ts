// The splitters between the list, the main area and the chat (FR-8; EXPERIENCE.md, Resizing): moved
// with the pointer or with the Left and Right keys, 16 px a press. A width is shown while it moves
// and kept when the move ends: on pointer up, or a moment after the last key (shell-seams.md, section 5).

import { part } from "./dom.ts";
import { PREFERENCE_LIMITS, type Preferences } from "./preferences.ts";
import { type Area, clampWidth, MAIN_MIN_PX } from "./widths.ts";

export const KEY_STEP_PX = 16;
export const KEY_SAVE_MS = 400;
const PARTS = { rail: "list-splitter", chat: "chat-splitter" } as const;
const PROPERTIES = {
  rail: ["--as-rail-width", "--list-width"],
  chat: ["--as-chat-width", "--chat-width"],
} as const;
/** The rail grows to the right of its splitter's start, the chat to the left. */
const DIRECTION = { rail: 1, chat: -1 } as const;

export class Splitters {
  #widths: Preferences["widths"];
  readonly #save: (widths: Partial<Preferences["widths"]>) => void;
  /** One pending save per area: a key on one splitter drops no save of the other. */
  readonly #saveTimers: Partial<Record<Area, ReturnType<typeof setTimeout>>> = {};

  constructor(
    widths: Preferences["widths"],
    save: (widths: Partial<Preferences["widths"]>) => void,
  ) {
    this.#widths = widths;
    this.#save = save;
    for (const area of ["rail", "chat"] as const) this.#wire(area);
    this.show(widths);
  }

  /** Shows the kept widths, as far as the window leaves room for them. */
  show(widths: Preferences["widths"]): void {
    this.#widths = widths;
    for (const area of ["rail", "chat"] as const) this.#apply(area, widths[area]);
  }

  /** The window changed: the widths as they are now, as far as it leaves room for them. */
  refit(): void {
    for (const area of ["rail", "chat"] as const) this.#apply(area, this.#widths[area]);
  }

  /** What is left for `area` once the main area and the other side have theirs. */
  #room(area: Area): number {
    const other = area === "rail" ? "chat" : "list";
    const work = part("work").getBoundingClientRect().width;
    // Not laid out yet: no limit but the area's own range.
    if (work === 0) return Number.POSITIVE_INFINITY;
    const otherWidth = part(other).getBoundingClientRect().width;
    // The reference pane, when it is open, has its width too (zero while it is hidden).
    const refWidth =
      document.querySelector('[data-shell="ref"]')?.getBoundingClientRect().width ?? 0;
    return Math.max(work - otherWidth - refWidth - MAIN_MIN_PX, 0);
  }

  #apply(area: Area, wanted: number): number {
    const width = clampWidth(area, wanted, this.#room(area));
    for (const property of PROPERTIES[area])
      document.body.style.setProperty(property, `${width}px`);
    const splitter = part(PARTS[area]);
    splitter.setAttribute("aria-valuenow", String(width));
    return width;
  }

  #wire(area: Area): void {
    const splitter = part(PARTS[area]);
    const { min, max } = PREFERENCE_LIMITS.widths[area];
    splitter.setAttribute("aria-valuemin", String(min));
    splitter.setAttribute("aria-valuemax", String(max));
    splitter.addEventListener("pointerdown", (down) => {
      if (down.button !== 0) return;
      down.preventDefault();
      splitter.setPointerCapture(down.pointerId);
      // A drag takes over from the keys: their pending save would bring an older width back.
      const keyed = this.#saveTimers[area] !== undefined;
      clearTimeout(this.#saveTimers[area]);
      this.#saveTimers[area] = undefined;
      // From the width the area has now, which a narrow window may hold under the kept one.
      const from = Number(splitter.getAttribute("aria-valuenow")) || this.#widths[area];
      let now = from;
      let moved = false;
      const move = (event: PointerEvent): void => {
        moved = true;
        now = this.#apply(area, from + DIRECTION[area] * (event.clientX - down.clientX));
      };
      const up = (): void => {
        splitter.removeEventListener("pointermove", move);
        splitter.removeEventListener("pointerup", up);
        splitter.removeEventListener("pointercancel", up);
        // A press without a move changes nothing; what the keys set before it is still saved.
        if (moved) this.#keep(area, now);
        else if (keyed) this.#save({ [area]: this.#widths[area] });
      };
      splitter.addEventListener("pointermove", move);
      splitter.addEventListener("pointerup", up);
      splitter.addEventListener("pointercancel", up);
    });
    splitter.addEventListener("keydown", (event) => {
      const step = event.key === "ArrowLeft" ? -1 : event.key === "ArrowRight" ? 1 : 0;
      if (step === 0) return;
      event.preventDefault();
      const width = this.#apply(area, this.#widths[area] + DIRECTION[area] * step * KEY_STEP_PX);
      this.#widths = { ...this.#widths, [area]: width };
      clearTimeout(this.#saveTimers[area]);
      this.#saveTimers[area] = setTimeout(() => {
        this.#saveTimers[area] = undefined;
        this.#save({ [area]: width });
      }, KEY_SAVE_MS);
    });
  }

  #keep(area: Area, width: number): void {
    if (width === this.#widths[area]) return;
    this.#widths = { ...this.#widths, [area]: width };
    this.#save({ [area]: width });
  }
}
