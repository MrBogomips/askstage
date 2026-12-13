// The links of the ask, in the shell: the control in the page's head and the Links dialog it opens
// (EXPERIENCE.md, section 1, "Page frame", and "Links"). The shell hands in the board's document and
// the questions in view each time it draws; this shows the control with the number of links the
// dialog will list, and keeps the dialog in step with them.

import {
  type BoardDocument,
  type BoardLink,
  kindReadsHere,
  type LinkLines,
} from "@askstage/contract";
import type { ThreadItem } from "../chat-model.ts";
import type { Reply, Request } from "../connection.ts";
import { part } from "../dom.ts";
import { Citations } from "./cite.ts";
import { LinksDialog } from "./dialog.ts";
import { drawLinksControl, hideLinksControl } from "./head.ts";
import type { HoldClock } from "./hold.ts";
import { linkCount, linkGroupsOf } from "./model.ts";
import type { PaneDeps } from "./pane.ts";
import { MarkdownView } from "./view.ts";
import type { Words } from "./words.ts";

export type LinksDeps = {
  /** Asks the session process to open the file the link `key` names (the board request `open`). */
  readonly open: (key: number) => Promise<Reply>;
  /** Called after the dialog or the Markdown view closed, whatever closed it (threat model, T-4). */
  readonly overlayClosed: () => void;
  /** Whether the board is reached over the network, where no file is opened. */
  readonly network: () => boolean;
  /**
   * Asks the session process for the text of the Markdown file the link `key` names (the board
   * request `read`); with `via`, of the file the targets lead to from it.
   */
  readonly read: (key: number, via?: readonly string[]) => Promise<Reply>;
  /** Asks for a picture the document at the end of `via` names with `target` (the board request `picture`). */
  readonly picture: (
    key: number,
    via: readonly string[] | undefined,
    target: string,
  ) => Promise<Reply>;
  /** The line under the page's head: what a citation's direct opening did; none clears it (Issue #162). */
  readonly said: (words: Words | undefined, outcome?: "asked" | "refused") => void;
  /** A citation's link was replaced by the agent since the question was drawn: draw it again. */
  readonly replaced: () => void;
  /** The pane beside the question (Issue #163); without it the Markdown view is the dialog. */
  readonly pane?: PaneDeps;
  /** Says words in the live region beside the pane, where a page's citation leaves the focus in the page. */
  readonly announce?: (words: string) => void;
  /** The user closed a reference or a Links dialog that a page's citation opened (Issue #253). */
  readonly pageClosed?: () => void;
  /** The view's dialog closed (under 700 px): the page's citations are held again. */
  readonly viewClosed?: () => void;
  /** The time the holds on the controls read; the system's by default. */
  readonly clock?: HoldClock;
  /**
   * What the talk with the agent in the enlarged view needs of the board (Issue #197); without it
   * the enlarged view has no column.
   */
  readonly talk?: {
    readonly request: (request: Request) => Promise<Reply>;
    /** The session is closed or the board ended: nothing can be said to the agent. */
    readonly closed: () => boolean;
    /** A question's number in the list. */
    readonly numberOf: (questionId: string) => number | undefined;
  };
};

export class Links {
  readonly #dialog: LinksDialog;
  readonly #view: MarkdownView;
  readonly #control: HTMLElement;
  readonly #cite: Citations;
  #ended = false;
  /** The number of links the head's control shows: the pane's way back names it. */
  #count = 0;
  /** The pane was opened from the Links dialog, which went for it: closing the pane brings the list back. */
  #fromList = false;

  constructor(deps: LinksDeps) {
    // Under 700 px the view draws over the dialog, which stays open under it; when it closes it
    // brings the dialog back. From 700 px the view is the pane, the dialog goes for it, and the
    // pane's way back or its Close draws the dialog again at this link.
    this.#dialog = new LinksDialog({
      ...deps,
      readHere: (link) => {
        if (this.#view.paneUsable) {
          // A pane already open keeps the way back it had (the list, or the citation's focus).
          if (!this.#view.inPane) this.#fromList = true;
          this.#dialog.dismiss();
        }
        this.#view.open(link);
      },
    });
    this.#view = new MarkdownView({
      read: deps.read,
      picture: deps.picture,
      open: deps.open,
      overlayClosed: deps.overlayClosed,
      network: deps.network,
      ...(deps.clock === undefined ? {} : { clock: deps.clock }),
      ...(deps.pane === undefined ? {} : { pane: deps.pane }),
      ...(deps.announce === undefined ? {} : { announce: deps.announce }),
      ...(deps.pageClosed === undefined ? {} : { pageClosed: deps.pageClosed }),
      ...(deps.viewClosed === undefined ? {} : { viewClosed: deps.viewClosed }),
      ...(deps.talk === undefined ? {} : { talk: deps.talk }),
      linksCount: () => this.#count,
      showLinks: (key) => {
        this.#fromList = false;
        this.#dialog.reopenAt(key);
      },
      back: (key) => {
        if (!this.#fromList) {
          this.#dialog.backFromView(key);
          return;
        }
        this.#fromList = false;
        this.#dialog.reopenAt(key);
      },
    });
    this.#cite = new Citations({
      open: deps.open,
      network: deps.network,
      readHere: (link, cited) => this.#view.open(link, cited),
      showInLinks: (key) => this.#dialog.open(key),
      said: deps.said,
      replaced: deps.replaced,
      ...(deps.clock === undefined ? {} : { clock: deps.clock }),
    });
    this.#control = part("links-open");
    this.#control.addEventListener("click", () => this.#dialog.open());
  }

  /** The citations a plain question's text and descriptions draw (Issue #162). */
  get citations(): Citations {
    return this.#cite;
  }

  /** The Links dialog. */
  get dialog(): LinksDialog {
    return this.#dialog;
  }

  /** The Markdown view, which "Read here" opens over the dialog. */
  get view(): MarkdownView {
    return this.#view;
  }

  /**
   * A page's citation of `link` (Issue #165), after the shell has checked the user's act: a Markdown
   * or source file is read beside the question (the dialog under 700 px), a web address or a document
   * is shown in the Links dialog and nothing more. Both are marked as the page's. Nothing here asks the
   * session process to open anything.
   */
  fromPage(link: BoardLink, place: { anchor?: string; lines?: LinkLines }): void {
    if (kindReadsHere(link.kind)) this.#view.open(link, place, true);
    else this.#dialog.open(link.key, true);
  }

  /** Draws the control and the dialog for the ask and the questions in view `shown`. */
  render(document: BoardDocument, shown: readonly string[]): void {
    if (this.#ended) return;
    const groups = linkGroupsOf(document, shown);
    this.#count = linkCount(groups);
    drawLinksControl(this.#control, this.#count);
    if (!this.#view.isOpen) this.#fromList = false;
    // With no link left there is nothing to bring back: the view closes with the dialog.
    if (linkCount(groups) === 0) this.#view.shut();
    this.#dialog.update(groups);
  }

  /** The board's thread of messages changed: the chat and the threads of the enlarged view follow (Issue #197). */
  threadChanged(thread: readonly ThreadItem[]): void {
    this.#view.threadChanged(thread);
  }

  /** The board ended in this tab: an ended board has no links to open. */
  ended(): void {
    this.#ended = true;
    this.#view.shut();
    this.#dialog.update([]);
    hideLinksControl(this.#control);
  }
}
