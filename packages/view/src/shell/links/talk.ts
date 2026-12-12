// Talking to the agent about the file in the enlarged view (EXPERIENCE.md, "Links", 12; page contract,
// 6.2 and 6.3; threat model, T-16; Issue #197), two ways in one column at the right of the modal:
//
// - the ask's chat, the same thread as the board's, whose composer carries a reference, "About:
//   <path>:<lines>", that starts at the cited part and is narrowed by a text selection or a clicked
//   block, and removed by its cross;
// - questions pinned to a passage: choose one, press "Ask the agent about this", and the question
//   becomes a thread with its number in the margin, its card in the column, and the agent's reply.
//
// The user's own act is the only source of a selection, and a click on a block chooses its lines and
// nothing of its text: nothing of the file is sent that the user did not select. A message names the
// declared link by its number; the session process turns it into the path. The class holds no
// document of its own: the view gives it the context (the link, the body, what is cited, the text)
// while the enlarged view is open on the link's own file, and none otherwise.

import { type AboutRequest, type BoardLink, type LinkLines, quoteOf } from "@askstage/contract";
import type { ThreadItem } from "../chat-model.ts";
import { chatRefusalText, textToSend, threadDiff, threadKeys } from "../chat-model.ts";
import { messageNode } from "../chat-parts.ts";
import type { Reply, Request } from "../connection.ts";
import { el, say } from "../dom.ts";
import { guardHidden } from "../hidden-words.ts";
import {
  type FileThread,
  linesAt,
  linesText,
  newThreadId,
  Passages,
  type Place,
  parseLines,
  referenceOf,
  threadsOf,
  unionOf,
} from "./about-model.ts";
import { askButton, askPop, TALK, talkParts, threadCard } from "./talk-parts.ts";

/** What the view tells the talk of the file it shows: given each time it is asked, none when there is no talk. */
export type TalkContext = {
  readonly link: BoardLink;
  /** The document's body: the selection and the clicks are read in it. */
  readonly body: HTMLElement;
  /** What stands the body, the bar and the side column: the passage's button and composer are placed in it. */
  readonly main: HTMLElement;
  /** What the citation names: its heading or its lines. */
  readonly cited: { readonly anchor?: string; readonly lines?: LinkLines } | undefined;
  /** The text of the file as read now. */
  readonly text: string;
};

export type TalkDeps = {
  readonly context: () => TalkContext | undefined;
  readonly request: (request: Request) => Promise<Reply>;
  /** The session is closed or the board ended: nothing can be said to the agent. */
  readonly closed: () => boolean;
  /** A question's number in the list, for the author line of a message. */
  readonly numberOf: (questionId: string) => number | undefined;
  readonly random?: () => number;
};

/** A passage the user chose: the lines, and the text if it was selected. */
type Chosen = { readonly lines: LinkLines; readonly quote?: string; readonly cut: boolean };

/** Whether the selection holds some text of `node`: a block it only touches at its edge has none. */
const overlaps = (range: Range, node: Element): boolean => {
  const inner = document.createRange();
  inner.selectNodeContents(node);
  const clipped = range.cloneRange();
  if (range.compareBoundaryPoints(0, inner) < 0)
    clipped.setStart(inner.startContainer, inner.startOffset);
  if (range.compareBoundaryPoints(2, inner) > 0)
    clipped.setEnd(inner.endContainer, inner.endOffset);
  return clipped.toString().trim() !== "";
};

/**
 * The lines the blocks or rows a selection holds text of stand for, first to last. A selection that
 * starts or ends between blocks, or runs on to the start of the next one (a triple click does), takes
 * no block it holds no text of.
 */
const linesOfSelection = (selection: Selection, body: HTMLElement): LinkLines | undefined => {
  if (selection.rangeCount === 0) return undefined;
  const range = selection.getRangeAt(0);
  const held = [...body.querySelectorAll("[data-from], [data-line]")].filter((node) =>
    range.intersectsNode(node),
  );
  while (held.length > 0 && !overlaps(range, held[0] as Element)) held.shift();
  while (held.length > 0 && !overlaps(range, held.at(-1) as Element)) held.pop();
  return unionOf(linesAt(held[0] ?? null, body), linesAt(held.at(-1) ?? null, body));
};

const reasonOf = (reply: Reply): string =>
  reply.type === "refused" ? reply.reason : reply.type === "offline" ? "offline" : "unexpected";

export class Talk {
  readonly #deps: TalkDeps;
  readonly #parts = talkParts();
  readonly #ask = askButton();
  readonly #pop = askPop();
  /** The chat's composer and the passage's: each keeps Send off while its text holds a character that does not show. */
  readonly #chatGuard = guardHidden(this.#parts.text, this.#parts.note, this.#parts.send);
  readonly #popGuard = guardHidden(this.#pop.text, this.#pop.note, this.#pop.send);
  readonly #passages = new Passages();
  readonly #items = new Map<string, HTMLElement>();
  #keys: readonly string[] = [];
  #thread: readonly ThreadItem[] = [];
  /** What the column and the pins were last drawn from: a state that changes nothing of them redraws nothing. */
  #drawn = "";
  /** The threads of each file seen, by ID, with the number each took (see `#threadsOf`). */
  readonly #known = new Map<string, Map<string, FileThread>>();
  #pinThreads: readonly FileThread[] = [];
  #chosen: Chosen | undefined;
  /** The reference was removed by its cross: the message goes with no file until the user chooses again. */
  #removed = false;
  #sending = false;
  #popping: Chosen | undefined;
  #shown: Element[] = [];
  #pinned: HTMLElement[] = [];

  constructor(deps: TalkDeps) {
    this.#deps = deps;
    const parts = this.#parts;
    parts.chatTab.addEventListener("click", () => this.tab("chat"));
    parts.threadsTab.addEventListener("click", () => this.tab("threads"));
    parts.chipClear.addEventListener("click", () => {
      this.#removed = true;
      this.#chosen = undefined;
      this.#unmark();
      this.#drawChip();
      parts.text.focus();
    });
    parts.chipText.addEventListener("click", () => this.#showReference());
    parts.send.addEventListener("click", () => void this.#sendChat());
    parts.text.addEventListener("keydown", (event) => {
      if (event.key !== "Enter" || event.shiftKey || event.isComposing) return;
      event.preventDefault();
      void this.#sendChat();
    });
    this.#ask.addEventListener("click", () => this.#openPop());
    // The window changed: what lies where the pins were has moved.
    globalThis.addEventListener?.("resize", () => this.repin());
    this.#pop.cancel.addEventListener("click", () => this.#closePop());
    this.#pop.send.addEventListener("click", () => void this.#sendThread());
    this.#pop.text.addEventListener("keydown", (event) => {
      if (event.key === "Escape") {
        event.preventDefault();
        event.stopPropagation();
        this.#closePop();
        return;
      }
      if (event.key !== "Enter" || event.shiftKey || event.isComposing) return;
      event.preventDefault();
      void this.#sendThread();
    });
  }

  /** The column. */
  get element(): HTMLElement {
    return this.#parts.element;
  }

  /** The button and the composer for a passage, to be placed in the enlarged view's main part. */
  get floating(): readonly HTMLElement[] {
    return [this.#ask, this.#pop.element];
  }

  /** Shows the chat or the threads. */
  tab(which: "chat" | "threads"): void {
    const parts = this.#parts;
    parts.chatPane.hidden = which !== "chat";
    parts.threadsPane.hidden = which !== "threads";
    parts.chatTab.setAttribute("aria-pressed", String(which === "chat"));
    parts.threadsTab.setAttribute("aria-pressed", String(which === "threads"));
  }

  // ---- The board's thread ----

  /** The board's state changed: the messages of the chat, the threads, the pins and the composers follow. */
  threadChanged(thread: readonly ThreadItem[]): void {
    this.#thread = thread;
    // A state arrives often: with no enlarged view there is nothing to draw, and refresh draws it all on opening.
    if (this.#context() === undefined) return;
    this.#drawMessages();
    this.#drawThreads();
    this.#drawComposers();
  }

  /** The talk is on, off or on another file, or the document was drawn again: the chip, the pins and the marks follow. */
  refresh(): void {
    this.#drawn = "";
    if (this.#context() !== undefined) this.#drawMessages();
    this.#chosen = undefined;
    this.#removed = false;
    this.#popping = undefined;
    this.#pop.element.hidden = true;
    this.#ask.hidden = true;
    this.#shown = [];
    this.#pinned = [];
    this.#drawChip();
    this.#drawThreads();
    this.#drawComposers();
  }

  #drawMessages(): void {
    const list = this.#parts.messages;
    const keys = threadKeys(this.#thread);
    const stuck =
      this.#keys.length === 0 || list.scrollHeight - list.scrollTop - list.clientHeight <= 24;
    const { remove } = threadDiff(this.#keys, keys);
    for (const key of remove) {
      this.#items.get(key)?.remove();
      this.#items.delete(key);
    }
    this.#thread.forEach((item, index) => {
      const key = keys[index] ?? "";
      let node = this.#items.get(key);
      if (node === undefined) {
        node = messageNode(item, this.#deps.numberOf);
        this.#items.set(key, node);
      }
      const unread = node.querySelector<HTMLElement>('[data-shell="msg-unread"]');
      if (unread !== null) unread.hidden = item.read !== false;
      if (list.children[index] !== node) list.insertBefore(node, list.children[index] ?? null);
    });
    this.#keys = keys;
    if (stuck) list.scrollTop = list.scrollHeight;
  }

  #context(): TalkContext | undefined {
    return this.#deps.context();
  }

  /** The threads of the file shown, with the pins in its margin. */
  #drawThreads(): void {
    const parts = this.#parts;
    const ctx = this.#context();
    const file = ctx?.link.file;
    const threads = ctx === undefined || file === undefined ? [] : this.#threadsOf(file);
    this.#pinThreads = threads;
    const moved = threads.map((thread) => this.#moved(thread, ctx));
    const signature = JSON.stringify([threads, moved]);
    if (signature === this.#drawn) return;
    this.#drawn = signature;
    parts.threadsEmpty.hidden = threads.length > 0;
    parts.threadsTab.textContent =
      threads.length === 0 ? TALK.threadsTab : `${TALK.threadsTab} ${threads.length}`;
    parts.threads.replaceChildren(
      ...threads.map((thread, index) =>
        threadCard(thread, moved[index] === true, () => this.#showThread(thread)),
      ),
    );
    this.#drawPins(threads, ctx);
  }

  /**
   * The threads of `file`, numbered in the order they were first seen here, and kept once seen: the
   * board's thread holds its last messages only, so an old thread would drop out of the window and
   * the numbers after it would shift. What this page has seen stays, with its number, until the
   * shell is loaded again (then the window is all there is).
   */
  #threadsOf(file: string): readonly FileThread[] {
    const seen = this.#known.get(file) ?? new Map<string, FileThread>();
    this.#known.set(file, seen);
    for (const thread of threadsOf(this.#thread, file)) {
      const number = seen.get(thread.id)?.number ?? seen.size + 1;
      seen.set(thread.id, { ...thread, number });
    }
    return [...seen.values()];
  }

  /** The pins are laid again where the blocks now are: a picture loaded, or the window changed. */
  repin(): void {
    const ctx = this.#context();
    if (ctx !== undefined) this.#drawPins(this.#pinThreads, ctx);
  }

  /** Whether the lines of a thread no longer hold what they held when it was asked about (kept in memory only). */
  #moved(thread: FileThread, ctx: TalkContext | undefined): boolean {
    if (ctx === undefined || thread.lines === undefined) return false;
    return this.#passages.moved(thread.id, thread.lines, ctx.text);
  }

  /**
   * The number of each thread in the margin of its first block or row: an empty element after the
   * block, laid at the block's top, whose number the look draws (`attr(data-pin)`), so that a
   * selection that crosses it holds no digit of it.
   */
  #drawPins(threads: readonly FileThread[], ctx: TalkContext | undefined): void {
    for (const pin of this.#pinned) pin.remove();
    this.#pinned = [];
    if (ctx === undefined) return;
    const byFrom = new Map<number, FileThread[]>();
    for (const thread of threads) {
      if (thread.lines === undefined || this.#moved(thread, ctx)) continue;
      byFrom.set(thread.lines.from, [...(byFrom.get(thread.lines.from) ?? []), thread]);
    }
    for (const [from, held] of byFrom) {
      const node = ctx.body.querySelector<HTMLElement>(
        `[data-from="${from}"], [data-line="${from}"]`,
      );
      // A block folded away has no place to hold a pin.
      if (node === null || node.closest("[hidden]") !== null) continue;
      const pin = el("i", {
        class: "as-pin",
        "data-pin": held.map((thread) => thread.number).join("·"),
        "aria-hidden": "true",
      });
      pin.style.setProperty("top", `${node.offsetTop + 2}px`);
      pin.addEventListener("click", () => {
        this.tab("threads");
        const first = held[0];
        this.#parts.threads
          .querySelector(`[data-thread="${first?.id}"]`)
          ?.scrollIntoView({ block: "center" });
      });
      node.after(pin);
      this.#pinned.push(pin);
    }
  }

  #showThread(thread: FileThread): void {
    const ctx = this.#context();
    const lines = thread.lines;
    if (ctx === undefined || lines === undefined) return;
    const node = ctx.body.querySelector(`[data-from="${lines.from}"], [data-line="${lines.from}"]`);
    node?.scrollIntoView({ block: "center" });
  }

  #drawComposers(): void {
    const closed = this.#deps.closed();
    const ctx = this.#context();
    this.#parts.form.hidden = closed || ctx === undefined;
    if (closed) say(this.#parts.note, TALK.closed);
    if (closed) {
      this.#ask.hidden = true;
      this.#pop.element.hidden = true;
    }
  }

  // ---- The reference of the chat ----

  /** The place the reference names now: the chosen lines, else what the citation names, else the file. */
  #placeOf(ctx: TalkContext): Place | undefined {
    if (this.#removed) return undefined;
    if (this.#chosen !== undefined) return { lines: this.#chosen.lines };
    const cited = ctx.cited;
    if (cited?.lines !== undefined) return { lines: cited.lines };
    if (cited?.anchor !== undefined) return { anchor: cited.anchor };
    return {};
  }

  #drawChip(): void {
    const ctx = this.#context();
    const parts = this.#parts;
    const place = ctx === undefined ? undefined : this.#placeOf(ctx);
    parts.chip.hidden = ctx === undefined || place === undefined;
    if (ctx !== undefined && place !== undefined) {
      const words = referenceOf(ctx.link.file ?? "", place);
      parts.chipText.textContent = `${TALK.about}${words}`;
      parts.chipText.setAttribute("aria-label", `${TALK.about}${words}`);
    }
    const quote = this.#removed ? undefined : this.#chosen?.quote;
    parts.quote.hidden = quote === undefined;
    parts.quote.textContent = quote ?? "";
    if (quote !== undefined && this.#chosen?.cut === true) parts.quote.append(` (${TALK.cut})`);
  }

  /** The chip's text scrolls the file to what it names. */
  #showReference(): void {
    const ctx = this.#context();
    const lines = this.#chosen?.lines ?? ctx?.cited?.lines;
    if (ctx === undefined || lines === undefined) return;
    ctx.body
      .querySelector(`[data-from="${lines.from}"], [data-line="${lines.from}"]`)
      ?.scrollIntoView({
        block: "center",
      });
  }

  // ---- The user's choice of a passage ----

  /**
   * The user let go of the pointer, or of a key, in the document: a text selection chooses the lines
   * it touches and the text it holds; a click on a block, with nothing selected, chooses its lines and
   * no text. A click on a control of the document chooses nothing.
   */
  chose(event: Event): void {
    const ctx = this.#context();
    if (ctx === undefined || this.#deps.closed()) return;
    const selection = document.getSelection();
    let chosen: Chosen | undefined;
    if (
      selection !== null &&
      !selection.isCollapsed &&
      ctx.body.contains(selection.anchorNode) &&
      ctx.body.contains(selection.focusNode)
    ) {
      const lines = linesOfSelection(selection, ctx.body);
      const quote = quoteOf(selection.toString());
      if (lines !== undefined) {
        chosen = { lines, ...(quote.text === "" ? {} : { quote: quote.text }), cut: quote.cut };
      }
    } else if (event.type === "mouseup" || event.type === "click") {
      const node = event.target as Node | null;
      const target = node?.nodeType === 1 ? (node as Element) : (node?.parentElement ?? null);
      if (target === null || target.closest("button, a, textarea, .as-doc-bar") !== null) return;
      const lines = linesAt(target, ctx.body);
      if (lines !== undefined) chosen = { lines, cut: false };
    }
    if (chosen === undefined) return;
    this.#chosen = chosen;
    this.#removed = false;
    this.#mark(ctx, chosen.lines);
    this.#drawChip();
    this.#placeAsk(ctx);
  }

  /** The chosen blocks or rows are marked, so the user sees which lines the reference names. */
  #mark(ctx: TalkContext, lines: LinkLines): void {
    this.#unmark();
    for (const node of ctx.body.querySelectorAll("[data-from], [data-line]")) {
      const range = linesAt(node, ctx.body);
      if (range !== undefined && range.to >= lines.from && range.from <= lines.to) {
        node.setAttribute("data-chosen", "");
        this.#shown.push(node);
      }
    }
  }

  #unmark(): void {
    for (const node of this.#shown) node.removeAttribute("data-chosen");
    this.#shown = [];
  }

  /** The button stands under the last chosen block, within the main part. */
  #placeAsk(ctx: TalkContext): void {
    const last = this.#shown.at(-1);
    this.#popping = undefined;
    this.#pop.element.hidden = true;
    if (last === undefined) {
      this.#ask.hidden = true;
      return;
    }
    const at = last.getBoundingClientRect();
    const box = ctx.main.getBoundingClientRect();
    this.#ask.style.top = `${Math.round(at.bottom - box.top + 6)}px`;
    this.#ask.style.left = `${Math.max(8, Math.min(Math.round(at.right - box.left - 190), box.width - 220))}px`;
    this.#ask.hidden = false;
  }

  /** The user pressed "Ask the agent about this": the composer opens beside the passage. */
  #openPop(): void {
    const ctx = this.#context();
    const chosen = this.#chosen;
    if (ctx === undefined || chosen === undefined) return;
    this.#popping = chosen;
    const pop = this.#pop;
    pop.where.textContent = `${TALK.about}${referenceOf(ctx.link.file ?? "", { lines: chosen.lines })}`;
    pop.quote.hidden = chosen.quote === undefined;
    pop.quote.textContent = chosen.quote ?? "";
    say(pop.note, undefined);
    this.#popGuard.refresh();
    // Within the main part: the composer is 340 px wide at most and never over the side column.
    const room = ctx.main.getBoundingClientRect().width;
    const left = Math.max(8, Math.min(Number.parseInt(this.#ask.style.left, 10) || 8, room - 348));
    pop.element.style.top = this.#ask.style.top;
    pop.element.style.left = `${left}px`;
    pop.element.hidden = false;
    this.#ask.hidden = true;
    pop.text.focus();
  }

  #closePop(): void {
    this.#popping = undefined;
    this.#pop.element.hidden = true;
    this.#pop.text.value = "";
    this.#popGuard.refresh();
    this.#unmark();
    this.#ask.hidden = true;
  }

  // ---- Sending ----

  /** The chat message: with the reference the chip shows, and the text the user selected, if any. */
  async #sendChat(): Promise<void> {
    const ctx = this.#context();
    const text = textToSend(this.#parts.text.value);
    if (ctx === undefined || text === undefined || this.#sending || this.#deps.closed()) return;
    if (this.#chatGuard.blocked()) return;
    const place = this.#placeOf(ctx);
    const quote = this.#chosen?.quote;
    const about: AboutRequest | undefined =
      place === undefined
        ? undefined
        : {
            link: ctx.link.key,
            ...(place.lines === undefined ? {} : { lines: linesText(place.lines) }),
            ...(place.anchor === undefined ? {} : { anchor: place.anchor }),
            ...(quote === undefined || this.#removed ? {} : { quote }),
          };
    const shown = this.#parts.text.value;
    this.#sending = true;
    this.#parts.send.disabled = true;
    const reply = await this.#deps.request({
      type: "chat",
      text,
      ...(about === undefined ? {} : { about }),
    });
    this.#sending = false;
    this.#parts.send.disabled = false;
    if (reply.type !== "done") {
      say(this.#parts.note, chatRefusalText(reasonOf(reply)));
      return;
    }
    say(this.#parts.note, undefined);
    if (this.#parts.text.value === shown) this.#parts.text.value = "";
    // The passage went with the message; the reference stays for the next one, the text does not.
    if (this.#chosen !== undefined) {
      this.#chosen = { lines: this.#chosen.lines, cut: false };
      this.#drawChip();
    }
  }

  /** The question pinned to the passage: a thread of its own, named by an ID the shell makes. */
  async #sendThread(): Promise<void> {
    const ctx = this.#context();
    const chosen = this.#popping;
    const text = textToSend(this.#pop.text.value);
    if (ctx === undefined || chosen === undefined || text === undefined) return;
    if (this.#sending || this.#deps.closed() || this.#popGuard.blocked()) return;
    const taken = new Set(threadsOf(this.#thread, ctx.link.file ?? "").map((thread) => thread.id));
    const id = newThreadId(taken, this.#deps.random ?? Math.random);
    const about: AboutRequest = {
      link: ctx.link.key,
      lines: linesText(chosen.lines),
      ...(chosen.quote === undefined ? {} : { quote: chosen.quote }),
      thread: id,
    };
    this.#sending = true;
    this.#pop.send.disabled = true;
    const reply = await this.#deps.request({ type: "chat", text, about });
    this.#sending = false;
    this.#pop.send.disabled = false;
    if (reply.type !== "done") {
      say(this.#pop.note, chatRefusalText(reasonOf(reply)));
      return;
    }
    // The lines hold what they held when it was asked: kept in the shell's memory, never sent.
    this.#passages.remember(id, chosen.lines, ctx.text);
    // The passage went with the question: the chat's reference stays, the text does not go again.
    if (this.#chosen !== undefined) this.#chosen = { lines: this.#chosen.lines, cut: false };
    this.#drawChip();
    this.#closePop();
    this.tab("threads");
  }

  /** The chat reference that would go now, for a test or a hint: none when removed. */
  get reference(): AboutRequest | undefined {
    const ctx = this.#context();
    if (ctx === undefined) return undefined;
    const place = this.#placeOf(ctx);
    if (place === undefined) return undefined;
    return {
      link: ctx.link.key,
      ...(place.lines === undefined ? {} : { lines: linesText(place.lines) }),
      ...(place.anchor === undefined ? {} : { anchor: place.anchor }),
    };
  }
}

export { parseLines };
