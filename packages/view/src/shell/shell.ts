// The shell: it holds the token, is the only thing that talks to the session process, loads each page
// in its own sandboxed frame and hears a page through the bridge's two messages and nothing else.
// Drafts live in the session process; the shell draws what it last heard and sends what it showed.

import {
  BOARD_RESPONSES,
  type BoardDocument,
  type BoardPage,
  type BridgeRefusal,
  checkPageMessage,
  type RefusedMessage,
} from "@askstage/contract";
import { reviewOpen } from "./answer-list.ts";
import { AnswerMarks } from "./answers.ts";
import { BoardExtras } from "./board-extras.ts";
import { ChatColumn } from "./chat.ts";
import { drawClosedNotice } from "./closed-notice.ts";
import { BoardConnection, type Reply, type Request } from "./connection.ts";
import { el, part, say, theirs } from "./dom.ts";
import { Feedback } from "./feedback/index.ts";
import { PageSlot, type SlotTrouble } from "./frame.ts";
import { keepHeadFit } from "./head-fit.ts";
import { keepHeaderFit } from "./header-fit.ts";
import { isMac } from "./key-words.ts";
import { Links } from "./links/index.ts";
import { clear as clearSaid, say as saySaid } from "./links/outcome.ts";
import { liveSayer } from "./live-say.ts";
import {
  allRowsOf,
  type Board,
  type BoardState,
  isOpenToAnswer,
  pageOf,
  pageStateOf,
  questionOf,
  shownWith,
  statusOf,
} from "./model.ts";
import { overNetwork, showNetwork } from "./network.ts";
import {
  answeredByOneAct,
  movedWords,
  nextOpenAfter,
  nextQuestionAfterAnswer,
} from "./next-question.ts";
import { keepNoticeFloor } from "./notice-floor.ts";
import { AnswerActs, LATCH_POLL_MS } from "./page-act.ts";
import { frameActed, linksOfPage, PageCites, userActive } from "./page-cite.ts";
import { PageCommands } from "./page-commands.ts";
import { drawPageHead, markReadOnly } from "./page-head.ts";
import { PageZoom } from "./page-zoom.ts";
import {
  type PlainDrawn,
  plainForm,
  plainKeyOf,
  typedToKeep,
  UNSENT_ATTRIBUTE,
} from "./plain-form.ts";
import { OverLongMemory } from "./plain-overlong.ts";
import { pinWhenLong } from "./plain-pin.ts";
import {
  bindPreferences,
  DEFAULT_PREFERENCES,
  feedPreferences,
  preferenceStore,
} from "./preferences.ts";
import { drawProgress } from "./progress.ts";
import { progressOf } from "./progress-model.ts";
import { entriesOf, nextOpen, numbered, stepFrom } from "./question-keys.ts";
import { isPageReason, RefusalTally, refusalNotice } from "./refusals.ts";
import { coverOf } from "./send-keys.ts";
import { ShellKeys } from "./shell-keys.ts";
import { SidesLayout } from "./sides-layout.ts";
import { StatusBar } from "./statusbar.ts";
import { themeOf } from "./tokens.ts";
import { DRAFT_GAP_MS, Trickle } from "./trickle.ts";

type Draft = Extract<Request, { type: "draft" }>;

const TROUBLE_TEXT: Readonly<Record<SlotTrouble, string>> = {
  "did-not-start": "The page did not start: it never said it was ready. It may be broken.",
  navigated:
    "The page reloaded or tried to go elsewhere. Its address works once, so it shows nothing now.",
};

/** How long the move after an answer waits, so that the list shows the question as ready first. */
const MOVE_DELAY_MS = 400;

const ENDED_TEXT = {
  moved: "This board is open in another tab. Use that tab, or close this one.",
  discarded:
    "This session is over: the agent's session ended or it was left too long. Unsent answers are lost; the agent can ask again.",
  token: "This link does not open a board of the running session. Ask the agent for a new link.",
} as const;

/** Said after why a board ended: nothing is left on it to do. */
const ENDED_TAB = "You can close this tab.";

export class Shell {
  readonly #connection: BoardConnection;
  #document: BoardDocument | undefined;
  #state: BoardState | undefined;
  #active: string | undefined;
  /** What the plain form on screen was drawn from, for the text typed in it (`typedToKeep`). */
  #plainDrawn: PlainDrawn | undefined;
  /** The question the line under the page's head (a citation's opening) was last cleared for. */
  #openedFor: string | undefined;
  /** The question and the words the announcement of the last automatic move was written for. */
  #movedFor: { readonly id: string; readonly lead: string; readonly title: string } | undefined;
  #slot: PageSlot | undefined;
  /** Counts page loads: a ticket that comes back after another load began is dropped. */
  #loading = 0;
  readonly #marks = new AnswerMarks();
  readonly #trickle = new Trickle<Draft>((draft) => this.#sendDraft(draft), {
    set: (run, ms) => setTimeout(run, ms),
    clear: (handle) => clearTimeout(handle as ReturnType<typeof setTimeout>),
  });
  readonly #refusals = new RefusalTally();
  /** The frame that handed each draft over: a late refusal is told only while that frame is shown. */
  readonly #draftSlots = new WeakMap<Draft, PageSlot>();
  /** The notice of refusals waits for the burst's end: drawing it is not paid per message. */
  #refusalTimer: ReturnType<typeof setTimeout> | undefined;
  /** The console line that waits for the gap between two lines (Issue #107). */
  #lineTimer: ReturnType<typeof setTimeout> | undefined;
  #stateTimer: ReturnType<typeof setTimeout> | undefined;
  #ended = false;
  /**
   * The move that waits after an answer, with the question it starts from (Issue #230): the list
   * shows the answer as ready first, and the move is dropped if anything else happens meanwhile.
   */
  #moveTimer: ReturnType<typeof setTimeout> | undefined;
  #moveFrom: string | undefined;
  /** The questions whose answer already moved the board: only the first time moves it (FR-25). */
  readonly #movedBy = new Set<string>();
  /**
   * Polls while a page that an automatic move selected is shown and the browser's activation has
   * not been seen to lapse since the move: no automatic move starts from that page meanwhile, so a
   * click meant for the page left cannot chain through the pages that follow (threat model, T-4).
   */
  #autoPageWatch: ReturnType<typeof setInterval> | undefined;
  /** The answers the plain form on screen produced itself: none of them draws it again. */
  readonly #produced = new Set<string>();
  /** What the look adds: themes, the list's forms, the header's review, the brand screens. */
  readonly #extras: BoardExtras;
  /** Postpone and Decline… in the page's head line (`page-commands.ts`). */
  readonly #commands: PageCommands;
  readonly #zoom: PageZoom;
  readonly #feedback: Feedback;
  readonly #overLong = new OverLongMemory();
  readonly #chat: ChatColumn;
  /** The chat and the list as columns or rails (`sides.ts`); made once the chat is built. */
  #sides: SidesLayout | undefined;
  readonly #links: Links;
  /** A page's citation of a declared link (`page-cite.ts`; Issue #165). */
  readonly #pageCites: PageCites;
  /** The user's act behind a page's answer: one answer for each question (`page-act.ts`; Issue #211). */
  readonly #answerActs: AnswerActs;
  /** The foot of the board: where it is reached and the version (`statusbar.ts`; Issue #229). */
  readonly #statusBar: StatusBar;
  /** The opening state's word on the update is drawn once, from the first state of the page. */
  #updateNoted = false;
  /** Measures the closing notice's floor again (`notice-floor.ts`). */
  readonly #noticeFloor: () => void;
  /** Measures the header's type in the look's face again (`header-fit.ts`). */
  readonly #headerFit: () => void;

  constructor(location: Location) {
    const askId = location.pathname.split("/")[2] ?? "";
    const token = new URLSearchParams(location.search).get("t") ?? "";
    const scheme = location.protocol === "https:" ? "wss" : "ws";
    this.#connection = new BoardConnection({
      url: `${scheme}://${location.host}/ws/${askId}`,
      token,
      // A refused upgrade shows only a close: the board's own link tells whether the host knows it
      // (403 is the invalid-link answer; a HEAD costs no page).
      probe: async () =>
        (
          await fetch(location.href, {
            method: "HEAD",
            cache: "no-store",
            credentials: "omit",
            referrerPolicy: "no-referrer",
          })
        ).status === BOARD_RESPONSES.invalidLink.status,
      events: {
        board: (document) => {
          this.#document = document;
          this.#render();
        },
        state: (state) => {
          const before = this.#board;
          this.#state = state;
          this.#extras.noteActivation(state.activation);
          // The update state belongs to the opening state: later states carry none, and a reload asks again.
          if (!this.#updateNoted) {
            this.#updateNoted = true;
            this.#statusBar.update(state.update);
          }
          feedPreferences(state.preferences);
          this.#answered(before);
          this.#render();
        },
        closed: () => this.#render(),
        discarded: () => this.#end("discarded"),
        moved: () => this.#end("moved"),
        refused: (message) => this.#refusedOutright(message),
        look: (message) => {
          this.#extras.look(message);
          // A face a token file names changes what the header's words measure.
          this.#headerFit();
          // The look is sent at every connect, after the close too: its spacing pads the notice's box.
          this.#noticeFloor();
        },
        live: (live) => {
          // A seam for the look: the connection's state, beside the words that say it.
          part("root").dataset.connection = live ? "live" : "lost";
          say(part("connection"), live ? undefined : "Connection lost: trying again…");
        },
      },
    });
    this.#extras = new BoardExtras({
      request: (request) => this.#connection.request(request),
      select: (questionId) => this.#select(questionId),
      marks: this.#marks,
      holdCommands: () => this.#commands.holdAgain(),
      read: () => this.#drawLists(),
      unread: (unread) => this.#sides?.sides.unread(unread),
    });
    this.#commands = new PageCommands({
      board: () => this.#board,
      request: (request) => this.#connection.request(request),
      overlayClosed: () => this.#extras.overlayClosed(),
      redrawPlain: () => this.#redrawPlain(),
    });
    // A change of the page's scale moves the page, and nothing at the bar's right (threat model, T-4):
    // what a page handed over is held again, and so are its citations, but not Postpone and Decline….
    this.#zoom = new PageZoom({
      moved: () => {
        this.#extras.pageMoved();
        this.#links.citations.holdIn(part("page-body"));
      },
    });
    // Over the network, in plain HTTP: the header says so (threat model, T-8).
    showNetwork(part("root"), part("network"), location.hostname);
    this.#statusBar = new StatusBar({
      hostname: location.hostname,
      overlayClosed: () => this.#extras.overlayClosed(),
    });
    bindPreferences(this.#connection);
    this.#chat = new ChatColumn(
      this.#connection,
      () => this.#render(),
      (questionId) => {
        // From a narrow window the chat gives the main area back first.
        this.#extras.showMain();
        this.#select(questionId);
      },
    );
    this.#sides = new SidesLayout({
      chat: this.#chat,
      extras: () => this.#extras,
      links: () => this.#links,
      select: (id) => this.#select(id),
      redrawList: () => this.#redrawList(),
    });
    addEventListener("message", (event) => this.#heard(event));
    this.#feedback = new Feedback({
      mac: isMac(),
      askId,
      token,
      chat: (text) =>
        this.#connection
          .request({ type: "chat", text })
          .then((reply) => (reply.type === "done" ? undefined : reasonOf(reply))),
      // A board ended in this tab has no agent to answer either: Help goes to GitHub at once.
      closed: () => this.#ended || this.#state?.closed !== undefined,
      sessionClosed: () => this.#state?.closed !== undefined,
      overlayClosed: () => this.#extras.overlayClosed(),
      reveal: (picture) => this.#connection.request({ type: "reveal", picture }),
    });
    this.#links = new Links({
      open: (key) => this.#connection.request({ type: "open", key }),
      overlayClosed: () => this.#extras.overlayClosed(),
      network: () => overNetwork(part("root")),
      read: (key, via) =>
        this.#connection.request({ type: "read", key, ...(via === undefined ? {} : { via }) }),
      picture: (key, via, target) =>
        this.#connection.request({
          type: "picture",
          key,
          ...(via === undefined ? {} : { via }),
          target,
        }),
      pane: this.#sides.pane,
      // A page's citation leaves the focus in the page: the pane says what it shows (Issue #253).
      announce: liveSayer(() => part("ref-live")),
      // The user closed what a page's citation opened: its cites wait for the activation to lapse.
      pageClosed: () => this.#pageCites.dismissed(),
      // The view's dialog closed (under 700 px): the layout moved under the pointer, as when the pane closes.
      viewClosed: () => this.#links.citations.holdIn(part("page-body")),
      // The enlarged view talks to the agent about its file, in the ask's own chat (Issue #197).
      talk: {
        request: (request) => this.#connection.request(request),
        closed: () => this.#ended || this.#state?.closed !== undefined,
        numberOf: (id) => {
          const index = this.#document?.questions.findIndex((question) => question.id === id) ?? -1;
          return index < 0 ? undefined : index + 1;
        },
      },
      said: (words, outcome) => this.#saidOpened(words, outcome),
      // The agent replaced the link a citation named: the question is drawn again from the links now.
      replaced: () => this.#redrawPlain(),
    });
    this.#pageCites = new PageCites({
      acted: () => this.#slot !== undefined && frameActed(this.#slot.frame),
      active: userActive,
      poll: (run) => {
        const timer = setInterval(run, LATCH_POLL_MS);
        return () => clearInterval(timer);
      },
      dialogOpen: () => document.querySelector("dialog[open]") !== null,
      held: () => this.#links.citations.held,
      shows: (link, place) => this.#links.view.shows(link, place),
      beside: (link, place) => {
        this.#links.fromPage(link, place);
        this.#extras.pageMovedFocus();
      },
      list: (link) => {
        this.#links.fromPage(link, {});
        this.#extras.pageMovedFocus();
      },
    });
    this.#answerActs = new AnswerActs({
      acted: () => this.#slot !== undefined && frameActed(this.#slot.frame),
      active: userActive,
      poll: (run) => {
        const timer = setInterval(run, LATCH_POLL_MS);
        return () => clearInterval(timer);
      },
    });
    this.#noticeFloor = keepNoticeFloor(part("notice-box"), part("notice"), part("closing-bar"));
    keepHeadFit(part("page-head"));
    this.#headerFit = keepHeaderFit(part("header"));
    this.#wireControls();
    this.#wireKeys();
    this.#watchTheme();
  }

  get #board(): Board | undefined {
    return this.#document === undefined || this.#state === undefined
      ? undefined
      : { document: this.#document, state: this.#state };
  }

  // ---- What the session process says ----

  #render(): void {
    const board = this.#board;
    if (board === undefined || this.#ended) return;
    const first = board.document.questions[0];
    if (first === undefined) return;
    if (this.#active === undefined || questionOf(board, this.#active) === undefined) {
      this.#active = first.id;
    }
    const active = this.#active;
    // What a citation's direct opening said belongs to the question that was shown (Issue #162).
    if (this.#openedFor !== active) {
      this.#openedFor = active;
      this.#saidOpened(undefined);
    }
    // The line is for the question and the words it was written for: the agent deleting, retitling
    // or reordering the question leaves it stale.
    const told = this.#movedFor;
    if (told !== undefined) {
      const now = movedWords(board, active);
      if (told.id !== active || now?.lead !== told.lead || now.title !== told.title) {
        this.#clearMoved();
      }
    }
    // Seams for the look: the ask's state, and who closed it.
    const root = part("root");
    root.dataset.state = board.state.state;
    if (board.state.closed === undefined) {
      delete root.dataset.closedBy;
      document.documentElement.removeAttribute("data-closed");
    } else {
      root.dataset.closedBy = board.state.closed.by;
      // The look reads the closing on the root element (DESIGN.md, section 6).
      document.documentElement.setAttribute("data-closed", "");
    }
    part("title").replaceChildren(el("bdi", {}, board.document.title));
    document.title = `${board.document.title} · AskStage`;
    drawProgress(part("progress"), progressOf(board), (id) => this.#select(id));
    this.#chat.render(board, active);
    this.#drawRail(board, active);
    const page = pageOf(board, active);
    if (page === undefined) this.#showPlain(board, active);
    else this.#showPage(board, page);
    markReadOnly(part("page-head"), board.state.closed !== undefined);
    this.#renderCommands(board, shownWith(board, active));
    this.#renderClosed(board);
    this.#feedback.heard(board.state.feedback);
    this.#links.render(board.document, shownWith(board, active));
    this.#links.threadChanged(board.state.thread);
    this.#postState();
    this.#extras.render(board, active, this.#chat.marks.questions);
    // After the extras have shown the countdown's row: the floor holds the row as it is laid out.
    if (board.state.closed !== undefined) this.#noticeFloor();
    this.#sides?.showSelected(active);
  }

  /** The rail, with the answers the page changed after the user read them marked as such. */
  #drawRail(board: Board, active: string): void {
    this.#sides?.drawList(
      board,
      active,
      this.#chat.marks.questions,
      this.#marks.changedAmong(allRowsOf(board)),
    );
  }

  /** The sides changed: the list is drawn again, in its form. */
  #redrawList(): void {
    const board = this.#board;
    if (board !== undefined && this.#active !== undefined && !this.#ended) {
      this.#drawRail(board, this.#active);
    }
  }

  /** The user read a value in the review: the lists show "Ready · changed" of what the page changes after it. */
  #drawLists(): void {
    const board = this.#board;
    const active = this.#active;
    if (board === undefined || active === undefined || this.#ended) return;
    if (part("list").childElementCount > 0) this.#drawRail(board, active);
    this.#extras.render(board, active, this.#chat.marks.questions);
  }

  #clearMoved(): void {
    this.#movedFor = undefined;
    part("moved").replaceChildren();
  }

  #select(questionId: string): void {
    // A move to another question is the user's own, which is not announced, and what was said of the
    // last move is no longer true; a select of the question already shown (the board back in view)
    // keeps the line.
    if (questionId !== this.#active) {
      this.#cancelMove();
      this.#stopAutoPageWatch();
      this.#clearMoved();
      this.#links.view.shutPane();
    }
    this.#active = questionId;
    this.#render();
  }

  /**
   * A `state` came: when it holds the first answer of the question shown and that answer is all the
   * user does for it (`nextQuestionAfterAnswer`), the selection moves a moment later (Issue #230).
   */
  #answered(before: Board | undefined): void {
    const board = this.#board;
    const from = this.#active;
    if (board === undefined || from === undefined || this.#ended) return;
    if ((preferenceStore.current ?? DEFAULT_PREFERENCES).advance !== "on") return;
    if (this.#autoPageWatch !== undefined) return;
    if (nextQuestionAfterAnswer(before, board, from, this.#movedBy) === undefined) return;
    this.#cancelMove();
    this.#moveFrom = from;
    this.#moveTimer = setTimeout(() => this.#move(), MOVE_DELAY_MS);
  }

  #stopAutoPageWatch(): void {
    clearInterval(this.#autoPageWatch);
    this.#autoPageWatch = undefined;
  }

  #cancelMove(): void {
    clearTimeout(this.#moveTimer);
    this.#moveTimer = undefined;
    this.#moveFrom = undefined;
  }

  /**
   * The delay is over: the move goes through the select of a click in the list, so the holds start
   * again (T-4). It is dropped when the user chose another question, a dialog or a menu is open, or
   * the session closed. Announced once, politely, and the new question's list item takes the focus.
   */
  #move(): void {
    const from = this.#moveFrom;
    this.#cancelMove();
    const board = this.#board;
    if (board === undefined || from === undefined || this.#ended || this.#active !== from) return;
    if (board.state.closed !== undefined) return;
    // Under any cover (a dialog, a menu, the chat in place of the list, a hidden tab, a brand
    // screen) nothing moves by itself.
    if (coverOf(() => false) !== undefined) return;
    // Read again: an answer taken back, or text typed or being typed in the free answer, is not one
    // act any more, and the form must not be drawn over what the user is writing.
    if (!answeredByOneAct(board, from)) return;
    if (document.querySelector(`[data-shell="plain"][${UNSENT_ATTRIBUTE}]`) !== null) return;
    if (document.activeElement?.matches('[data-shell="plain-free"]')) return;
    const next = nextOpenAfter(board, from);
    if (next === undefined) return;
    this.#movedBy.add(from);
    this.#select(next);
    if (pageOf(board, next) !== undefined) {
      this.#autoPageWatch = setInterval(() => {
        if (!userActive()) this.#stopAutoPageWatch();
      }, LATCH_POLL_MS);
    }
    const words = movedWords(board, next);
    this.#movedFor = words === undefined ? undefined : { id: next, ...words };
    part("moved").replaceChildren(
      ...(words === undefined ? [] : [words.lead, theirs(words.title)]),
    );
    // A page's confirm act is not the user's act in the shell: the focus the shell moves for it
    // must not arm the silent Send (threat model, T-4 and R-15). A plain click is, and stays armed.
    if (pageOf(board, from) !== undefined) this.#extras.pageMovedFocus();
    document.querySelector<HTMLElement>('[data-shell="question"][aria-current="true"]')?.focus();
  }

  // ---- The page frame and the plain form ----

  #showPage(board: Board, page: BoardPage): void {
    delete part("opened").dataset.reserve;
    const slot = this.#slot;
    if (slot?.shows(page)) {
      slot.questions = page.questions;
      // A ticket asked for another page meanwhile must not replace the page shown now.
      this.#loading += 1;
      this.#loadingPage = undefined;
      return;
    }
    // The user moved to a page of another file: the frame of the page left goes now, and its notice
    // with it, whether or not the next page loads (Issue #103). The same file at another revision
    // stays until its new frame is issued: it is loaded again, not left.
    if (slot !== undefined && slot.file !== page.file) {
      this.#dropSlot();
      part("page-body").replaceChildren();
    }
    // A slot already loading this revision keeps loading.
    if (this.#loadingPage === `${page.file}:${page.rev}`) return;
    this.#loadPage(board, page);
  }

  #loadingPage: string | undefined;

  #loadPage(board: Board, page: BoardPage): void {
    this.#loading += 1;
    const loading = this.#loading;
    this.#loadingPage = `${page.file}:${page.rev}`;
    delete part("page-body").dataset.plain;
    say(part("page-trouble"), undefined);
    // With no frame shown the head names the page asked for, without a revision until its ticket is
    // issued: a slow or refused ticket is about this page, not the one left.
    if (this.#slot === undefined) {
      drawPageHead(part("page-head"), {
        kind: "page",
        file: page.file,
        questions: this.#numbersOf(page.questions),
        readOnly: this.#board?.state.closed !== undefined,
      });
    }
    void this.#connection.request({ type: "ticket", file: page.file }).then((reply) => {
      if (loading !== this.#loading) return;
      this.#loadingPage = undefined;
      if (reply.type !== "issued") {
        this.#trouble(`The page could not be loaded (${reasonOf(reply)}).`, page);
        return;
      }
      this.#dropSlot();
      const slot = new PageSlot({ ...page, rev: reply.rev }, reply.path, {
        trouble: (from, trouble) => {
          if (from !== this.#slot) return;
          // A frame that navigated, or never started, is gone: what it handed over and the shell
          // has not passed on yet goes with it (threat model, T-5).
          this.#trickle.clear();
          this.#trouble(TROUBLE_TEXT[trouble], page);
        },
      });
      this.#slot = slot;
      if (board.state.closed !== undefined) slot.frame.inert = true;
      part("page-body").replaceChildren(slot.frame);
      this.#zoom.loaded(page.file);
      drawPageHead(part("page-head"), {
        kind: "page",
        file: page.file,
        rev: reply.rev,
        questions: this.#numbersOf(page.questions),
        readOnly: this.#board?.state.closed !== undefined,
      });
    });
  }

  #numbersOf(ids: readonly string[]): readonly number[] {
    const questions = this.#document?.questions ?? [];
    return ids.map((id) => questions.findIndex((question) => question.id === id) + 1);
  }

  #trouble(text: string, page: BoardPage): void {
    const box = part("page-trouble");
    const again = el(
      "button",
      { type: "button", "data-shell": "reload", class: "as-btn" },
      "Load the page again",
    );
    again.addEventListener("click", () => {
      const board = this.#board;
      const now = board === undefined ? undefined : pageOf(board, page.questions[0] ?? "");
      if (board !== undefined && now !== undefined) {
        this.#dropSlot();
        this.#loadPage(board, now);
      }
    });
    box.replaceChildren(text, " ", again);
    box.hidden = false;
  }

  /** Removes the frame; what it handed over and the shell has not passed on yet goes with it. */
  #dropSlot(): void {
    this.#slot?.stop();
    this.#slot = undefined;
    this.#zoom.hide();
    this.#trickle.clear();
    this.#forgetRefusals();
  }

  #showPlain(board: Board, questionId: string): void {
    const question = questionOf(board, questionId);
    if (question?.plain === undefined) return;
    const body = part("page-body");
    const held =
      statusOf(board, questionId)?.draft?.value ?? statusOf(board, questionId)?.answer?.value;
    const key = plainKeyOf(question, held ?? null);
    const readOnly = !isOpenToAnswer(board, questionId);
    // The form is drawn again only when its question's wording or the held answer changes: a click
    // must answer what is on screen, and an answer the form produced itself does not rebuild it.
    // Nor for an earlier answer it produced, which the session may confirm after a later one.
    const drawn = `${key}:${readOnly}`;
    if (this.#slot === undefined && (body.dataset.plain === drawn || this.#produced.has(drawn))) {
      return;
    }
    this.#produced.clear();
    this.#loading += 1;
    this.#loadingPage = undefined;
    this.#dropSlot();
    // What a page handed over and the shell has not passed on yet is dropped with its frame [D11].
    this.#trickle.clear();
    say(part("page-trouble"), undefined);
    const plainQuestion = { ...question, plain: question.plain };
    // What was typed and not yet handed over stays in the box only for a drawing of the same
    // wording that changes nothing but the list of links (`typedToKeep`).
    const drawnNow: PlainDrawn = {
      id: question.id,
      wording: question.wording,
      held: JSON.stringify(held ?? null),
      readOnly,
    };
    const typed = typedToKeep(
      this.#plainDrawn,
      drawnNow,
      body.querySelector<HTMLTextAreaElement>('[data-shell="plain-free"]')?.value,
    );
    this.#saidOpened(undefined);
    const form = plainForm({
      question: plainQuestion,
      held,
      readOnly,
      overLong: this.#overLong,
      citations: this.#links.citations,
      ...(typed === undefined ? {} : { typed }),
      changed: (answer, shown) => {
        body.dataset.plain = `${shown}:${readOnly}`;
        // What the form handed over is what the session will hold, which a later drawing compares.
        if (this.#plainDrawn !== undefined) {
          this.#plainDrawn = { ...this.#plainDrawn, held: JSON.stringify(answer?.value ?? null) };
        }
        this.#produced.add(`${shown}:${readOnly}`);
        const draft = { type: "draft" as const, questionId, wording: question.wording };
        const request: Draft =
          answer === null
            ? { ...draft, value: null }
            : { ...draft, value: answer.value, summary: answer.summary };
        return this.#connection.request(request).then((reply) => {
          if (reply.type === "done") return;
          // A refusal for length keeps what was typed: the form is not drawn again over it.
          const kept = reply.type === "refused" && reply.reason === "too-large";
          say(
            part("send-note"),
            `Not saved: the session refused that answer (${reasonOf(reply)}). ${kept ? "The form keeps what you typed." : "The form shows the answer that is held."}`,
          );
          if (kept) return;
          this.#redrawPlain();
        });
      },
    });
    body.replaceChildren(form);
    // A control that opens something does nothing for a second from the question's drawing (T-16).
    this.#links.citations.holdIn(form);
    // The line under the head keeps its room while a plain question is shown: it never moves it.
    part("opened").dataset.reserve = "";
    pinWhenLong(form);
    body.dataset.plain = `${key}:${readOnly}`;
    this.#plainDrawn = drawnNow;
    drawPageHead(part("page-head"), {
      kind: "plain",
      readOnly: this.#board?.state.closed !== undefined,
    });
  }

  // ---- The page's commands ----

  #renderCommands(board: Board, shown: readonly string[]): void {
    this.#overLong.retain(board.document.questions.filter((q) => isOpenToAnswer(board, q.id)));
    this.#marks.forget(
      board.document.questions.filter((q) => !isOpenToAnswer(board, q.id)).map((q) => q.id),
    );
    const active = this.#active ?? "";
    const page = pageOf(board, active);
    this.#commands.render(board, shown, page?.file ?? `plain:${active}`, page === undefined);
  }

  #renderClosed(board: Board): void {
    const closed = board.state.closed;
    const notice = part("notice");
    const box = part("notice-box");
    if (closed === undefined) {
      say(notice, undefined);
      box.hidden = true;
      return;
    }
    drawClosedNotice(notice, {
      by: closed.by,
      ...(closed.reason === undefined ? {} : { reason: closed.reason }),
      received: board.state.questions.filter((question) => question.status === "answered").length,
      discarded: closed.discardedDrafts,
    });
    notice.hidden = false;
    box.hidden = false;
    // A closed board shows no notice of refused messages (Issue #125): its counts stay for the tests.
    say(part("refused"), undefined);
    if (this.#slot !== undefined) this.#slot.frame.inert = true;
  }

  // ---- The bridge ----

  #heard(event: MessageEvent): void {
    const slot = this.#slot;
    if (slot === undefined || slot.dead || event.source !== slot.window) {
      this.#refuse("foreign-source");
      return;
    }
    let checked: ReturnType<typeof checkPageMessage>;
    try {
      checked = checkPageMessage(event.data, (id) => slot.questions.includes(id));
    } catch {
      // Whatever a page posts, reading it must not stop the shell.
      checked = { ok: false, reason: "not-a-message" };
    }
    if (!checked.ok) {
      // A refused cite is the console's alone: a notice, or a `state` the page gets again, would
      // tell it what came of the message (threat model, T-16).
      if (checked.reason === "cite" || checked.reason === "size") this.#dropCite(checked.reason);
      else this.#refuse(checked.reason);
      return;
    }
    const message = checked.message;
    if (message.type === "cite") {
      const board = this.#board;
      if (board === undefined || !slot.ready || this.#ended) return;
      const why = this.#pageCites.hear(linksOfPage(board, slot), message);
      if (why !== undefined) this.#dropCite(why);
      return;
    }
    if (message.type === "size") {
      // Kept whatever the pace, the last one wins; the console hears of a flood and the page of nothing.
      this.#zoom.report({ width: message.width, height: message.height });
      if (!slot.sizes.within(performance.now())) this.#dropCite("size-rate");
      return;
    }
    if (message.type === "ready") {
      slot.ready = true;
      say(part("page-trouble"), undefined);
      this.#postState();
      return;
    }
    const board = this.#board;
    if (board === undefined) return;
    const question = questionOf(board, message.question);
    // Once the board shows another revision of this page, or the page gone, its frame is not heard.
    const now = pageOf(board, message.question);
    const refusal: BridgeRefusal | undefined =
      board.state.closed !== undefined
        ? "closed"
        : now === undefined || !slot.shows(now)
          ? "outdated-page"
          : !isOpenToAnswer(board, message.question)
            ? "locked"
            : question === undefined
              ? "not-covered"
              : undefined;
    if (refusal !== undefined || question === undefined) {
      this.#refuse(refusal ?? "not-covered");
      return;
    }
    // The last check of the shell's own, so that an answer it refuses for another reason keeps the act it
    // came with (the session process's later refusal does not): an answer, a withdrawal included, is
    // taken only on the user's act, one for each question (Issue #211).
    const noAct = this.#answerActs.take(question.id);
    if (noAct !== undefined) {
      this.#refuse(noAct);
      return;
    }
    const draft = {
      type: "draft" as const,
      questionId: question.id,
      wording: question.wording,
      page: { file: slot.file, rev: slot.rev },
    };
    const sent: Draft =
      message.value === null
        ? { ...draft, value: null }
        : { ...draft, value: message.value as Draft["value"], summary: message.summary as string };
    this.#draftSlots.set(sent, slot);
    this.#trickle.push(question.id, sent);
  }

  /** A cite or a size the shell did not take: counted in the console only, the page told nothing. */
  #dropCite(why: string): void {
    this.#refusals.addElsewhere(why);
    this.#afterRefusal(false);
  }

  #sendDraft(draft: Draft): void {
    void this.#connection.request(draft).then((reply) => {
      if (reply.type === "done") return;
      // Told of the page shown only when its frame still is the one that handed the answer over:
      // a new frame of the same page, after the user left it and came back, sent nothing.
      const from = this.#draftSlots.get(draft);
      const shown = from !== undefined && this.#slot === from;
      const reason = reasonOf(reply);
      if (isPageReason(reason)) {
        this.#refuse(reason, shown);
        return;
      }
      // Not the page's refusal (Issue #105): a connection that dropped is told by its own line, and a
      // reply AskStage does not know, or a reason outside the contract's table, by the notice's own words.
      const lost = reason === "offline";
      if (lost || !shown) this.#refusals.addElsewhere(reason);
      else this.#refusals.addUnkept(reason);
      this.#afterRefusal(shown && !lost);
    });
  }

  /**
   * The shell refused a message: for a burst, the user is told of what the page sent, the console
   * of every refusal; the page gets `state` again, once for a burst, and a message that did not come
   * from the page's frame gets nothing and is not told to the user (Issue #93).
   */
  #refuse(reason: BridgeRefusal, ofShownPage = true): void {
    if (ofShownPage) this.#refusals.add(reason);
    else this.#refusals.addElsewhere(reason);
    this.#afterRefusal(reason !== "foreign-source" && ofShownPage);
  }

  /** The end of the burst is waited for; the page gets `state` once for it, when it is owed one. */
  #afterRefusal(owesState: boolean): void {
    if (this.#refusalTimer === undefined) {
      this.#refusalTimer = setTimeout(() => {
        this.#refusalTimer = undefined;
        this.#tellRefusals();
      }, DRAFT_GAP_MS);
    }
    if (!owesState || this.#stateTimer !== undefined) return;
    this.#stateTimer = setTimeout(() => {
      this.#stateTimer = undefined;
      this.#postState();
    }, DRAFT_GAP_MS);
  }

  /**
   * The end of a burst of refusals: the counts the notice carries, the notice when the page sent any
   * of them, and one console line, never any of a message's data.
   */
  #tellRefusals(): void {
    const burst = this.#refusals.takeBurst(performance.now());
    this.#writeLine(burst.line);
    if (burst.total === 0) return;
    const notice = part("refused");
    notice.dataset.count = String(this.#refusals.count);
    notice.dataset.reasons = this.#refusals.reasons.join(",");
    notice.dataset.foreign = String(this.#refusals.foreign);
    // On a closed board the notice stays away, so a page's message cannot move the closing notice's
    // buttons under the pointer (threat model, T-4; Issue #125); the counts and the console still hear.
    if (burst.page > 0 && this.#board?.state.closed === undefined)
      say(
        notice,
        refusalNotice(this.#refusals.count, this.#refusals.reasons, this.#refusals.unkept),
      );
  }

  /** One console line: now, or, when it must wait, once the gap since the last one has passed. */
  #writeLine(line: string): void {
    if (line !== "") console.info(line);
    if (this.#lineTimer !== undefined) return;
    const due = this.#refusals.lineDueIn(performance.now());
    if (due === undefined) return;
    this.#lineTimer = setTimeout(() => {
      this.#lineTimer = undefined;
      this.#writeLine(this.#refusals.flushLine(performance.now()));
    }, due);
  }

  /** The notice speaks of the page shown: when its frame goes, its count and reasons go with it. */
  #forgetRefusals(): void {
    this.#refusals.resetPage();
    // The `state` a refusal of the page left was owed to that page, not to the one that comes next.
    clearTimeout(this.#stateTimer);
    this.#stateTimer = undefined;
    const notice = part("refused");
    notice.dataset.count = "0";
    notice.dataset.reasons = "";
    say(notice, undefined);
  }

  /** `state` for the page in the frame, and `closed` once when the ask has closed. */
  #postState(): void {
    const slot = this.#slot;
    const board = this.#board;
    if (slot === undefined || board === undefined) return;
    const page = { file: slot.file, rev: slot.rev, questions: slot.questions };
    const state = pageStateOf(board, page, this.#active, themeOf(document.documentElement));
    slot.post(state);
    if (state.closed !== null && slot.ready && !slot.closedTold) {
      slot.closedTold = true;
      slot.post({ askstage: 1, type: "closed", ...state.closed });
    }
  }

  /**
   * The page gets `state` again when the theme changes (page contract, section 5.3): the system's
   * colour scheme, or the look's attributes and custom properties on the root element.
   */
  #watchTheme(): void {
    matchMedia("(prefers-color-scheme: light)").addEventListener("change", () => this.#postState());
    new MutationObserver(() => this.#postState()).observe(document.documentElement, {
      attributes: true,
      attributeFilter: ["data-mode", "data-theme", "style"],
    });
  }

  // ---- The shell's own controls ----

  #wireControls(): void {
    // Close asks first when answers are ready and not sent (Issue #3). Sending is the review's alone
    // (`board-extras.ts`); Postpone and Decline… are the page head's (`page-commands.ts`).
    part("close").addEventListener("click", () => void this.#extras.close());
  }

  /** The shortcuts of the board beyond the two ways to send (`shell-keys.ts`; Issue #228). */
  #wireKeys(): void {
    const entries = () => (this.#board === undefined ? [] : entriesOf(this.#board));
    const press = (name: string): void => {
      const button = part<HTMLButtonElement>(name);
      if (!button.hidden && !button.disabled) button.click();
    };
    const keys = new ShellKeys({
      mac: isMac(),
      cover: () => coverOf(reviewOpen),
      step: (by) => stepFrom(entries(), this.#active, by),
      numbered: (number) => numbered(entries(), number),
      nextOpen: () => nextOpen(entries(), this.#active),
      select: (id) => this.#select(id),
      showMain: () => this.#extras.showMain(),
      armed: () => this.#extras.armed(),
      postpone: () => press("postpone"),
      links: () => press("links-open"),
      chat: () => {
        if (this.#chat.writable && this.#sides?.showChat() === true) this.#chat.focusComposer();
      },
      ask: () => {
        if (this.#chat.writable && this.#sides?.showChat() === true) this.#chat.askChanges();
      },
      toggleSide: (side) => this.#sides?.toggleSide(side),
      shortcuts: () => {
        const focused = document.activeElement;
        this.#feedback.openShortcuts(
          focused instanceof HTMLElement && focused !== document.body ? focused : undefined,
        );
      },
    });
    // The capture phase, as the Send keys: the state is read before a dialog's own keys act.
    document.addEventListener("keydown", (event) => keys.onKeydown(event), { capture: true });
  }

  /** The plain form is drawn again from what the session holds, whatever it produced itself. */
  #redrawPlain(): void {
    delete part("page-body").dataset.plain;
    this.#plainDrawn = undefined;
    this.#produced.clear();
    this.#render();
  }

  /** The line under the page's head: what a citation's direct opening did (Issue #162). */
  #saidOpened(
    words: Parameters<typeof saySaid>[1] | undefined,
    outcome: "asked" | "refused" = "asked",
  ): void {
    const node = part("opened");
    if (words === undefined) {
      clearSaid(node);
      node.removeAttribute("title");
      node.hidden = true;
      return;
    }
    saySaid(node, words, outcome);
    node.title = node.textContent ?? "";
    node.hidden = false;
  }

  #refusedOutright(message: RefusedMessage): void {
    if (message.reason === "token") this.#end("token");
    else say(part("send-note"), `The session refused a message of the board (${message.reason}).`);
  }

  #end(why: keyof typeof ENDED_TEXT): void {
    this.#ended = true;
    this.#cancelMove();
    this.#stopAutoPageWatch();
    this.#dropSlot();
    this.#commands.end();
    part("work").hidden = true;
    // A seam for the brand screens: why the board ended, beside the words that say it.
    part("root").dataset.ended = why;
    // A board that ends before its connection ever opened (the token's refusal found by asking the
    // host) has said the connection was lost: nothing is being tried again.
    say(part("connection"), undefined);
    say(part("ended"), `${ENDED_TEXT[why]} ${ENDED_TAB}`);
    this.#extras.ended();
    this.#links.ended();
    // Nobody answers in the chat of an ended board: Help says it opens GitHub's form.
    this.#feedback.refresh();
  }
}

const reasonOf = (reply: Reply): string =>
  reply.type === "refused" ? reply.reason : reply.type === "offline" ? "offline" : "unexpected";
