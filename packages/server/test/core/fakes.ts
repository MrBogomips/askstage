// Fake ports for ask-core's tests, each recording how it was called, and the shell's commands as
// the shell sends them: a draft at the wording and page the board shows, then a send naming the
// draft number the board shows.

import type {
  AnswerEvent,
  AskInput,
  CloseAction,
  Json,
  PageInput,
  QuestionInput,
  UserEvent,
} from "@askstage/contract";
import {
  AskCore,
  type AskView,
  type BoardView,
  type Clock,
  type CoreEvent,
  type CorePorts,
  type LinkChecks,
  type LinkFileCheck,
  type PageFileRead,
  type PageFileRefusal,
  type PageFiles,
  type ShellCommand,
  type ShellCommandOutcome,
  type Showing,
  type UpdateOutcome,
} from "../../src/core/index.ts";

export type Calls = string[];

export type FakeOptions = {
  readonly bytes?: readonly number[];
  readonly showing?: Showing;
  readonly git?: string;
  readonly login?: string;
  readonly linkFails?: boolean;
  readonly clock?: FakeClock;
  /** The page files the pages port holds at the start, by file, as text. */
  readonly pages?: Readonly<Record<string, string>>;
  /** The project files a link may name; `LINKED_FILES` by default. */
  readonly linkFiles?: readonly string[];
};

let seed = 0;

/** A clock the test moves by hand: `advance` runs the timers that fall due, in time order. */
export type FakeClock = Clock & {
  advance(ms: number): void;
  /** The timers not yet run or cancelled. */
  readonly pending: number;
};

/** The core's time in the tests: 2026-10-31T14:20:03Z. */
export const CLOCK_START = Date.parse("2026-10-31T14:20:03Z");
export const WHEN = "2026-10-31T14:20:03Z";

export const fakeClock = (start = CLOCK_START): FakeClock => {
  let now = start;
  let next = 0;
  const timers = new Map<number, { readonly at: number; readonly run: () => void }>();
  const due = (until: number) =>
    [...timers]
      .filter(([, timer]) => timer.at <= until)
      .sort(([a, x], [b, y]) => x.at - y.at || a - b)[0];
  return {
    now: () => now,
    after: (ms, run) => {
      next += 1;
      const id = next;
      timers.set(id, { at: now + ms, run });
      return () => timers.delete(id);
    },
    advance: (ms) => {
      const until = now + ms;
      for (let timer = due(until); timer !== undefined; timer = due(until)) {
        const [id, { at, run }] = timer;
        timers.delete(id);
        now = at;
        run();
      }
      now = until;
    },
    get pending() {
      return timers.size;
    },
  };
};

/**
 * The pages port over an in-memory folder: file → bytes, or the reason a read is refused. A file it
 * does not hold is `not-found`. Every read is logged, so a test can see when a file was read.
 */
export const fakePages = (initial: Readonly<Record<string, string>> = {}) => {
  const files = new Map<string, Uint8Array | PageFileRefusal | PageFileRefused>();
  const reads: string[] = [];
  const write = (file: string, text: string) => {
    files.set(file, new TextEncoder().encode(text));
  };
  for (const [file, text] of Object.entries(initial)) write(file, text);
  // The call that made each read: 0 for a read made outside a call, 1, 2, … for the calls the
  // port was asked for with `forCall`, one for each `ask` and each `update`.
  const readCalls: number[] = [];
  let calls = 0;
  const readerOf =
    (call: number) =>
    (file: string): PageFileRead => {
      reads.push(file);
      readCalls.push(call);
      const held = files.get(file);
      if (held === undefined) return { ok: false, reason: "not-found" };
      if (typeof held === "string") return { ok: false, reason: held };
      if (!(held instanceof Uint8Array)) return { ok: false, reason: held.reason, changing: true };
      return { ok: true, bytes: held };
    };
  // What each call asked to have ready before its reads: the call's number and the files.
  const prepared: { call: number; files: string[] }[] = [];
  const port: PageFiles = {
    read: readerOf(0),
    forCall: () => {
      calls++;
      const call = calls;
      return {
        read: readerOf(call),
        prepare: async (files) => {
          prepared.push({ call, files: [...files] });
        },
      };
    },
  };
  return {
    port,
    prepared,
    reads,
    readCalls,
    calls: () => calls,
    write,
    /** From now on a read of `file` is refused with `reason`. */
    refuse: (file: string, reason: PageFileRefusal, changing = false) => {
      files.set(file, changing ? { reason } : reason);
    },
  };
};

type PageFileRefused = { readonly reason: PageFileRefusal };

export type FakePages = ReturnType<typeof fakePages>;

/** The project files a link may name in the tests, which the link files' port holds by default. */
export const LINKED_FILES = [
  "docs/requirements.md",
  "docs/delivery figures.xlsx",
  "docs/spec.pdf",
  "docs/notes.md",
] as const;

/**
 * The link files' check over an in-memory project: a file it does not hold is `not-found`, and one
 * made to fail is refused with its reason. Every check is logged.
 */
export const fakeLinkChecks = (initial: readonly string[] = LINKED_FILES) => {
  const files = new Map<string, Exclude<LinkFileCheck, { ok: true }>["reason"] | undefined>(
    initial.map((file) => [file, undefined]),
  );
  const checked: string[] = [];
  const port: LinkChecks = {
    check: (file): LinkFileCheck => {
      checked.push(file);
      if (!files.has(file)) return { ok: false, reason: "not-found" };
      const reason = files.get(file);
      return reason === undefined ? { ok: true } : { ok: false, reason };
    },
  };
  return {
    port,
    checked,
    add: (file: string) => files.set(file, undefined),
    refuse: (file: string, reason: "not-found" | "not-a-file" | "invalid-path") =>
      files.set(file, reason),
  };
};

export const LINK = (askId: string) => `http://127.0.0.1:47313/b/${askId}?t=pV3xK9qLmT2wR7nB4cYh8A`;

export const fakePorts = (options: FakeOptions = {}) => {
  const calls: Calls = [];
  const opened: string[] = [];
  const reported: unknown[] = [];
  seed += 1;
  const source = options.bytes ?? Array.from({ length: 8 }, (_, i) => (seed * 8 + i) % 252);
  let position = 0;
  const clock = options.clock ?? fakeClock();
  const pageFiles = fakePages({ ...PAGE_FILES, ...options.pages });
  const linkChecks = fakeLinkChecks(options.linkFiles);
  const ports: CorePorts = {
    randomness: {
      bytes: (count) => {
        calls.push(`bytes ${count}`);
        return Uint8Array.from({ length: count }, () => source[position++ % source.length] ?? 0);
      },
    },
    showing: {
      check: async () => {
        calls.push("check");
        return options.showing ?? { showable: true };
      },
      open: (link) => {
        calls.push("open");
        opened.push(link);
      },
    },
    address: {
      link: async (askId) => {
        calls.push(`link ${askId}`);
        if (options.linkFails) throw new Error("no free port in 47300-47399");
        return LINK(askId);
      },
    },
    identity: {
      gitUserName: async () => {
        calls.push("git");
        return options.git;
      },
      loginName: async () => {
        calls.push("login");
        return options.login;
      },
    },
    pages: pageFiles.port,
    links: linkChecks.port,
    report: (error) => reported.push(error),
    clock,
  };
  return { ports, calls, opened, reported, clock, pageFiles, linkChecks };
};

/**
 * ask-core for the tests that call `update` directly: with no page files given, the update reads
 * through the pages port as a call with nothing prepared. The tool never does this: `update`
 * takes its pages from `readyPages` (Issue #127).
 */
export class TestCore extends AskCore {
  readonly #pages: PageFiles;

  constructor(ports: CorePorts) {
    super(ports);
    this.#pages = ports.pages;
  }

  override update(request: unknown, pages: PageFiles = this.#pages): UpdateOutcome {
    return super.update(request, pages);
  }
}

export const coreWith = (options: FakeOptions = {}) => {
  const fakes = fakePorts(options);
  const core = new TestCore(fakes.ports);
  const heard: CoreEvent[] = [];
  core.subscribe((event) => heard.push(event));
  return { core, heard, ...fakes };
};

export const ASK_ID = "pick-db-x7k2";

/** Two plain questions: a single choice with no free answer, and a free answer. */
export const QUESTIONS: readonly [QuestionInput, ...QuestionInput[]] = [
  {
    id: "database",
    title: "Which database?",
    topic: "Storage",
    plain: {
      text: "Which database should the service use?",
      options: [
        { id: "postgres", label: "PostgreSQL", recommended: true },
        { id: "sqlite", label: "SQLite" },
      ],
      free: false,
    },
  },
  { id: "region", title: "Which region?", plain: { text: "Which region should it run in?" } },
];

export const askOf = (fields: Partial<AskInput> = {}): AskInput =>
  JSON.parse(JSON.stringify({ askId: ASK_ID, questions: QUESTIONS, ...fields }));

/** The page files of the paged fixture, under the pages folder. */
export const DELIVERY = ".askstage/pages/delivery.html";
export const PROBE = ".askstage/pages/probe.html";
export const OTHER = ".askstage/pages/other.html";
export const PAGE_FILES: Readonly<Record<string, string>> = {
  [DELIVERY]: "<p>Delivery, revision A</p>",
  [PROBE]: "<p>Probe page</p>",
  [OTHER]: "<p>Another page</p>",
};

/**
 * An ask with pages, as the page contract's example: `guarantee` and `retries` on the delivery
 * page, `rollout` on the probe page, `retention` a plain question.
 */
export const pagedAskOf = (fields: Partial<AskInput> = {}): AskInput => {
  const questions: QuestionInput[] = [
    { id: "guarantee", title: "Delivery guarantee", topic: "Delivery" },
    { id: "retries", title: "Retry policy", topic: "Delivery" },
    { id: "rollout", title: "Rollout order" },
    {
      id: "retention",
      title: "Retention of payloads",
      topic: "Data",
      plain: {
        text: "How long are payloads kept?",
        options: [
          { id: "d7", label: "7 days" },
          { id: "d30", label: "30 days", recommended: true },
        ],
      },
    },
  ];
  const pages: PageInput[] = [
    { file: DELIVERY, questions: ["guarantee", "retries"] },
    { file: PROBE, questions: ["rollout"] },
  ];
  return JSON.parse(JSON.stringify({ askId: ASK_ID, questions, pages, ...fields }));
};

/** A core holding one created ask, its subscription's events cleared. */
export const created = async (fields: Partial<AskInput> = {}, options: FakeOptions = {}) => {
  const fixture = coreWith({ git: "Ada Lovelace", ...options });
  const outcome = await fixture.core.ask(askOf(fields));
  if (outcome.kind !== "created") throw new Error(`not created: ${JSON.stringify(outcome)}`);
  fixture.heard.length = 0;
  return { ...fixture, askId: outcome.ask.askId, summary: outcome.ask };
};

/** A core holding the paged ask, its subscription's events cleared. */
export const createdPaged = async (fields: Partial<AskInput> = {}, options: FakeOptions = {}) => {
  const fixture = coreWith({ git: "Ada Lovelace", ...options });
  const outcome = await fixture.core.ask(pagedAskOf(fields));
  if (outcome.kind !== "created") throw new Error(`not created: ${JSON.stringify(outcome)}`);
  fixture.heard.length = 0;
  return { ...fixture, askId: outcome.ask.askId, summary: outcome.ask };
};

/** The board view of an ask that is not discarded. */
export const openView = (view: AskView | undefined) => {
  if (view === undefined || view.state === "discarded") {
    throw new Error(`no open view: ${JSON.stringify(view)}`);
  }
  return view;
};

/**
 * What a Snapshot's ask holds of the board's view: the ask's own, without what the state adds from
 * board protocol 1.2 (the user's preferences, the agent's status and the start), none of which a
 * Snapshot holds.
 */
export const asTheAskShows = (view: AskView | BoardView | undefined) => {
  const open = openView(view as AskView | undefined);
  const {
    preferences: _p,
    agent: _a,
    startedAt: _s,
    ...status
  } = open.status as typeof open.status &
    Partial<Record<"preferences" | "agent" | "startedAt", unknown>>;
  return { ...open, status } as typeof open;
};

/** What an answer of the fixtures holds unless a test gives its own value. */
const DEFAULT_VALUES: Readonly<Record<string, Json>> = {
  database: { options: ["postgres"], text: "" },
  region: { options: [], text: "eu-west" },
  retention: { options: ["d30"], text: "" },
};

/** The value of a plain answer: options chosen and free text. */
export const plainOf = (options: readonly string[], text = ""): Json => ({ options, text });

export const valueFor = (questionId: string): Json => DEFAULT_VALUES[questionId] ?? "yes";

type DraftExtra = {
  readonly summary?: string;
  readonly wording?: number;
  /** The page named, as a frame that shows it would; `null` names none. */
  readonly page?: { readonly file: string; readonly rev: number } | null;
};

// What the board shows of a question now, as the shell would draft it: its wording and its page.
const shownOf = (core: AskCore, askId: string, questionId: string) => {
  const view = core.board(askId);
  if (view === undefined || view.state === "discarded") return { wording: 1 };
  const wording = view.document.questions.find(({ id }) => id === questionId)?.wording ?? 1;
  const page = view.document.pages.find(({ questions }) => questions.includes(questionId));
  return page === undefined ? { wording } : { wording, page: { file: page.file, rev: page.rev } };
};

/** The draft command the shell sends for what the board shows of the question now. */
export const draftOf = (
  core: AskCore,
  askId: string,
  questionId: string,
  value: Json = valueFor(questionId),
  extra: DraftExtra = {},
): ShellCommand => {
  const shown = shownOf(core, askId, questionId);
  const page = extra.page === undefined ? shown.page : (extra.page ?? undefined);
  return {
    kind: "draft",
    questionId,
    wording: extra.wording ?? shown.wording,
    ...(page === undefined ? {} : { page }),
    value,
    ...(value === null ? {} : { summary: extra.summary ?? "Answered" }),
  };
};

/** Drafts an answer as the shell does: at the wording and page the board shows. */
export const draft = (
  core: AskCore,
  askId: string,
  questionId: string,
  value: Json = valueFor(questionId),
  extra: DraftExtra = {},
): ShellCommandOutcome => core.shellCommand(askId, draftOf(core, askId, questionId, value, extra));

/** The number of the draft the board shows for a question, if any. */
export const draftNumber = (core: AskCore, askId: string, questionId: string) => {
  const view = core.board(askId);
  if (view === undefined || view.state === "discarded") return undefined;
  return view.status.questions.find(({ id }) => id === questionId)?.draft?.number;
};

/** Sends the drafts the board shows for these questions, as one Send. */
export const send = (core: AskCore, askId: string, ...questionIds: string[]) =>
  core.shellCommand(askId, {
    kind: "send",
    answers: questionIds.map((questionId) => ({
      questionId,
      draft: draftNumber(core, askId, questionId) ?? 0,
    })),
  });

/** Drafts an answer and sends it; returns the outcome of the step that refused, else the send's. */
export const tryAnswer = (
  core: AskCore,
  askId: string,
  questionId = "database",
  value: Json = valueFor(questionId),
  summary = "Answered",
): ShellCommandOutcome => {
  const drafted = draft(core, askId, questionId, value, { summary });
  return drafted.ok ? send(core, askId, questionId) : drafted;
};

/** The events a shell command logged, flat. */
export const eventsOf = (outcome: ShellCommandOutcome): readonly UserEvent[] => {
  if (!outcome.ok) throw new Error(`refused: ${outcome.refusal}: ${outcome.detail}`);
  return outcome.groups.flat();
};

/** Drafts an answer and sends it, as the user does; returns the logged answer event. */
export const answer = (
  core: AskCore,
  askId: string,
  questionId = "database",
  value: Json = valueFor(questionId),
  summary = "Answered",
): AnswerEvent => {
  const [event] = eventsOf(tryAnswer(core, askId, questionId, value, summary));
  if (event?.type !== "answer") throw new Error(`no answer event: ${JSON.stringify(event)}`);
  return event;
};

/** Runs a shell command that logs one event, and returns it. */
export const act = (core: AskCore, askId: string, command: ShellCommand): UserEvent => {
  const [event] = eventsOf(core.shellCommand(askId, command));
  if (event === undefined) throw new Error("no event logged");
  return event;
};

/** The agent's close, with its reason. */
export const CLOSE: CloseAction = { action: "close", reason: "I have what I need." };

/** The agent closes the ask. */
export const closeByAgent = (core: TestCore, askId: string, reason = CLOSE.reason) =>
  core.update({ askId, actions: [{ action: "close", reason }] });
