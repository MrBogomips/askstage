// The zoom control in the page frame's head (EXPERIENCE.md, section 1, "Page frame"; page contract,
// 5.8; threat model, T-4): zoom out, the percentage (a click goes back to 100%), zoom in, "Width" and
// "Whole page". The shell scales the page's frame as a whole and never reads or edits the page
// (AD-8): the frame keeps its box, lays the page out at box/scale and is drawn at the box's size.
//
// The scale is kept for each page file for as long as the board is loaded: a new revision of the
// page, or the user's coming back to it, finds the scale where it was. A plain question has no
// control. The size a page reports is only read when the user presses a fit (`zoom-model.ts`).
// A change of the scale is a move of the page: the holds on what the page handed over start again
// (`moved`), and nothing here moves Postpone, Decline… or Links, which stand at the bar's right.

import { part } from "./dom.ts";
import {
  atEnd,
  canFit,
  fitted,
  HOME,
  homed,
  loaded,
  reported,
  stepped,
  ZOOM_HOME,
  type ZoomState,
} from "./zoom-model.ts";

export type ZoomHooks = {
  /** The scale changed: the page moved under the user's pointer, so the holds start again. */
  readonly moved: () => void;
};

/** Why "Width" and "Whole page" are off, in the tooltip and in the name. */
export const NO_SIZE_REASON = "This page does not report its size";

const FIT_WORDS = {
  width: { on: "Fit the width", name: "zoom-width" },
  page: { on: "Fit the whole page", name: "zoom-whole" },
} as const;

export class PageZoom {
  readonly #hooks: ZoomHooks;
  readonly #states = new Map<string, ZoomState>();
  #file: string | undefined;

  constructor(hooks: ZoomHooks) {
    this.#hooks = hooks;
    const press = (name: string, run: (state: ZoomState) => ZoomState): void => {
      part(name).addEventListener("click", () => this.#change(run));
    };
    press("zoom-out", (state) => stepped(state, -1));
    press("zoom-in", (state) => stepped(state, 1));
    press("zoom-percent", homed);
    for (const kind of ["width", "page"] as const) {
      const button = part(FIT_WORDS[kind].name);
      button.addEventListener("click", () => {
        if (button.getAttribute("aria-disabled") === "true") return;
        this.#change((state) => fitted(state, kind, this.#box()));
      });
    }
  }

  /** The scale of the page shown, in percent, or undefined with no page frame. */
  get percent(): number | undefined {
    return this.#file === undefined ? undefined : this.#stateOf(this.#file).percent;
  }

  /**
   * A frame of `file` was loaded and shown: the control appears, at the scale this page was left
   * at, with no size until the page reports one.
   */
  loaded(file: string): void {
    this.#file = file;
    this.#states.set(file, loaded(this.#stateOf(file)));
    part("zoom").hidden = false;
    this.#draw();
  }

  /** No page frame is shown (a plain question, a page loading): the control goes, the scale is not drawn. */
  hide(): void {
    this.#file = undefined;
    part("zoom").hidden = true;
    this.#apply(ZOOM_HOME);
  }

  /** The frame of the page shown reported a size: kept, and nothing else changes. */
  report(size: { readonly width: number; readonly height: number }): void {
    if (this.#file === undefined) return;
    const before = this.#stateOf(this.#file);
    this.#states.set(this.#file, reported(before, size));
    // A flood of sizes changes only what is kept; the controls are drawn when a fit turns on.
    if (!canFit(before)) this.#drawFits();
  }

  #stateOf(file: string): ZoomState {
    return this.#states.get(file) ?? HOME;
  }

  /** The frame's box before the scale: the page body's inside, whatever the frame's own size. */
  #box(): { width: number; height: number } {
    const body = part("page-body");
    return { width: body.clientWidth, height: body.clientHeight };
  }

  #change(run: (state: ZoomState) => ZoomState): void {
    if (this.#file === undefined) return;
    const before = this.#stateOf(this.#file);
    const after = run(before);
    this.#states.set(this.#file, after);
    this.#draw();
    if (after.percent !== before.percent) this.#hooks.moved();
  }

  #draw(): void {
    const state = this.#file === undefined ? HOME : this.#stateOf(this.#file);
    this.#apply(state.percent);
    const percent = part("zoom-percent");
    percent.textContent = `${state.percent}%`;
    const home = state.percent === ZOOM_HOME;
    percent.dataset.tip = "Back to 100%";
    percent.setAttribute("aria-label", home ? "Zoom 100%" : `Zoom ${state.percent}%, back to 100%`);
    for (const [name, way] of [
      ["zoom-out", -1],
      ["zoom-in", 1],
    ] as const) {
      part(name).setAttribute("aria-disabled", String(atEnd(state, way)));
    }
    this.#drawFits();
  }

  #drawFits(): void {
    const state = this.#file === undefined ? HOME : this.#stateOf(this.#file);
    for (const kind of ["width", "page"] as const) {
      const button = part(FIT_WORDS[kind].name);
      const off = !canFit(state);
      const words = off ? `${FIT_WORDS[kind].on}: ${NO_SIZE_REASON}` : FIT_WORDS[kind].on;
      button.setAttribute("aria-disabled", String(off));
      button.setAttribute("aria-label", words);
      button.dataset.tip = off ? NO_SIZE_REASON : FIT_WORDS[kind].on;
    }
  }

  /** Scales the frame: a layout size of box/scale, drawn at the box's size (`shell.css`). */
  #apply(percent: number): void {
    const body = part("page-body");
    if (percent === ZOOM_HOME) {
      delete body.dataset.zoomed;
      body.style.removeProperty("--zoom");
    } else {
      body.dataset.zoomed = "";
      body.style.setProperty("--zoom", String(percent / 100));
    }
  }
}
