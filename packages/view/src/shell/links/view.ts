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

import { type BoardLink, documentWritesTarget, kindIsSource } from "@askstage/contract";
import type { ThreadItem } from "../chat-model.ts";
import type { Reply } from "../connection.ts";
import { el } from "../dom.ts";
import { icon } from "../icon.ts";
import { leavePage } from "../leave-page.ts";
import { type BarSaying, hideBar, sayingFor, showBar } from "./bar.ts";
import { linesOf } from "./code-lex.ts";
import { drawCode } from "./code-view.ts";
import { Enlarged } from "./enlarged.ts";
import { Hold, type HoldClock, systemHoldClock } from "./hold.ts";
import { type BlockSpan, renderMarkdown } from "./markdown.ts";
import { markLines, stampSpans } from "./md-lines.ts";
import { type Cited, citedTargetOf } from "./model.ts";
import { clear, openOutcome, say } from "./outcome.ts";
import { Pane, type PaneDeps } from "./pane.ts";
import {
  askablePictures,
  fillPictures,
  isBusy,
  LINK_BUSY_RETRIES,
  LINK_BUSY_WAIT_MS,
} from "./pictures.ts";
import { sectionOf, showSection } from "./section.ts";
import type { Headings } from "./slug.ts";
import { Talk, type TalkContext, type TalkDeps } from "./talk.ts";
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
  viaOf,
  type Way,
} from "./way.ts";
import {
  ASKED_BY_PAGE,
  askedByPageWords,
  CITED_LINES,
  CITED_SECTION,
  ENLARGE,
  HIDDEN_IN_FILE,
  LINES_BEYOND_AFTER,
  LINES_BEYOND_BEFORE,
  READ_OFFLINE,
  READING,
  readRefusal,
  SHRINK,
} from "./words.ts";

/** What a citation points to in the file it opens: its heading or its lines. */
export type Citation = Pick<Cited, "anchor" | "lines">;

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
  /** Called after the view closed, whatever closed it: it may have covered the page's head line. */
  readonly overlayClosed: () => void;
  /** Whether the board is reached over the network, where no file is opened. */
  readonly network: () => boolean;
  /** The talk with the agent in the enlarged view (Issue #197); without it there is no column. */
  readonly talk?: Omit<TalkDeps, "context" | "random">;
  /** The view closed over the Links dialog: that dialog is drawn again, the focus on this link. */
  readonly back: (key: number) => void;
  /** The time the hold on the bar's control reads; the system's by default. */
  readonly clock?: HoldClock;
  /** Where the pane beside the question is, from 700 px wide; without it the view is the dialog. */
  readonly pane?: PaneDeps;
  /**
   * Says `words` in the live region beside the pane (empty clears it): what a page's citation put
   * there, since in the pane it leaves the focus in the page (Issue #253).
   */
  readonly announce?: (words: string) => void;
  /** The user closed a reference a page's citation opened, by Close or Escape (Issue #253). */
  readonly pageClosed?: () => void;
  /** The view's dialog closed, under 700 px: the layout moved under the pointer. */
  readonly viewClosed?: () => void;
  /** How many links the Links list holds: the pane's way back to it names the number. */
  readonly linksCount?: () => number;
  /** The pane's way back: the Links list, drawn at the link `key`. */
  readonly showLinks?: (key: number) => void;
};

/** Where a read puts the text: `keep` is the scroll offset, `fragment` the heading to scroll to, `quiet` that nothing takes the focus. */
type ReadAt = {
  readonly keep: number;
  readonly fragment?: string;
  readonly quiet?: boolean;
};

export class MarkdownView {
  readonly #deps: MarkdownViewDeps;
  /** The hold on "Open in its application": a second from the view's opening (T-16, F7). */
  readonly #hold: Hold;
  /**
   * The hold on every control of a pane whose content a page's citation replaced: the screen under
   * the pointer changed by itself, so a click aimed at what was there does nothing for a second
   * (T-16, as for a list drawn again). A pane that opens, or a dialog, has its own hold at the opening.
   */
  readonly #fresh: Hold;
  /** The pane beside the question, where the window leaves room for it (Issue #163). */
  readonly #pane: Pane;
  /** What had the focus when the pane opened, and the link it was for: Close gives the focus back. */
  #opener: Element | null = null;
  /** Closes of the dialog the view itself made (a move to the pane) that its `close` event must not read. */
  #quiet = 0;
  #content: readonly HTMLElement[] = [];
  #linksBack: HTMLButtonElement | undefined;
  #link: BoardLink | undefined;
  /** The heading or the lines the citation that opened the view names; none from the Links dialog. */
  #cited: Citation | undefined;
  /** The reference was asked for by a page's citation, not by the user's own control (Issue #165). */
  #byPage = false;
  /** The whole file is read, not the cited part. */
  #whole = true;
  /** A Markdown citation with lines shows the blocks formatted (the default) or the numbered rows (Issue #197). */
  #formatted = true;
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
  #choice: HTMLElement | undefined;
  #citedButton: HTMLButtonElement | undefined;
  #wholeButton: HTMLButtonElement | undefined;
  #choices: HTMLElement | undefined;
  #looks: HTMLElement | undefined;
  #formattedButton: HTMLButtonElement | undefined;
  #sourceButton: HTMLButtonElement | undefined;
  #openApp: HTMLButtonElement | undefined;
  #enlarge: HTMLButtonElement | undefined;
  #talkToggle: HTMLButtonElement | undefined;
  #close: HTMLButtonElement | undefined;
  /** The enlarged view, made when it is first asked for (Issue #197). */
  #big: Enlarged | undefined;
  /** The head, the body and the bar are in the enlarged view, not in the pane. */
  #enlarged = false;
  /** The talk with the agent: the column is shown (the user's choice, kept while the view lives). */
  #talkOpen = true;
  readonly #talk: Talk | undefined;
  /** The lines each block of the formatted document stands for, to be written on it for the talk. */
  #spans: readonly BlockSpan[] = [];
  /** The board's thread of messages, as last told. */
  #thread: readonly ThreadItem[] = [];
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
    this.#fresh = new Hold(deps.clock);
    this.#pane = new Pane(
      deps.pane ?? { element: () => undefined, wide: () => false, changed: () => undefined },
    );
    if (deps.talk !== undefined) {
      this.#talk = new Talk({ ...deps.talk, context: () => this.#talkContext() });
    }
  }

  get isOpen(): boolean {
    return this.#pane.isOpen || this.#dialog?.open === true;
  }

  /** The view is drawn in the pane beside the question, not in the dialog. */
  get inPane(): boolean {
    return this.#pane.isOpen;
  }

  /** Whether the next opening is the pane: the window is wide enough and the document has one. */
  get paneUsable(): boolean {
    return this.#pane.usable;
  }

  /**
   * Opens the view on a Markdown or source link and reads its file; with `cited` (a citation's,
   * Issue #162 and #163) the heading or the lines it names are read first, marked, with the whole
   * file one control away.
   */
  open(link: BoardLink, cited: Citation = {}, byPage = false): void {
    const dialog = this.#dialog ?? this.#make();
    if (this.#enlarged) this.#shrink(false);
    // Open in the pane, the view shows the other link in its place: the pane stays as it is.
    const replacing = this.#pane.isOpen;
    if (this.isOpen && !replacing) return;
    // A page's citation is marked as the page's until another reference replaces it or it closes, and
    // the focus never goes back to the frame: closing the view would hand the page the focus, with the
    // user's click on Close for its activation (page-cite.ts). In the pane the focus does not leave the
    // page either, so that its next click is a new act (Issue #253).
    this.#byPage = byPage;
    this.#opener = byPage ? null : document.activeElement;
    const anchor = link.kind === "markdown" ? cited.anchor : undefined;
    const lines = cited.lines;
    this.#cited = anchor === undefined && lines === undefined ? undefined : { anchor, lines };
    this.#whole = this.#cited === undefined;
    this.#formatted = true;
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
    if (!replacing) this.#fresh.clear();
    if (replacing) {
      this.#drawLinksBack();
      if (byPage) this.#freshHold();
      else this.#fresh.clear();
    } else if (this.#pane.usable) this.#openPane();
    else {
      dialog.replaceChildren(...this.#content);
      if (this.#linksBack !== undefined) this.#linksBack.hidden = true;
      // The dialog gives the focus back to what held it when it opened: never the page's frame.
      leavePage();
      dialog.showModal();
      // The modal's own focus would land on a control and scroll a small window to it.
      dialog.scrollTop = 0;
    }
    // The dialog is modal: it takes the focus, as a page's citation or not. The pane does not, when
    // a page asked: the page keeps it, and the pane says what it shows (below and in `#show`).
    const quiet = byPage && this.#pane.isOpen;
    if (!quiet) this.#title?.focus({ preventScroll: true });
    this.#read({
      keep: 0,
      ...(anchor === undefined || anchor === "" ? {} : { fragment: anchor }),
      ...(quiet ? { quiet } : {}),
    });
    // Any other opening says nothing: the words of an earlier page's citation are not left standing.
    this.#deps.announce?.(quiet ? askedByPageWords(link.name, this.#cited) : "");
  }

  /**
   * Whether the view shows `link` at this heading or these lines, on the link's own file: a page's
   * citation of it would change nothing.
   */
  shows(link: BoardLink, cited: Citation): boolean {
    const now = this.#cited;
    if (!this.isOpen || this.#link?.key !== link.key || this.#way.length > 1) return false;
    const same = now?.lines?.from === cited.lines?.from && now?.lines?.to === cited.lines?.to;
    return same && now?.anchor === cited.anchor;
  }

  /** The citation's marked part applies to the link's own file, not to a document followed from it. */
  get #citedHere(): Citation | undefined {
    return this.#way.length <= 1 ? this.#cited : undefined;
  }

  /**
   * The choices of the head: the marked part or the whole file, shown while the own file has a
   * citation; and, for a Markdown file cited by its lines, the blocks formatted or the numbered rows.
   */
  #drawChoice(): void {
    const cited = this.#citedHere;
    const choice = this.#choice;
    const looks = this.#looks;
    if (choice === undefined || this.#citedButton === undefined) return;
    choice.hidden = cited === undefined;
    if (looks !== undefined) {
      looks.hidden = cited?.lines === undefined || this.#link?.kind !== "markdown";
      this.#formattedButton?.setAttribute("aria-pressed", String(this.#formatted));
      this.#sourceButton?.setAttribute("aria-pressed", String(!this.#formatted));
    }
    if (this.#choices !== undefined)
      this.#choices.hidden = choice.hidden && looks?.hidden !== false;
    if (cited === undefined) return;
    this.#citedButton.textContent = cited.lines === undefined ? CITED_SECTION : CITED_LINES;
    this.#citedButton.setAttribute("aria-pressed", String(!this.#whole));
    this.#wholeButton?.setAttribute("aria-pressed", String(this.#whole));
  }

  /** The user chose the marked part or the whole file: the text held is drawn again, nothing is asked. */
  #choose(whole: boolean): void {
    if (this.#whole === whole || this.#body === undefined || this.#text === "") return;
    this.#whole = whole;
    this.#drawChoice();
    this.#drawDocument(this.#text, { keep: 0 });
  }

  /** The user chose the formatted blocks or the numbered rows of the cited lines: drawn again, nothing is asked. */
  #look(formatted: boolean): void {
    if (this.#formatted === formatted || this.#body === undefined || this.#text === "") return;
    this.#formatted = formatted;
    this.#drawChoice();
    this.#drawDocument(this.#text, { keep: 0 });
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
    this.#drawChoice();
    this.#drawEnlarge();
    this.#syncTalk();
    this.#title?.replaceChildren(el("bdi", {}, own ? link.name : nameOf(fileOf(this.#way))));
    // The whole target of a citation (its heading or its lines) with the file's path; a followed file has none.
    const shown =
      own && this.#cited !== undefined
        ? citedTargetOf({ link, ...this.#cited })
        : fileOf(this.#way);
    this.#file?.replaceChildren(
      el("bdi", {}, shown),
      ...(this.#byPage
        ? [
            " ",
            el(
              "span",
              { class: "as-mark", "data-mark": "page", "data-shell": "asked-by-page" },
              ASKED_BY_PAGE,
            ),
          ]
        : []),
    );
    if (this.#stepBack !== undefined) {
      if (own) this.#stepBack.remove();
      else this.#reload.before(this.#stepBack);
    }
    const openApp = this.#openApp;
    if (openApp === undefined) return;
    // A source file is read here and never opened in an application (page contract, F12).
    if (own && !this.#deps.network() && link.kind === "markdown") {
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
    this.#closeContainer();
    this.#tell();
  }

  /** Holds the pane's controls and the document's links for a second: a page's citation replaced what was there. */
  #freshHold(): void {
    const controls = [
      this.#linksBack,
      this.#stepBack,
      this.#reload,
      this.#citedButton,
      this.#wholeButton,
      this.#formattedButton,
      this.#sourceButton,
      this.#enlarge,
      this.#openApp,
      ...(this.#body?.querySelectorAll<HTMLElement>(".as-doc-link") ?? []),
    ].filter((control): control is HTMLElement => control?.isConnected === true);
    this.#fresh.start(controls);
  }

  /** The pane closes, as for a board that lost its links: the reference belongs to its question. */
  shutPane(): void {
    if (this.#pane.isOpen) this.shut();
  }

  /** Closes whichever container holds the view: the pane, or the dialog without its `close` event read twice. */
  #closeContainer(): void {
    // The content comes back to the pane first: the enlarged dialog holds nothing of the view once it is gone.
    if (this.#enlarged) this.#shrink(false);
    if (this.#pane.isOpen) {
      this.#pane.hide();
      this.#deps.announce?.("");
    } else if (this.#dialog?.open === true) this.#dialog.close();
  }

  // ---- The pane ----

  #openPane(): void {
    this.#drawLinksBack();
    this.#pane.show(this.#content);
    this.#drawEnlarge();
    // The pane changes the main area's width, and a click aimed where a control stood must not land
    // on the one that moved there: the holds on the answers start again, as for an overlay (T-4).
    this.#deps.overlayClosed();
  }

  /** "Links n": the way back to the list, in the pane only and only while there are links. */
  #drawLinksBack(): void {
    const button = this.#linksBack;
    if (button === undefined) return;
    const count = this.#deps.linksCount?.() ?? 0;
    button.hidden = count === 0 || this.#deps.showLinks === undefined;
    button.setAttribute("aria-label", `Links ${count}, back to the list`);
    button.textContent = `Links ${count}`;
  }

  /** The pane closed by the user's act: the focus goes back to what opened it, else to the head's Links. */
  #restoreFocus(): void {
    const link = this.#link;
    const opener = this.#opener;
    this.#opener = null;
    // A dialog that came up meanwhile (the Links list, for the pane's way back) has the focus.
    if (document.querySelector("dialog[open]") !== null) return;
    const target =
      opener?.isConnected === true && opener !== document.body
        ? (opener as HTMLElement)
        : (document.querySelector<HTMLElement>(
            link === undefined
              ? "[data-shell=links-open]"
              : `[data-action="cite"][data-key="${link.key}"]`,
          ) ?? document.querySelector<HTMLElement>('[data-shell="links-open"]'));
    target?.focus({ preventScroll: true });
  }

  /** Close, or Escape in the pane: the view goes, the board is told, the focus returns. */
  #closeByUser(): void {
    const wasPane = this.#pane.isOpen;
    if (this.#byPage) this.#deps.pageClosed?.();
    this.#closeContainer();
    this.#tell();
    this.#back();
    if (wasPane) this.#restoreFocus();
  }

  /** The window crossed 700 px while the view is open: it moves to the other container, keeping its place. */
  widthChanged(): void {
    const dialog = this.#dialog;
    if (!this.isOpen || dialog === undefined || this.#pane.usable === this.#pane.isOpen) return;
    const scroll = this.#body?.scrollTop ?? 0;
    // Under 700 px the view is the dialog already: the enlarged view gives the content back first.
    if (this.#enlarged) this.#shrink(false);
    if (this.#pane.usable) {
      this.#quiet += 1;
      dialog.close();
      this.#openPane();
    } else {
      this.#pane.hide();
      this.#deps.announce?.("");
      dialog.replaceChildren(...this.#content);
      if (this.#linksBack !== undefined) this.#linksBack.hidden = true;
      leavePage();
      dialog.showModal();
      this.#deps.overlayClosed();
    }
    this.#drawEnlarge();
    if (this.#body !== undefined) this.#body.scrollTop = scroll;
  }

  // ---- The enlarged view ----

  /** "Enlarge" is in the pane's head only, and is "Back to the side view" while the view is enlarged. */
  #drawEnlarge(): void {
    const button = this.#enlarge;
    if (button === undefined) return;
    // Where the view is a dialog the control is not made: the dialog is as large as the window allows.
    if (!this.#pane.isOpen) {
      button.remove();
      return;
    }
    button.hidden = false;
    if (!button.isConnected) this.#reload?.before(button);
    const words = this.#enlarged ? SHRINK : ENLARGE;
    button.setAttribute("aria-label", words);
    button.setAttribute("title", words);
    button.replaceChildren(icon(this.#enlarged ? "shrink" : "expand"));
  }

  /** The pane's content moves into the modal: same file, same place, same choices and controls. */
  #enlargeNow(): void {
    const body = this.#body;
    const [head, , bar] = this.#content;
    if (this.#enlarged || !this.#pane.isOpen || body === undefined) return;
    if (head === undefined || bar === undefined) return;
    this.#big ??= new Enlarged({
      cancelled: () => this.#shrink(true),
      closed: () => this.#shrink(true),
    });
    const scroll = body.scrollTop;
    this.#enlarged = true;
    this.#big.show(head, body, bar);
    if (this.#linksBack !== undefined) this.#linksBack.hidden = true;
    this.#drawEnlarge();
    this.#syncTalk();
    body.scrollTop = scroll;
    // The modal covers the board: a click aimed where a control stood must not land on what moved there (T-4).
    this.#deps.overlayClosed();
    this.#enlarge?.focus({ preventScroll: true });
  }

  /** Esc, the shrink control or Close: the content goes back to the pane, and the focus to the control that opened it. */
  #shrink(focus: boolean): void {
    if (!this.#enlarged) return;
    const body = this.#body;
    const scroll = body?.scrollTop ?? 0;
    this.#enlarged = false;
    this.#big?.hide();
    if (this.#pane.isOpen) this.#pane.show(this.#content);
    this.#drawLinksBack();
    this.#drawEnlarge();
    if (body !== undefined) body.scrollTop = scroll;
    this.#deps.overlayClosed();
    this.#syncTalk();
    if (focus) this.#enlarge?.focus({ preventScroll: true });
  }

  // ---- Talking to the agent about the file ----

  /**
   * What the talk may read of the view: only while the enlarged view shows the link's own file. A file
   * followed from it is no declared link, so nothing can be said about it.
   */
  #talkContext(): TalkContext | undefined {
    const link = this.#link;
    const body = this.#body;
    const big = this.#big;
    if (!this.#enlarged || link === undefined || body === undefined || big === undefined) {
      return undefined;
    }
    if (this.#way.length > 1 || link.file === undefined) return undefined;
    return { link, body, main: big.main, cited: this.#cited, text: this.#text };
  }

  /** The board's thread of messages changed: the chat and the threads of the enlarged view follow. */
  threadChanged(thread: readonly ThreadItem[]): void {
    this.#thread = thread;
    this.#talk?.threadChanged(thread);
  }

  /**
   * The enlarged view opened or closed, the file or the way changed, or the document was drawn again:
   * the column, its control, the blocks' lines and the pins follow.
   */
  #syncTalk(): void {
    const talk = this.#talk;
    const toggle = this.#talkToggle;
    const big = this.#big;
    if (talk === undefined || toggle === undefined) return;
    const on = this.#talkContext() !== undefined;
    if (!on) toggle.remove();
    else if (!toggle.isConnected) (this.#enlarge ?? this.#reload)?.before(toggle);
    toggle.setAttribute("aria-pressed", String(this.#talkOpen));
    if (big !== undefined) {
      big.side.toggleAttribute("data-open", on && this.#talkOpen);
      if (big.side.firstElementChild !== talk.element) big.side.replaceChildren(talk.element);
      if (!big.main.contains(talk.floating[0] ?? null)) big.main.append(...talk.floating);
    }
    if (on) stampSpans(this.#spans);
    talk.refresh();
    if (on) talk.threadChanged(this.#thread);
  }

  #tell(): void {
    if (this.#told) return;
    this.#told = true;
    this.#shown += 1;
    this.#reads += 1;
    this.#empty();
    this.#deps.overlayClosed();
  }

  /** "Links n" in the pane: the pane closes and the Links list comes up at this link. */
  #goToLinks(): void {
    const link = this.#link;
    if (link === undefined || this.#deps.showLinks === undefined) return;
    this.#backed = true;
    this.#closeContainer();
    this.#tell();
    this.#opener = null;
    this.#deps.showLinks(link.key);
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
  #read(at: ReadAt): void {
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
    at: ReadAt,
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
      this.#drawDocument(reply.text, at, key, via, mine);
      return;
    }
    const why =
      reply.type === "offline"
        ? READ_OFFLINE
        : readRefusal(
            reply.type === "refused" ? reply.reason : "unexpected",
            // A followed file and a source file have no application to open them in, as over the network.
            this.#deps.network() || via !== undefined || kindIsSource(this.#link?.kind ?? "web"),
          );
    body.replaceChildren(el("p", { class: "as-doc-trouble", role: "status" }, why));
  }

  /**
   * Draws the text read: a source file, or the cited lines of a Markdown file, as numbered rows
   * (`code-view.ts`); a Markdown file through the builder, with the cited section marked and, when
   * the cited part is the choice, alone. `key`, `via` and `mine` name the read the pictures are
   * asked for; a redraw for the other choice asks nothing but the pictures of the document.
   */
  #drawDocument(
    text: string,
    at: ReadAt,
    key = this.#link?.key ?? 0,
    via: readonly string[] | undefined = viaOf(this.#way),
    mine = this.#reads,
  ): void {
    const body = this.#body;
    const link = this.#link;
    if (body === undefined || link === undefined) return;
    this.#headings = undefined;
    this.#release();
    this.#file?.querySelector(".as-doc-hidden")?.remove();
    const cited = this.#citedHere;
    const file = fileOf(this.#way);
    const lines = cited?.lines;
    const rows = kindIsSource(link.kind) || (lines !== undefined && !this.#formatted);
    if (rows) {
      this.#drawCodeRows(body, text, file, cited);
      return;
    }
    const rendered = renderMarkdown(
      text,
      (target) => this.#linkPressed(target),
      undefined,
      undefined,
      file,
    );
    // A Markdown file's citation with lines, formatted: the blocks that touch them, marked, with
    // their context, the rest folded (Issue #197). A file shown unformatted has no blocks to mark:
    // its numbered rows are shown, as the Source choice would.
    if (lines !== undefined && rendered.spans.length === 0) {
      this.#drawCodeRows(body, text, file, cited);
      return;
    }
    this.#headings = rendered.headings;
    this.#spans = rendered.spans;
    body.replaceChildren(...rendered.nodes);
    body.scrollTop = at.keep;
    const placed =
      lines === undefined
        ? undefined
        : markLines(rendered.spans, lines, linesOf(text).length, !this.#whole);
    if (placed?.beyond === true) {
      body.prepend(
        el(
          "p",
          { class: "as-doc-trouble", role: "status" },
          `${LINES_BEYOND_BEFORE}${linesOf(text).length}${LINES_BEYOND_AFTER}`,
        ),
      );
    }
    if (placed?.hit !== undefined && this.#whole) placed.hit.scrollIntoView({ block: "center" });
    // The document's links came after the pane's controls were held: they are held for the rest of it.
    if (this.#fresh.active) this.#freshHold();
    const heading =
      cited?.anchor === undefined ? undefined : rendered.headings.find(`#${cited.anchor}`);
    const section = heading === undefined ? [] : sectionOf(body, heading);
    if (section.length > 0) showSection(body, section, !this.#whole);
    if (at.fragment !== undefined) {
      this.#toHeading(`#${at.fragment}`, at.quiet !== true);
      this.#holdHeading = this.#headings?.find(`#${at.fragment}`);
    } else if (at.keep > 0) this.#holdAt = at.keep;
    // The talk's pins are laid once the blocks are marked and the section is shown.
    this.#syncTalk();
    // A picture in a block that is folded away is not asked for.
    const pictures =
      lines === undefined
        ? rendered.pictures
        : rendered.pictures.filter(({ place }) => place.closest("[hidden]") === null);
    void fillPictures(
      askablePictures(pictures, text),
      key,
      (target) => this.#deps.picture(key, via, target),
      () => mine === this.#reads,
      (img) =>
        img.addEventListener("load", () => {
          this.#holdPlace(mine);
          // The picture moved what lies below it: the pins are laid again.
          this.#talk?.repin();
        }),
      (ms) => new Promise((done) => (this.#deps.clock ?? systemHoldClock).after(ms, done)),
    );
  }

  /** The numbered rows of a source file, or of the lines a Markdown file's citation names. */
  #drawCodeRows(body: HTMLElement, text: string, file: string, cited: Citation | undefined): void {
    const lines = cited?.lines;
    const drawn = drawCode(text, file, lines, this.#whole || lines === undefined);
    // Lines beyond the file are no citation: the whole file is drawn and the view says so.
    const notes =
      drawn.beyond && this.#cited !== undefined
        ? [
            el(
              "p",
              { class: "as-doc-trouble", role: "status" },
              `${LINES_BEYOND_BEFORE}${drawn.total}${LINES_BEYOND_AFTER}`,
            ),
          ]
        : [];
    body.replaceChildren(...notes, drawn.node);
    // Trojan Source: a file that holds such characters says so in the head, beside its path.
    this.#file?.querySelector(".as-doc-hidden")?.remove();
    if (drawn.hidden)
      this.#file?.append(el("span", { class: "as-doc-hidden" }, ` · ${HIDDEN_IN_FILE}`));
    body.scrollTop = 0;
    drawn.hit?.scrollIntoView({ block: "center" });
    this.#spans = [];
    this.#syncTalk();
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
  #went(at: ReadAt): void {
    this.#shown += 1;
    if (this.#outcome !== undefined) clear(this.#outcome);
    this.#drawHead();
    this.#title?.focus({ preventScroll: true });
    this.#deps.announce?.("");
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
    if (this.#bar === undefined || this.#fresh.active) return;
    this.#pressed = document.activeElement;
    if (target.startsWith("#")) {
      this.#toHeading(target);
      return;
    }
    this.#raiseBar(this.#sayingOf(target), target);
  }

  /**
   * Scrolls to the heading `target` (`#`, then its name) names, or says the document has none; the
   * focus goes to the heading (or to the bar) only when `focus` is true, which a page's citation in
   * the pane makes false: the file arrives after the page's click, and the page keeps the focus.
   */
  #toHeading(target: string, focus = true): void {
    const bar = this.#bar;
    if (bar === undefined) return;
    const heading = this.#headings?.find(target);
    if (heading === undefined) {
      this.#raiseBar({ kind: "no-heading", target }, "", focus);
      return;
    }
    hideBar(bar);
    heading.scrollIntoView();
    if (focus) heading.focus({ preventScroll: true });
  }

  #raiseBar(saying: BarSaying, target = "", focus = true): void {
    if (this.#bar === undefined) return;
    const actions = {
      dismissed: () => this.#dismissed(),
      read: () => this.#followPressed(target),
    };
    const dismiss = showBar(this.#bar, saying, actions, this.#deps.clock);
    if (focus) dismiss.focus({ preventScroll: true });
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
    const {
      dialog,
      content,
      linksBack,
      title,
      file,
      body,
      bar,
      outcome,
      reload,
      stepBack,
      choice,
      citedButton,
      wholeButton,
      choices,
      looks,
      formattedButton,
      sourceButton,
      openApp,
      enlarge,
      talkToggle,
      close,
    } = viewParts();
    citedButton.addEventListener("click", (event) => {
      if (!this.#fresh.blocks(event)) this.#choose(false);
    });
    wholeButton.addEventListener("click", (event) => {
      if (!this.#fresh.blocks(event)) this.#choose(true);
    });
    formattedButton.addEventListener("click", (event) => {
      if (!this.#fresh.blocks(event)) this.#look(true);
    });
    sourceButton.addEventListener("click", (event) => {
      if (!this.#fresh.blocks(event)) this.#look(false);
    });
    reload.addEventListener("click", (event) => {
      if (this.#fresh.blocks(event)) return;
      if (!reload.disabled) this.#read({ keep: body.scrollTop });
    });
    stepBack.addEventListener("click", (event) => {
      if (!this.#fresh.blocks(event)) this.#goBack();
    });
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
      if (!this.#hold.blocks(event) && !this.#fresh.blocks(event)) void this.#openFile();
    });
    // The board hears of the close in the same task as the click or the key, not at the dialog's
    // `close` event, which the browser queues: Send must be held from the moment the view goes.
    // Close is never held for a reference a page's citation replaced: closing sends and opens nothing,
    // and a page that keeps replacing it must not keep the user from dismissing it (Issue #253).
    close.addEventListener("click", () => {
      // In the enlarged view Close brings the view back to its place; the pane's Close ends it.
      if (this.#enlarged) this.#shrink(true);
      else this.#closeByUser();
    });
    talkToggle.addEventListener("click", (event) => {
      if (this.#fresh.blocks(event)) return;
      this.#talkOpen = !this.#talkOpen;
      this.#syncTalk();
    });
    // A passage chosen by the user's own act, in the enlarged view only (the talk reads nothing otherwise).
    for (const type of ["mouseup", "keyup"]) {
      body.addEventListener(type, (event) => this.#talk?.chose(event));
    }
    enlarge.addEventListener("click", (event) => {
      if (this.#fresh.blocks(event)) return;
      if (this.#enlarged) this.#shrink(true);
      else this.#enlargeNow();
    });
    dialog.addEventListener("cancel", () => {
      if (this.#byPage) this.#deps.pageClosed?.();
      this.#tell();
    });
    // Escape, Close or a close from the shell: the Links dialog comes back once the view is closed.
    dialog.addEventListener("close", () => {
      // The view moved to the pane: the dialog's close is not a close of the view.
      if (this.#quiet > 0) {
        this.#quiet -= 1;
        return;
      }
      this.#tell();
      this.#back();
      this.#deps.viewClosed?.();
    });
    // The pane takes no key of its own but Escape, and only while the focus is in it: the question
    // beside it is typed in. A menu or a dialog that is open takes its own Escape first.
    linksBack.addEventListener("click", (event) => {
      if (!this.#fresh.blocks(event)) this.#goToLinks();
    });
    document.addEventListener("keydown", (event) => {
      const pane = this.#pane.element;
      if (event.key !== "Escape" || event.isComposing || !this.#pane.isOpen || pane === undefined) {
        return;
      }
      if (!pane.contains(event.target as Node | null)) return;
      if (
        document.querySelector('[role="menu"]:not([hidden])') !== null ||
        document.querySelector("dialog[open]") !== null
      ) {
        return;
      }
      this.#closeByUser();
    });
    document.body.append(dialog);
    this.#dialog = dialog;
    this.#content = content;
    this.#linksBack = linksBack;
    this.#title = title;
    this.#file = file;
    this.#body = body;
    this.#bar = bar;
    this.#outcome = outcome;
    this.#reload = reload;
    this.#stepBack = stepBack;
    this.#choice = choice;
    this.#citedButton = citedButton;
    this.#wholeButton = wholeButton;
    this.#choices = choices;
    this.#looks = looks;
    this.#formattedButton = formattedButton;
    this.#sourceButton = sourceButton;
    this.#openApp = openApp;
    this.#enlarge = enlarge;
    this.#talkToggle = talkToggle;
    this.#close = close;
    return dialog;
  }
}
