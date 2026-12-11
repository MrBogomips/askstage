// The keyboard's way to the review and to a Send (EXPERIENCE.md, section 5, Keyboard; threat model,
// T-4, Rules and R-15). Cmd+Enter (Ctrl+Enter elsewhere) opens the review, and in the review it
// confirms Send by the Send button's own click, so the hold and the rows-in-view rule are the click's.
// Cmd+Shift+Enter (Ctrl+Shift+Enter) sends the ready answers without the review, always: the PO
// accepted that risk. What guards it: a held key never repeats it, the request names each answer by
// its draft number so the session refuses the whole Send if it holds another, an answer a page
// changed in the last second is left out and named, nothing is sent while something covers the
// board or an answer is still being typed, and the shell says what it sent. A key pressed inside an
// agent page's frame does not reach this document (AD-2), but a page can move the focus into the
// shell; so the silent Send works only after the user's own act in the shell since the frame last
// had the focus (`send-arming.ts`), and otherwise the keys open the review. The listener is on the
// document in the capture phase, so that it decides from the state before any dialog's own key
// handling has closed anything.

import type { BarRow } from "./answers.ts";

export type SendKey = "review" | "silent";

/**
 * What covers the board, if anything: the one review (which takes the key itself) or the rest.
 * `chat` is the chat shown in place of the list and the page in a narrow window: the answers and
 * their marks are out of view.
 */
export type Cover = "review" | "dialog" | "menu" | "screen" | "hidden" | "chat";

/** The part of a key event the shortcut reads. */
export type KeyLike = Pick<
  KeyboardEvent,
  "key" | "metaKey" | "ctrlKey" | "altKey" | "shiftKey" | "isComposing" | "repeat"
> & { preventDefault(): void; stopPropagation(): void };

/** Cmd on a Mac, Ctrl elsewhere: the other one, and Alt, make no shortcut. */
export const sendKeyOf = (event: KeyLike, mac: boolean): SendKey | undefined => {
  if (event.key !== "Enter" || event.isComposing || event.altKey) return undefined;
  const modifier = mac ? event.metaKey && !event.ctrlKey : event.ctrlKey && !event.metaKey;
  if (!modifier) return undefined;
  return event.shiftKey ? "silent" : "review";
};

/** What the board is covered by now, read from the document. */
export const coverOf = (reviewOpen: () => boolean): Cover | undefined => {
  if (document.visibilityState === "hidden") return "hidden";
  const chatInPlace = document.querySelector('[data-chat="open"]') !== null;
  // The activation screen and the closing screen are the brand's; `data-starting` is the first wait.
  if (
    document.body.hasAttribute("data-starting") ||
    document.querySelector(".as-brand[data-screen]")
  )
    return "screen";
  const dialogs = document.querySelectorAll("dialog[open]").length;
  if (dialogs > 1 || (dialogs === 1 && !reviewOpen())) return "dialog";
  if (dialogs === 1) return "review";
  if (document.querySelector('[role="menu"]:not([hidden])') !== null) return "menu";
  return chatInPlace ? "chat" : undefined;
};

export const SILENT_MENU_NOTE =
  "Not sent: a menu was open over the board. It is closed now; press the keys again.";

export const SILENT_CHAT_NOTE =
  "Not sent: the list was out of view behind the chat. The board is back in view; press the keys again in a second.";

export const SILENT_TYPING_NOTE =
  "Not sent: an answer is still being typed or saved. Press the keys again in a moment; leaving the box saves it.";

const TITLES_NAMED = 3;
const TITLE_CHARS = 80;

const named = (titles: readonly string[]): string => {
  const shown = titles
    .slice(0, TITLES_NAMED)
    .map((title) => (title.length > TITLE_CHARS ? `${title.slice(0, TITLE_CHARS)}…` : title));
  const more = titles.length - shown.length;
  return more > 0 ? `${shown.join(", ")} and ${more} more` : shown.join(", ");
};

/** Why answers are held: a page changed them, or the board has only just come back into view. */
export type HeldWhy = "changed" | "shown";

const them = (count: number): string => (count === 1 ? "it" : "them");

/** What the shell says after a silent Send: what went, and what was held back too lately to go. */
export const sentWords = (
  sent: readonly string[],
  leftOut: readonly string[],
  why: HeldWhy = "changed",
): string => {
  const cause =
    why === "changed"
      ? `a page changed ${them(leftOut.length)} a moment ago`
      : "the board came back into view a moment ago";
  return `Sent ${sent.length === 1 ? "1 answer" : `${sent.length} answers`} without the review: ${named(sent)}.${
    leftOut.length === 0
      ? ""
      : ` Left out, because ${cause}: ${named(leftOut)}. Review and send ${them(leftOut.length)}.`
  }`;
};

export const heldWords = (leftOut: readonly string[], why: HeldWhy = "changed"): string =>
  why === "changed"
    ? `Not sent: a page changed ${named(leftOut)} a moment ago. Press the keys again in a second, or review and send.`
    : `Not sent: the board came back into view a moment ago, and a page may have changed ${named(leftOut)} meanwhile. Press the keys again in a second, or review and send.`;

export type SendKeysDeps = {
  readonly mac: boolean;
  /** What covers the board now. */
  readonly cover: () => Cover | undefined;
  /** The header's button, clicked: it is off when nothing is ready, and says so of an open menu. */
  readonly openReview: () => void;
  /** Sends the review's Send by its own click; the review's rules decide whether it goes. */
  readonly confirmReview: () => void;
  /** The user has acted in the shell since an agent page last had the focus (`send-arming.ts`). */
  readonly armed: () => boolean;
  /** An answer typed in a plain question's field is not yet with the session. */
  readonly typing: () => boolean;
  /** The ready answers of the board, or none to send when it is closed or not there. */
  readonly rows: () => readonly BarRow[] | undefined;
  /** The answers a page did not change in the last second, and those it did. */
  readonly split: (rows: readonly BarRow[]) => {
    included: readonly BarRow[];
    held: readonly BarRow[];
  };
  /** Why this answer is held when it is: a page changed it, or the board has only just come back. */
  readonly why: (questionId: string) => HeldWhy;
  readonly titleOf: (questionId: string) => string;
  /** The request: each answer by its draft number. True when the session applied it. */
  readonly send: (rows: readonly BarRow[]) => Promise<boolean>;
  readonly closeMenus: () => void;
  readonly say: (text: string | undefined) => void;
};

export class SendKeys {
  readonly #deps: SendKeysDeps;
  #busy = false;

  constructor(deps: SendKeysDeps) {
    this.#deps = deps;
  }

  /** The document's keydown, in the capture phase. */
  onKeydown(event: KeyLike): void {
    const key = sendKeyOf(event, this.#deps.mac);
    if (key === undefined) return;
    const cover = this.#deps.cover();
    // Neither key presses the button that has the focus, whatever covers the board.
    event.preventDefault();
    if (cover === "review") {
      // The review takes its key itself; the other shortcut does nothing there.
      if (key !== "review") return;
      event.stopPropagation();
      if (!event.repeat) this.#deps.confirmReview();
      return;
    }
    // Under a dialog, a screen or a hidden tab nothing is done.
    if (cover === "dialog" || cover === "screen" || cover === "hidden") return;
    // A held key does nothing at all.
    if (event.repeat) return;
    // Without the user's own act in the shell since the frame last had the focus, the silent keys
    // open the review: it still needs its hold and its rows in view.
    if (key === "review" || !this.#deps.armed()) this.#deps.openReview();
    else void this.#silent(cover);
  }

  async #silent(cover: Cover | undefined): Promise<void> {
    const deps = this.#deps;
    if (cover === "menu") {
      deps.closeMenus();
      deps.say(SILENT_MENU_NOTE);
      return;
    }
    // The answers are out of view: the note brings the board back, and its holds start again.
    if (cover === "chat") return deps.say(SILENT_CHAT_NOTE);
    // What is typed and not yet with the session is not what the rows hold.
    if (deps.typing()) return deps.say(SILENT_TYPING_NOTE);
    const rows = deps.rows();
    if (rows === undefined || rows.length === 0 || this.#busy) return;
    const { included, held } = deps.split(rows);
    const leftOut = held.map((row) => deps.titleOf(row.questionId));
    const why = held.every((row) => deps.why(row.questionId) === "changed") ? "changed" : "shown";
    if (included.length === 0) return deps.say(heldWords(leftOut, why));
    this.#busy = true;
    try {
      if (!(await deps.send(included))) return;
    } finally {
      this.#busy = false;
    }
    deps.say(
      sentWords(
        included.map((row) => deps.titleOf(row.questionId)),
        leftOut,
        why,
      ),
    );
  }
}
