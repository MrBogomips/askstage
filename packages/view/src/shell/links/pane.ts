// The reference pane (EXPERIENCE.md, "Layout" and "Links"; Issue #163): from 700 px wide the Markdown
// view is drawn in an `aside` of the shell's own, between the question and the chat, in place of
// the modal dialog it is under 700 px. The pane is one container of the one view: the view's head,
// body and bar are moved into it, so there is no second renderer and no second set of controls.
// This holds the container's state and nothing of the document. It is not modal: the question
// beside it stays usable, so it never takes the page's input away (threat model, T-4).

export type PaneDeps = {
  /** The shell's pane element, or none where the document has none: the view is the dialog then. */
  readonly element: () => HTMLElement | undefined;
  /** Whether the window is wide enough for a pane (700 px and over). */
  readonly wide: () => boolean;
  /** The pane opened or closed: the shell lays the sides out for it and starts the holds again. */
  readonly changed: (open: boolean) => void;
};

export class Pane {
  readonly #deps: PaneDeps;
  #open = false;

  constructor(deps: PaneDeps) {
    this.#deps = deps;
  }

  get isOpen(): boolean {
    return this.#open;
  }

  /** The pane is where the view goes now: the document has one and the window is wide enough. */
  get usable(): boolean {
    return this.#deps.element() !== undefined && this.#deps.wide();
  }

  /** The pane's element, for the keys and the focus. */
  get element(): HTMLElement | undefined {
    return this.#deps.element();
  }

  /** Shows `content` in the pane. */
  show(content: readonly HTMLElement[]): void {
    const element = this.#deps.element();
    if (element === undefined) return;
    element.replaceChildren(...content);
    element.hidden = false;
    const was = this.#open;
    this.#open = true;
    if (!was) this.#deps.changed(true);
  }

  /** Hides the pane and takes the content out of it. */
  hide(): void {
    const element = this.#deps.element();
    if (element !== undefined) {
      element.hidden = true;
      element.replaceChildren();
    }
    if (!this.#open) return;
    this.#open = false;
    this.#deps.changed(false);
  }
}
