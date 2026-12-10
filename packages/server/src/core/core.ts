// ask-core: the epoch's asks, held in memory, and the one subscription through which the adapters
// hear what happened. Adapters submit commands; only this module changes asks.

import {
  type AgentStatus,
  type AskInput,
  type AskingRule,
  type AskState,
  type ClosedReason,
  type DiscardReason,
  GRACE_PERIOD_MS,
  type OutputEvent,
  type PreferencePatch,
  type Preferences,
  SNAPSHOT_FOLDER,
  type UnavailableReason,
} from "@askstage/contract";
import {
  type RequestProblem,
  validateAskRequest,
  validateUpdateRequest,
} from "@askstage/contract/validate";
import {
  Ask,
  type AskSummary,
  type AskUpdateOutcome,
  type BoardView,
  type LinkLookup,
  type PageServed,
  type QuestionValue,
  type ShellCommand,
  type ShellOutcome,
} from "./ask.ts";
import { canonicalize } from "./canonical.ts";
import { Configuration } from "./config/configuration.ts";
import type { SettingsInEffect } from "./config/settings.ts";
import { type Body, newPage, newQuestion } from "./lifecycle/body.ts";
import { deriveLinks, firstCitedProblem, firstFileProblem, mintLinks } from "./lifecycle/links.ts";
import { pageReadDetail } from "./lifecycle/updates.ts";
import { AgentNotices } from "./notices.ts";
import type { CorePorts, PageFiles } from "./ports.ts";
import { PreferenceKeeper } from "./preferences/keeper.ts";
import { AgentStatuses } from "./push/agent-status.ts";
import { expectedAnswerer } from "./push/answerer.ts";
import { PushDelivery } from "./push/delivery.ts";
import type {
  AskOverview,
  Binding,
  CallIdentity,
  ClientVersionSource,
  DeliveredOutcome,
  OwnerRefusal,
  PushAskOutcome,
  PushReadOutcome,
  StopEnd,
  StopFit,
  StopOutcome,
  WhoAsked,
} from "./push/ports.ts";
import { type SnapshotOutcome, saveSnapshot } from "./snapshot/command.ts";
import { gatherSnapshot } from "./snapshot/gather.ts";
import { cursorOf, makeEpoch, nameOf, parseCursor, timeOf } from "./text.ts";

/** Who answers when neither the ask nor the machine names anyone. */
export const UNKNOWN_USER = "unknown user";

export type AskOutcome =
  | { readonly kind: "invalid"; readonly problems: readonly RequestProblem[] }
  | {
      readonly kind: "unavailable";
      readonly askId: string;
      readonly reason: UnavailableReason;
      readonly detail: string;
    }
  | { readonly kind: "created" | "resent"; readonly ask: AskSummary }
  /** The ID is that of an ask of this epoch, and the request is not an identical resend. */
  | { readonly kind: "in-use"; readonly askId: string }
  /** The session is ending: its asks were discarded, and it takes no new one. */
  | { readonly kind: "ending" }
  | PushAskOutcome;

/**
 * What the subscription carries:
 * - `appended`: events appended to an ask's log, all those of one command in one notification;
 * - `received`: the ask's `received` watermark raised to a cursor, which `board-host` turns into
 *   delivery receipts;
 * - `discarded`: the ask discarded, after its final event, which its live board is told;
 * - `document`: the board document changed, with no event;
 * - `state`: what the board's state shows changed with no event, such as a delete or a reply;
 * - `closed`: the ask closed, which wakes its waiters;
 * - `agent`: the ask's agent status changed, which is presence, never logged;
 * - `origin`: who asked changed, its owner relabelled.
 * An update publishes `document`, `state` and `closed` once each, after it applies, in that order.
 */
export type CoreEvent =
  | {
      readonly type: "appended";
      readonly askId: string;
      /** Every event one command appended, in order. */
      readonly events: readonly OutputEvent[];
    }
  | { readonly type: "received"; readonly askId: string; readonly cursor: string }
  | { readonly type: "discarded"; readonly askId: string; readonly reason: DiscardReason }
  | { readonly type: "document"; readonly askId: string }
  | { readonly type: "state"; readonly askId: string }
  | { readonly type: "closed"; readonly askId: string; readonly reason: ClosedReason }
  | { readonly type: "agent"; readonly askId: string; readonly status: AgentStatus }
  | { readonly type: "origin"; readonly askId: string };

/** An ask's events after a cursor. */
export type ReadOutcome =
  | {
      readonly kind: "events";
      readonly askId: string;
      readonly state: AskState;
      /** The ask's latest cursor. */
      readonly cursor: string;
      readonly events: readonly OutputEvent[];
      /**
       * Each event's command group, in the order of `events`: one command's events share a
       * number, which `collect`'s pager keeps together and which never reaches the wire.
       */
      readonly groups: readonly number[];
      /** Who closed the ask, when the user or the agent did. */
      readonly closedBy?: "user" | "agent";
    }
  /**
   * The cursor is of another epoch, or names an ask this epoch does not hold: the ask is gone, and
   * an unknown ask fails closed (page contract, section 6).
   */
  | { readonly kind: "discarded"; readonly askId: string; readonly cursor: string }
  /** A cursor of this epoch past the ask's latest event, which no result issued. */
  | {
      readonly kind: "beyond";
      readonly askId: string;
      readonly cursor: string;
      readonly latest: string;
    }
  | { readonly kind: "malformed"; readonly askId: string; readonly cursor: string }
  | PushReadOutcome;

export type Listener = (event: CoreEvent) => void;

/** What `update` did: the contract refused the request, or the ask's own outcome. */
export type UpdateOutcome =
  | { readonly kind: "invalid"; readonly problems: readonly RequestProblem[] }
  /** An ask that is closed: a typed result. */
  | { readonly kind: "closed"; readonly askId: string }
  /** A discarded ask, or one this epoch does not hold: a typed result. */
  | { readonly kind: "discarded"; readonly askId: string }
  | AskUpdateOutcome;

/** The shell's command on an ask, or why the core has no ask to take it. */
export type ShellCommandOutcome =
  | ShellOutcome
  | { readonly ok: false; readonly refusal: "closed"; readonly detail: string };

/** What the agent is told when its board's launch link was used twice. Fixed text and the ask's ID. */
export const replayNotice = (askId: string): string =>
  `AskStage notice: the launch link of the board of ask "${askId}" was used twice. Something other than the user's browser may have opened that board first, and could read and answer it. Tell the user, close the ask with update (action close), and ask again under a new ID if you still need the answers.`;

export class AskCore {
  /** The session process's random epoch: ask IDs and cursors are scoped to it. */
  readonly epoch: string;
  readonly #ports: CorePorts;
  readonly #asks = new Map<string, Ask>();
  readonly #listeners = new Set<Listener>();
  // Creations under way, by ask ID, so that a second request for one ID waits for the first.
  readonly #creating = new Map<string, Promise<unknown>>();
  // Set by the discard at session exit: no ask may be created after it, or it would never be
  // discarded.
  #ending = false;
  readonly #push: PushDelivery;
  readonly #statuses: AgentStatuses;
  readonly #configuration: Configuration;
  readonly #preferences: PreferenceKeeper;
  readonly #notices = new AgentNotices();

  constructor(ports: CorePorts) {
    this.#ports = ports;
    this.epoch = makeEpoch(ports.randomness);
    this.#push = new PushDelivery(ports, {
      epoch: this.epoch,
      ask: (askId) => this.#asks.get(askId),
      markRead: (askId, cursor) => this.markRead(askId, cursor),
    });
    this.#statuses = new AgentStatuses(ports.header, ports.clock, (askId, status) =>
      this.#publish({ type: "agent", askId, status }),
    );
    this.#configuration = new Configuration(ports);
    this.#preferences = new PreferenceKeeper(ports);
  }

  /**
   * Creates an ask: validate, check that a board can be shown (else `unavailable`, creating
   * nothing), refuse a client below the minimum version, settle who answers, make the link, store
   * the ask, then open the board. A failure to make the link rejects, and nothing is created. With
   * `call`, the call is first bound to its agent record, whose agent owns the ask it creates.
   */
  async ask(request: unknown, call?: CallIdentity): Promise<AskOutcome> {
    const caller = call === undefined ? undefined : await this.bind(call);
    const checked = validateAskRequest(request);
    if (!checked.ok) return { kind: "invalid", problems: checked.problems };
    const { askId } = checked.value;
    const canonical = canonicalize(checked.value);
    // From the last wait to the creation's registration nothing awaits, so no other request for
    // this ID can slip in between.
    for (let pending = this.#creating.get(askId); pending; pending = this.#creating.get(askId)) {
      await pending;
    }
    const existing = this.#asks.get(askId);
    if (existing !== undefined) return this.#resend(existing, canonical, caller);
    if (this.#ending) return { kind: "ending" };
    const creation = this.#create(checked.value, canonical, caller);
    this.#creating.set(
      askId,
      creation.then(
        () => undefined,
        () => undefined,
      ),
    );
    try {
      return await creation;
    } finally {
      this.#creating.delete(askId);
    }
  }

  /**
   * A command of the shell on the ask: applied, its events stamped with the core's clock and logged,
   * when the user could give it, else refused with nothing changed. The subscribers hear each group
   * of events, then `state` when only the shell's state changed, then `closed` when the user closed.
   */
  shellCommand(askId: string, command: ShellCommand): ShellCommandOutcome {
    const ask = this.#asks.get(askId);
    if (ask === undefined) {
      return { ok: false, refusal: "closed", detail: "the ask is not one of this session" };
    }
    const outcome = ask.shell(command, timeOf(this.#ports.clock.now()));
    if (!outcome.ok) return outcome;
    for (const group of outcome.groups) this.#appended(askId, group);
    if (outcome.groups.length === 0) this.#publish({ type: "state", askId });
    if (command.kind === "close") this.#publish({ type: "closed", askId, reason: "user" });
    return outcome;
  }

  /** A page of the ask at its current revision, for a ticket and its delivery. */
  page(askId: string, file: string): PageServed | undefined {
    const ask = this.#asks.get(askId);
    return ask?.state === "discarded" ? undefined : ask?.page(file);
  }

  /**
   * The ask's state, latest cursor and events after `after`. A cursor of another epoch reports
   * the ask discarded, never as having no answer yet. Reading does not raise `received`: the reader
   * marks what it returned with `markRead`. An owned ask is read only by a call bound to its owner
   * (`caller`, from `bind`), and refused to any other, revealing nothing.
   */
  read(askId: string, after: string, caller?: Binding): ReadOutcome {
    const cursor = parseCursor(after);
    if (cursor === undefined) return { kind: "malformed", askId, cursor: after };
    if (cursor.epoch !== this.epoch) return { kind: "discarded", askId, cursor: after };
    const ask = this.#asks.get(askId);
    if (ask === undefined) return { kind: "discarded", askId, cursor: after };
    const refusal = this.ownerRefusal(askId, caller);
    if (refusal !== undefined) return { kind: refusal, askId };
    if (cursor.seq > ask.latestSeq)
      return { kind: "beyond", askId, cursor: after, latest: ask.cursor };
    const entries = ask.entriesAfter(cursor.seq);
    const outcome: ReadOutcome = {
      kind: "events",
      askId,
      state: ask.state,
      cursor: ask.cursor,
      events: entries.map((entry) => entry.event),
      groups: entries.map((entry) => entry.group),
      ...(ask.closedBy === undefined ? {} : { closedBy: ask.closedBy }),
    };
    // The agent has the events up to `after`: a tombstone drops them.
    ask.acknowledge(cursor.seq);
    return outcome;
  }

  /**
   * Raises the ask's `received` watermark to a cursor a read returned, and tells the subscribers
   * when it rose. Returns whether it rose. An ask or cursor no read returned is a bug, and throws.
   */
  markRead(askId: string, cursor: string): boolean {
    const ask = this.#asks.get(askId);
    const parsed = parseCursor(cursor);
    if (ask === undefined || parsed === undefined || parsed.epoch !== this.epoch) {
      throw new Error(`markRead: ${cursor} is not a cursor of the ask ${askId} in this epoch`);
    }
    if (!ask.markRead(parsed.seq)) return false;
    this.#publish({ type: "received", askId, cursor: cursorOf(this.epoch, ask.received) });
    return true;
  }

  /**
   * Discards every open ask: each gains a final `discarded` event, and the subscribers hear the
   * event and the discard before this returns, so live boards are told before the process ends.
   * The asks stay as tombstones: their IDs stay in use and their unacknowledged events readable. A
   * closed ask is never discarded. From then on the core creates no ask, one still being created
   * included. Returns how many asks it discarded.
   */
  discardAll(reason: DiscardReason): number {
    this.#ending = true;
    let discarded = 0;
    for (const askId of this.#asks.keys()) {
      if (this.#discard(askId, reason)) discarded += 1;
    }
    return discarded;
  }

  /**
   * What the ask's board shows, or undefined for an ask this epoch does not hold: the ask's view
   * with the user's preferences, the agent's status (`working` when the core has none) and the
   * ask's start in its state.
   */
  board(askId: string): BoardView | undefined {
    const ask = this.#asks.get(askId);
    const view = ask?.view;
    if (ask === undefined || view === undefined) return undefined;
    if (view.state === "discarded") return view;
    const agent = this.#statuses.statusOf(askId) ?? "working";
    return {
      ...view,
      status: {
        ...view.status,
        preferences: this.#preferences.current,
        agent,
        startedAt: ask.startedAt,
      },
    };
  }

  // Preferences (AD-11).

  /** The user's preferences as this session holds them. */
  get preferences(): Preferences {
    return this.#preferences.current;
  }

  /**
   * Reads the preferences file, which `board-host` does when a board connects, so that a change
   * another session made shows in this one's next state. Never throws.
   */
  loadPreferences(): void {
    this.#preferences.load();
  }

  /** Writes the preferences still waiting for their write, before the session exits. */
  flushPreferences(): Promise<void> {
    return this.#preferences.flush();
  }

  /**
   * The user's change of the preferences, already checked by the contract: applied in memory at
   * once, written within the coalescing window, and told to every board of an ask that is not
   * discarded as a `state`.
   */
  setPreferences(patch: PreferencePatch): void {
    this.#preferences.set(patch);
    for (const [askId, ask] of this.#asks) {
      if (ask.state !== "discarded") this.#publish({ type: "state", askId });
    }
  }

  /** Hears every event, `received` raise and discard; returns the unsubscribe. */
  subscribe(listener: Listener): () => void {
    this.#listeners.add(listener);
    return () => this.#listeners.delete(listener);
  }

  /**
   * The call's page files for `update`: those the request's page actions name, read now, waiting
   * without stopping the process for a page written a moment ago. An ask-core that applies the
   * update with these has nothing between its first read and the change but synchronous steps, so
   * an answer of the user cannot fall in between. A request that is not valid names none.
   */
  async readyPages(request: unknown): Promise<PageFiles> {
    const pages = this.#ports.pages.forCall?.() ?? this.#ports.pages;
    const checked = validateUpdateRequest(request);
    if (!checked.ok) return pages;
    const files = checked.value.actions.flatMap((action) =>
      action.action === "page" ? [action.file] : [],
    );
    await pages.prepare?.(files);
    return pages;
  }

  /**
   * The agent's `update`: validated with the contract, then applied to the ask in order, all or
   * none. It appends no event; the subscribers hear `document`, `state` and `closed` once it
   * applies.
   */
  update(request: unknown, pages: PageFiles): UpdateOutcome {
    const checked = validateUpdateRequest(request);
    if (!checked.ok) return { kind: "invalid", problems: checked.problems };
    const { askId, actions } = checked.value;
    const ask = this.#asks.get(askId);
    if (ask === undefined || ask.state === "discarded") return { kind: "discarded", askId };
    if (ask.state === "closed") return { kind: "closed", askId };
    const when = timeOf(this.#ports.clock.now());
    const { outcome, effects } = ask.update(
      actions,
      { pages, ...(this.#ports.links ? { links: this.#ports.links } : {}) },
      when,
    );
    if (effects?.document) this.#publish({ type: "document", askId });
    if (effects?.state) this.#publish({ type: "state", askId });
    if (effects?.closed) this.#publish({ type: "closed", askId, reason: "agent" });
    return outcome;
  }

  /** `board-host` accepted a board's socket for the ask. */
  connected(askId: string): void {
    this.#asks.get(askId)?.connected();
  }

  /**
   * The ask's live board closed: when no board is left on an open ask that has connected, the
   * grace timer starts, and when it ends with no board back, the ask is discarded with
   * `board-closed`.
   */
  disconnected(askId: string): void {
    const ask = this.#asks.get(askId);
    if (ask?.disconnected() !== true) return;
    ask.armGrace(
      this.#ports.clock.after(GRACE_PERIOD_MS, () => {
        if (this.#asks.get(askId)?.graceEnded() === true) this.#discard(askId, "board-closed");
      }),
    );
  }

  /**
   * The link of the ask the shell names by `key`, for its requests to read or open the file: none
   * for a number the agent replaced, one never given, or an ask this epoch does not hold.
   */
  link(askId: string, key: number): LinkLookup {
    return this.#asks.get(askId)?.linkNumbered(key) ?? { kind: "unknown" };
  }

  /** A question for `fetch`; an ask this epoch does not hold is discarded. */
  question(askId: string, questionId: string): QuestionValue {
    return this.#asks.get(askId)?.question(questionId) ?? { kind: "discarded", askId };
  }

  // Push delivery.

  /**
   * Binds a call to its agent record, once per call; undefined when it carries none. The binding
   * is remembered by the call's `tool_use_id`, so that its result carries only the notices of its
   * agent (`takeNotices`).
   */
  async bind(call: CallIdentity): Promise<Binding | undefined> {
    const binding = await this.#push.bind(call);
    this.#notices.bound(call.toolUseId, binding);
    return binding;
  }

  /** The ask's owner key and origin, or undefined for an unchecked ask. */
  ownerOf(askId: string): Binding | undefined {
    return this.#push.ownerOf(askId);
  }

  /**
   * Why a call bound to `caller` (absent when it carried no record) may not act on the ask, or
   * undefined when it may: the one owner check every tool that acts on an ask applies. An
   * unchecked ask takes any caller.
   */
  ownerRefusal(askId: string, caller?: Binding): OwnerRefusal | undefined {
    return this.#push.refusal(askId, caller);
  }

  /**
   * A launch link of the ask's board was presented again after it was used (Issue #14; threat model,
   * T-15): another program on this computer may have opened the board first. The ask's owner is
   * told in its next tool result, whichever tool it calls; another agent is not (AgentNotices).
   */
  launchReplayed(askId: string): void {
    if (!this.#asks.has(askId)) return;
    this.#notices.add(replayNotice(askId), this.ownerOf(askId)?.ownerKey);
  }

  /**
   * The notices not yet returned that the call with `toolUseId` may carry, oldest first; each is
   * returned once. A call with no `tool_use_id`, or bound to no record, carries only the notices
   * of asks with no owner, or whose owner has finished.
   */
  takeNotices(toolUseId?: string): readonly string[] {
    return this.#notices.take(toolUseId);
  }

  /**
   * The epoch's asks in the order they were created, discarded ones included, as the local API
   * reads them for the mod's poll, the pending-asks list and the terminal link.
   */
  overview(): readonly AskOverview[] {
    return [...this.#asks.values()].map((ask) => this.#push.overview(ask));
  }

  /** The mod's report of a push: raises `received`, and the board's receipt follows. */
  delivered(askId: string, cursor: string): DeliveredOutcome {
    return this.#push.delivered(askId, cursor);
  }

  /**
   * The stop guard's decision on the owner's stop, acted on before it returns: a block carries
   * what `fit` keeps of the events above `received`, and raises `received` to that alone; an allow
   * closes the owner's open asks (`agentFinished`) when the stop ends its work, and none when `end`
   * is `idle`, the end of a turn only.
   */
  stop(
    ownerKey: string,
    stopHookActive: boolean,
    fit?: StopFit,
    end: StopEnd = "finished",
  ): StopOutcome {
    const outcome = this.#push.stop(ownerKey, stopHookActive, fit);
    if (outcome.decision === "allow" && end === "finished") this.agentFinished(ownerKey);
    return outcome;
  }

  /**
   * The agent behind `ownerKey` is now known by `label`, display text such as "Teammate
   * researcher": each ask it owns, and each it creates later, shows that label, and the subscribers
   * hear an `origin` event for each ask whose origin changed.
   */
  relabel(ownerKey: string, label: string): void {
    for (const askId of this.#push.relabel(ownerKey, label))
      this.#publish({ type: "origin", askId });
  }

  /**
   * The subagent behind `ownerKey` finished: each open ask it owns gets its final `closed` event
   * and closes with reason `agent-finished`; the subscribers hear the event, then the close, which
   * wakes the ask's waiters.
   */
  agentFinished(ownerKey: string): void {
    this.#notices.finished(ownerKey);
    for (const askId of this.#push.asksOf(ownerKey)) {
      const event = this.#asks.get(askId)?.finish();
      if (event === undefined) continue;
      this.#appended(askId, [event]);
      this.#publish({ type: "closed", askId, reason: "agent-finished" });
    }
  }

  /** Who asked and for whom: the owner's origin, the agent's name and the expected answerer. */
  whoAsked(askId: string): WhoAsked | undefined {
    return this.#push.whoAsked(askId);
  }

  /** The ask's agent status, or undefined for an ask this epoch does not hold. */
  agentStatus(askId: string): AgentStatus | undefined {
    return this.#statuses.statusOf(askId);
  }

  /**
   * `mcp-tools`' report that a waiting `collect` on the ask started, and whether its owner is the
   * main conversation, whose wait counts only until the background threshold; the returned
   * function ends it.
   */
  waitStarted(askId: string, mainConversation: boolean): () => void {
    return this.#statuses.waitStarted(askId, mainConversation);
  }

  /** The mod's report, through `board-host`, that the owner's turn started or completed. */
  turnReported(ownerKey: string, running: boolean): void {
    this.#statuses.turnReported(ownerKey, running);
  }

  /** `board-host`'s report of an ask's board working signal, false when it closes. */
  setWorking(askId: string, working: boolean): void {
    this.#push.setWorking(askId, working);
  }

  /**
   * The Claude Code version: from `mcp-tools` when the client information names `claude-code`,
   * from `board-host` when the mod reports it; the first wins over the second.
   */
  setClientVersion(source: ClientVersionSource, version: string): void {
    this.#push.setClientVersion(source, version);
  }

  // Configuration.

  /**
   * The settings in effect: both configuration files are read on the first call and kept for the
   * session, so a change applies from the next session.
   */
  settings(): Promise<SettingsInEffect> {
    return this.#configuration.inEffect();
  }

  /**
   * The asking rule in effect, for the local API's `/v1/rule`, read without waiting: the session
   * process reads the settings before the local API starts; before that, `none`, which only lets
   * AskUserQuestion through.
   */
  askingRule(): AskingRule {
    return this.#configuration.settled?.values.askingRule ?? "none";
  }

  /**
   * The Snapshot folder in effect, relative to the project root, read without waiting: the default
   * until the settings are read, and when the file's value leaves the project.
   */
  snapshotFolder(): string {
    return this.#configuration.settled?.values.snapshotFolder ?? SNAPSHOT_FOLDER;
  }

  // Snapshots.

  /**
   * Takes a Snapshot of an open or closed ask on the agent's request: a discarded ask, or one this
   * epoch does not hold, is `discarded`, and nothing reaches the writer. The request passes the
   * owner check `fetch` applies, with the call's binding. The data is gathered in one synchronous
   * step, so nothing appended after it is in it, then handed to the writer. It appends no event,
   * publishes nothing and moves no `received`.
   */
  snapshot(askId: string, caller?: Binding): Promise<SnapshotOutcome> {
    const ask = this.#asks.get(askId);
    const view = ask?.view;
    if (ask === undefined || view === undefined || view.state === "discarded") {
      return Promise.resolve({ outcome: "discarded" });
    }
    const why = this.ownerRefusal(askId, caller);
    if (why !== undefined) return Promise.resolve({ outcome: "refused", why });
    const asked = this.whoAsked(askId);
    const data = gatherSnapshot({
      epoch: this.epoch,
      ask: view,
      thread: ask.thread,
      log: ask.entriesAfter(0).map((entry) => entry.event),
      takenAt: timeOf(this.#ports.clock.now()),
      ...(asked === undefined ? {} : { asked }),
    });
    return saveSnapshot(this.#ports.snapshots?.writer, data, this.ownerOf(askId) === undefined);
  }

  // An identical request under an open ask's ID returns its board and opens nothing; any other
  // request under the ID of an ask of this epoch is refused, and so is the identical one from a
  // call that is not its owner's: from another agent, whose ID is in use by this ask, or from a
  // call with no record, which may be retried.
  #resend(ask: Ask, request: string, caller: Binding | undefined): AskOutcome {
    if (ask.state === "discarded" || ask.request !== request)
      return { kind: "in-use", askId: ask.askId };
    const refusal = this.#push.refusal(ask.askId, caller);
    if (refusal !== undefined) return { kind: refusal, askId: ask.askId };
    return { kind: "resent", ask: ask.summary };
  }

  async #create(
    input: AskInput,
    request: string,
    caller: Binding | undefined,
  ): Promise<AskOutcome> {
    const { askId } = input;
    const showing = await this.#ports.showing.check();
    if (!showing.showable) {
      return { kind: "unavailable", askId, reason: showing.reason, detail: showing.detail };
    }
    const unsupported = this.#push.versionRefusal(askId);
    if (unsupported !== undefined) return unsupported;
    const who = await this.#who(input);
    const forUser = await this.#forUser(input);
    // The call's own files: its reads share one wait for a page written a moment ago, made here,
    // before the body is built, so that nothing of the ask is half made while it lasts.
    const pages = this.#ports.pages.forCall?.() ?? this.#ports.pages;
    await pages.prepare?.((input.pages ?? []).map(({ file }) => file));
    const body = this.#bodyOf(input, pages);
    if (!("questions" in body)) return body;
    const link = await this.#ports.address.link(askId);
    if (this.#ending) return { kind: "ending" };
    const ask = new Ask({
      epoch: this.epoch,
      askId,
      request,
      startedAt: timeOf(this.#ports.clock.now()),
      title: input.title ?? askId,
      agentName: input.agentName ?? "Agent",
      body,
      link,
      who,
    });
    this.#asks.set(askId, ask);
    this.#configuration.ensureFolders();
    this.#push.created(ask, input, caller, forUser);
    this.#statuses.created(askId, this.#push.ownerOf(askId)?.ownerKey);
    return { kind: "created", ask: ask.summary };
  }

  // The body of a new ask, its page files read now; an unreadable file refuses the ask.
  #bodyOf(
    input: AskInput,
    pages: PageFiles,
  ): Body | { readonly kind: "invalid"; readonly problems: readonly RequestProblem[] } {
    const body: Body = {
      links: [],
      linkCount: 0,
      questions: [],
      pages: [],
      wordings: new Map(),
      revisions: new Map(),
      deleted: new Set(),
      drafts: new Map(),
      draftCount: 0,
      thread: [],
      activity: "",
    };
    const problems = this.#linkProblems(input);
    body.links = [...mintLinks(body, input.links)];
    body.questions = input.questions.map((question) => newQuestion(body, question));
    (input.pages ?? []).forEach(({ file, questions }, index) => {
      const read = pages.read(file);
      if (read.ok) {
        body.pages.push(newPage(body, file, questions, read.bytes));
        return;
      }
      const field = `pages[${index}].file`;
      const expected = "a readable page file under the pages folder";
      problems.push({
        path: `/pages/${index}/file`,
        field,
        expected,
        message: `${field}: ${pageReadDetail(file, read)}`,
      });
    });
    return problems.length === 0 ? body : { kind: "invalid", problems };
  }

  // The files the ask's links name, looked at now: the ask's own and each question's. A refusal
  // names the link and says the same whatever stands in the way.
  #linkProblems(input: AskInput): RequestProblem[] {
    const problems: RequestProblem[] = [];
    const expected = "a file of the project that is there, a regular file with one name";
    const look = (links: AskInput["links"], at: string, questionId?: string) => {
      const refused = firstFileProblem(this.#ports.links, links);
      if (refused === undefined) return;
      const where = questionId === undefined ? "" : `question "${questionId}", `;
      problems.push({
        path: `${at}/links/${refused.index}/file`,
        ...(questionId === undefined ? {} : { questionId }),
        field: refused.field,
        expected,
        message: `${where}${refused.field}: ${refused.detail}`,
      });
    };
    look(input.links, "");
    input.questions.forEach((question, index) => {
      look(question.links, `/questions/${index}`, question.id);
      // The question's one set of links: what its text cites with what it declares (page contract, 3.1).
      const derived = deriveLinks(question.plain, question.links);
      const detail = derived.ok
        ? firstCitedProblem(this.#ports.links, derived, question.links)
        : derived.detail;
      if (detail === undefined) return;
      problems.push({
        path: `/questions/${index}/plain`,
        questionId: question.id,
        field: "plain",
        expected:
          "Markdown text whose links each name a web address or a file of the project that is there, ten links a question at most",
        message: `question "${question.id}", ${detail}`,
      });
    });
    return problems;
  }

  // Appends the ask's final `discarded` event and tells the subscribers; false when it was closed
  // or discarded already.
  #discard(askId: string, reason: DiscardReason): boolean {
    const event = this.#asks.get(askId)?.discard(reason);
    if (event === undefined) return false;
    this.#appended(askId, [event]);
    this.#publish({ type: "discarded", askId, reason });
    return true;
  }

  #appended(askId: string, events: readonly OutputEvent[]): void {
    if (events.length > 0) this.#publish({ type: "appended", askId, events });
  }

  // Every listener hears the event; one that throws is reported and does not stop the others.
  #publish(event: CoreEvent): void {
    for (const listener of this.#listeners) {
      try {
        listener(event);
      } catch (error) {
        this.#ports.report(error);
      }
    }
  }

  // The ask's expected user, else the git user name, else the login name. A lookup that fails is
  // reported and counts as no name.
  async #who(input: AskInput): Promise<string> {
    const { identity, report } = this.#ports;
    const lookup = async (name: () => Promise<string | undefined>) => {
      try {
        return nameOf(await name());
      } catch (error) {
        report(error);
        return undefined;
      }
    };
    return (
      nameOf(input.expectedUser) ??
      (await lookup(() => identity.gitUserName())) ??
      (await lookup(() => identity.loginName())) ??
      UNKNOWN_USER
    );
  }

  // The expected answerer the context header shows: only with the header's ports, and asking the
  // machine only when the ask names an expected user. A git user name that cannot be read is
  // reported and counts as none.
  async #forUser(input: AskInput): Promise<string | undefined> {
    const { header, identity, report } = this.#ports;
    if (header === undefined || nameOf(input.expectedUser) === undefined) return undefined;
    let gitUser: string | undefined;
    try {
      gitUser = nameOf(await identity.gitUserName());
    } catch (error) {
      report(error);
    }
    return expectedAnswerer(input.expectedUser, gitUser);
  }
}
