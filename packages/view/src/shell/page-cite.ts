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
// reference. Three things bound it:
//
// - One act, one citation: after a citation is honoured no other is until the shell has seen the
//   activation lapse (checked on each cite, and on a short timer while the latch is set, so a click
//   after the lapse is a new act). A page that takes the focus back within the same activation gets
//   nothing more. The price: a second citation clicked within five seconds of the first waits.
// - The focus goes to the reference as it opens, and a dialog never gives it back to the frame
//   (`leavePage` in `leave-page.ts`, called before every modal dialog). Chromium was measured to give a
//   page no way to take the focus by itself; in Firefox and WebKit a page clicked once can (Firefox, one
//   never clicked), and there the latch above is what holds (threat model, T-16).
// - At most one citation a second, none while a dialog is open or the layout has just moved (the
//   holds of T-4 and T-16), and none for what the reference already shows.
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

/** The least time between two honoured citations. */
export const CITE_GAP_MS = 1000;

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
  /** The time, in ms. */
  readonly now: () => number;
  /** The user has just acted in the page: the browser's activation is live and the frame holds the focus. */
  readonly acted: () => boolean;
  /** The browser's transient user activation alone, for the latch. */
  readonly active: () => boolean;
  /** Runs `run` every so often until the returned function is called. */
  readonly poll: (run: () => void) => () => void;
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

/** How often the latch looks for the activation to lapse. */
export const LATCH_POLL_MS = 200;

export class PageCites {
  readonly #deps: PageCitesDeps;
  #last = Number.NEGATIVE_INFINITY;
  /** A citation was honoured and the activation it came with has not been seen to lapse. */
  #latched = false;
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
    if (this.#latched) {
      if (this.#deps.active()) return "cite-latch";
      this.#unlatch();
    }
    if (this.#deps.dialogOpen()) return "cite-dialog";
    if (this.#deps.held()) return "cite-held";
    const now = this.#deps.now();
    if (now - this.#last < CITE_GAP_MS) return "cite-rate";
    if (asked.how === "beside" && this.#deps.shows(link, asked.place)) return "cite-same";
    this.#last = now;
    this.#latch();
    if (asked.how === "beside") this.#deps.beside(link, asked.place);
    else this.#deps.list(link);
    return undefined;
  }

  #latch(): void {
    this.#latched = true;
    this.#stopPolling();
    this.#stopPolling = this.#deps.poll(() => {
      if (!this.#deps.active()) this.#unlatch();
    });
  }

  #unlatch(): void {
    this.#latched = false;
    this.#stopPolling();
    this.#stopPolling = () => undefined;
  }
}
