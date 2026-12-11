// Postpone and Decline…, two icon buttons in the page frame's head line (EXPERIENCE.md, Layout, "Page
// frame", and Answering; threat model, T-4): each acts on every question of the page shown that is
// still open to an answer, each at the wording the user sees, so that one the agent reworded
// meanwhile makes the session refuse the request whole. Decline… confirms nothing: it opens the
// Decline dialog. Both are held for a second from each new page shown and from the close of
// anything the shell drew over the board, and whenever something moves them (a notice above the page
// that appears, goes or grows, Links appearing or changing its count), as a control that opens something is (`links/hold.ts`), and a held key
// never acts. Sending is not here: the review, and the silent Send of the keys, are where an answer is sent.

import type { Reply, Request } from "./connection.ts";
import { DeclineDialog } from "./decline-dialog.ts";
import { part, say } from "./dom.ts";
import { Hold, type HoldClock } from "./links/hold.ts";
import { type Board, isOpenToAnswer, questionOf, statusOf } from "./model.ts";

export type CommandHooks = {
  readonly board: () => Board | undefined;
  readonly request: (request: Request) => Promise<Reply>;
  /** Something the shell draws over the board closed: the holds start again (`BoardExtras`). */
  readonly overlayClosed: () => void;
  /** The session changed what it holds, or refused to: the plain form shows that. */
  readonly redrawPlain: () => void;
  readonly clock?: HoldClock;
};

const reasonOf = (reply: Reply): string =>
  reply.type === "refused" ? reply.reason : reply.type === "offline" ? "offline" : "unexpected";

/** What the two buttons are called for a page, and for a plain question, which is no page. */
const NAMES = {
  page: {
    postpone: "Postpone this page's open questions",
    decline: "Decline this page's open questions…",
  },
  plain: { postpone: "Postpone this question", decline: "Decline this question…" },
} as const;

export class PageCommands {
  readonly #hooks: CommandHooks;
  readonly #decline: DeclineDialog;
  readonly #hold: Hold;
  #shown: readonly string[] = [];
  #pageKey: string | undefined;
  /** Where the buttons were when last looked at (`#placeOf`). */
  #placed = "";
  /** A request is out: the session has not answered it yet. */
  #busy = false;

  constructor(hooks: CommandHooks) {
    this.#hooks = hooks;
    this.#hold = new Hold(hooks.clock);
    this.#decline = new DeclineDialog({
      ...(hooks.clock === undefined ? {} : { clock: hooks.clock }),
      overlayClosed: () => hooks.overlayClosed(),
    });
    const postpone = part("postpone");
    const decline = part("decline");
    postpone.addEventListener("click", (event) => {
      if (!this.#hold.blocks(event)) void this.#postpone();
    });
    decline.addEventListener("click", (event) => {
      if (!this.#hold.blocks(event)) void this.#askDecline();
    });
    // A held key never acts: the repeat of Enter would click again, after the hold.
    for (const button of [postpone, decline]) {
      button.addEventListener("keydown", (event) => {
        if (event.repeat) event.preventDefault();
      });
    }
    // What moves the two buttons under a pointer aimed at them holds them for a second: a notice
    // above the page that appears, goes or grows (the head line moves down), and Links appearing or
    // changing its count (the group moves sideways). It is the position that counts, measured after
    // the change: a change that moves nothing (a notice hidden again, a count that stays) holds
    // nothing, so a page that streams answers or refused messages cannot keep the buttons held.
    this.#placed = this.#placeOf();
    const watched = [
      ...["look-note", "notice-box", "refused", "send-note"],
      ...["page-bar", "page-head", "page-tools", "links-open"],
    ].map((name) => part(name));
    const check = (): void => this.#checkMoved();
    const changed = new MutationObserver(check);
    for (const element of watched) {
      changed.observe(element, {
        attributes: true,
        attributeFilter: ["hidden"],
        childList: true,
        characterData: true,
        subtree: true,
      });
    }
    // A change that no mutation shows (a face that loads, a window that narrows) resizes a box.
    if (typeof ResizeObserver !== "undefined") {
      const resized = new ResizeObserver(check);
      for (const element of watched) resized.observe(element);
    }
  }

  /**
   * The board was drawn. `pageKey` names the page shown (or the plain question): another one holds
   * the buttons again, for what they apply to is another page's.
   */
  render(board: Board, shown: readonly string[], pageKey: string, plain: boolean): void {
    this.#shown = shown;
    const closed = board.state.closed !== undefined;
    const open = this.#shownOpen().length > 0;
    const words = NAMES[plain ? "plain" : "page"];
    for (const name of ["postpone", "decline"] as const) {
      const button = part<HTMLButtonElement>(name);
      button.hidden = closed;
      button.disabled = !open;
      button.setAttribute("aria-label", words[name]);
      button.dataset.tip = words[name];
    }
    if (this.#pageKey !== pageKey) {
      this.#pageKey = pageKey;
      this.holdAgain();
    }
    if (closed) this.#decline.shellClose();
  }

  /** Something the shell drew over the board closed: it may have covered the buttons. */
  holdAgain(): void {
    this.#placed = this.#placeOf();
    this.#hold.start([part("postpone"), part("decline")]);
  }

  /** Where the two buttons are now, to the half pixel. */
  #placeOf(): string {
    return ["postpone", "decline"]
      .map((name) => {
        const box = part(name).getBoundingClientRect();
        return `${Math.round(box.top * 2)},${Math.round(box.left * 2)}`;
      })
      .join(";");
  }

  /** The buttons are held again only when something moved them. */
  #checkMoved(): void {
    const now = this.#placeOf();
    if (now !== this.#placed) this.holdAgain();
  }

  /** The board ended (the session is over, another tab holds the board): nothing stays open. */
  end(): void {
    this.#decline.shellClose();
  }

  /** The questions shown with the selected one that are still open to an answer. */
  #shownOpen(): readonly string[] {
    const board = this.#hooks.board();
    if (board === undefined) return [];
    return this.#shown.filter((id) => isOpenToAnswer(board, id));
  }

  /** The questions shown that are still open to an answer, each at the wording the user sees. */
  #targets(): { questionId: string; wording: number }[] {
    const board = this.#hooks.board();
    return this.#shownOpen().flatMap((questionId) => {
      const question = board === undefined ? undefined : questionOf(board, questionId);
      return question === undefined ? [] : [{ questionId, wording: question.wording }];
    });
  }

  async #postpone(): Promise<void> {
    const questions = this.#targets();
    await this.#settle("postponing", questions, { type: "postpone", questions });
  }

  async #askDecline(): Promise<void> {
    const board = this.#hooks.board();
    const questions = this.#targets();
    if (board === undefined || questions.length === 0) return;
    const declined = await this.#decline.ask({
      questions: questions.map(({ questionId }) => ({
        number: board.document.questions.findIndex((entry) => entry.id === questionId) + 1,
        title: questionOf(board, questionId)?.title ?? questionId,
      })),
      // The answers ready among them, which declining discards.
      ready: questions.filter(({ questionId }) => statusOf(board, questionId)?.draft !== undefined)
        .length,
    });
    if (declined === undefined) {
      part("decline").focus();
      return;
    }
    const done = await this.#settle("declining", questions, {
      type: "decline",
      questions,
      ...(declined.reason === undefined ? {} : { reason: declined.reason }),
    });
    if (done) this.#focusSelected();
    else part("decline").focus();
  }

  /** A declined page has nothing left for the buttons: the focus goes to the question list's own. */
  #focusSelected(): void {
    document
      .querySelector<HTMLElement>(
        '[data-shell="list"] [aria-current="true"], [data-shell="strip"] [aria-current="true"]',
      )
      ?.focus();
  }

  /**
   * One request for every open question shown, each with the wording the user saw: the session
   * refuses it whole when one has been reworded since. True when it was done.
   */
  async #settle(what: string, questions: readonly unknown[], request: Request): Promise<boolean> {
    if (questions.length === 0 || this.#busy) return false;
    this.#busy = true;
    const reply = await this.#hooks.request(request).finally(() => {
      this.#busy = false;
    });
    if (reply.type === "refused" && reply.reason === "outdated-question") {
      say(
        part("send-note"),
        `Not done: ${what} was refused, the question was reworded as you clicked. Read the new wording, then try again.`,
      );
    } else if (reply.type !== "done") {
      say(part("send-note"), `Not done: ${what} was refused (${reasonOf(reply)}).`);
    }
    // The session changed what it holds, or refused to: the form shows that, not what it produced.
    this.#hooks.redrawPlain();
    return reply.type === "done";
  }
}
