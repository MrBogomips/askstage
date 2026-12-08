// The Markdown view (EXPERIENCE.md, "Links", 5; page contract, 3.1, claims F3, F4, F8; threat model,
// T-16): a Markdown file of the project read in the board. "Read here" in the Links dialog opens it
// over the dialog, which stays under it. The view asks the session process for the file's text
// (`read`, by the link's number), shows it through the builder, and keeps nothing of it: Reload reads
// it again. It makes no other request than `read`, `picture` and, for "Open in its application",
// `open`.
//
// A link of the document to another Markdown file of the project shows the bar with its path and
// "Read here"; "Read here" reads that file in place of the document, naming it by the way the user
// came by (`way.ts`): the link's own file and the target each document wrote. "Back" drops the last
// file and reads the one before. A file already on the way is gone back to, so the way never holds a
// file twice, and it holds eight files after the link's own at the most. The pictures of the
// document shown are asked for once it is drawn (`pictures.ts`). Every read and every drawing is
// numbered: an answer, a picture, for a document the view no longer shows is dropped.
//
// It is a modal `dialog`, closed by its button or by Escape, and the board is told in the same task,
// so the holds of T-4 start again at once; the Links dialog is drawn again from the current links
// once the view has closed, with the focus on the link's "Read here". A reply that comes after the
// view closed, or for an earlier read, is dropped. "Open in its application" is held for a second
// from the view's opening, as the rows and the bar are (`hold.ts`): the view rises where "Read
// here" was pressed, and a second click of a double click lands on it.

import { type BoardLink, documentWritesTarget } from "@askstage/contract";
import type { Reply } from "../connection.ts";
import { el } from "../dom.ts";
import { type BarSaying, hideBar, sayingFor, showBar } from "./bar.ts";
import { Hold, type HoldClock, systemHoldClock } from "./hold.ts";
import { renderMarkdown } from "./markdown.ts";
import { clear, openOutcome, say } from "./outcome.ts";
import { fillPictures, isBusy, LINK_BUSY_RETRIES, LINK_BUSY_WAIT_MS } from "./pictures.ts";
import type { Headings } from "./slug.ts";
import { viewParts } from "./view-parts.ts";
import {
  arrived,
  backTo,
  type Choice,
  cutTo,
  decide,
  extend,
  fileOf,
  leaving,
  nameOf,
  startWay,
  targetWithoutFragment,
  viaOf,
  type Way,
} from "./way.ts";
import { READ_OFFLINE, READING, readRefusal } from "./words.ts";

export type MarkdownViewDeps = {
  /**
   * Asks the session process for the text of the file the link `key` names (the board request
   * `read`); with `via`, of the file the targets lead to, one after the other, from the link's own.
   */
  readonly read: (key: number, via?: readonly string[]) => Promise<Reply>;
  /**
   * Asks the session process for a picture the document at the end of `via` (the link's own file
   * without it) names with `target`, as that document writes it (the board request `picture`).
   */
  readonly picture: (
    key: number,
    via: readonly string[] | undefined,
    target: string,
  ) => Promise<Reply>;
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

export class MarkdownView {
  readonly #deps: MarkdownViewDeps;
  /** The hold on "Open in its application": a second from the view's opening (T-16, F7). */
  readonly #hold: Hold;
  #link: BoardLink | undefined;
  /** How the user came to the file shown: the link's own file, then each file followed. */
  #way: Way = [];
  #dialog: HTMLDialogElement | undefined;
  #title: HTMLElement | undefined;
  #file: HTMLElement | undefined;
  #body: HTMLElement | undefined;
  #bar: HTMLElement | undefined;
  #outcome: HTMLElement | undefined;
  #reload: HTMLButtonElement | undefined;
  #stepBack: HTMLButtonElement | undefined;
  #openApp: HTMLButtonElement | undefined;
  #close: HTMLButtonElement | undefined;
  #headings: Headings | undefined;
  /**
   * The offset a document drawn again (Back, Reload) is held at while its pictures arrive: each
   * changes the height of what lies above the place the user left, so it is set again as each loads,
   * until the user scrolls or another document is read.
   */
  #holdAt: number | undefined;
  /** The heading a followed link names, kept in view the same way while the pictures above it load. */
  #holdHeading: HTMLElement | undefined;
  /** The text of the document shown: what the session process will look for a target in. */
  #text = "";
  /** The link of the document that raised the bar: Dismiss gives the focus back to it. */
  #pressed: Element | null = null;
  /**
   * The number of what is shown: a read in flight or a document drawn. It changes at each read and
   * when the view closes, and an answer to any other, a picture included, is dropped.
   */
  #reads = 0;
  /**
   * The number of this opening of the view and of the file it shows; an answer to "Open in its
   * application" for any other is dropped. A Reload does not change it: it is the same file.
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
    this.#way = startWay(link.file ?? "");
    this.#shown += 1;
    this.#told = false;
    this.#backed = false;
    // The view rose where "Read here" was pressed: a second click aimed at its controls lands on this.
    this.#openApp?.remove();
    this.#drawHead();
    if (this.#outcome !== undefined) clear(this.#outcome);
    if (this.#bar !== undefined) hideBar(this.#bar);
    dialog.showModal();
    // The modal's own focus would land on a control and scroll a small window to it.
    dialog.scrollTop = 0;
    this.#title?.focus({ preventScroll: true });
    this.#read({ keep: 0 });
  }

  /**
   * The title, the path and the head's controls for the file shown. "Back" is there while the way is
   * not empty; "Open in its application" only on the link's own file, and never over the network:
   * it is held for a second from when it comes, since it rises where "Read here", "Back" or a link
   * of the document was pressed.
   */
  #drawHead(): void {
    const link = this.#link;
    if (link === undefined || this.#reload === undefined || this.#close === undefined) return;
    const own = this.#way.length <= 1;
    this.#title?.replaceChildren(el("bdi", {}, own ? link.name : nameOf(fileOf(this.#way))));
    this.#file?.replaceChildren(el("bdi", {}, fileOf(this.#way)));
    if (this.#stepBack !== undefined) {
      if (own) this.#stepBack.remove();
      else this.#reload.before(this.#stepBack);
    }
    const openApp = this.#openApp;
    if (openApp === undefined) return;
    if (own && !this.#deps.network()) {
      // An answer still out for an earlier screen is dropped (`#shown`): the control is given back.
      openApp.disabled = false;
      if (!openApp.isConnected) {
        this.#close.before(openApp);
        this.#hold.start([openApp]);
      }
    } else {
      openApp.remove();
      this.#hold.clear();
    }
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
    this.#empty();
    this.#deps.overlayClosed();
  }

  /**
   * What the view holds of the document: its nodes (the pictures with them: a closed dialog keeps
   * what it holds in memory), its headings, the place to keep and the link that raised the bar.
   */
  #empty(): void {
    this.#text = "";
    this.#body?.replaceChildren();
    this.#headings = undefined;
    this.#release();
    this.#pressed = null;
    if (this.#bar !== undefined) hideBar(this.#bar);
  }

  /** Once the view has closed: the Links dialog is drawn again, the focus on this link's row. */
  #back(): void {
    if (this.#backed || this.#link === undefined) return;
    this.#backed = true;
    this.#deps.back(this.#link.key);
  }

  // ---- The document ----

  /**
   * Reads the file at the end of the way; `keep` is the offset the text is shown at, where it
   * reaches, and `fragment` the heading of the file to scroll to once it is drawn.
   */
  #read(at: { readonly keep: number; readonly fragment?: string }): void {
    const link = this.#link;
    const body = this.#body;
    if (link === undefined || body === undefined) return;
    this.#reads += 1;
    const mine = this.#reads;
    this.#headings = undefined;
    this.#release();
    this.#pressed = null;
    if (this.#bar !== undefined) hideBar(this.#bar);
    if (this.#reload !== undefined) this.#reload.disabled = true;
    body.replaceChildren(el("p", { class: "as-doc-trouble", role: "status" }, READING));
    const via = viaOf(this.#way);
    void this.#readAsked(link.key, via, mine).then((reply) => {
      if (mine !== this.#reads) return;
      if (this.#reload !== undefined) this.#reload.disabled = false;
      this.#show(reply, link.key, via, mine, at);
    });
  }

  /**
   * The read, asked again after about a second, a bounded number of times, while the session
   * refuses it as `link-busy` (the count of the ask's requests for linked files, which the pictures
   * of a document draw on too); "Reading…" stays meanwhile. A read left behind is not asked again.
   */
  async #readAsked(key: number, via: readonly string[] | undefined, mine: number): Promise<Reply> {
    let reply = await this.#deps.read(key, via);
    for (let retry = 0; retry < LINK_BUSY_RETRIES && isBusy(reply); retry += 1) {
      await new Promise<void>((done) =>
        (this.#deps.clock ?? systemHoldClock).after(LINK_BUSY_WAIT_MS, done),
      );
      if (mine !== this.#reads) return reply;
      reply = await this.#deps.read(key, via);
    }
    return reply;
  }

  #show(
    reply: Reply,
    key: number,
    via: readonly string[] | undefined,
    mine: number,
    at: { readonly keep: number; readonly fragment?: string },
  ): void {
    const body = this.#body;
    if (body === undefined) return;
    if (reply.type === "document" && reply.key === key) {
      // The session names a followed file by its path from the project's root: that is the one shown.
      if (via !== undefined && typeof reply.file === "string") {
        this.#way = arrived(this.#way, reply.file);
        this.#drawHead();
      }
      this.#text = reply.text;
      const rendered = renderMarkdown(
        reply.text,
        (target) => this.#linkPressed(target),
        undefined,
        undefined,
        fileOf(this.#way),
      );
      this.#headings = rendered.headings;
      body.replaceChildren(...rendered.nodes);
      body.scrollTop = at.keep;
      if (at.fragment !== undefined) {
        this.#toHeading(`#${at.fragment}`);
        this.#holdHeading = this.#headings?.find(`#${at.fragment}`);
      } else if (at.keep > 0) this.#holdAt = at.keep;
      // The shell's own look at what the session process will look for, as a courtesy: a picture the
      // text does not write as an address would be refused there, so it is not asked for. The
      // session's check is the enforcement.
      const askable = rendered.pictures.filter((slot) =>
        documentWritesTarget(reply.text, targetWithoutFragment(slot.target)),
      );
      void fillPictures(
        askable,
        key,
        (target) => this.#deps.picture(key, via, target),
        () => mine === this.#reads,
        (img) => img.addEventListener("load", () => this.#holdPlace(mine)),
        (ms) => new Promise((done) => (this.#deps.clock ?? systemHoldClock).after(ms, done)),
      );
      return;
    }
    const why =
      reply.type === "offline"
        ? READ_OFFLINE
        : readRefusal(
            reply.type === "refused" ? reply.reason : "unexpected",
            // A followed file has no application to open it in, as over the network.
            this.#deps.network() || via !== undefined,
          );
    body.replaceChildren(el("p", { class: "as-doc-trouble", role: "status" }, why));
  }

  /** The place and the heading are no longer held: the user scrolled, or another document is read. */
  #release(): void {
    this.#holdAt = undefined;
    this.#holdHeading = undefined;
  }

  /** A picture has loaded: the place the user left, or the heading named, is set again, if they have not scrolled since. */
  #holdPlace(mine: number): void {
    if (mine !== this.#reads || this.#body === undefined) return;
    if (this.#holdHeading !== undefined) this.#holdHeading.scrollIntoView();
    else if (this.#holdAt !== undefined) this.#body.scrollTop = this.#holdAt;
  }

  /** The way changed: what is shown is another file, and an answer for the one before is dropped. */
  #went(at: { readonly keep: number; readonly fragment?: string }): void {
    this.#shown += 1;
    if (this.#outcome !== undefined) clear(this.#outcome);
    this.#drawHead();
    this.#title?.focus({ preventScroll: true });
    this.#read(at);
  }

  /** "Back": the last file of the way is dropped and the one before is read again, where it was left. */
  #goBack(): void {
    if (this.#way.length <= 1) return;
    this.#way = backTo(this.#way);
    this.#went({ keep: this.#way[this.#way.length - 1]?.scroll ?? 0 });
  }

  /** "Read here" in the bar: go back to a file on the way, add the file, or refuse the ninth. */
  #followPressed(target: string): void {
    const choice = decide(this.#way, target);
    switch (choice.kind) {
      case "refused":
        this.#raiseBar({ kind: "not-opened", target });
        return;
      case "deep":
        this.#raiseBar({ kind: "deep" });
        return;
      case "cut":
        this.#way = cutTo(this.#way, choice.index);
        this.#went({
          keep: 0,
          ...(choice.fragment === undefined ? {} : { fragment: choice.fragment }),
        });
        return;
      case "follow":
        this.#way = extend(leaving(this.#way, this.#body?.scrollTop ?? 0), choice);
        this.#went({
          keep: 0,
          ...(choice.fragment === undefined ? {} : { fragment: choice.fragment }),
        });
        return;
    }
  }

  /** What the bar says of a link of the document that is not to a heading. */
  #sayingOf(target: string): BarSaying {
    const saying = sayingFor(target);
    if (saying.kind !== "not-opened") return saying;
    const choice: Choice = decide(this.#way, target);
    // The way is known when the link is pressed: the ninth file is refused at once, with no
    // "Read here" to hold for a second first.
    if (choice.kind === "deep") return { kind: "deep" };
    // A courtesy, not the enforcement (the session process checks too): a target the text does not
    // write as an address would be refused there with words that are not true of it.
    if (choice.kind === "follow" && !documentWritesTarget(this.#text, choice.target)) {
      return { kind: "unread", path: choice.file };
    }
    return choice.kind === "refused" ? saying : { kind: "follow", path: choice.file };
  }

  /** A link of the document was pressed: a heading of the document is scrolled to, anything else raises the bar. */
  #linkPressed(target: string): void {
    if (this.#bar === undefined) return;
    this.#pressed = document.activeElement;
    if (target.startsWith("#")) {
      this.#toHeading(target);
      return;
    }
    this.#raiseBar(this.#sayingOf(target), target);
  }

  /** Scrolls to the heading `target` (`#`, then its name) names, or says the document has none. */
  #toHeading(target: string): void {
    const bar = this.#bar;
    if (bar === undefined) return;
    const heading = this.#headings?.find(target);
    if (heading === undefined) {
      this.#raiseBar({ kind: "no-heading", target });
      return;
    }
    hideBar(bar);
    heading.scrollIntoView();
    heading.focus({ preventScroll: true });
  }

  #raiseBar(saying: BarSaying, target = ""): void {
    if (this.#bar === undefined) return;
    const actions = {
      dismissed: () => this.#dismissed(),
      read: () => this.#followPressed(target),
    };
    showBar(this.#bar, saying, actions, this.#deps.clock).focus({ preventScroll: true });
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
    const { dialog, title, file, body, bar, outcome, reload, stepBack, openApp, close } =
      viewParts();
    reload.addEventListener("click", () => {
      if (!reload.disabled) this.#read({ keep: body.scrollTop });
    });
    stepBack.addEventListener("click", () => this.#goBack());
    // The user takes the scroll over: the place left is no longer held.
    for (const type of ["wheel", "keydown", "touchstart", "pointerdown"]) {
      body.addEventListener(
        type,
        () => {
          this.#release();
        },
        { passive: true },
      );
    }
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
    this.#stepBack = stepBack;
    this.#openApp = openApp;
    this.#close = close;
    return dialog;
  }
}
