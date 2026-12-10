// The brand screens on the real board (FR-13, FR-14, FR-15): the activation screen once when the
// board first shows, and the closing screen when the session has closed. When the agent closes, the
// notice stays for a countdown first, which the user can stop or cut short (EXPERIENCE.md, Closing
// by the agent). Without motion the activation screen is not shown and the closing screen is whole
// at once.

import { DOCS_URL, SOURCE_URL } from "@askstage/contract";
import { clockOf, type Elem, type Screen, showActivation, showClosing } from "../look/index.ts";
import { closingLine, figuresOf } from "./closing-words.ts";
import { part } from "./dom.ts";
import { HELP_EVENT } from "./feedback/help.ts";
import type { Board } from "./model.ts";

/** How long the agent's closing notice stays before the closing screen (EXPERIENCE.md). */
export const CLOSING_COUNTDOWN_S = 15;

export const LINKS = {
  star: SOURCE_URL,
  docs: DOCS_URL,
} as const;

export class BrandScreens {
  readonly #animate: () => boolean;
  /** When this tab opened the board: the session's start when its time cannot be read. */
  readonly #opened = Date.now();
  #activated = false;
  #screen: Screen | undefined;
  #closing = false;
  #countdown: ReturnType<typeof setInterval> | undefined;
  #counting = false;
  /** The closed board as last drawn. */
  #board: Board | undefined;

  constructor(animate: () => boolean) {
    this.#animate = animate;
  }

  get #env() {
    return { doc: document, clock: clockOf(window) };
  }

  /**
   * The board shows for the first time in this tab. `inView` is called once the user sees it:
   * at once without animation or when `show` is false (the session process says it was shown
   * already today), else when the activation screen is gone.
   */
  activate(questions: number, inView: () => void, show = true): void {
    if (this.#activated) return;
    this.#activated = true;
    this.#screen = showActivation(this.#env, document.body, {
      questions,
      // Not shown: the board shows directly, as with animation off.
      animate: show && this.#animate(),
      board: part("root"),
      onLift: () => {
        // The board is drawn again first, with its holds starting now.
        inView();
        // Focus goes to the list, never to a control that sends, declines or closes.
        document
          .querySelector<HTMLElement>('[data-shell="question"][aria-current="true"]')
          ?.focus();
      },
    });
  }

  /**
   * The activation screen is lifted as a key or a click would lift it: the board's holds start and
   * focus lands when it is gone. Nothing happens when it is gone, lifting, never shown, or when the
   * closing screen has taken its place.
   */
  liftActivation(): void {
    this.#screen?.skip();
  }

  /** The board is drawn again and the ask has closed. */
  closed(board: Board): void {
    this.#activated = true;
    // The latest drawing is what the closing screen counts, whenever it comes.
    this.#board = board;
    if (this.#closing || this.#counting) return;
    if (board.state.closed?.by === "user") this.#close();
    else this.#count();
  }

  /** The board ended (moved, discarded, a wrong link): no screen stays over its notice. */
  ended(): void {
    clearInterval(this.#countdown);
    this.#screen?.remove();
    part("closing-bar").hidden = true;
  }

  #count(): void {
    this.#counting = true;
    const bar = part("closing-bar");
    const text = part("closing-countdown");
    const keep = part<HTMLButtonElement>("closing-keep");
    let left = CLOSING_COUNTDOWN_S;
    const show = (): void => {
      text.textContent = `Closing in ${left} s`;
    };
    show();
    bar.hidden = false;
    this.#countdown = setInterval(() => {
      left -= 1;
      if (left <= 0) this.#close();
      else show();
    }, 1_000);
    keep.hidden = false;
    keep.onclick = () => {
      clearInterval(this.#countdown);
      text.textContent = "Kept on screen";
      keep.hidden = true;
    };
    part<HTMLButtonElement>("closing-now").onclick = () => this.#close();
  }

  #close(): void {
    clearInterval(this.#countdown);
    const board = this.#board;
    if (this.#closing || board === undefined) return;
    this.#closing = true;
    part("closing-bar").hidden = true;
    // The legend, the Links dialog and the Markdown view over it, if open, would stay over a screen
    // that covers the board they explain: a dialog is in the top layer, above the closing screen.
    for (const name of ["legend", "links", "links-doc"]) {
      document.querySelector<HTMLDialogElement>(`[data-shell="${name}"]`)?.close();
    }
    this.#screen?.remove();
    const started = Date.parse(board.state.startedAt);
    const root = part("root");
    const raise = (action: "feedback" | "bug") => () =>
      root.dispatchEvent(new CustomEvent(HELP_EVENT, { detail: { action } }));
    this.#screen = showClosing(this.#env, document.body, {
      reason: closingLine(board),
      behind: [root as unknown as Elem],
      figures: figuresOf(board, Number.isNaN(started) ? this.#opened : started, Date.now()),
      links: LINKS,
      onFeedback: raise("feedback"),
      onBug: raise("bug"),
      animate: this.#animate(),
    });
  }
}
