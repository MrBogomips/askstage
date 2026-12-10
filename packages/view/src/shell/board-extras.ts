// What the look adds to the plain shell, wired to it in one place: the theme and mode controls, the
// token files' look and what they got wrong, the list as rail or strip, the splitters, "Send n
// answers" in the header, the question before closing, and the brand screens. `shell.ts` calls in
// here; nothing here reaches into it beyond the hooks it hands over.

import type { LookMessage } from "@askstage/contract";
import { askWithList, CANCEL, closeListDialog } from "./answer-list.ts";
import type { AnswerMarks, BarRow } from "./answers.ts";
import { Appearance } from "./appearance.ts";
import { BrandScreens } from "./brand.ts";
import { BoardChanges } from "./changes.ts";
import { ChatPanel } from "./chat-panel.ts";
import { closeQuestion } from "./closing-words.ts";
import type { Reply, Request } from "./connection.ts";
import { el, OFFLINE_NOTE, part, say } from "./dom.ts";
import { drawHeader, endHeader } from "./header-state.ts";
import { formOf } from "./list-form.ts";
import { lookOf } from "./look-of.ts";
import { boardMenus } from "./menu.ts";
import { allRowsOf, type Board } from "./model.ts";
import { mediaQueries, narrowForm } from "./narrow-model.ts";
import { HELD_NOTE, MENU_OPEN_NOTE } from "./notes.ts";
import { DEFAULT_PREFERENCES, type Preferences, preferenceStore } from "./preferences.ts";
import { Splitters } from "./splitters.ts";
import { showCurrent } from "./strip-scroll.ts";
import { stripView } from "./strip-view.ts";
import { ViewMenu } from "./view-menu.ts";

export type ShellHooks = {
  readonly request: (request: Request) => Promise<Reply>;
  readonly select: (questionId: string) => void;
  /** The drawer's record of what the user read: the lists share it. */
  readonly marks: AnswerMarks;
  /** Draws the answers drawer again, so its hold and its marks show what the holds now say. */
  readonly redrawBar: () => void;
  /** A Send of this list was applied by the session (Issue #91). */
  readonly sent: (from: string | undefined, questionIds: readonly string[]) => void;
  /** The header's Send for answers of the page shown: the drawer opens pinned (Issue #154). */
  readonly pinDrawer: () => void;
  /** The questions the page shown holds, or the plain question alone. */
  readonly shownWith: () => readonly string[];
  /** The thread holds a message the user has not seen: the collapsed chat's rail says so. */
  readonly unread: (unread: boolean) => void;
};

/** How long the board waits for the token files' look before it shows with the defaults. */
export const LOOK_WAIT_MS = 300;

/** How long the page stays hidden with no board at all, before the shell's own words show. */
export const FIRST_BOARD_WAIT_MS = 1_500;

const SOURCE_TEXT = { user: "Your token file", project: "The project's token file" } as const;

const reasonOf = (reply: Reply): string =>
  reply.type === "refused" ? reply.reason : reply.type === "offline" ? "offline" : "unexpected";

export class BoardExtras {
  readonly #hooks: ShellHooks;
  /** The View menu; the appearance's first drawing comes before it exists, so it is declared first. */
  #view: ViewMenu | undefined;
  readonly #appearance = new Appearance(document.documentElement, () => this.#drawView());
  readonly #brand = new BrandScreens(() => this.#appearance.animate);
  readonly #changes = new BoardChanges();
  /** The window is too narrow for the rail: the list is the strip, whatever is kept (Issue #47). */
  readonly #narrowList = matchMedia(mediaQueries.listStrip);
  readonly #chatPanel: ChatPanel;
  readonly #splitters: Splitters;
  #preferences: Preferences = DEFAULT_PREFERENCES;
  #board: Board | undefined;
  #active: string | undefined;
  /** The questions with a change asked and not yet rewritten: the strip marks them as the rail does. */
  #changeAsked: ReadonlySet<string> = new Set();
  /** A pointer button is down in the shell's document: a drawing that replaces elements waits. */
  #pointerDown = false;
  #redrawAfterPointer = false;
  #lookKnown = false;
  #started = false;
  #startTimer: ReturnType<typeof setTimeout> | undefined;

  constructor(hooks: ShellHooks) {
    this.#hooks = hooks;
    this.#chatPanel = new ChatPanel(
      () => this.#inView(),
      (unread) => hooks.unread(unread),
    );
    this.#view = new ViewMenu({
      group: boardMenus,
      set: (patch) => void preferenceStore.set(patch),
      closed: () => this.overlayClosed(),
    });
    this.#drawView();
    document.addEventListener("pointerdown", () => (this.#pointerDown = true), { capture: true });
    for (const end of ["pointerup", "pointercancel"]) {
      document.addEventListener(end, () => (this.#pointerDown = false), { capture: true });
    }
    this.#narrowList.addEventListener("change", () => this.#drawList());
    // With no board in a moment (the session is not there, the link is wrong), whatever the shell
    // has to say shows on the default look: the page is never left blank.
    // A tab that was hidden comes back: what a page handed over meanwhile was not seen, so its
    // hold starts now (threat model, T-4).
    document.addEventListener("visibilitychange", () => {
      if (document.visibilityState === "visible" && this.#started) this.#inView();
    });
    setTimeout(() => {
      // A board that came meanwhile shows by its own start, with its look and its screen.
      if (this.#board === undefined) document.body.removeAttribute("data-starting");
    }, FIRST_BOARD_WAIT_MS);
    this.#splitters = new Splitters(DEFAULT_PREFERENCES.widths, (widths) => {
      void preferenceStore.set({ widths });
    });
    preferenceStore.subscribe((now) => {
      this.#preferences = now;
      this.#splitters.show(now.widths);
      this.#drawList();
    });
    addEventListener("resize", () => {
      this.#splitters.refit();
      showCurrent(part("strip"));
    });
    part("send-all").addEventListener("click", () => void this.#sendAll());
  }

  /**
   * "Send" found a menu open: it may be covering the answers drawer, where a page swapped an answer
   * unseen. The menu closes, which starts the holds again, and true says the Send is not to go
   * through (threat model, T-4).
   */
  menuClosed(): boolean {
    return boardMenus.closeAll();
  }

  /** The token files' look, from the session process. */
  look(message: LookMessage): void {
    this.#appearance.look(lookOf(message));
    this.#drawLookNote(message);
    this.#lookKnown = true;
    // A look that came after the wait still decides the activation screen: with animation off the
    // screen that started on the defaults lifts at once, as for a key (Issue #35).
    if (this.#started && !this.#appearance.animate) this.#brand.liftActivation();
    this.#start();
  }

  /** The main area comes back from the chat, if the chat has its place (the header's Send, Issue #154). */
  showMain(): void {
    this.#chatPanel.showMain();
  }

  /** The chat became a rail or a column, or the list did: what depends on the widths is drawn again. */
  sidesChanged(chatCollapsed: boolean): void {
    this.#chatPanel.collapse(chatCollapsed);
    this.#splitters.refit();
  }

  /** The shell drew the board. */
  render(board: Board, active: string, changeAsked: ReadonlySet<string> = new Set()): void {
    this.#board = board;
    this.#chatPanel.render(board);
    this.#active = active;
    this.#changeAsked = changeAsked;
    this.#changes.paint(allRowsOf(board), performance.now());
    this.#drawList();
    drawHeader(allRowsOf(board).length, board.state.closed !== undefined);
    if (this.#lookKnown) this.#start();
    else this.#startTimer ??= setTimeout(() => this.#start(true), LOOK_WAIT_MS);
    if (board.state.closed !== undefined) {
      // A list still open asks about a session that is over: it goes, and nothing is sent.
      closeListDialog();
      if (this.#started) this.#brand.closed(board);
    }
  }

  /** The board ended: its notice shows alone. */
  ended(): void {
    this.#started = true;
    document.body.removeAttribute("data-starting");
    // A list still open would cover the board's last notice, and its Send can reach nobody.
    closeListDialog();
    this.#brand.ended();
    this.#chatPanel.ended();
    endHeader();
  }

  /** The user clicked Close. With answers ready and not sent, the shell asks first (Issue #3). */
  async close(): Promise<void> {
    const board = this.#board;
    if (board === undefined) return;
    const rows = allRowsOf(board);
    if (rows.length === 0) return this.#closeNow();
    const { included, held } = this.#split(rows);
    const choice = await askWithList({
      title: closeQuestion(included.length, rows.length),
      intro:
        "These answers are ready and not sent. An answer you do not send is discarded: the agent will not see it.",
      board,
      rows: included,
      held,
      heldNote:
        "Not in this Send, because a page changed them a moment ago, and discarded if you close now:",
      marks: this.#hooks.marks,
      closed: () => this.overlayClosed(),
      actions: [
        { value: CANCEL, label: "Cancel" },
        { value: "close", label: "Close without sending" },
        { value: "send", label: "Send and close", primary: true, needsAnswers: true },
      ],
    });
    if (choice === "close") return this.#closeNow();
    if (choice !== "send") return;
    // A Send the session refuses closes nothing: the user reads the answers again first.
    // The session closes next: nothing is left to move to (FR-25).
    if (await this.#send(included, false)) await this.#closeNow();
  }

  // ---- The first showing ----

  /**
   * The opening state's word on the activation screen (minor 1.6): false when it was shown today.
   * Kept from the first state only; none, as from an older session process, shows it.
   */
  noteActivation(show: boolean | undefined): void {
    if (this.#activationNoted) return;
    this.#activationNoted = true;
    this.#activation = show;
  }

  #activationNoted = false;
  #activation: boolean | undefined;

  #start(timedOut = false): void {
    const board = this.#board;
    if (this.#started || board === undefined || (!this.#lookKnown && !timedOut)) return;
    this.#started = true;
    clearTimeout(this.#startTimer);
    document.body.removeAttribute("data-starting");
    if (board.state.closed === undefined) {
      this.#brand.activate(
        board.document.questions.length,
        () => this.#inView(),
        this.#activation !== false,
      );
    } else this.#brand.closed(board);
  }

  /**
   * The user sees the board from now (its first showing, the activation screen gone, the tab back
   * in view): the holds on what a page handed over while the board was hidden or covered start
   * here, so nothing is sent that was not shown for the hold (T-4).
   */
  #inView(): void {
    const now = performance.now();
    this.#hooks.marks.shown(now);
    this.#changes.shown(now);
    if (this.#active !== undefined) this.#hooks.select(this.#active);
  }

  /**
   * Something the shell drew over the board at the user's request (a menu, the legend, the
   * feedback dialog) closed. It may have covered the answers drawer and "Send", so the hold of every
   * unsent answer of a page starts again at once: both "Send"s check it when they are clicked. The
   * drawer is drawn again to show it, and only the drawer: while a pointer button is down (a press
   * outside a menu closed it) the drawing waits until it is up, since a press and a release on
   * elements that were replaced between them make no click (threat model, T-4).
   */
  overlayClosed(): void {
    const now = performance.now();
    this.#hooks.marks.shown(now);
    this.#changes.shown(now);
    if (this.#pointerDown) {
      if (!this.#redrawAfterPointer) {
        this.#redrawAfterPointer = true;
        // The click, if there is one, is dispatched before this timer runs.
        document.addEventListener("pointerup", () => setTimeout(() => this.#redraw(), 0), {
          once: true,
          capture: true,
        });
        // A release outside the window may never reach the document: the drawer is drawn by then.
        setTimeout(() => this.#redraw(), 600);
      }
    } else this.#hooks.redrawBar();
  }

  #redraw(): void {
    if (!this.#redrawAfterPointer) return;
    this.#redrawAfterPointer = false;
    this.#hooks.redrawBar();
  }

  // ---- The list ----

  #drawList(): void {
    const board = this.#board;
    const active = this.#active;
    if (board === undefined || active === undefined) return;
    const form = narrowForm(formOf(board, this.#preferences.list), this.#narrowList.matches);
    document.documentElement.setAttribute("data-list", form);
    const strip = part("strip");
    strip.hidden = form !== "strip";
    strip.replaceChildren(
      ...(form === "strip"
        ? stripView(
            board,
            active,
            this.#hooks.select,
            this.#changeAsked,
            this.#hooks.marks.changedAmong(allRowsOf(board)),
          )
        : []),
    );
    // The strip's own box shows the step of the page in view, and nothing outside it moves.
    showCurrent(strip);
    // One list at a time: the rail's questions are not kept, hidden, beside the strip's.
    if (form === "strip") part("list").replaceChildren();
    // Back to the rail: the shell draws it again.
    else if (part("list").childElementCount === 0) this.#hooks.select(active);
    this.#drawView();
  }

  /** The View menu shows what is kept, the look's themes and the form Auto took. */
  #drawView(): void {
    // Before the menu exists nothing else of this class does either: the appearance draws first.
    if (this.#view === undefined) return;
    const board = this.#board;
    this.#view.draw({
      preferences: this.#appearance.preferences,
      look: this.#appearance.current,
      mode: this.#appearance.mode,
      form: board === undefined ? undefined : formOf(board, this.#preferences.list),
    });
  }

  // ---- What the token files got wrong ----

  #drawLookNote(message: LookMessage): void {
    const note = part("look-note");
    const count = message.diagnostics.length;
    note.hidden = count === 0;
    part("look-note-summary").textContent =
      count === 1 ? "Token files: 1 problem" : `Token files: ${count} problems`;
    part("look-note-list").replaceChildren(
      ...message.diagnostics.map((problem) =>
        el(
          "li",
          {},
          `${SOURCE_TEXT[problem.source]}${problem.path === "" ? "" : `, ${problem.path}`}: ${problem.message}`,
        ),
      ),
    );
  }

  // ---- Sending and closing ----

  #split(rows: readonly BarRow[]): { included: readonly BarRow[]; held: readonly BarRow[] } {
    const now = performance.now();
    return {
      included: rows.filter((row) => !this.#changes.held(row.questionId, now)),
      held: rows.filter((row) => this.#changes.held(row.questionId, now)),
    };
  }

  /** "Send n answers": the list first, then only what it listed (Issue #24; threat model, T-4). */
  async #sendAll(): Promise<void> {
    const board = this.#board;
    if (board === undefined) return;
    if (this.menuClosed()) {
      const held = this.#hooks.marks.held(performance.now());
      return say(part("send-note"), held ? HELD_NOTE : MENU_OPEN_NOTE);
    }
    // The answers are shown in the main area: where the chat has its place, it gives it back first.
    this.showMain();
    const everything = allRowsOf(board);
    const shown = this.#hooks.shownWith();
    if (everything.length > 0 && everything.every((row) => shown.includes(row.questionId))) {
      // Every ready answer is of the page shown: the drawer shows them, pinned, and its Send is held
      // and waits for each card to be in view; nothing is listed or sent from here.
      this.#hooks.pinDrawer();
      return;
    }
    const { included, held } = this.#split(everything);
    const choice = await askWithList({
      title: included.length === 1 ? "Send 1 answer?" : `Send ${included.length} answers?`,
      intro:
        "These are the answers the agent will receive, from every page. Open a value to read exactly what is sent.",
      board,
      rows: included,
      held,
      heldNote:
        "Not in this Send, because a page changed them a moment ago: read them, then send them from this list again:",
      marks: this.#hooks.marks,
      closed: () => this.overlayClosed(),
      actions: [
        { value: CANCEL, label: "Cancel" },
        {
          value: "send",
          label: included.length === 1 ? "Send 1 answer" : `Send ${included.length} answers`,
          primary: true,
          needsAnswers: true,
        },
      ],
    });
    if (choice === "send") await this.#send(included);
  }

  /** Sends the rows; `moveOn` lets Next question after Send select the next question (FR-25). */
  async #send(rows: readonly BarRow[], moveOn = true): Promise<boolean> {
    if (rows.length === 0) return false;
    // Where a move after this Send starts from: the question shown when it was asked for.
    const from = this.#active;
    const reply = await this.#hooks.request({
      type: "send",
      answers: rows.map((row) => ({ questionId: row.questionId, draft: row.number })),
    });
    if (reply.type === "done") {
      say(part("send-note"), undefined);
      if (moveOn) {
        this.#hooks.sent(
          from,
          rows.map((row) => row.questionId),
        );
      }
      return true;
    }
    if (reply.type === "offline") {
      // The request may have left before the connection dropped: the shell cannot know.
      say(part("send-note"), OFFLINE_NOTE);
      return false;
    }
    const why =
      reply.type === "refused" && (reply.reason === "stale" || reply.reason === "no-draft")
        ? "an answer changed while the list was open"
        : `the session refused it (${reasonOf(reply)})`;
    say(part("send-note"), `Not sent: ${why}. Nothing was sent; open the list again to read it.`);
    return false;
  }

  async #closeNow(): Promise<void> {
    const reply = await this.#hooks.request({ type: "close" });
    if (reply.type === "offline") say(part("send-note"), OFFLINE_NOTE);
    else if (reply.type !== "done") {
      say(part("send-note"), `Not done: closing was refused (${reasonOf(reply)}).`);
    }
  }
}
