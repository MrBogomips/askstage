// The links of the ask, in the shell: the control in the page's head and the Links dialog it opens
// (EXPERIENCE.md, section 1, "Page frame", and "Links"). The shell hands in the board's document and
// the questions in view each time it draws; this shows the control with the number of links the
// dialog will list, and keeps the dialog in step with them.

import type { BoardDocument, BoardLink } from "@askstage/contract";
import type { Reply } from "../connection.ts";
import { part } from "../dom.ts";
import { LinksDialog } from "./dialog.ts";
import { drawLinksControl, hideLinksControl } from "./head.ts";
import { linkCount, linkGroupsOf } from "./model.ts";

export type LinksDeps = {
  /** Asks the session process to open the file the link `key` names (the board request `open`). */
  readonly open: (key: number) => Promise<Reply>;
  /** Called after the dialog or the Markdown view closed, whatever closed it (threat model, T-4). */
  readonly overlayClosed: () => void;
  /** Whether the board is reached over the network, where no file is opened. */
  readonly network: () => boolean;
  /** "Read here": the Markdown view, which draws over the dialog. */
  readonly readHere: (link: BoardLink) => void;
};

export class Links {
  readonly #dialog: LinksDialog;
  readonly #control: HTMLElement;
  #ended = false;

  constructor(deps: LinksDeps) {
    this.#dialog = new LinksDialog(deps);
    this.#control = part("links-open");
    this.#control.addEventListener("click", () => this.#dialog.open());
  }

  /** The Links dialog, for the view that opens over it. */
  get dialog(): LinksDialog {
    return this.#dialog;
  }

  /** Draws the control and the dialog for the ask and the questions in view `shown`. */
  render(document: BoardDocument, shown: readonly string[]): void {
    if (this.#ended) return;
    const groups = linkGroupsOf(document, shown);
    drawLinksControl(this.#control, linkCount(groups));
    this.#dialog.update(groups);
  }

  /** The board ended in this tab: an ended board has no links to open. */
  ended(): void {
    this.#ended = true;
    this.#dialog.update([]);
    hideLinksControl(this.#control);
  }
}
