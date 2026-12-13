// A page's citation (page contract, 5.7; Issue #165; threat model, T-16, and the open point there):
// the page names one of its question's declared links, by name, and the shell shows it beside the
// question, marked as the page's, on one condition: the user has just acted in the page.
//
// What the shell can know. A click inside the frame never reaches the shell's own events, so the
// signal is the browser's: the shell's transient user activation (a real click or key in the frame
// raises it in every ancestor window, a script's `postMessage` does not; it lapses after about five
// seconds) and the frame holding the focus (so a click elsewhere in the shell, which also raises the
// activation, does not count). What it does not prove: that the click was on the citation, or in the
// page at all. Any act of the user while the page holds the focus lets the page open one declared
// reference. A page that draws an interactive diagram cites a link for each element the user
// clicks, so a citation is honoured whenever that act holds (the PO's decision on Issue #253): there
// is no latch to the activation and no least time between two. What bounds it:
//
// - The act signal above: a cite no click or key of the user stands behind is dropped, and so is one
//   made after the frame lost the focus.
// - In the pane the focus stays in the page: the shell does not move it as a reference opens or
//   changes (the pane announces the new reference in a live region, `links/view.ts`), so the page's
//   next click is a new act the shell hears. A page can take the focus back by itself, so the act
//   signal alone does not hold: measured, Chromium lets a page take it back while the page's own
//   activation lives (even from under an open modal), and Firefox and WebKit after any click on the
//   board. What it lets through is a link of the page's own questions, by name, and nothing a page
//   sends reaches the opener, a tab or an `open` request.
// - The dismiss latch bounds a page that does take the focus back and keeps citing: when the user
//   closes a reference or a Links dialog a page's citation opened (Close or Escape), the shell drops
//   every cite (`cite-closed`) until it has seen the activation lapse (checked on each cite and on a
//   short timer). A citation that was honoured never sets it: clicking through a diagram with no
//   Close follows every click.
// - Under 700 px the view is a modal dialog: it moves the focus off the frame (`leavePage` in
//   `leave-page.ts`, called before every modal dialog) and never gives it back to the frame, and while
//   it is open no citation is heard (`cite-dialog`); the Links dialog does the same.
// - None while a dialog is open or the layout has just moved (the holds of T-4 and T-16), and none
//   for what the reference already shows (`cite-same`).
//
// What a page can ask: a link of the questions it answers, by the exact name, with a heading (a
// Markdown file) or lines (a Markdown or source file). A web address or a document for its
// application is only shown in the Links dialog, where the user opens it by the dialog's own control
// and hold; the system's opener and a new tab are never reached from here. Every drop is silent to
// the page and counted in the console alone: no notice, no `state`, nothing the page could read as
// "opened" or "not".

import { type BoardLink, kindReadsHere, type LinkLines, type PageCite } from "@askstage/contract";
import type { PageSlot } from "./frame.ts";
import { type Board, pageOf, questionOf } from "./model.ts";

/** The heading or the lines a reference is opened at. */
export type CitePlace = { readonly anchor?: string; readonly lines?: LinkLines };

/**
 * The declared links of the questions the shown page answers, as the board holds them now: only
 * those of a question whose page the slot still shows at its revision (a rewritten page is not
 * heard), and never the ask's own links.
 */
export const linksOfPage = (board: Board, slot: PageSlot): readonly BoardLink[] =>
  slot.questions.flatMap((id) => {
    const page = pageOf(board, id);
    return page !== undefined && slot.shows(page) ? (questionOf(board, id)?.links ?? []) : [];
  });

/**
 * The one declared link `name` names among `links` (the links of the questions the page answers):
 * none when no link has the name, and none when two or more do.
 */
export const linkNamed = (links: readonly BoardLink[], name: string): BoardLink | undefined => {
  const found = links.filter((link) => link.name === name);
  return found.length === 1 ? found[0] : undefined;
};

/**
 * What a page's citation of `link` asks: the reference beside the question (with its place), the
 * Links dialog at that link, or nothing when the message asks what the kind has not: a heading of a
 * source file, a heading or lines of a web address or a document.
 */
export const askedOf = (
  link: BoardLink,
  cite: PageCite,
): { readonly how: "beside"; readonly place: CitePlace } | { readonly how: "list" } | undefined => {
  const place: CitePlace = {
    ...(cite.anchor === undefined ? {} : { anchor: cite.anchor }),
    ...(cite.lines === undefined ? {} : { lines: cite.lines }),
  };
  if (!kindReadsHere(link.kind)) {
    return cite.anchor === undefined && cite.lines === undefined ? { how: "list" } : undefined;
  }
  return link.kind === "source" && cite.anchor !== undefined ? undefined : { how: "beside", place };
};

export type PageCitesDeps = {
  /** The browser's transient user activation alone, for the dismiss latch. */
  readonly active: () => boolean;
  /** Runs `run` every so often until the returned function is called. */
  readonly poll: (run: () => void) => () => void;
  /** The user has just acted in the page: the browser's activation is live and the frame holds the focus. */
  readonly acted: () => boolean;
  /** A dialog of the shell is open (a modal took the page's input; the view is the dialog under 700 px). */
  readonly dialogOpen: () => boolean;
  /** The layout moved by itself a moment ago, so that a click aimed at what stood there lands elsewhere. */
  readonly held: () => boolean;
  /** The reference beside the question already shows this link at this place. */
  readonly shows: (link: BoardLink, place: CitePlace) => boolean;
  /** Shows the link beside the question, marked as the page's. */
  readonly beside: (link: BoardLink, place: CitePlace) => void;
  /** Shows the Links dialog at the link, marked as the page's. */
  readonly list: (link: BoardLink) => void;
};

/** The browser's transient user activation, in this window or raised by a frame of it. */
export const userActive = (): boolean =>
  (navigator as { userActivation?: { isActive?: boolean } }).userActivation?.isActive === true;

/** The browser's word that the user has just acted in the frame: the activation is live and the frame holds the focus. */
export const frameActed = (frame: Element): boolean =>
  userActive() && document.activeElement === frame;

export class PageCites {
  readonly #deps: PageCitesDeps;
  /** The user closed what a page's citation opened, and the activation of that act has not been seen to lapse. */
  #closed = false;
  #stopPolling: () => void = () => undefined;

  constructor(deps: PageCitesDeps) {
    this.#deps = deps;
  }

  /**
   * Acts on a cite message whose shape passed: `links` are the declared links of the questions the
   * shown page answers. Returns why nothing was done, for the console, or nothing when it was
   * honoured.
   */
  hear(links: readonly BoardLink[], cite: PageCite): string | undefined {
    const link = linkNamed(links, cite.link);
    if (link === undefined) return "cite-link";
    const asked = askedOf(link, cite);
    if (asked === undefined) return "cite-kind";
    if (!this.#deps.acted()) return "cite-act";
    if (this.#closed) {
      if (this.#deps.active()) return "cite-closed";
      this.#release();
    }
    if (this.#deps.dialogOpen()) return "cite-dialog";
    if (this.#deps.held()) return "cite-held";
    if (asked.how === "beside" && this.#deps.shows(link, asked.place)) return "cite-same";
    if (asked.how === "beside") this.#deps.beside(link, asked.place);
    else this.#deps.list(link);
    return undefined;
  }

  /**
   * The user closed a reference or a Links dialog a page's citation had opened: the page's cites are
   * dropped until the activation lapses, so a page that takes the focus back and keeps citing cannot
   * keep the user from dismissing it.
   */
  dismissed(): void {
    this.#closed = true;
    this.#stopPolling();
    this.#stopPolling = this.#deps.poll(() => {
      if (!this.#deps.active()) this.#release();
    });
  }

  #release(): void {
    this.#closed = false;
    this.#stopPolling();
    this.#stopPolling = () => undefined;
  }
}
