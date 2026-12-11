// The Ask aggregate: the request as accepted, its body (questions at their wordings, pages at their
// revisions, drafts, thread, activity line, closing), the append-only event log, the `received`
// watermark, its board connections and its stored state, `closed` with its reason or `discarded`;
// every other state is derived. A discard leaves a tombstone. Only its methods change it, and only
// ask-core holds it.

import {
  type AgentStatus,
  type AppliedAction,
  type AskState,
  type BoardClosing,
  type BoardDocument,
  type BoardFeedback,
  type ClosedReason,
  type DiscardedEvent,
  type DiscardReason,
  type FetchQuestion,
  type FinishedEvent,
  type Preferences,
  type QuestionStatusView,
  type RefusalReason,
  THREAD_WINDOW,
  type ThreadEntry,
  type UpdateAction,
  type UserEvent,
} from "@askstage/contract";
import { type Body, type Closing, type PageRecord, pageOf } from "./lifecycle/body.ts";
import { Connections } from "./lifecycle/connections.ts";
import { declaredLinks, type LinkRecord, shownLinks } from "./lifecycle/links.ts";
import { type Entry, EventLog, frozenCopy } from "./lifecycle/log.ts";
import { applyShellCommand, type ShellCommand } from "./lifecycle/shell-commands.ts";
import { askStateOf } from "./lifecycle/states.ts";
import {
  applyActions,
  type UpdateContext,
  type UpdateEffects,
  type UpdateRefusal,
} from "./lifecycle/updates.ts";
import type { LinkChecks, PageFiles } from "./ports.ts";
import { cursorOf } from "./text.ts";

export { frozenCopy } from "./lifecycle/log.ts";
export type { ShellCommand } from "./lifecycle/shell-commands.ts";
export type { UpdateEffects, UpdateRefusal } from "./lifecycle/updates.ts";

/** A question as ask-core holds it now, or why there is none. */
export type QuestionValue =
  | {
      readonly kind: "question";
      readonly askId: string;
      readonly state: AskState;
      readonly question: FetchQuestion;
    }
  /** The agent deleted it and has not added it again. */
  | { readonly kind: "deleted"; readonly askId: string; readonly questionId: string }
  /** The ask never held it. */
  | { readonly kind: "missing"; readonly askId: string; readonly questionId: string }
  /** A discarded ask, or one this epoch does not hold. */
  | { readonly kind: "discarded"; readonly askId: string };

export type AskInit = {
  readonly epoch: string;
  /** When the ask was created, in the core's time. */
  readonly startedAt: string;
  readonly askId: string;
  /** The first accepted request, canonicalized (RFC 8785), for the resend rule. */
  readonly request: string;
  readonly title: string;
  readonly agentName: string;
  /** The body as created: questions at wording 1, pages at revision 1. */
  readonly body: Body;
  readonly link: string;
  /** Who answers this ask, settled when it is created. */
  readonly who: string;
};

/** What a shell command did: the events it logged, in groups, or why it changed nothing. */
export type ShellOutcome =
  | {
      readonly ok: true;
      readonly groups: readonly (readonly UserEvent[])[];
      readonly sent?: readonly string[];
    }
  | { readonly ok: false; readonly refusal: RefusalReason; readonly detail: string };

/** What the shell's state message shows of an ask, without its envelope. */
export type ShellState = {
  readonly state: AskState;
  readonly questions: readonly QuestionStatusView[];
  readonly thread: readonly ThreadEntry[];
  readonly activity: string;
  readonly feedback?: BoardFeedback;
  readonly closed?: BoardClosing;
};

/** What the board shows of an ask: nothing of a tombstone. */
export type AskView =
  | { readonly askId: string; readonly state: "discarded" }
  | {
      readonly askId: string;
      readonly state: Exclude<AskState, "discarded">;
      readonly document: BoardDocument;
      readonly status: ShellState;
      readonly closed?: ClosedReason;
    };

/**
 * What the board's state shows beyond the ask itself (board protocol 1.2): the user's preferences,
 * the ask's agent status and when it started. Ask-core adds them to the view it hands out for the
 * board; a Snapshot reads the ask's own view and holds none of them.
 */
export type BoardStatus = ShellState & {
  readonly preferences: Preferences;
  readonly agent: AgentStatus;
  readonly startedAt: string;
};

/** What the board shows of an ask, with the state's whole content. */
export type BoardView =
  | { readonly askId: string; readonly state: "discarded" }
  | (Omit<Exclude<AskView, { readonly state: "discarded" }>, "status"> & {
      readonly status: BoardStatus;
    });

/** An ask as the `ask` result names it. */
export type AskSummary = {
  readonly askId: string;
  readonly state: AskState;
  /** The ask's first cursor, `<epoch>.0`. */
  readonly cursor: string;
  readonly board: string;
};

/** What the agent's update did to the ask. */
export type AskUpdateOutcome =
  | {
      readonly kind: "updated";
      readonly askId: string;
      readonly state: AskState;
      readonly applied: readonly AppliedAction[];
    }
  | ({ readonly kind: "refused"; readonly askId: string } & UpdateRefusal);

/** A link of the ask as the shell names it by its number, or none: replaced, deleted or never given. */
export type LinkLookup =
  | { readonly kind: "link"; readonly link: LinkRecord }
  | { readonly kind: "unknown" };

/** A page at its current revision, for a ticket and for its delivery. */
export type PageServed = {
  readonly file: string;
  readonly rev: number;
  readonly bytes: Uint8Array;
};

const CLOSED_BY: Record<ClosedReason, Closing["by"]> = {
  user: "user",
  agent: "agent",
  "agent-finished": "askstage",
};

export class Ask {
  readonly epoch: string;
  readonly askId: string;
  readonly link: string;
  readonly who: string;
  /** When the ask was created, in the core's time: the board's session length counts from it. */
  readonly startedAt: string;
  #request: string;
  #title: string;
  #agentName: string;
  // The ask's body; gone once it is discarded.
  #body: Body | undefined;
  readonly #log = new EventLog();
  #received = 0;
  #stored: "closed" | "discarded" | undefined;
  #closed: ClosedReason | undefined;
  // The highest cursor a read named as already received: the agent has acknowledged up to it.
  #acknowledged = 0;
  readonly #connections = new Connections();

  constructor(init: AskInit) {
    this.epoch = init.epoch;
    this.startedAt = init.startedAt;
    this.askId = init.askId;
    this.#request = init.request;
    this.#title = init.title;
    this.#agentName = init.agentName;
    this.link = init.link;
    this.who = init.who;
    this.#body = init.body;
  }

  /** The first accepted request, canonicalized; empty once the ask is discarded. */
  get request(): string {
    return this.#request;
  }

  /** The ask's title; empty once the ask is discarded. */
  get title(): string {
    return this.#title;
  }

  get state(): AskState {
    return askStateOf({
      ...(this.#stored === undefined ? {} : { stored: this.#stored }),
      acted: this.#log.hasActed(),
      questions: (this.#body?.questions ?? []).map((question) => question.status),
    });
  }

  get summary(): AskSummary {
    return {
      askId: this.askId,
      state: this.state,
      cursor: cursorOf(this.epoch, 0),
      board: this.link,
    };
  }

  /** How many questions the ask holds; none once discarded. */
  get questionCount(): number {
    return this.#body?.questions.length ?? 0;
  }

  /** The questions whose answer or decline the agent has not received, or which have none. */
  get openQuestions(): number {
    return (this.#body?.questions ?? []).filter((question) => {
      const seq = question.status === "answered" ? question.answer?.seq : question.declined?.seq;
      const given = question.status === "answered" || question.status === "declined";
      return !(given && (seq === undefined || seq <= this.#received));
    }).length;
  }

  /** The `seq` of the latest event, 0 before the first. */
  get latestSeq(): number {
    return this.#log.latestSeq;
  }

  /** The cursor of the latest event, `<epoch>.0` before the first. */
  get cursor(): string {
    return cursorOf(this.epoch, this.latestSeq);
  }

  get received(): number {
    return this.#received;
  }

  /** The entries after `seq`: the events with their command's group number. */
  entriesAfter(seq: number): readonly Entry[] {
    return this.#log.after(seq);
  }

  /**
   * Raises `received` to `seq`, never past the latest event and never lower than it is. Returns
   * whether it rose.
   */
  markRead(seq: number): boolean {
    const raised = Math.min(seq, this.latestSeq);
    if (raised <= this.#received) return false;
    this.#received = raised;
    return true;
  }

  /** What the board shows of the ask: nothing of a tombstone. */
  /** Who closed the ask, when the user or the agent did; none while open, or for a subagent's end. */
  get closedBy(): "user" | "agent" | undefined {
    return this.#closed === "user" || this.#closed === "agent" ? this.#closed : undefined;
  }

  get view(): AskView {
    const state = this.state;
    const body = this.#body;
    if (state === "discarded" || body === undefined)
      return { askId: this.askId, state: "discarded" };
    const document: BoardDocument = {
      askId: this.askId,
      title: this.#title,
      agentName: this.#agentName,
      questions: body.questions.map(({ id, wording, title, topic, plain, links }) => ({
        id,
        wording,
        title,
        ...(topic === undefined ? {} : { topic }),
        ...(plain === undefined ? {} : { plain }),
        ...shownLinks(links),
      })),
      pages: body.pages.map(({ file, rev, questions }) => ({ file, rev, questions })),
      ...shownLinks(body.links),
    };
    const closed = this.#closed === undefined ? {} : { closed: this.#closed };
    return frozenCopy({
      askId: this.askId,
      state,
      document,
      status: this.#status(body),
      ...closed,
    });
  }

  /** A question as the ask holds it now: never a page's bytes, never a draft. */
  question(questionId: string): QuestionValue {
    const { askId } = this;
    const body = this.#body;
    if (body === undefined) return { kind: "discarded", askId };
    const record = body.questions.find((question) => question.id === questionId);
    if (record === undefined) {
      return { kind: body.deleted.has(questionId) ? "deleted" : "missing", askId, questionId };
    }
    const page = pageOf(body, questionId);
    const { id, wording, title, topic, plain, declared, status, answer, declined } = record;
    const question: FetchQuestion = {
      id,
      wording,
      title,
      ...(topic === undefined ? {} : { topic }),
      ...(plain === undefined ? {} : { plain }),
      ...declaredLinks(declared),
      status,
      ...(answer === undefined
        ? {}
        : {
            answer: {
              value: answer.value,
              summary: answer.summary,
              source: answer.source,
              ...(answer.page === undefined ? {} : { page: answer.page }),
              when: answer.when,
            },
          }),
      ...(declined === undefined
        ? {}
        : {
            declined: {
              ...(declined.reason === undefined ? {} : { reason: declined.reason }),
              when: declined.when,
            },
          }),
      ...(page === undefined
        ? {}
        : { page: { file: page.file, rev: page.rev, questions: page.questions } }),
    };
    return { kind: "question", askId, state: this.state, question: frozenCopy(question) };
  }

  /**
   * The link the shell names by `key`, as the ask holds it now: one of the ask's or of a question's,
   * also once the ask is closed, whose links can still be read. A number the agent replaced, or that
   * was never given, and a discarded ask, have none.
   */
  linkNumbered(key: number): LinkLookup {
    const body = this.#body;
    if (body === undefined) return { kind: "unknown" };
    const held = [...body.links, ...body.questions.flatMap(({ links }) => links ?? [])];
    const link = held.find((each) => each.key === key);
    return link === undefined ? { kind: "unknown" } : { kind: "link", link };
  }

  /** A page at its current revision; none for a file the ask does not show, or a tombstone. */
  page(file: string): PageServed | undefined {
    const record: PageRecord | undefined = this.#body?.pages.find((page) => page.file === file);
    // A copy: the revision's bytes are served as they were read, whatever a caller does with these.
    return record === undefined
      ? undefined
      : { file: record.file, rev: record.rev, bytes: record.bytes.slice() };
  }

  /**
   * A command of the shell, checked against the ask as it is, then applied with its events logged
   * and stamped `when`, or refused with nothing changed.
   */
  shell(command: ShellCommand, when: string): ShellOutcome {
    const body = this.#body;
    if (this.#stored !== undefined || body === undefined) {
      return { ok: false, refusal: "closed", detail: `the ask is ${this.state}` };
    }
    const context = { who: this.who, when, nextSeq: this.latestSeq + 1 };
    const result = applyShellCommand(body, command, context);
    if (!result.ok) return { ok: false, refusal: result.reason, detail: result.detail };
    this.#body = result.body;
    const groups = result.groups.map((group) =>
      this.#log
        .append(group.map((event, index) => ({ ...event, cursor: this.#cursorAt(index + 1) })))
        .map((entry) => entry.event as UserEvent),
    );
    if (result.body.closing?.by === "user") this.close("user");
    return { ok: true, groups, ...(result.sent === undefined ? {} : { sent: result.sent }) };
  }

  /**
   * The agent's update: every action applied in order to a copy of the body, kept only when all
   * apply. Appends no event.
   */
  update(
    actions: readonly UpdateAction[],
    files: { readonly pages: PageFiles; readonly links?: LinkChecks },
    when: string,
  ): { outcome: AskUpdateOutcome; effects?: UpdateEffects } {
    const body = this.#body;
    if (body === undefined || this.#stored !== undefined) {
      throw new Error(`update: the ask is ${this.state}`);
    }
    const context: UpdateContext = {
      // The call's own files: its reads share one wait for a page written a moment ago.
      pages: files.pages.forCall?.() ?? files.pages,
      ...(files.links === undefined ? {} : { links: files.links }),
      when,
      isChatCursor: (cursor) => this.#log.isChat(cursor),
      isThread: (thread) => this.#log.isThread(thread),
    };
    const applied = applyActions(body, actions, context);
    if (!applied.ok) {
      const { ok: _, ...refusal } = applied;
      return { outcome: { kind: "refused", askId: this.askId, ...refusal } };
    }
    this.#body = applied.body;
    if (applied.effects.closed) this.close("agent");
    const outcome = {
      kind: "updated",
      askId: this.askId,
      state: this.state,
      applied: applied.applied,
    } as const;
    return { outcome, effects: applied.effects };
  }

  /**
   * Closes an open ask, the one closing path: it refuses every later command and update, keeps its
   * data until the session process exits, and is never discarded. Returns whether it closed now.
   */
  close(reason: ClosedReason): boolean {
    if (this.#stored !== undefined) return false;
    this.#stored = "closed";
    this.#closed = reason;
    const body = this.#body;
    if (body !== undefined && body.closing === undefined) {
      this.#body = {
        ...body,
        closing: { by: CLOSED_BY[reason], discardedDrafts: body.drafts.size },
        drafts: new Map(),
      };
    }
    this.#connections.stop();
    return true;
  }

  /**
   * Closes the open ask because the subagent that owns it finished: the final `closed` event is
   * appended, which the owner reads if it is resumed, then the ask closes with reason
   * `agent-finished`. Returns the log's event, or undefined for an ask already closed or discarded.
   */
  finish(): FinishedEvent | undefined {
    if (this.#stored !== undefined) return undefined;
    const event: FinishedEvent = {
      cursor: this.#cursorAt(1),
      type: "closed",
      reason: "agent-finished",
    };
    const [entry] = this.#log.append([event]);
    this.close("agent-finished");
    return entry?.event as FinishedEvent;
  }

  /**
   * Appends the final `discarded` event, after which the ask takes no answer, and leaves the
   * tombstone: its ID, epoch, state, `received` and the events the agent has not acknowledged.
   * Returns the event, or undefined for an ask already discarded or closed, which is never
   * discarded.
   */
  discard(reason: DiscardReason): DiscardedEvent | undefined {
    if (this.#stored !== undefined) return undefined;
    const event: DiscardedEvent = { cursor: this.#cursorAt(1), type: "discarded", reason };
    const [entry] = this.#log.append([event]);
    this.#stored = "discarded";
    this.#connections.stop();
    this.#body = undefined;
    this.#title = "";
    this.#agentName = "";
    this.#request = "";
    this.#log.forgetChats();
    this.#log.dropThrough(this.#acknowledged);
    return entry?.event as DiscardedEvent;
  }

  /**
   * A read named `seq` as received: the agent has acknowledged the events up to it, which a
   * tombstone then drops.
   */
  acknowledge(seq: number): void {
    this.#acknowledged = Math.max(this.#acknowledged, Math.min(seq, this.latestSeq));
    if (this.#stored === "discarded") this.#log.dropThrough(this.#acknowledged);
  }

  /** A board connected; a running grace timer stops. */
  connected(): void {
    if (this.#stored !== "discarded") this.#connections.connected();
  }

  /** A live board closed. Returns whether the grace timer starts now. */
  disconnected(): boolean {
    return this.#connections.disconnected(this.#stored === undefined);
  }

  /** Keeps the cancel function of the grace timer that has just started. */
  armGrace(cancel: () => void): void {
    this.#connections.arm(cancel);
  }

  /** The grace timer ran out. Returns whether the ask is to be discarded now. */
  graceEnded(): boolean {
    return this.#connections.ended() && this.#stored === undefined;
  }

  #status(body: Body): ShellState {
    const questions = body.questions.map((record): QuestionStatusView => {
      const { id, status, answer, declined } = record;
      const draft = body.drafts.get(id);
      const page = pageOf(body, id);
      const outdated =
        draft?.source === "page" &&
        (page?.file !== draft.page?.file || page?.rev !== draft.page?.rev);
      return {
        id,
        status,
        ...(answer === undefined
          ? {}
          : {
              answer: {
                value: answer.value,
                summary: answer.summary,
                source: answer.source,
                ...(answer.page === undefined ? {} : { page: answer.page }),
                delivered: answer.seq === undefined || answer.seq <= this.#received,
              },
            }),
        ...(draft === undefined
          ? {}
          : {
              draft: {
                number: draft.number,
                value: draft.value,
                summary: draft.summary,
                source: draft.source,
                ...(draft.page === undefined ? {} : { page: draft.page }),
                ...(outdated ? { outdated: true as const } : {}),
              },
            }),
        ...(declined === undefined
          ? {}
          : { declined: declined.reason === undefined ? {} : { reason: declined.reason } }),
      };
    });
    const thread = this.#threadOf(body.thread.slice(-THREAD_WINDOW));
    return {
      state: this.state,
      questions,
      thread,
      activity: body.activity,
      ...(body.feedback === undefined ? {} : { feedback: body.feedback }),
      ...(body.closing === undefined ? {} : { closed: body.closing }),
    };
  }

  /**
   * Every message of the thread the session keeps, in order, as the board shows them: what a
   * Snapshot records (page contract, section 6.5). The board itself gets the latest
   * `THREAD_WINDOW`. None for a discarded ask.
   */
  get thread(): readonly ThreadEntry[] {
    return this.#body === undefined ? [] : this.#threadOf(this.#body.thread);
  }

  #threadOf(entries: Body["thread"]): ThreadEntry[] {
    return entries.map(
      ({ seq, ...entry }): ThreadEntry => ({
        ...entry,
        ...(seq === undefined
          ? {}
          : { cursor: cursorOf(this.epoch, seq), read: seq <= this.#received }),
      }),
    );
  }

  // The cursor of the event `offset` places after the latest.
  #cursorAt(offset: number): string {
    return cursorOf(this.epoch, this.latestSeq + offset);
  }
}
