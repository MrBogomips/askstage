// The chat column and the agent's status chip (EXPERIENCE.md, sections 1 and 3; docs/shell-seams.md,
// section 2). Built once and patched on each state: a state arrives several times a second while a
// page floods the shell, and a column drawn again would lose the text in the box and its focus.
// Everything the agent or the user wrote goes in as text, in a `bdi` (threat model, T-10).

import {
  atBottom,
  baselineOf,
  CHAT_MAX,
  ChangeMarks,
  chatRefusalText,
  chatRequestOf,
  chipOf,
  placeholderOf,
  type Target,
  textToSend,
  threadDiff,
  threadKeys,
} from "./chat-model.ts";
import { composerFoot, messageNode, targetRow, threadEmptyNode } from "./chat-parts.ts";
import type { Reply, Request } from "./connection.ts";
import { el, part, say, theirs } from "./dom.ts";
import { guardHidden } from "./hidden-words.ts";
import type { Board } from "./model.ts";
import { mediaQueries, statusStandsIn } from "./narrow-model.ts";

/** The part of the shell's connection the chat uses. */
export type ChatRequester = { request(request: Request): Promise<Reply> };

const reasonOf = (reply: Reply): string =>
  reply.type === "refused" ? reply.reason : reply.type === "offline" ? "offline" : "unexpected";

export class ChatColumn {
  readonly #connection: ChatRequester;
  readonly #changed: () => void;
  readonly marks = new ChangeMarks();
  readonly #thread: HTMLElement;
  readonly #composer: HTMLFormElement;
  readonly #target: ReturnType<typeof targetRow>;
  readonly #empty: HTMLElement = threadEmptyNode();
  readonly #text: HTMLTextAreaElement;
  readonly #send: HTMLButtonElement;
  readonly #note: HTMLElement;
  readonly #askChange: HTMLButtonElement;
  /** Keeps Send off while the text holds a character that does not show, and says which. */
  readonly #guard: ReturnType<typeof guardHidden>;
  readonly #show: (questionId: string) => void;
  readonly #status: HTMLElement;
  readonly #statusText: HTMLElement;
  /** The head of the chat, where the status stands while the chat is a column. */
  readonly #chatStatus: HTMLElement;
  readonly #items = new Map<string, HTMLElement>();
  #keys: readonly string[] = [];
  #bound: Target | undefined;
  #sending = false;
  #board: Board | undefined;
  #active: string | undefined;
  #chip = "";
  #collapsed = false;
  #place: () => void = () => undefined;

  /**
   * `changed` is called when a mark on the list appears: the shell draws the list again. `show` is
   * called with the question the reference names, when the user asks to see it again.
   */
  constructor(
    connection: ChatRequester,
    changed: () => void,
    show: (questionId: string) => void = () => {},
  ) {
    this.#connection = connection;
    this.#changed = changed;
    this.#show = show;
    this.#thread = el("ol", { "data-shell": "thread", class: "as-thread" });
    this.#target = targetRow();
    this.#target.clear.addEventListener("click", () => {
      this.#bind(undefined);
      // The button goes with its row: the focus must not stay on it.
      this.#text.focus();
    });
    this.#target.text.addEventListener("click", () => {
      if (this.#bound !== undefined) this.#show(this.#bound.questionId);
    });
    this.#text = el("textarea", {
      "data-shell": "composer-text",
      class: "as-field",
      placeholder: "Ask or tell the agent",
      "aria-label": "Message to the agent",
      maxlength: String(CHAT_MAX),
      rows: "3",
    });
    const foot = composerFoot();
    this.#send = foot.send;
    this.#askChange = foot.ask;
    this.#note = el("p", {
      "data-shell": "composer-note",
      class: "as-warn",
      role: "status",
    });
    this.#note.hidden = true;
    this.#guard = guardHidden(this.#text, this.#note, this.#send);
    this.#composer = el(
      "form",
      { "data-shell": "composer", class: "as-composer" },
      el(
        "div",
        { "data-shell": "composer-box", class: "as-composer-box" },
        this.#target.element,
        this.#text,
      ),
      foot.element,
      this.#note,
    );
    this.#composer.addEventListener("submit", (event) => {
      event.preventDefault();
      this.#submit();
    });
    this.#text.addEventListener("keydown", (event) => {
      if (
        event.key === "Backspace" &&
        this.#bound !== undefined &&
        this.#text.selectionStart === 0 &&
        this.#text.selectionEnd === 0
      ) {
        // At the very start of the text the reference goes whole, as its cross does.
        event.preventDefault();
        this.#bind(undefined);
        return;
      }
      // Cmd or Ctrl with Enter is the board's shortcut to the review, not the composer's Send.
      if (event.key !== "Enter" || event.shiftKey || event.metaKey || event.ctrlKey) return;
      if (event.isComposing) return;
      event.preventDefault();
      this.#submit();
    });
    this.#statusText = el("span", { "data-shell": "status-text", class: "as-status-text" });
    this.#status = el(
      "span",
      { "data-shell": "status", class: "as-status", role: "status" },
      el("span", { "data-shell": "status-dot", class: "as-status-dot", "aria-hidden": "true" }),
      " ",
      this.#statusText,
    );
    this.#chatStatus = el("p", { "data-shell": "chat-status", class: "as-chat-status" });
    part("chat").replaceChildren(
      el("h2", { "data-shell": "chat-head", class: "as-chat-head" }, "Chat with the agent"),
      this.#chatStatus,
      this.#thread,
      this.#composer,
    );
    // One element, moved: the chat's head from 700 px wide, the header's second row under it, and
    // there too while the chat is collapsed to its rail (Issue #163).
    const narrow = matchMedia(mediaQueries.chat);
    this.#place = (): void => {
      (statusStandsIn(narrow.matches || this.#collapsed) === "header-slot"
        ? part("header-slot")
        : this.#chatStatus
      ).append(this.#status);
    };
    this.#place();
    narrow.addEventListener("change", this.#place);

    this.#askChange.addEventListener("click", () => this.askChanges());
  }

  /** Binds a change request to the question the main area shows and puts the cursor in the box. */
  askChanges(): void {
    if (this.#active === undefined) return;
    this.#bind({ questionId: this.#active });
    this.#text.focus();
  }

  /** Whether there is a composer to write in: a closed session has none. */
  get writable(): boolean {
    return this.#composer.isConnected;
  }

  /** The cursor goes to the composer's box (the key that writes to the agent). */
  focusComposer(): void {
    if (this.writable) this.#text.focus();
  }

  /** The chat is a rail (or a column again): where the agent's status stands follows. */
  collapsed(collapsed: boolean): void {
    this.#collapsed = collapsed;
    this.#place();
  }

  /** Draws what the board says now; `active` is the question the main area shows. */
  render(board: Board, active: string): void {
    this.#board = board;
    this.#active = active;
    this.marks.sync(board);
    this.#drawChip(board);
    this.#drawThread(board);
    const closed = board.state.closed !== undefined;
    if (closed) {
      // The composer goes with the session: nothing can be said to a closed board.
      this.#composer.remove();
      return;
    }
    if (this.#bound !== undefined && baselineOf(board, this.#bound.questionId) === undefined) {
      this.#bound = undefined;
    }
    this.#drawTarget(board);
  }

  #drawChip(board: Board): void {
    const chip = chipOf(board.state);
    this.#status.dataset.agent = chip.agent;
    const signature = `${chip.agent}|${chip.label}|${chip.activity ?? ""}`;
    if (signature === this.#chip) return;
    this.#chip = signature;
    // The state and the activity apart: a narrow window keeps the state whole and drops the activity.
    this.#statusText.replaceChildren(
      el("span", { "data-shell": "status-state", class: "as-status-state" }, chip.label),
      ...(chip.activity === undefined
        ? []
        : [
            el(
              "span",
              { "data-shell": "status-activity", class: "as-status-activity" },
              ": ",
              theirs(chip.activity),
            ),
          ]),
    );
  }

  #drawThread(board: Board): void {
    const thread = board.state.thread;
    const keys = threadKeys(thread);
    const stuck = this.#keys.length === 0 || atBottom(this.#thread);
    const { remove } = threadDiff(this.#keys, keys);
    for (const key of remove) {
      this.#items.get(key)?.remove();
      this.#items.delete(key);
    }
    const numberOf = (id: string) => {
      const index = board.document.questions.findIndex((question) => question.id === id);
      return index < 0 ? undefined : index + 1;
    };
    thread.forEach((item, index) => {
      const key = keys[index] ?? "";
      let node = this.#items.get(key);
      if (node === undefined) {
        node = messageNode(item, numberOf);
        this.#items.set(key, node);
      }
      // A message of the user says so until a `collect` returns it to the agent (page contract 6.6).
      const unread = node.querySelector<HTMLElement>('[data-shell="msg-unread"]');
      if (unread !== null) unread.hidden = item.read !== false;
      // Only what is out of place moves: the items that stay are not touched.
      if (this.#thread.children[index] !== node) {
        this.#thread.insertBefore(node, this.#thread.children[index] ?? null);
      }
    });
    this.#keys = keys;
    // An empty thread says what the chat is for; the first message, or a closed session, ends it.
    const empty = thread.length === 0 && board.state.closed === undefined;
    if (empty && this.#empty.parentElement === null) this.#thread.append(this.#empty);
    else if (!empty) this.#empty.remove();
    if (stuck) this.#thread.scrollTop = this.#thread.scrollHeight;
  }

  #drawTarget(board: Board): void {
    const target = this.#bound;
    this.#target.element.hidden = target === undefined;
    const index =
      target === undefined
        ? -1
        : board.document.questions.findIndex((q) => q.id === target.questionId);
    const number = index < 0 ? undefined : index + 1;
    const title = index < 0 ? "" : (board.document.questions[index]?.title ?? "");
    if (target !== undefined && number !== undefined) this.#target.say(number, title);
    this.#askChange.setAttribute("aria-pressed", String(target !== undefined));
    this.#text.placeholder = placeholderOf(target, number);
  }

  #bind(target: Target | undefined): void {
    this.#bound = target;
    if (this.#board !== undefined) this.#drawTarget(this.#board);
    else {
      this.#target.element.hidden = target === undefined;
      this.#askChange.setAttribute("aria-pressed", String(target !== undefined));
      this.#text.placeholder = placeholderOf(undefined, undefined);
    }
  }

  #submit(): void {
    const text = textToSend(this.#text.value);
    // The session would refuse it (reason `text`): the line under the box says what to remove.
    if (text === undefined || this.#sending || this.#guard.blocked()) return;
    const board = this.#board;
    const target = this.#bound;
    const baseline =
      target === undefined || board === undefined
        ? undefined
        : baselineOf(board, target.questionId);
    const shown = this.#text.value;
    this.#sending = true;
    this.#send.disabled = true;
    void this.#connection.request(chatRequestOf(text, target)).then((reply) => {
      this.#sending = false;
      this.#send.disabled = false;
      if (reply.type !== "done") {
        say(this.#note, chatRefusalText(reasonOf(reply)));
        return;
      }
      say(this.#note, undefined);
      // Words typed while the message was on its way are the user's next message: they stay.
      if (this.#text.value === shown) this.#text.value = "";
      if (this.#bound === target) this.#bind(undefined);
      this.#thread.scrollTop = this.#thread.scrollHeight;
      if (target !== undefined && baseline !== undefined) {
        this.marks.asked(target.questionId, baseline);
        this.#changed();
      }
    });
  }
}
