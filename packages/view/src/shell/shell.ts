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
import { AnswerMarks } from "./answers.ts";
import { BoardExtras, HELD_NOTE, MENU_OPEN_NOTE } from "./board-extras.ts";
import { ChatColumn } from "./chat.ts";
import { drawClosedNotice } from "./closed-notice.ts";
import { BoardConnection, type Reply, type Request } from "./connection.ts";
import { el, OFFLINE_NOTE, part, say, theirs } from "./dom.ts";
import { Feedback } from "./feedback/index.ts";
import { PageSlot, type SlotTrouble } from "./frame.ts";
import { keepHeaderFit } from "./header-fit.ts";
import { Links } from "./links/index.ts";
import { listView } from "./list-view.ts";
import {
  type Board,
  type BoardState,
  barRowsOf,
  isOpenToAnswer,
  pageOf,
  pageStateOf,
  questionOf,
  shownWith,
  statusOf,
} from "./model.ts";
import { overNetwork, showNetwork } from "./network.ts";
import { movedWords, nextQuestionAfterSend } from "./next-question.ts";
import { keepNoticeFloor } from "./notice-floor.ts";
import { drawPageHead, markReadOnly } from "./page-head.ts";
import { plainForm, plainKeyOf } from "./plain-form.ts";
import { OverLongMemory } from "./plain-overlong.ts";
import { bindPreferences, feedPreferences, preferenceStore } from "./preferences.ts";
import { drawProgress } from "./progress.ts";
import { progressOf } from "./progress-model.ts";
import { isPageReason, RefusalTally, refusalNotice } from "./refusals.ts";
import { showCurrent } from "./strip-scroll.ts";
import { themeOf } from "./tokens.ts";
import { DRAFT_GAP_MS, Trickle } from "./trickle.ts";
import { barView } from "./views.ts";

type Draft = Extract<Request, { type: "draft" }>;

const TROUBLE_TEXT: Readonly<Record<SlotTrouble, string>> = {
  "did-not-start": "The page did not start: it never said it was ready. It may be broken.",
  navigated:
    "The page reloaded or tried to go elsewhere. Its address works once, so it shows nothing now.",
};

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
  /** The question and the words the announcement of the last automatic move was written for. */
  #movedFor: { readonly id: string; readonly lead: string; readonly title: string } | undefined;
  #slot: PageSlot | undefined;
  /** Counts page loads: a ticket that comes back after another load began is dropped. */
  #loading = 0;
  readonly #marks = new AnswerMarks();
  readonly #open = new Set<string>();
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
  #turnTimer: ReturnType<typeof setTimeout> | undefined;
  #shownAnswers: readonly { questionId: string; draft: number }[] = [];
  #ended = false;
  /**
   * A Send applied with "Next question after Send" on: the question selected when the Send was
   * asked for, and the questions whose answers it carried. The next `state`, which holds the Send's
   * outcome, may move the selection from that question, unless the user chose another meanwhile
   * (Issue #91).
   */
  #advanceFrom: { readonly from: string; readonly sent: readonly string[] } | undefined;
  /** The answers the plain form on screen produced itself: none of them draws it again. */
  readonly #produced = new Set<string>();
  /** What the look adds: themes, the list's forms, the header's Send, the brand screens. */
  readonly #extras: BoardExtras;
  readonly #feedback: Feedback;
  readonly #overLong = new OverLongMemory();
  readonly #chat: ChatColumn;
  readonly #links: Links;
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
          this.#state = state;
          feedPreferences(state.preferences);
          this.#advance();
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
      redrawBar: () => this.#redrawBar(),
      sent: (from, sent) => this.#sentAnswers(from, sent),
    });
    // Over the network, in plain HTTP: the header says so (threat model, T-8).
    showNetwork(part("root"), part("network"), location.hostname);
    bindPreferences(this.#connection);
    this.#chat = new ChatColumn(
      this.#connection,
      () => this.#render(),
      () => this.#extras.showChat(),
    );
    addEventListener("message", (event) => this.#heard(event));
    this.#feedback = new Feedback({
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
    });
    this.#noticeFloor = keepNoticeFloor(part("notice-box"), part("notice"), part("closing-bar"));
    this.#headerFit = keepHeaderFit(part("header"));
    this.#wireControls();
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
    part("list").replaceChildren(
      ...listView(
        board,
        active,
        // The user's own click in the rail leaves the rail where the user put it.
        (id) => {
          this.#railAt = id;
          this.#select(id);
        },
        this.#chat.marks.questions,
      ),
    );
    const page = pageOf(board, active);
    if (page === undefined) this.#showPlain(board, active);
    else this.#showPage(board, page);
    markReadOnly(part("page-head"), board.state.closed !== undefined);
    this.#renderBar(board, shownWith(board, active));
    this.#renderClosed(board);
    this.#feedback.heard(board.state.feedback);
    this.#links.render(board.document, shownWith(board, active));
    this.#postState();
    this.#extras.render(board, active, this.#chat.marks.questions);
    // After the extras have shown the countdown's row: the floor holds the row as it is laid out.
    if (board.state.closed !== undefined) this.#noticeFloor();
    this.#showSelected(active);
  }

  /** The question the rail was last brought to: a move of the selection brings it again. */
  #railAt: string | undefined;

  /**
   * The shell or the meter moved the selection (a click on the meter, a move after a Send; never a
   * click in the rail itself): the rail's own box shows the
   * selected question, and nothing outside it moves. With the strip showing, the rail is empty and
   * the strip does the same itself; the rail is brought to the selection when it is drawn again.
   */
  #showSelected(active: string): void {
    if (this.#railAt === active) return;
    if (showCurrent(part("list"))) this.#railAt = active;
  }

  /** The holds started again (an overlay closed): the bar shows them, nothing else is drawn. */
  #redrawBar(): void {
    const board = this.#board;
    if (board === undefined || this.#active === undefined || this.#ended) return;
    this.#renderBar(board, shownWith(board, this.#active));
  }

  #clearMoved(): void {
    this.#movedFor = undefined;
    part("moved").replaceChildren();
  }

  #select(questionId: string): void {
    // A move to another question is the user's own, which is not announced, and what was said of the
    // last move is no longer true; a select of the question already shown (the board back in view)
    // keeps the line.
    if (questionId !== this.#active) this.#clearMoved();
    this.#active = questionId;
    this.#render();
  }

  /**
   * A Send of the answers of `sent` was applied, asked for while `from` was selected: with "Next
   * question after Send" on, the next state may move the selection from it.
   */
  #sentAnswers(from: string | undefined, sent: readonly string[]): void {
    this.#advanceFrom =
      preferenceStore.current?.advance === "on" && from !== undefined ? { from, sent } : undefined;
  }

  /** The state that holds a Send's outcome came: the selection moves on when it is no longer open. */
  #advance(): void {
    const pending = this.#advanceFrom;
    this.#advanceFrom = undefined;
    const board = this.#board;
    if (pending === undefined || board === undefined || this.#active !== pending.from) return;
    const next = nextQuestionAfterSend(board, pending.from, pending.sent);
    if (next === undefined) return;
    this.#active = next;
    // Announced once, politely; focus is left where it was (Issue #111).
    const words = movedWords(board, next);
    this.#movedFor = words === undefined ? undefined : { id: next, ...words };
    part("moved").replaceChildren(
      ...(words === undefined ? [] : [words.lead, theirs(words.title)]),
    );
  }

  // ---- The page frame and the plain form ----

  #showPage(board: Board, page: BoardPage): void {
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
    body.replaceChildren(
      plainForm({
        question: plainQuestion,
        held,
        readOnly,
        overLong: this.#overLong,
        changed: (answer, shown) => {
          body.dataset.plain = `${shown}:${readOnly}`;
          this.#produced.add(`${shown}:${readOnly}`);
          const draft = { type: "draft" as const, questionId, wording: question.wording };
          const request: Draft =
            answer === null
              ? { ...draft, value: null }
              : { ...draft, value: answer.value, summary: answer.summary };
          void this.#connection.request(request).then((reply) => {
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
      }),
    );
    body.dataset.plain = `${key}:${readOnly}`;
    drawPageHead(part("page-head"), {
      kind: "plain",
      readOnly: this.#board?.state.closed !== undefined,
    });
  }

  // ---- The answers bar ----

  #renderBar(board: Board, shown: readonly string[]): void {
    const rows = barRowsOf(board, shown);
    const now = performance.now();
    this.#marks.paint(rows, now);
    this.#overLong.retain(board.document.questions.filter((q) => isOpenToAnswer(board, q.id)));
    this.#marks.forget(
      board.document.questions.filter((q) => !isOpenToAnswer(board, q.id)).map((q) => q.id),
    );
    part("rows").replaceChildren(
      ...barView({
        board,
        rows,
        marks: this.#marks,
        now,
        open: this.#open,
        toggled: (questionId, number, open) => {
          if (open) this.#open.add(questionId);
          else this.#open.delete(questionId);
          this.#marks.read(questionId, number);
          say(part("send-note"), undefined);
          this.#renderBar(board, shown);
        },
      }),
    );
    // "Send" names the answers as they are drawn here; the session refuses any it no longer holds.
    this.#shownAnswers = rows.map((row) => ({ questionId: row.questionId, draft: row.number }));
    const send = part<HTMLButtonElement>("send");
    const closed = board.state.closed !== undefined;
    send.disabled = rows.length === 0 || closed;
    // During the hold the button stays clickable, so that the click can be answered.
    send.setAttribute("aria-disabled", String(this.#marks.held(now)));
    send.textContent = rows.length > 1 ? `Send these ${rows.length} answers` : "Send these answers";
    const open = this.#shownOpen().length > 0;
    part<HTMLButtonElement>("postpone").disabled = !open;
    part<HTMLButtonElement>("decline").disabled = !open;
    part<HTMLInputElement>("decline-reason").disabled = !open;
    clearTimeout(this.#turnTimer);
    const turn = this.#marks.nextTurn(now);
    if (turn !== undefined) {
      this.#turnTimer = setTimeout(() => this.#renderBar(board, shown), turn - now + 20);
    }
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
      this.#refuse(checked.reason);
      return;
    }
    const message = checked.message;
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
    part("send").addEventListener("click", () => this.#send());
    // Postpone and Decline apply to the shown page's questions still open to an answer, or to the
    // plain question shown (EXPERIENCE.md, Answering, step 4), each at the wording shown.
    part("postpone").addEventListener("click", () => {
      void this.#settle("postponing", (questions) => ({ type: "postpone", questions }));
    });
    part("decline").addEventListener("click", () => {
      const input = part<HTMLInputElement>("decline-reason");
      const reason = input.value.trim();
      void this.#settle("declining", (questions) => ({
        type: "decline",
        questions,
        ...(reason === "" ? {} : { reason }),
      })).then((done) => {
        if (done) input.value = "";
      });
    });
    // Close asks first when answers are ready and not sent (Issue #3).
    part("close").addEventListener("click", () => void this.#extras.close());
  }

  /**
   * One request for every open question shown, each with the wording the user sees: the session
   * refuses it whole when one has been reworded since. True when it was done.
   */
  async #settle(
    what: string,
    request: (questions: { questionId: string; wording: number }[]) => Request,
  ): Promise<boolean> {
    const board = this.#board;
    const questions = this.#shownOpen().flatMap((questionId) => {
      const question = board === undefined ? undefined : questionOf(board, questionId);
      return question === undefined ? [] : [{ questionId, wording: question.wording }];
    });
    if (questions.length === 0) return false;
    const reply = await this.#connection.request(request(questions));
    if (reply.type === "refused" && reply.reason === "outdated-question") {
      say(
        part("send-note"),
        `Not done: ${what} was refused, the question was reworded as you clicked. Read the new wording, then try again.`,
      );
    } else this.#tell(what)(reply);
    // The session changed what it holds, or refused to: the form shows that, not what it produced.
    this.#redrawPlain();
    return reply.type === "done";
  }

  /** The plain form is drawn again from what the session holds, whatever it produced itself. */
  #redrawPlain(): void {
    delete part("page-body").dataset.plain;
    this.#produced.clear();
    this.#render();
  }

  /** The questions shown with the selected one that are still open to an answer. */
  #shownOpen(): readonly string[] {
    const board = this.#board;
    if (board === undefined || this.#active === undefined) return [];
    return shownWith(board, this.#active).filter((id) => isOpenToAnswer(board, id));
  }

  #send(): void {
    const board = this.#board;
    if (board === undefined || this.#shownAnswers.length === 0) return;
    // A menu still open may cover this bar: it closes, which starts the holds, and nothing is sent.
    if (this.#extras.menuClosed()) {
      say(part("send-note"), this.#marks.held(performance.now()) ? HELD_NOTE : MENU_OPEN_NOTE);
      return;
    }
    if (this.#marks.held(performance.now())) {
      say(part("send-note"), HELD_NOTE);
      return;
    }
    // The question shown now is where a move after this Send starts from, whatever the user selects
    // before the reply comes.
    const from = this.#active;
    const answers = this.#shownAnswers;
    void this.#connection.request({ type: "send", answers }).then((reply) => {
      if (reply.type === "done") {
        this.#sentAnswers(
          from,
          answers.map((answer) => answer.questionId),
        );
        return say(part("send-note"), undefined);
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

  /** What the user asked for and the session refused is said, never dropped without a word. */
  #tell(what: string): (reply: Reply) => void {
    return (reply) => {
      if (reply.type === "done") return;
      say(part("send-note"), `Not done: ${what} was refused (${reasonOf(reply)}).`);
    };
  }

  #refusedOutright(message: RefusedMessage): void {
    if (message.reason === "token") this.#end("token");
    else say(part("send-note"), `The session refused a message of the board (${message.reason}).`);
  }

  #end(why: keyof typeof ENDED_TEXT): void {
    this.#ended = true;
    this.#dropSlot();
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
