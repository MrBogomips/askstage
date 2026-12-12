// The enlarged view (EXPERIENCE.md, "Links", 11; DESIGN.md, the Markdown view; Issue #197): the file
// the reference pane shows, in a large modal dialog of its own, at a reading width. It is one
// container more of the one view, as the pane and the dialog are: the head, the body and the bar are
// moved into it, so there is no second renderer and no second set of controls. The dialog holds the
// head, and under it the document with its bar and a side column that the talk with the agent uses
// (`talk.ts`). This holds the container's state and nothing of the document. A modal takes the page's
// input away from it, so the view tells the shell when it opens and when it closes (threat model, T-4).

import { el } from "../dom.ts";
import { leavePage } from "../leave-page.ts";

const TITLE_ID = "as-doc-title";

export type EnlargedDeps = {
  /** Escape: the dialog is not closed by the browser, the view brings the content back and closes it. */
  readonly cancelled: () => void;
  /** The dialog closed by another way than `hide` (a close from the shell): the content goes back. */
  readonly closed: () => void;
};

export class Enlarged {
  readonly dialog: HTMLDialogElement;
  /** Where the document and its bar stand, beside the side column. */
  readonly main: HTMLElement;
  /** The column at the right of the document: the chat and the threads. */
  readonly side: HTMLElement;
  readonly #deps: EnlargedDeps;
  #quiet = 0;

  constructor(deps: EnlargedDeps) {
    this.#deps = deps;
    this.main = el("div", { class: "as-big-main" });
    this.side = el("aside", { class: "as-big-side", "aria-label": "Talk to the agent" });
    this.dialog = el(
      "dialog",
      {
        "data-shell": "links-doc-big",
        class: "as-dialog as-doc as-doc-big",
        "aria-labelledby": TITLE_ID,
      },
      el("div", { class: "as-big-split" }, this.main, this.side),
    );
    // The browser would close the dialog and the head would be left in it: the view does it.
    this.dialog.addEventListener("cancel", (event) => {
      event.preventDefault();
      this.#deps.cancelled();
    });
    this.dialog.addEventListener("close", () => {
      if (this.#quiet > 0) {
        this.#quiet -= 1;
        return;
      }
      this.#deps.closed();
    });
  }

  get isOpen(): boolean {
    return this.dialog.open;
  }

  /** Takes the head, the body and the bar, and shows the dialog over the board. */
  show(head: HTMLElement, body: HTMLElement, bar: HTMLElement): void {
    if (this.dialog.parentElement === null) document.body.append(this.dialog);
    this.dialog.prepend(head);
    this.main.replaceChildren(body, bar);
    if (!this.dialog.open) {
      leavePage();
      this.dialog.showModal();
    }
  }

  /** Closes the dialog without telling the view: the view moves the content out itself. */
  hide(): void {
    if (!this.dialog.open) return;
    this.#quiet += 1;
    this.dialog.close();
  }
}
