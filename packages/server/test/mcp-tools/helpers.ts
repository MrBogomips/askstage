// Test helpers for mcp-tools: a fake core that records its calls, a manual clock, an in-memory page
// folder, a real ask-core whose ports open nothing, and an MCP client linked to the tool server
// over an in-memory transport.

import { DEFAULT_PREFERENCES, type Json, type QuestionState } from "@askstage/contract";
import { Client } from "@modelcontextprotocol/client";
import { InMemoryTransport } from "@modelcontextprotocol/server";
import { serveStdio } from "@modelcontextprotocol/server/stdio";
import {
  AskCore,
  type AskOutcome,
  type Binding,
  type BoardView,
  type CallIdentity,
  type Clock,
  type CoreEvent,
  type CorePorts,
  type OwnerRefusal,
  type PageFileRefusal,
  type PageFiles,
  type QuestionValue,
  type ReadOutcome,
  type SnapshotOutcome,
  type UpdateOutcome,
} from "../../src/core/index.ts";
import {
  createToolServer,
  type Timers,
  type ToolCore,
  type ToolDeps,
} from "../../src/mcp-tools/index.ts";

/** ask-core's Clock port over the runtime's timers, as the session entry point gives it. */
export const runtimeClock: Clock = {
  now: () => Date.now(),
  after: (ms, run) => {
    const timer = setTimeout(run, ms);
    return () => clearTimeout(timer);
  },
};

export const EPOCH = "k3x9w2q7";
export const ASK_ID = "order-db-choice-x7k2";
export const LINK = `http://127.0.0.1:47213/b/${ASK_ID}?t=pV3xK9qLmT2wR7nB4cYh8A`;

/** A plain form of one choice between two declared options. */
export const choicePlain = (text: string = "Which database?") => ({
  text,
  options: [
    { id: "postgresql", label: "PostgreSQL" },
    { id: "sqlite", label: "SQLite" },
  ],
});

/** A plain question by ID, with the two-option choice of `choicePlain`. */
export const plainQuestion = (id: string, title: string = "Which database?") => ({
  id,
  title,
  plain: choicePlain(title),
});

/** The ask the tool tests send: one plain question. */
export const plainAsk = (askId: string = ASK_ID) => ({
  askId,
  questions: [plainQuestion("database")],
});

/** A plain answer's value: the declared options chosen and the free text. */
export const plainValue = (options: readonly string[] = ["postgresql"], text = ""): Json => ({
  options: [...options],
  text,
});

/**
 * An in-memory pages folder: each file's text, bytes or the refusal its read gives; any other file
 * is `not-found`. `files` may be changed by the test after the core is built.
 */
export const memoryPages = (
  initial: Readonly<Record<string, string | Uint8Array | PageFileRefusal>> = {},
): PageFiles & {
  readonly files: Map<string, string | Uint8Array | PageFileRefusal>;
  readonly reads: string[];
} => {
  const files = new Map(Object.entries(initial));
  const reads: string[] = [];
  const REFUSALS = new Set(["invalid-path", "not-found", "not-a-file", "too-large", "not-text"]);
  return {
    files,
    reads,
    read: (file) => {
      reads.push(file);
      const held = files.get(file);
      if (held === undefined) return { ok: false, reason: "not-found" };
      if (typeof held === "string" && REFUSALS.has(held)) {
        return { ok: false, reason: held as PageFileRefusal };
      }
      const bytes = typeof held === "string" ? new TextEncoder().encode(held) : held;
      return { ok: true, bytes };
    },
  };
};

/** A page file's text as the tests write it. */
export const pageText = (title: string) => `<!doctype html><title>${title}</title><p>${title}</p>`;

type Shell = Pick<AskCore, "board" | "shellCommand">;

/** The question's wording and its page, as the ask shows it now. */
const shownAt = (core: Shell, askId: string, questionId: string) => {
  const view = core.board(askId);
  if (view === undefined || view.state === "discarded") throw new Error(`no board for ${askId}`);
  const question = view.document.questions.find((each) => each.id === questionId);
  if (question === undefined) throw new Error(`no question ${questionId} in ${askId}`);
  const page = view.document.pages.find((each) => each.questions.includes(questionId));
  return { wording: question.wording, page };
};

/** The user drafts an answer to the question as the ask shows it now; returns the outcome. */
export const draftAnswer = (
  core: Shell,
  askId: string,
  questionId: string,
  value: Json = plainValue(),
  summary = "PostgreSQL",
) => {
  const { wording, page } = shownAt(core, askId, questionId);
  return core.shellCommand(askId, {
    kind: "draft",
    questionId,
    wording,
    ...(page === undefined ? {} : { page: { file: page.file, rev: page.rev } }),
    value,
    summary,
  });
};

/** The user drafts and sends an answer to the question; throws when either is refused. */
export const answerOnBoard = (
  core: Shell,
  askId: string,
  questionId: string,
  value: Json = plainValue(),
  summary = "PostgreSQL",
) => {
  const drafted = draftAnswer(core, askId, questionId, value, summary);
  if (!drafted.ok) throw new Error(`draft refused: ${drafted.detail}`);
  const view = core.board(askId);
  const draft =
    view?.state === "discarded"
      ? undefined
      : view?.status.questions.find((each) => each.id === questionId)?.draft;
  if (draft === undefined) throw new Error(`no draft for ${questionId}`);
  const sent = core.shellCommand(askId, {
    kind: "send",
    answers: [{ questionId, draft: draft.number }],
  });
  if (!sent.ok) throw new Error(`send refused: ${sent.detail}`);
  return sent;
};

export type FakeCore = ToolCore & {
  readonly calls: string[];
  /** Each call identity `ask` and `bind` received, and each binding `read` received. */
  readonly identities: (CallIdentity | undefined)[];
  readonly bindings: (Binding | undefined)[];
  /** Each client version set, as "<source> <version>". */
  readonly versions: string[];
  readonly listeners: Set<(event: CoreEvent) => void>;
  emit(event: CoreEvent): void;
  /** The binding each `snapshot` received. */
  readonly snapshots: (Binding | undefined)[];
};

type FakeState = "waiting" | "partly-answered" | "answered" | "closed" | "discarded";

type FakeCoreOptions = {
  readonly ask?: (request: unknown) => Promise<AskOutcome>;
  readonly read?: (askId: string, after: string, caller?: Binding) => ReadOutcome;
  /** The binding of every call; none by default, as without hooks. */
  readonly binding?: Binding;
  /** The owners of asks; every ask is unchecked by default, as without hooks. */
  readonly owners?: Readonly<Record<string, Binding>>;
  /** Each ask's owner refusal of every call; none by default. */
  readonly refusals?: Readonly<Record<string, OwnerRefusal>>;
  readonly questions?: Readonly<Record<string, readonly string[]>>;
  readonly states?: Record<string, FakeState>;
  /** Each question's state by ask, then by question ID; `open` unless given. */
  readonly questionStates?: Record<string, Record<string, QuestionState>>;
  readonly update?: (request: unknown) => UpdateOutcome;
  /** What `question` gives; the questions of `questions` at wording 1 unless given, any other missing. */
  readonly question?: (askId: string, questionId: string) => QuestionValue;
  /** What `board` shows; built from `questions`, `states` and `questionStates` unless given. */
  readonly board?: (askId: string) => BoardView | undefined;
  /** What `snapshot` gives; `discarded` unless given. */
  readonly snapshot?: (askId: string, caller?: Binding) => Promise<SnapshotOutcome>;
};

// A board of plain questions at wording 1, by the fake's question IDs.
const fakeView = (options: FakeCoreOptions, askId: string): BoardView => {
  const state = options.states?.[askId] ?? "waiting";
  if (state === "discarded") return { askId, state };
  const ids = options.questions?.[askId] ?? ["database"];
  return {
    askId,
    state,
    document: {
      askId,
      title: askId,
      agentName: "Agent",
      questions: ids.map((id) => ({ id, wording: 1, title: "Which?", plain: { text: "Which?" } })),
      pages: [],
    },
    status: {
      state,
      questions: ids.map((id) => ({
        id,
        status: options.questionStates?.[askId]?.[id] ?? "open",
      })),
      thread: [],
      activity: "",
      preferences: DEFAULT_PREFERENCES,
      agent: "working",
      startedAt: "2026-10-31T14:00:00Z",
    },
  };
};

export const fakeCore = (options: FakeCoreOptions = {}): FakeCore => {
  const calls: string[] = [];
  const identities: (CallIdentity | undefined)[] = [];
  const bindings: (Binding | undefined)[] = [];
  const versions: string[] = [];
  const listeners = new Set<(event: CoreEvent) => void>();
  const snapshots: (Binding | undefined)[] = [];
  return {
    epoch: EPOCH,
    calls,
    identities,
    bindings,
    versions,
    listeners,
    emit: (event) => {
      for (const listener of listeners) listener(event);
    },
    ask: async (request, call) => {
      calls.push("ask");
      identities.push(call);
      return (
        options.ask?.(request) ?? {
          kind: "created",
          ask: { askId: ASK_ID, state: "waiting", cursor: `${EPOCH}.0`, board: LINK },
        }
      );
    },
    read: (askId, after, caller) => {
      calls.push(`read ${askId} ${after}`);
      bindings.push(caller);
      return (
        options.read?.(askId, after, caller) ?? {
          kind: "events",
          askId,
          state: options.states?.[askId] ?? "waiting",
          cursor: after,
          events: [],
          groups: [],
        }
      );
    },
    markRead: (askId, cursor) => {
      calls.push(`markRead ${askId} ${cursor}`);
      return true;
    },
    board: (askId) => (options.board ? options.board(askId) : fakeView(options, askId)),
    subscribe: (listener) => {
      calls.push("subscribe");
      listeners.add(listener);
      return () => {
        calls.push("unsubscribe");
        listeners.delete(listener);
      };
    },
    discardAll: () => {
      calls.push("discardAll");
      return 0;
    },
    readyPages: async () => ({ read: () => ({ ok: false, reason: "not-found" }) }),
    update: (request) => {
      calls.push("update");
      return options.update?.(request) ?? { kind: "invalid", problems: [] };
    },
    question: (askId, questionId) => {
      calls.push(`question ${askId} ${questionId}`);
      if (options.question) return options.question(askId, questionId);
      const view = fakeView(options, askId);
      if (view.state === "discarded") return { kind: "discarded", askId };
      const held = view.status.questions.find((each) => each.id === questionId);
      if (held === undefined) return { kind: "missing", askId, questionId };
      const question = {
        id: questionId,
        wording: 1,
        title: "Which?",
        plain: { text: "Which?" },
        status: held.status,
      };
      return { kind: "question", askId, state: view.state, question };
    },
    bind: async (call) => {
      calls.push("bind");
      identities.push(call);
      return options.binding;
    },
    ownerOf: (askId) => options.owners?.[askId],
    ownerRefusal: (askId, caller) => {
      calls.push(`ownerRefusal ${askId}`);
      bindings.push(caller);
      return options.refusals?.[askId];
    },
    setClientVersion: (source, version) => {
      versions.push(`${source} ${version}`);
    },
    snapshots,
    snapshot: async (askId, caller) => {
      calls.push(`snapshot ${askId}`);
      snapshots.push(caller);
      return (await options.snapshot?.(askId, caller)) ?? { outcome: "discarded" };
    },
  };
};

/**
 * The ports of a real ask-core that open nothing: a board is always showable, at `LINK`, and the
 * pages folder is empty.
 */
export const quietPorts = (overrides: Partial<CorePorts> = {}): CorePorts => ({
  pages: memoryPages(),
  randomness: { bytes: (count) => crypto.getRandomValues(new Uint8Array(count)) },
  showing: { check: async () => ({ showable: true }), open: () => undefined },
  address: { link: async () => LINK },
  identity: { gitUserName: async () => "Paola Greco", loginName: async () => "paola" },
  report: () => undefined,
  clock: runtimeClock,
  ...overrides,
});

/** A real ask-core over ports that open nothing. */
export const realCore = (overrides: Partial<CorePorts> = {}): AskCore =>
  new AskCore(quietPorts(overrides));

/** A clock the test moves by hand. */
export const manualTimers = () => {
  let now = 0;
  const pending = new Map<number, { at: number; run: () => void }>();
  let next = 0;
  const timers: Timers = {
    after: (ms, run) => {
      const id = next++;
      pending.set(id, { at: now + ms, run });
      return () => pending.delete(id);
    },
  };
  const advance = async (ms: number) => {
    const target = now + ms;
    for (;;) {
      const due = [...pending.entries()]
        .filter(([, timer]) => timer.at <= target)
        .sort(([, a], [, b]) => a.at - b.at)[0];
      if (due === undefined) break;
      const [id, timer] = due;
      now = timer.at;
      pending.delete(id);
      timer.run();
      await Bun.sleep(0);
    }
    now = target;
    await Bun.sleep(0);
  };
  return { timers, advance, pending: () => pending.size };
};

export type Written = string[];

export const depsWith = (core: ToolCore, timers: Timers = manualTimers().timers) => {
  const written: Written = [];
  const deps: ToolDeps = { core, timers, diagnostics: { write: (line) => written.push(line) } };
  return { deps, written };
};

export type ClientOptions = {
  readonly name?: string;
  readonly version?: string;
  readonly negotiation?: "auto" | "legacy";
};

/** An MCP client linked to the tool server, served as the session process serves it. */
export const connect = async (deps: ToolDeps, options: ClientOptions = {}) => {
  const [clientEnd, serverEnd] = InMemoryTransport.createLinkedPair();
  const handle = serveStdio(() => createToolServer(deps), { transport: serverEnd });
  const client = new Client(
    { name: options.name ?? "test", version: options.version ?? "0.0.0" },
    options.negotiation === undefined ? {} : { versionNegotiation: { mode: options.negotiation } },
  );
  await client.connect(clientEnd);
  return {
    client,
    close: async () => {
      await client.close();
      await handle.close();
    },
  };
};

/**
 * A real ask-core served to an MCP client: `call` returns each tool result's JSON, `callRaw` the
 * result itself.
 */
export const realSession = async (core: AskCore = realCore(), timers?: Timers) => {
  const { deps, written } = depsWith(core, timers);
  const { client, close } = await connect(deps);
  const callRaw = (name: string, args: unknown) =>
    client.callTool({ name, arguments: args as never });
  const call = async (name: string, args: unknown) =>
    jsonOf(await callRaw(name, args)) as Record<string, unknown>;
  return { core, client, call, callRaw, close, written };
};

/** The JSON a successful tool result carries. */
export const jsonOf = (result: { content?: unknown; isError?: boolean }): unknown => {
  const [block] = result.content as { type: string; text: string }[];
  return JSON.parse(block?.text ?? "null");
};

export const textOf = (result: { content?: unknown }): string =>
  ((result.content as { text: string }[])[0]?.text ?? "") as string;
