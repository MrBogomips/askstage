// The tooltip of detail (Issue #196; DESIGN.md, "Citation"): one box that says what a link is, in the
// shell's own words and from the link alone, on pointer hover and on keyboard focus. It is one element
// the owner makes in its host (the board's body, or a dialog, which draws above everything else), set
// to the content of the link in view and placed beside the control, in the window, so no scrolling
// box of the question cuts it. Its text is set as text: nothing in it is markup, and it takes no input.
// Escape hides it and goes on to whatever it closes, since the key is read and never stopped.

import { el } from "../dom.ts";

/** What the tooltip says: a title, the parts under it (key and value) and where the link opens. */
export type TipContent = {
  readonly title: string;
  readonly parts: readonly (readonly [string, string])[];
  readonly opens: string;
};

const GAP = 6;
const MARGIN = 8;

export class Tip {
  readonly #host: () => HTMLElement;
  readonly #id: string;
  #box: HTMLElement | undefined;

  /** `host` is where the box lives, read when it is first shown; `id` is what a control's `aria-describedby` names. */
  constructor(host: () => HTMLElement, id: string) {
    this.#host = host;
    this.#id = id;
  }

  get id(): string {
    return this.#id;
  }

  /** Shows `content` beside `anchor`: under it, or over it when there is no room under. */
  show(anchor: HTMLElement, content: TipContent): void {
    const box = this.#make();
    box.replaceChildren(
      el("b", { class: "as-cite-tip-title" }, content.title),
      el(
        "dl",
        {},
        ...content.parts.flatMap(([key, value]) => [
          el("dt", {}, key),
          el("dd", {}, el("bdi", {}, value)),
        ]),
      ),
      el("div", { class: "as-cite-tip-how" }, content.opens),
    );
    box.hidden = false;
    this.#place(box, anchor.getBoundingClientRect());
  }

  hide(): void {
    if (this.#box !== undefined) this.#box.hidden = true;
  }

  /** Whether the box is showing. */
  get shown(): boolean {
    return this.#box !== undefined && !this.#box.hidden;
  }

  /**
   * Shows the tooltip for `anchor` when the pointer enters `trigger` or it takes the focus, and hides
   * it when the pointer leaves or the focus goes. `content` is read at the moment it shows.
   */
  bind(trigger: HTMLElement, anchor: HTMLElement, content: () => TipContent): void {
    const show = () => this.show(anchor, content());
    trigger.addEventListener("pointerenter", show);
    trigger.addEventListener("focusin", show);
    trigger.addEventListener("pointerleave", () => this.hide());
    trigger.addEventListener("focusout", () => this.hide());
  }

  #make(): HTMLElement {
    if (this.#box !== undefined) return this.#box;
    const box = el("div", {
      id: this.#id,
      class: "as-cite-tip",
      role: "tooltip",
      "data-shell": "link-tip",
      hidden: "",
    });
    this.#host().append(box);
    this.#box = box;
    document.addEventListener("keydown", (event) => {
      if (event.key === "Escape") this.hide();
    });
    document.addEventListener("scroll", () => this.hide(), true);
    return box;
  }

  #place(box: HTMLElement, anchor: DOMRect): void {
    const width = box.offsetWidth;
    const height = box.offsetHeight;
    const room = window.innerWidth - width - MARGIN;
    const left = Math.max(MARGIN, Math.min(anchor.left, room));
    const below = anchor.bottom + GAP;
    const above = anchor.top - GAP - height;
    const fits = below + height <= window.innerHeight - MARGIN || above < MARGIN;
    box.style.setProperty("left", `${Math.round(left)}px`);
    box.style.setProperty("top", `${Math.round(fits ? below : above)}px`);
  }
}
