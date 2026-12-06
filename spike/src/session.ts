// The session process's state and what the shell may do to it. The five tools are in tools.ts.

import { randomBytes } from "node:crypto";
import { readPageFile } from "./files.ts";
import {
  type Answer,
  type Ask,
  type AskEvent,
  type Page,
  type PageInput,
  type Problems,
  askStateOf,
  isOneLine,
  isText,
  pageOf,
  plainValueOf,
  readJsonValue,
} from "./model.ts";
import { LIMITS } from "./policy.ts";

export type AgentState = "working" | "waiting" | "idle";

interface Ticket {
  readonly askId: string;
  readonly file: string;
  readonly rev: number;
  readonly expires: number;
}

export type Refusal = { readonly ok: false; readonly reason: string };
export type Done<T = object> = ({ readonly ok: true } & T) | Refusal;
const refuse = (reason: string): Refusal => ({ ok: false, reason });

export class Session {
  readonly epoch = randomBytes(6).toString("base64url");
  readonly asks = new Map<string, Ask>();
  private readonly tickets = new Map<string, Ticket>();
  private readonly listeners = new Set<(askId: string) => void>();
  private readonly waiting = new Map<string, number>();
  private readonly lastCall = new Map<string, number>();
  /** Null until the mod reports a turn: without the mod the session never learns that the agent is idle. */
  private turnRunning: boolean | null = null;

  constructor(readonly projectRoot: string, readonly now: () => number = Date.now) {}

  onChange(listener: (askId: string) => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  changed(askId: string): void {
    for (const listener of this.listeners) listener(askId);
  }

  cursorOf(seq: number): string {
    return `${this.epoch}.${seq}`;
  }

  /** Reads a page file and returns the page at its next revision, or the problem. `revisions` is the ask's record of the numbers given. */
  readPage(input: PageInput, revisions: Map<string, number>, problems: Problems): Page | null {
    const read = readPageFile(this.projectRoot, input.file);
    if (!read.ok) {
      problems.push(`page ${JSON.stringify(input.file)}: ${read.reason}`);
      return null;
    }
    const rev = (revisions.get(input.file) ?? 0) + 1;
    revisions.set(input.file, rev);
    return { file: input.file, questions: [...input.questions], rev, bytes: read.bytes };
  }

  log(ask: Ask, event: AskEvent): string {
    const seq = (ask.events.at(-1)?.seq ?? 0) + 1;
    ask.events.push({ seq, when: new Date(this.now()).toISOString(), event });
    return this.cursorOf(seq);
  }

  // The agent's state, as the session can know it.

  toolCalled(askId: string): void {
    this.lastCall.set(askId, this.now());
  }

  waitStarted(askId: string): void {
    this.waiting.set(askId, (this.waiting.get(askId) ?? 0) + 1);
    this.changed(askId);
  }

  waitEnded(askId: string): void {
    this.waiting.set(askId, Math.max(0, (this.waiting.get(askId) ?? 1) - 1));
    this.changed(askId);
  }

  /** What the mod reports at the start and at the end of a turn. */
  turnReported(running: boolean): void {
    this.turnRunning = running;
    for (const askId of this.asks.keys()) this.changed(askId);
  }

  agentOf(askId: string): { state: AgentState; mod: boolean; lastCallAt: string | null } {
    const last = this.lastCall.get(askId);
    const waiting = (this.waiting.get(askId) ?? 0) > 0;
    const state: AgentState = waiting ? "waiting" : this.turnRunning === false ? "idle" : "working";
    return { state, mod: this.turnRunning !== null, lastCallAt: last === undefined ? null : new Date(last).toISOString() };
  }

  // Tickets: what lets a frame that holds no token load one page once.

  mintTicket(askId: string, file: unknown): Done<{ url: string; rev: number }> {
    const ask = this.asks.get(askId);
    const page = ask?.pages.find((candidate) => candidate.file === file);
    if (!ask || !page) return refuse("unknown-page");
    // A ticket nobody opened is forgotten when its time is over.
    for (const [value, minted] of this.tickets) if (minted.expires < this.now()) this.tickets.delete(value);
    const ticket = randomBytes(16).toString("base64url");
    this.tickets.set(ticket, { askId, file: page.file, rev: page.rev, expires: this.now() + LIMITS.ticketTtlMs });
    return { ok: true, url: `/p/${ticket}`, rev: page.rev };
  }

  /** A ticket opens its page revision once. A used, expired, unknown or outdated ticket gets the same refusal. */
  openTicket(value: string): Page | null {
    const ticket = this.tickets.get(value);
    this.tickets.delete(value);
    if (!ticket || ticket.expires < this.now()) return null;
    const page = this.asks.get(ticket.askId)?.pages.find((candidate) => candidate.file === ticket.file);
    return page && page.rev === ticket.rev ? page : null;
  }

  // What the shell does for the user. Each of these is reached only with the token.

  private openAsk(askId: string): Ask | Refusal {
    const ask = this.asks.get(askId);
    if (!ask) return refuse("unknown-ask");
    return ask.closed ? refuse("closed") : ask;
  }

  draft(askId: string, input: { questionId?: unknown; questionRev?: unknown; value?: unknown; summary?: unknown; source?: unknown; page?: unknown; pageRev?: unknown }): Done {
    const ask = this.openAsk(askId);
    if ("ok" in ask) return ask;
    const question = ask.questions.find((candidate) => candidate.id === input.questionId);
    if (!question) return refuse("unknown-question");
    if (question.status === "answered" || question.status === "declined") return refuse("locked");
    const page = pageOf(ask, question.id);
    const source = page ? "page" : "plain";
    if (input.source !== source) return refuse("wrong-source");
    // A form or a page that still shows an earlier wording of the question cannot answer the new one.
    if (input.questionRev !== question.rev) return refuse("outdated-question");
    // A frame that shows a replaced revision, or a page that no longer has the question, cannot hand over an answer.
    // A revision number alone does not say which page: another file can be at the same number.
    if (page && (input.page !== page.file || input.pageRev !== page.rev)) return refuse("outdated-page");
    if (input.value === null) {
      ask.drafts.delete(question.id);
      this.changed(askId);
      return { ok: true };
    }
    if (!isOneLine(input.summary, LIMITS.summaryChars)) return refuse("summary");
    const value = readJsonValue(input.value);
    if (!value.ok) return refuse(value.reason);
    // The plain form's answer has one shape, and the session process is what holds it to it.
    const held = question.plain ? plainValueOf(question.plain, JSON.parse(value.text)) : JSON.parse(value.text);
    if (held === null) return refuse("value");
    ask.draftCount += 1;
    ask.drafts.set(question.id, { value: held, summary: input.summary, source, rev: ask.draftCount, ...(page ? { page: { file: page.file, rev: page.rev } } : {}) });
    this.changed(askId);
    return { ok: true };
  }

  /**
   * The user's "Send": the only way an answer reaches the agent. It names, for each question, the
   * unsent answer the shell was showing: if the session holds another one by now, nothing is sent.
   */
  send(askId: string, answers: unknown): Done<{ sent: string[] }> {
    const ask = this.openAsk(askId);
    if ("ok" in ask) return ask;
    if (!Array.isArray(answers) || answers.length === 0) return refuse("no-answers");
    const drafts: [string, Answer][] = [];
    for (const named of answers as { question?: unknown; draft?: unknown }[]) {
      const id = typeof named?.question === "string" ? named.question : "";
      const draft = ask.drafts.get(id);
      if (!draft) return refuse("no-draft");
      if (draft.rev !== named.draft) return refuse("stale");
      if (drafts.some(([seen]) => seen === id)) return refuse("repeated");
      drafts.push([id, { value: draft.value, summary: draft.summary, source: draft.source, ...(draft.page ? { page: draft.page } : {}) }]);
    }
    for (const [id, draft] of drafts) {
      const question = ask.questions.find((candidate) => candidate.id === id);
      if (!question) continue;
      question.status = "answered";
      question.answer = draft;
      ask.drafts.delete(id);
      this.log(ask, { type: "answer", questionId: id, ...draft });
    }
    this.changed(askId);
    return { ok: true, sent: drafts.map(([id]) => id) };
  }

  settle(askId: string, kind: "postponed" | "declined", questionId: unknown, reason?: unknown): Done {
    const ask = this.openAsk(askId);
    if ("ok" in ask) return ask;
    const question = ask.questions.find((candidate) => candidate.id === questionId);
    if (!question) return refuse("unknown-question");
    if (question.status === "answered" || question.status === "declined") return refuse("locked");
    if (reason !== undefined && !isText(reason, LIMITS.reasonChars)) return refuse("reason");
    question.status = kind;
    ask.drafts.delete(question.id);
    if (kind === "declined") this.log(ask, { type: "declined", questionId: question.id, ...(reason ? { reason: reason as string } : {}) });
    else this.log(ask, { type: "postponed", questionId: question.id });
    this.changed(askId);
    return { ok: true };
  }

  chat(askId: string, input: { text?: unknown; questionId?: unknown; change?: unknown }): Done<{ cursor: string }> {
    const ask = this.openAsk(askId);
    if ("ok" in ask) return ask;
    if (!isText(input.text, LIMITS.chatChars)) return refuse("text");
    const questionId = input.questionId === undefined ? undefined : ask.questions.find((candidate) => candidate.id === input.questionId)?.id;
    if (input.questionId !== undefined && !questionId) return refuse("unknown-question");
    const change = input.change === true;
    if (change && !questionId) return refuse("change-needs-question");
    const event: AskEvent = { type: "chat", text: input.text, ...(questionId ? { questionId } : {}), ...(change ? { change } : {}) };
    const cursor = this.log(ask, event);
    ask.thread.push({ from: "user", text: input.text, when: new Date(this.now()).toISOString(), cursor, ...(questionId ? { questionId } : {}), ...(change ? { change } : {}) });
    this.changed(askId);
    return { ok: true, cursor };
  }

  closeByUser(askId: string): Done {
    const ask = this.openAsk(askId);
    if ("ok" in ask) return ask;
    const unanswered = ask.questions.filter((question) => question.status === "open" || question.status === "postponed").map((question) => question.id);
    ask.closed = { by: "user", discardedDrafts: ask.drafts.size };
    ask.drafts.clear();
    this.log(ask, { type: "closed", by: "user", unanswered });
    this.changed(askId);
    return { ok: true };
  }

  private draftFor(ask: Ask, questionId: string): object {
    const draft = ask.drafts.get(questionId);
    if (!draft) return {};
    const page = pageOf(ask, questionId);
    const outdated = draft.source === "page" && (page?.file !== draft.page?.file || page?.rev !== draft.page?.rev);
    return { draft: { value: draft.value, summary: draft.summary, source: draft.source, rev: draft.rev, ...(outdated ? { outdated } : {}) } };
  }

  /** Everything the shell shows. It is the only reader of the draft record. */
  boardOf(askId: string): object | null {
    const ask = this.asks.get(askId);
    if (!ask) return null;
    return {
      askId,
      title: ask.title,
      agentName: ask.agentName,
      state: askStateOf(ask),
      questions: ask.questions.map((question) => ({
        id: question.id,
        rev: question.rev,
        title: question.title,
        topic: question.topic,
        status: question.status,
        ...(question.plain ? { plain: question.plain } : {}),
        ...(pageOf(ask, question.id) ? { page: pageOf(ask, question.id)?.file } : {}),
        ...(question.answer ? { answer: question.answer } : {}),
        ...this.draftFor(ask, question.id),
      })),
      pages: ask.pages.map((page) => ({ file: page.file, rev: page.rev, questions: page.questions })),
      thread: ask.thread.map((entry) => ({
        ...entry,
        ...(entry.cursor ? { read: Number(entry.cursor.split(".")[1]) <= ask.received } : {}),
      })),
      agent: { ...this.agentOf(askId), activity: ask.activity },
      closed: ask.closed,
    };
  }
}
