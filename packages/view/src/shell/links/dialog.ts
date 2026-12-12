// The Links dialog (EXPERIENCE.md, "Links"; page contract, 3.1, claims F4, F5, F7, F8; threat
// model, T-16): the links of the questions in view and of the ask, each with its name as text, its
// kind and its whole target, then the controls its kind has. Nothing opens before the user presses
// one. The dialog is the shell's own, built like the legend: a modal `dialog`, closed by its button
// or by Escape, and the board is told of the close in the same task, so the holds of T-4 start
// again at once.
//
// It asks the session process for nothing but `open`, by a link's number, through the one function
// it is given; "Read here" goes to a function the Markdown view hands in. A reply that comes after
// the rows were drawn again is dropped: a number that is no longer on screen is never acted on. The
// rows are held for a second (`hold.ts`) from every drawing: when the dialog opens (the second click
// of a double click on the head's "Links"), when the agent changed the links (a click aimed at a row
// that was there) and when the Markdown view that covered the dialog closed (the second click of a
// double click on the view's Close) must not land on the row that is there now (T-16, F7).

import { type BoardLink, kindIsSource, kindReadsHere } from "@askstage/contract";
import type { Reply } from "../connection.ts";
import { el, part } from "../dom.ts";
import { markIcon } from "../icon.ts";
import { Hold, type HoldClock } from "./hold.ts";
import { identifyLink } from "./link-kind.ts";
import { type LinkGroup, linkCount, linkSignature, linkTargetOf } from "./model.ts";
import { clear, openOutcome, say } from "./outcome.ts";
import { Tip } from "./tip.ts";
import { tipContent } from "./tip-words.ts";
import { webAddressOf, webControl } from "./web-control.ts";
import {
  ASKED_BY_PAGE,
  KIND_WORDS,
  LINKS_CHANGED,
  NETWORK_NOTE,
  NOT_A_WEB_ADDRESS,
  OPEN_IN_APP,
  OTHER_HOST,
  READ_HERE,
} from "./words.ts";

/**
 * Moves the focus off the page's frame, to the head's Links control, before a dialog opens for a
 * page's citation (Issue #165; threat model, T-16). A modal dialog records the element that holds the
 * focus when it opens and gives the focus back to it when it closes (Firefox does; Chromium was
 * measured not to): were that the page's frame, the user's click on Close would hand the page the
 * focus together with a live user activation, which is all the page needs for its next citation.
 */
export const leavePage = (): void => {
  document.querySelector<HTMLElement>('[data-shell="links-open"]')?.focus({ preventScroll: true });
};

export type LinksDialogDeps = {
  /** Asks the session process to open the file the link `key` names; the one request the dialog makes. */
  readonly open: (key: number) => Promise<Reply>;
  /** Called after the dialog closed, whatever closed it: it may have covered the page's head line. */
  readonly overlayClosed: () => void;
  /** Whether the board is reached over the network, where no file is opened. */
  readonly network: () => boolean;
  /** "Read here": the Markdown view's seam. It draws over the dialog and calls `backFromView` on its close. */
  readonly readHere: (link: BoardLink) => void;
  /** The time the hold on the controls reads; the system's by default. */
  readonly clock?: HoldClock;
};

const TITLE_ID = "as-links-title";

export class LinksDialog {
  readonly #deps: LinksDialogDeps;
  readonly #hold: Hold;
  /** The tooltip of detail on a row's name (Issue #196): in the dialog, which draws over everything else. */
  readonly #tip = new Tip(() => this.#dialog ?? document.body, "as-link-tip");
  #groups: readonly LinkGroup[] = [];
  /** The signature of the links as the dialog last drew them; empty before the first drawing. */
  #drawn = "";
  #dialog: HTMLDialogElement | undefined;
  #body: HTMLElement | undefined;
  #title: HTMLElement | undefined;
  #changed: HTMLElement | undefined;
  /** "Asked by the page": shown while the dialog is up for a page's citation (Issue #165). */
  #origin: HTMLElement | undefined;
  #note: HTMLElement | undefined;
  /** The board heard that this opening closed: once for each. */
  #told = true;
  /**
   * The links changed since the user last looked at the rows: drawn behind the Markdown view that
   * covered the dialog, the line "These links changed" was not seen, and the view's close shows it.
   * Cleared when the view opens (what was drawn before it was seen) and at each opening.
   */
  #unseen = false;
  /** Closes the dialog made for a pane: its `close` event, which comes later, takes the focus nowhere. */
  #dismissed = 0;

  constructor(deps: LinksDialogDeps) {
    this.#deps = deps;
    this.#hold = new Hold(deps.clock);
  }

  get isOpen(): boolean {
    return this.#dialog?.open === true;
  }

  /**
   * The links of the questions in view and of the ask, as the board last said them. A dialog that
   * is open is drawn again when they differ from what it shows, and closes when there are none.
   */
  update(groups: readonly LinkGroup[]): void {
    this.#groups = groups;
    if (!this.isOpen) return;
    if (linkCount(groups) === 0) this.#closeEmpty();
    else if (linkSignature(groups) !== this.#drawn) {
      this.#unseen = true;
      this.#draw(true);
    }
  }

  /**
   * Opens the dialog at its top, the focus on its title, the rows as the links are now. With `key`
   * (a citation that opens nothing by itself, Issue #162) the row of that link is brought into view.
   * `byPage` marks the dialog as asked for by a page's citation; every other opening clears the mark.
   */
  open(key?: number, byPage = false): void {
    if (linkCount(this.#groups) === 0) return;
    const dialog = this.#dialog ?? this.#make();
    if (dialog.open) return;
    if (this.#origin !== undefined) this.#origin.hidden = !byPage;
    this.#unseen = false;
    this.#draw(false);
    this.#told = false;
    // The dialog gives the focus back to what held it when it opened: never the page's frame.
    if (byPage) leavePage();
    dialog.showModal();
    // The modal's own focus would land on a control, and scroll a small window to it.
    dialog.scrollTop = 0;
    this.#title?.focus({ preventScroll: true });
    if (key !== undefined) {
      this.#body
        ?.querySelector<HTMLElement>(`[data-key="${key}"]`)
        ?.scrollIntoView({ block: "nearest" });
    }
  }

  /**
   * The Markdown view closed over this dialog: it is drawn again from the current links, and the
   * focus goes to the "Read here" of the link `key`, or to the title when that link is gone.
   */
  backFromView(key: number): void {
    if (!this.isOpen) return;
    if (linkCount(this.#groups) === 0) {
      this.#closeEmpty();
      return;
    }
    // The second click of a double click on the view's Close lands on a row, changed or not. The
    // line shows when the links changed under the view, once: this return is the first look.
    this.#draw(this.#unseen || linkSignature(this.#groups) !== this.#drawn);
    this.#unseen = false;
    const read = this.#body?.querySelector<HTMLElement>(`[data-key="${key}"] [data-action="read"]`);
    (read ?? this.#title)?.focus({ preventScroll: true });
  }

  /**
   * The dialog goes for a reference that is drawn beside the question (it is modal and would cover
   * it): the board is told, and the focus is the pane's to take, not the head's control's.
   */
  dismiss(): void {
    if (!this.isOpen) return;
    this.#dismissed += 1;
    this.#dialog?.close();
    this.#tell();
  }

  /** The dialog drawn again at the link `key`, the focus on its "Read here": the pane's way back. */
  reopenAt(key: number): void {
    this.open(key);
    if (!this.isOpen) return;
    const read = this.#body?.querySelector<HTMLElement>(`[data-key="${key}"] [data-action="read"]`);
    (read ?? this.#title)?.focus({ preventScroll: true });
  }

  #closeEmpty(): void {
    this.#dialog?.close();
    this.#tell();
  }

  #tell(): void {
    if (this.#told) return;
    this.#told = true;
    this.#deps.overlayClosed();
  }

  // ---- Drawing ----

  /**
   * Draws the rows from the current links. `changed` shows the notice that they changed. The rows'
   * controls are held for a second from every drawing: the screen under the pointer changed by
   * itself (the links did, the view that covered the dialog went) or by the user's own click that
   * opened the dialog, whose double click would put its second click on the control that rose there.
   */
  #draw(changed: boolean): void {
    const body = this.#body;
    if (body === undefined || this.#changed === undefined) return;
    const focused = body.contains(document.activeElement);
    this.#tip.hide();
    this.#changed.hidden = !changed;
    this.#drawNote();
    body.replaceChildren(
      ...this.#groups.map((group) =>
        el(
          "section",
          { class: "as-links-group" },
          el("h3", {}, group.heading),
          el("ul", {}, ...group.links.map((link) => this.#row(link))),
        ),
      ),
    );
    this.#drawn = linkSignature(this.#groups);
    this.#hold.start([...body.querySelectorAll<HTMLElement>(".as-link-actions > *")]);
    if (focused) this.#title?.focus({ preventScroll: true });
  }

  /** Over the network the dialog says once, above the links, that no file opens in an application. */
  #drawNote(): void {
    if (!this.#deps.network()) {
      this.#note?.remove();
      this.#note = undefined;
      return;
    }
    if (this.#note !== undefined) return;
    this.#note = el("p", { class: "as-links-note" }, NETWORK_NOTE);
    this.#body?.before(this.#note);
  }

  #row(link: BoardLink): HTMLElement {
    const outcome = el("p", { class: "as-link-outcome", role: "status" });
    const actions = el("div", { class: "as-link-actions" });
    // What the link is, drawn from its target alone: the label of a row is the agent's name.
    const identity = identifyLink(link);
    const name = el(
      "p",
      { class: "as-link-name" },
      ...(identity.mark === undefined ? [] : [markIcon(identity.mark)]),
      el("bdi", {}, link.name),
      ...(identity.word === undefined
        ? []
        : [el("span", { class: "as-link-word" }, identity.word)]),
    );
    // On the pointer's hover only: a row already says its kind and its whole target in plain sight,
    // and a tooltip over it would cover the controls a keyboard user stands on.
    this.#tip.bind(name, name, () =>
      tipContent(identity, link.kind === "document" && this.#deps.network()),
    );
    const row = el(
      "li",
      { class: "as-link", "data-kind": link.kind, "data-key": String(link.key) },
      name,
      el("span", { class: "as-link-kind" }, KIND_WORDS[link.kind]),
      el("p", { class: "as-link-target" }, el("bdi", {}, linkTargetOf(link))),
      actions,
      outcome,
    );
    if (link.kind === "web") this.#webControl(link, actions, outcome);
    else {
      // A source file is read here and never opened in an application (page contract 3.1, F12).
      if (kindReadsHere(link.kind)) actions.append(this.#readButton(link));
      if (!kindIsSource(link.kind) && !this.#deps.network()) {
        actions.append(this.#openButton(link, row, outcome));
      }
    }
    return row;
  }

  #webControl(link: BoardLink, actions: HTMLElement, outcome: HTMLElement): void {
    const checked = webAddressOf(link.url ?? "");
    if (checked.ok) {
      const control = webControl(checked.address);
      // The browser opens the tab on this click: the hold cancels it.
      this.#hold.guard(control);
      actions.append(control);
      return;
    }
    say(outcome, [checked.why === "host" ? OTHER_HOST : NOT_A_WEB_ADDRESS], "refused");
  }

  #readButton(link: BoardLink): HTMLElement {
    const button = el(
      "button",
      { type: "button", class: "as-btn", "data-action": "read" },
      READ_HERE,
    );
    button.addEventListener("click", (event) => {
      if (this.#hold.blocks(event)) return;
      this.#unseen = false;
      this.#deps.readHere(link);
    });
    return button;
  }

  #openButton(link: BoardLink, row: HTMLElement, outcome: HTMLElement): HTMLButtonElement {
    const button = el(
      "button",
      { type: "button", class: "as-btn", "data-action": "open" },
      OPEN_IN_APP,
    );
    button.addEventListener("click", (event) => {
      if (!this.#hold.blocks(event)) void this.#openFile(link, row, button, outcome);
    });
    return button;
  }

  async #openFile(
    link: BoardLink,
    row: HTMLElement,
    button: HTMLButtonElement,
    outcome: HTMLElement,
  ): Promise<void> {
    if (button.disabled) return;
    button.disabled = true;
    clear(outcome);
    const reply = await this.#deps.open(link.key);
    // The agent replaced the links: the dialog is drawn again from the current ones.
    if (reply.type === "refused" && reply.reason === "unknown-link") {
      if (this.isOpen) this.#draw(true);
      return;
    }
    // A row drawn again since is another row: an answer for the old one is not shown on the new.
    if (!row.isConnected) return;
    button.disabled = false;
    const told = openOutcome(reply, link.file ?? "");
    say(outcome, told.words, told.outcome);
  }

  // ---- The dialog ----

  #make(): HTMLDialogElement {
    const title = el("h2", { id: TITLE_ID, class: "as-dialog-title", tabindex: "-1" }, "Links");
    const changed = el(
      "p",
      { class: "as-links-changed", role: "status", hidden: "" },
      LINKS_CHANGED,
    );
    const origin = el(
      "p",
      { class: "as-links-origin", hidden: "" },
      el(
        "span",
        { class: "as-mark", "data-mark": "page", "data-shell": "asked-by-page" },
        ASKED_BY_PAGE,
      ),
    );
    const body = el("div", { class: "as-links-groups" });
    const close = el(
      "button",
      { "data-shell": "links-close", class: "as-btn", type: "button" },
      "Close",
    );
    const dialog = el(
      "dialog",
      { "data-shell": "links", class: "as-dialog as-links", "aria-labelledby": TITLE_ID },
      el(
        "div",
        { class: "as-dialog-body" },
        title,
        origin,
        changed,
        body,
        el("div", { class: "as-dialog-actions" }, close),
      ),
    );
    // The board hears of the close in the same task as the click or the key, not at the dialog's
    // `close` event, which the browser queues: Send must be held from the moment the dialog goes.
    close.addEventListener("click", () => {
      dialog.close();
      this.#tell();
    });
    dialog.addEventListener("cancel", () => this.#tell());
    // Escape, Close or a close from the shell: the focus goes back to the control that opened it.
    dialog.addEventListener("close", () => {
      this.#tip.hide();
      if (this.#dismissed > 0) {
        this.#dismissed -= 1;
        return;
      }
      part("links-open").focus();
      this.#tell();
    });
    document.body.append(dialog);
    this.#dialog = dialog;
    this.#body = body;
    this.#title = title;
    this.#changed = changed;
    this.#origin = origin;
    return dialog;
  }
}
