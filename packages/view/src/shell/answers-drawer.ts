// The answers drawer's content and its commands (EXPERIENCE.md, Layout, "Answers drawer", and
// Answering; threat model, T-4): one card for each ready answer of the page shown, the tab that says
// how many, and Decline…, Postpone and Send. The modes, the hold after the pinning and what was in
// view are `drawer.ts`; this is what draws and what the commands ask of the session. "Send" names
// the answers as they are drawn here, once the drawer is pinned and held no more, every card has been
// in view and no page changed an answer a moment ago; the session refuses any it no longer holds.

import type { AnswerMarks, BarRow } from "./answers.ts";
import { cardView } from "./card-view.ts";
import type { Reply, Request } from "./connection.ts";
import { DeclineDialog } from "./decline-dialog.ts";
import { OFFLINE_NOTE, part, say } from "./dom.ts";
import { Drawer, type DrawerOptions } from "./drawer.ts";
import { tabOf } from "./drawer-model.ts";
import { type Board, barRowsOf, isOpenToAnswer, questionOf, statusOf } from "./model.ts";
import { HELD_NOTE, MENU_OPEN_NOTE, UNSHOWN_NOTE } from "./notes.ts";

export type AnswersHooks = {
  readonly board: () => Board | undefined;
  readonly active: () => string | undefined;
  readonly request: (request: Request) => Promise<Reply>;
  /** The record of what the user read, which the lists share. */
  readonly marks: AnswerMarks;
  /** A menu was still open over the answers: it closed, and the Send is not to go through. */
  readonly menuClosed: () => boolean;
  /** Something the shell draws over the board closed: the holds start again (`BoardExtras`). */
  readonly overlayClosed: () => void;
  /** A Send of these answers was applied, asked for while `from` was selected (Issue #91). */
  readonly sent: (from: string | undefined, questionIds: readonly string[]) => void;
  /** The session changed what it holds: the plain form shows that, not what it produced itself. */
  readonly redrawPlain: () => void;
  /** The user read a value: the lists say "Ready · changed" of what changes after it. */
  readonly read: () => void;
  readonly drawer?: Pick<DrawerOptions, "clock" | "covered">;
};

const reasonOf = (reply: Reply): string =>
  reply.type === "refused" ? reply.reason : reply.type === "offline" ? "offline" : "unexpected";

export class AnswersDrawer {
  readonly #hooks: AnswersHooks;
  readonly drawer: Drawer;
  readonly #decline: DeclineDialog;
  /** The questions whose value view the user left open. */
  readonly #open = new Set<string>();
  #rows: readonly BarRow[] = [];
  #shown: readonly string[] = [];
  #pageKey: string | undefined;
  /** The questions that had an answer ready when the page was last drawn: a new one pulses the tab. */
  #known = new Set<string>();
  #signature = "";
  /** A command's request is out: the session has not answered it yet. */
  #busy = false;
  #turn: ReturnType<typeof setTimeout> | undefined;

  constructor(hooks: AnswersHooks) {
    this.#hooks = hooks;
    this.drawer = new Drawer({
      ...hooks.drawer,
      changed: () => this.#redraw(),
      stale: () => {
        // What the drawer said of its own state goes with it; a refusal the session gave stays.
        const note = part("send-note");
        if ([HELD_NOTE, MENU_OPEN_NOTE, UNSHOWN_NOTE].includes(note.textContent ?? "")) {
          say(note, undefined);
        }
      },
    });
    this.#decline = new DeclineDialog({
      ...(hooks.drawer?.clock === undefined ? {} : { clock: hooks.drawer.clock }),
      overlayClosed: () => hooks.overlayClosed(),
    });
    part("send").addEventListener("click", () => this.#send());
    part("postpone").addEventListener("click", () => void this.#postpone());
    part("decline").addEventListener("click", () => void this.#askDecline());
  }

  /** The answers drawn now, as "Send" names them. */
  get rows(): readonly BarRow[] {
    return this.#rows;
  }

  /**
   * The board was drawn. `pageKey` names the page shown (or the plain question): another one closes
   * the drawer and starts the count of what was shown over (EXPERIENCE.md, Answers drawer).
   */
  render(board: Board, shown: readonly string[], pageKey: string): void {
    this.#shown = shown;
    const rows = barRowsOf(board, shown);
    const now = performance.now();
    const first = this.#pageKey !== pageKey;
    if (first) {
      this.#pageKey = pageKey;
      this.#open.clear();
      this.drawer.pageChanged();
    }
    this.#hooks.marks.paint(rows, now);
    const arrived = rows.filter((row) => !this.#known.has(row.questionId));
    this.#known = new Set(rows.map((row) => row.questionId));
    // A page just shown is the baseline: what was ready on it is no news. A new answer pulses the tab
    // while the drawer is closed (not under reduced motion: the pulse then runs nowhere).
    if (!first && arrived.length > 0 && !this.drawer.open) this.drawer.pulse();
    this.#rows = rows;
    if (board.state.closed !== undefined) {
      this.drawer.close(false);
      this.#decline.shellClose();
    }
    this.#redraw();
  }

  /** The board ended (the session is over, another tab holds the board): nothing stays open. */
  end(): void {
    this.drawer.close(false);
    this.#decline.shellClose();
  }

  /** The header's Send, when every ready answer is of the page shown: the drawer opens pinned. */
  pin(): void {
    this.drawer.pin();
  }

  // ---- Drawing ----

  #redraw(): void {
    const board = this.#hooks.board();
    if (board === undefined) return;
    const now = performance.now();
    const { marks } = this.#hooks;
    const rows = this.#rows;
    const pinned = this.drawer.pinned;
    const changed = rows.filter((row) => marks.marksOf(row.questionId, now).changedSinceRead);
    const tab = tabOf({
      ready: rows.length,
      changed: changed.length,
      openQuestions: this.#shownOpen().length,
    });
    const button = part("drawer-tab");
    button.dataset.dot = tab.dot;
    part("drawer-tab-text").textContent = tab.text;
    this.#drawCards(board, rows, now, pinned);
    this.#drawCommands(board, rows, now);
    this.#schedule(now);
    this.drawer.recheck();
    this.#drawStanding(rows, pinned);
  }

  #drawCards(board: Board, rows: readonly BarRow[], now: number, pinned: boolean): void {
    const { marks } = this.#hooks;
    const signature = JSON.stringify([
      pinned,
      rows.map((row) => [
        row.questionId,
        row.number,
        questionOf(board, row.questionId)?.title,
        // The page was rewritten under a draft: the card says it is from an earlier version.
        statusOf(board, row.questionId)?.draft?.outdated === true,
        marks.marksOf(row.questionId, now),
        this.#open.has(row.questionId),
      ]),
    ]);
    if (signature === this.#signature) return;
    this.#signature = signature;
    const box = part("rows");
    const kept = box.scrollTop;
    const focused = document.activeElement;
    const focusKey =
      focused instanceof Element ? focused.closest("li")?.getAttribute("data-question") : undefined;
    const empty = rows.length === 0;
    box.replaceChildren(
      ...(empty
        ? [emptyLine(this.#shownOpen().length > 0)]
        : cardView({
            board,
            rows,
            marks,
            now,
            open: this.#open,
            pinned,
            toggled: (questionId, number, open) => this.#toggled(questionId, number, open),
          })),
    );
    box.scrollTop = kept;
    if (focusKey !== undefined && focusKey !== null) {
      const again = ([...box.children] as HTMLElement[]).find(
        (li) => li.dataset.question === focusKey,
      );
      again?.querySelector<HTMLElement>("summary")?.focus({ preventScroll: true });
    }
    this.drawer.cardsDrawn();
  }

  #drawCommands(board: Board, rows: readonly BarRow[], now: number): void {
    const closed = board.state.closed !== undefined;
    const held = this.drawer.commandsHeld();
    const send = part<HTMLButtonElement>("send");
    send.disabled = rows.length === 0 || closed;
    // While held, or while a card has not been shown, the button stays clickable, so that the click
    // can be answered; it keeps its ink, dimmed.
    const waiting = this.drawer.pinned && this.drawer.unshown() > 0;
    send.setAttribute("aria-disabled", String(held || this.#hooks.marks.held(now) || waiting));
    send.textContent = rows.length > 1 ? `Send these ${rows.length} answers` : "Send these answers";
    const open = this.#shownOpen().length > 0;
    for (const name of ["postpone", "decline"]) {
      const button = part<HTMLButtonElement>(name);
      button.disabled = !open;
      button.setAttribute("aria-disabled", String(held));
    }
  }

  /** The note while a card has not been in view: it says why Send is off, and goes with the cause. */
  #drawStanding(rows: readonly BarRow[], pinned: boolean): void {
    const note = part("send-note");
    const waiting = pinned && rows.length > 0 && this.drawer.unshown() > 0;
    // Not while something covers the board: a note that shows brings the main area back from the chat.
    if (waiting && note.hidden && !this.drawer.covered()) say(note, UNSHOWN_NOTE);
    else if (!waiting && !note.hidden && note.textContent === UNSHOWN_NOTE) say(note, undefined);
  }

  /** The next time the drawer needs drawing again: a hold or a fresh mark ending. */
  /** Stops what the drawer set going: its timer and the document's listeners. */
  dispose(): void {
    clearTimeout(this.#turn);
    this.drawer.dispose();
  }

  #schedule(now: number): void {
    clearTimeout(this.#turn);
    const turn = this.#hooks.marks.nextTurn(now);
    if (turn !== undefined) this.#turn = setTimeout(() => this.#redraw(), turn - now + 20);
  }

  #toggled(questionId: string, number: number, open: boolean): void {
    if (open) this.#open.add(questionId);
    else this.#open.delete(questionId);
    this.#hooks.marks.read(questionId, number);
    say(part("send-note"), undefined);
    this.#hooks.read();
    this.#signature = "";
    this.#redraw();
  }

  /** The questions shown with the selected one that are still open to an answer. */
  #shownOpen(): readonly string[] {
    const board = this.#hooks.board();
    if (board === undefined) return [];
    return this.#shown.filter((id) => isOpenToAnswer(board, id));
  }

  // ---- The commands ----

  #send(): void {
    const board = this.#hooks.board();
    const rows = this.#rows;
    if (board === undefined || rows.length === 0 || !this.drawer.pinned) return;
    const { marks } = this.#hooks;
    // A menu still open may cover the drawer: it closes, which starts the holds, and nothing is sent.
    if (this.#hooks.menuClosed()) {
      say(part("send-note"), marks.held(performance.now()) ? HELD_NOTE : MENU_OPEN_NOTE);
      return;
    }
    // The second after the pinning: the command does nothing at all, as it looks.
    if (this.drawer.commandsHeld()) return;
    // An answer that changed a moment ago is told first: the card was not shown for that reason.
    if (marks.held(performance.now())) {
      say(part("send-note"), HELD_NOTE);
      return;
    }
    if (this.drawer.unshown() > 0) {
      say(part("send-note"), UNSHOWN_NOTE);
      return;
    }
    // The question shown now is where a move after this Send starts from, whatever the user selects
    // before the reply comes.
    const from = this.#hooks.active();
    const answers = rows.map((row) => ({ questionId: row.questionId, draft: row.number }));
    // A second click while the session has not answered the first sends no second request.
    if (this.#busy) return;
    this.#busy = true;
    void this.#hooks.request({ type: "send", answers }).then((reply) => {
      this.#busy = false;
      if (reply.type === "done") {
        this.#hooks.sent(
          from,
          answers.map((answer) => answer.questionId),
        );
        say(part("send-note"), undefined);
        this.drawer.close(true);
        return;
      }
      // The request may have left before the connection dropped: the shell cannot know.
      if (reply.type === "offline") return say(part("send-note"), OFFLINE_NOTE);
      const why =
        reply.type === "refused" && (reply.reason === "stale" || reply.reason === "no-draft")
          ? "an answer changed as you clicked"
          : `the session refused it (${reasonOf(reply)})`;
      say(part("send-note"), `Not sent: ${why}. Read the answers above, then send again.`);
    });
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
    // A script's click on a command of a drawer that is not pinned: the buttons are inert, and so is this.
    if (!this.drawer.pinned || this.drawer.commandsHeld()) return;
    const questions = this.#targets();
    if (await this.#settle("postponing", questions, { type: "postpone", questions })) {
      this.drawer.close(true);
    }
  }

  async #askDecline(): Promise<void> {
    if (!this.drawer.pinned || this.drawer.commandsHeld()) return;
    const board = this.#hooks.board();
    const questions = this.#targets();
    if (board === undefined || questions.length === 0) return;
    const ready = this.#rows.filter((row) =>
      questions.some((q) => q.questionId === row.questionId),
    );
    const declined = await this.#decline.ask({
      questions: questions.map(({ questionId }) => ({
        number: board.document.questions.findIndex((entry) => entry.id === questionId) + 1,
        title: questionOf(board, questionId)?.title ?? questionId,
      })),
      ready: ready.length,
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
    if (done) this.drawer.close(true);
    else part("decline").focus();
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

const emptyLine = (openQuestions: boolean): HTMLElement => {
  const line = document.createElement("li");
  line.className = "as-drawer-empty";
  line.textContent = openQuestions
    ? "No answer is ready on this page yet. A page hands one over when you use a value on it."
    : "Nothing is left to answer on this page.";
  return line;
};
