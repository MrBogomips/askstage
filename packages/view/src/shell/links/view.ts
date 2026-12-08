// The Markdown view (EXPERIENCE.md, "Links", 5; page contract, 3.1, claims F3, F4, F8; threat model,
// T-16): a Markdown file of the project read in the board. "Read here" in the Links dialog opens it
// over the dialog, which stays under it. The view asks the session process for the file's text
// (`read`, by the link's number), shows it through the builder, and keeps nothing of it: Reload reads
// it again. It makes no other request than `read` and, for "Open in its application", `open`.
//
// It is a modal `dialog`, closed by its button or by Escape, and the board is told in the same task,
// so the holds of T-4 start again at once; the Links dialog is drawn again from the current links
// once the view has closed, with the focus on the link's "Read here". A reply that comes after the
// view closed, or for an earlier read, is dropped. "Open in its application" is held for a second
// from the view's opening, as the rows and the bar are (`hold.ts`): the view rises where "Read
// here" was pressed, and a second click of a double click lands on it.

import type { BoardLink } from "@askstage/contract";
import type { Reply } from "../connection.ts";
import { el } from "../dom.ts";
import { type BarSaying, hideBar, sayingFor, showBar } from "./bar.ts";
import { Hold, type HoldClock } from "./hold.ts";
import { renderMarkdown } from "./markdown.ts";
import { clear, openOutcome, say } from "./outcome.ts";
import type { Headings } from "./slug.ts";
import { OPEN_IN_APP, READ_OFFLINE, READING, RELOAD, readRefusal } from "./words.ts";

export type MarkdownViewDeps = {
  /** Asks the session process for the text of the file the link `key` names (the board request `read`). */
  readonly read: (key: number) => Promise<Reply>;
  /** Asks the session process to open that file in its application (the board request `open`). */
  readonly open: (key: number) => Promise<Reply>;
  /** Called after the view closed, whatever closed it: it may have covered the answers bar. */
  readonly overlayClosed: () => void;
  /** Whether the board is reached over the network, where no file is opened. */
  readonly network: () => boolean;
  /** The view closed over the Links dialog: that dialog is drawn again, the focus on this link. */
  readonly back: (key: number) => void;
  /** The time the hold on the bar's control reads; the system's by default. */
  readonly clock?: HoldClock;
};

const TITLE_ID = "as-doc-title";

export class MarkdownView {
  readonly #deps: MarkdownViewDeps;
  /** The hold on "Open in its application": a second from the view's opening (T-16, F7). */
  readonly #hold: Hold;
  #link: BoardLink | undefined;
  #dialog: HTMLDialogElement | undefined;
  #title: HTMLElement | undefined;
  #file: HTMLElement | undefined;
  #body: HTMLElement | undefined;
  #bar: HTMLElement | undefined;
  #outcome: HTMLElement | undefined;
  #reload: HTMLButtonElement | undefined;
  #openApp: HTMLButtonElement | undefined;
  #close: HTMLButtonElement | undefined;
  #headings: Headings | undefined;
  /** The link of the document that raised the bar: Dismiss gives the focus back to it. */
  #pressed: Element | null = null;
  /** The number of the read in flight that counts; an answer to any other is dropped. */
  #reads = 0;
  /**
   * The number of this opening of the view; an answer to "Open in its application" for any other is
   * dropped. A Reload does not change it: an opening is not a read.
   */
  #shown = 0;
  /** The board heard that this opening closed, and the Links dialog was told: once for each. */
  #told = true;
  #backed = true;

  constructor(deps: MarkdownViewDeps) {
    this.#deps = deps;
    this.#hold = new Hold(deps.clock);
  }

  get isOpen(): boolean {
    return this.#dialog?.open === true;
  }

  /** Opens the view on a Markdown link and reads its file. */
  open(link: BoardLink): void {
    const dialog = this.#dialog ?? this.#make();
    if (dialog.open) return;
    this.#link = link;
    this.#shown += 1;
    this.#told = false;
    this.#backed = false;
    this.#title?.replaceChildren(el("bdi", {}, link.name));
    this.#file?.replaceChildren(el("bdi", {}, link.file ?? ""));
    // Over the network no control for it is made at all.
    if (this.#openApp !== undefined && this.#close !== undefined) {
      this.#openApp.disabled = false;
      if (this.#deps.network()) {
        this.#openApp.remove();
        this.#hold.clear();
      } else {
        this.#close.before(this.#openApp);
        // The view rose where "Read here" was pressed: a second click aimed at it lands on this.
        this.#hold.start([this.#openApp]);
      }
    }
    if (this.#outcome !== undefined) clear(this.#outcome);
    if (this.#bar !== undefined) hideBar(this.#bar);
    dialog.showModal();
    // The modal's own focus would land on a control and scroll a small window to it.
    dialog.scrollTop = 0;
    this.#title?.focus({ preventScroll: true });
    this.#read(0);
  }

  /**
   * Closes the view for a board that ended or lost all its links: the board is told, and the Links
   * dialog, which closes with it, is not brought back.
   */
  shut(): void {
    if (!this.isOpen) return;
    this.#backed = true;
    this.#dialog?.close();
    this.#tell();
  }

  #tell(): void {
    if (this.#told) return;
    this.#told = true;
    this.#shown += 1;
    this.#reads += 1;
    this.#deps.overlayClosed();
  }

  /** Once the view has closed: the Links dialog is drawn again, the focus on this link's row. */
  #back(): void {
    if (this.#backed || this.#link === undefined) return;
    this.#backed = true;
    this.#deps.back(this.#link.key);
  }

  // ---- The document ----

  /** Reads the file again; `keep` is the offset the new text is shown at, where it reaches. */
  #read(keep: number): void {
    const link = this.#link;
    const body = this.#body;
    if (link === undefined || body === undefined) return;
    this.#reads += 1;
    const mine = this.#reads;
    this.#headings = undefined;
    if (this.#bar !== undefined) hideBar(this.#bar);
    if (this.#reload !== undefined) this.#reload.disabled = true;
    body.replaceChildren(el("p", { class: "as-doc-trouble", role: "status" }, READING));
    void this.#deps.read(link.key).then((reply) => {
      if (mine !== this.#reads) return;
      if (this.#reload !== undefined) this.#reload.disabled = false;
      this.#show(reply, link.key, keep);
    });
  }

  #show(reply: Reply, key: number, keep: number): void {
    const body = this.#body;
    if (body === undefined) return;
    if (reply.type === "document" && reply.key === key) {
      const rendered = renderMarkdown(reply.text, (target) => this.#linkPressed(target));
      this.#headings = rendered.headings;
      body.replaceChildren(...rendered.nodes);
      body.scrollTop = keep;
      return;
    }
    const why =
      reply.type === "offline"
        ? READ_OFFLINE
        : readRefusal(reply.type === "refused" ? reply.reason : "unexpected", this.#deps.network());
    body.replaceChildren(el("p", { class: "as-doc-trouble", role: "status" }, why));
  }

  /** A link of the document was pressed: a heading of the document is scrolled to, anything else raises the bar. */
  #linkPressed(target: string): void {
    const bar = this.#bar;
    if (bar === undefined) return;
    this.#pressed = document.activeElement;
    if (target.startsWith("#")) {
      const heading = this.#headings?.find(target);
      if (heading !== undefined) {
        hideBar(bar);
        heading.scrollIntoView();
        heading.focus({ preventScroll: true });
        return;
      }
      this.#raiseBar({ kind: "no-heading", target });
      return;
    }
    this.#raiseBar(sayingFor(target));
  }

  #raiseBar(saying: BarSaying): void {
    if (this.#bar === undefined) return;
    showBar(this.#bar, saying, () => this.#dismissed(), this.#deps.clock).focus({
      preventScroll: true,
    });
  }

  #dismissed(): void {
    if (this.#bar !== undefined) hideBar(this.#bar);
    const back = this.#pressed;
    (back?.isConnected === true ? (back as HTMLElement) : this.#body)?.focus({
      preventScroll: true,
    });
  }

  // ---- Open in its application ----

  async #openFile(): Promise<void> {
    const link = this.#link;
    const button = this.#openApp;
    const outcome = this.#outcome;
    if (link === undefined || button === undefined || outcome === undefined || button.disabled) {
      return;
    }
    button.disabled = true;
    clear(outcome);
    const mine = this.#shown;
    const reply = await this.#deps.open(link.key);
    // The view closed, or closed and opened again, meanwhile: the answer is for a screen that is
    // gone (`open` gives the control back for the new opening). A Reload is not that: the file is
    // the same, so the control is given back and the outcome shown.
    if (!this.isOpen || mine !== this.#shown) return;
    button.disabled = false;
    const told = openOutcome(reply, link.file ?? "");
    say(outcome, told.words, told.outcome);
  }

  // ---- The dialog ----

  #make(): HTMLDialogElement {
    const title = el("h2", { id: TITLE_ID, class: "as-dialog-title as-doc-title", tabindex: "-1" });
    const file = el("p", { class: "as-doc-file" });
    const reload = el(
      "button",
      { type: "button", class: "as-btn", "data-action": "reload" },
      RELOAD,
    );
    const openApp = el(
      "button",
      { type: "button", class: "as-btn", "data-action": "open" },
      OPEN_IN_APP,
    );
    const close = el(
      "button",
      { "data-shell": "links-doc-close", class: "as-btn", type: "button" },
      "Close",
    );
    const outcome = el("p", { class: "as-link-outcome", role: "status" });
    const body = el("div", {
      class: "as-doc-body",
      tabindex: "0",
      role: "region",
      "aria-labelledby": TITLE_ID,
    });
    const bar = el("div", { class: "as-doc-bar", role: "status", hidden: "" });
    const dialog = el(
      "dialog",
      { "data-shell": "links-doc", class: "as-dialog as-doc", "aria-labelledby": TITLE_ID },
      el(
        "div",
        { class: "as-doc-head" },
        title,
        file,
        el("div", { class: "as-doc-actions" }, reload, openApp, close),
        outcome,
      ),
      body,
      bar,
    );
    reload.addEventListener("click", () => {
      if (!reload.disabled) this.#read(body.scrollTop);
    });
    openApp.addEventListener("click", (event) => {
      if (!this.#hold.blocks(event)) void this.#openFile();
    });
    // The board hears of the close in the same task as the click or the key, not at the dialog's
    // `close` event, which the browser queues: Send must be held from the moment the view goes.
    close.addEventListener("click", () => {
      dialog.close();
      this.#tell();
      this.#back();
    });
    dialog.addEventListener("cancel", () => this.#tell());
    // Escape, Close or a close from the shell: the Links dialog comes back once the view is closed.
    dialog.addEventListener("close", () => {
      this.#tell();
      this.#back();
    });
    document.body.append(dialog);
    this.#dialog = dialog;
    this.#title = title;
    this.#file = file;
    this.#body = body;
    this.#bar = bar;
    this.#outcome = outcome;
    this.#reload = reload;
    this.#openApp = openApp;
    this.#close = close;
    return dialog;
  }
}
