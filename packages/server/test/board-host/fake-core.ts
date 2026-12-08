// A fake ask-core for board-host's tests: one ask whose board view the test sets, the shell
// commands, page lookups, connection reports and working signals it was given, and a subscription
// the test emits on.

import { DEFAULT_PREFERENCES, type PreferencePatch } from "@askstage/contract";
import type { HostCore } from "../../src/board-host/index.ts";
import type {
  BoardView,
  CoreEvent,
  PageServed,
  ShellCommand,
  ShellCommandOutcome,
} from "../../src/core/index.ts";
import { PLAIN, PLAIN_QUESTION } from "./helpers.ts";

/** What ask-core shows of an ask that is not discarded. */
export type OpenView = Exclude<BoardView, { readonly state: "discarded" }>;

/** The plain ask, waiting, as ask-core shows it to board-host. */
export const plainView: OpenView = {
  askId: PLAIN.askId,
  state: "waiting",
  document: {
    askId: PLAIN.askId,
    title: "Order database",
    agentName: "Agent",
    questions: [{ ...PLAIN_QUESTION, wording: 1 }],
    pages: [],
  },
  status: {
    state: "waiting",
    questions: [{ id: PLAIN.questionId, status: "open" }],
    thread: [],
    activity: "",
    preferences: DEFAULT_PREFERENCES,
    agent: "working",
    startedAt: "2026-10-31T14:00:00Z",
  },
};

/** A refusal as ask-core gives it for a question that is already answered. */
export const REFUSING: ShellCommandOutcome = {
  ok: false,
  refusal: "locked",
  detail: "the question is already answered",
};

export type Call =
  | readonly ["shellCommand", string, ShellCommand]
  | readonly ["page", string, string]
  | readonly ["connected" | "disconnected", string]
  | readonly ["setWorking", string, boolean]
  | readonly ["loadPreferences"]
  | readonly ["setPreferences", PreferencePatch];

export type FakeHostCore = {
  readonly core: HostCore;
  readonly calls: Call[];
  /** What the core shows now; the test replaces it. */
  view: BoardView;
  /** The pages the core shows now, by file; the test replaces them. */
  pages: Map<string, PageServed>;
  emit(event: CoreEvent): void;
  /** The connection reports, in order. */
  reports(): string[];
  /** The shell commands the core was given, in order. */
  commands(): ShellCommand[];
};

export const fakeHostCore = (
  options: {
    view?: BoardView;
    pages?: readonly PageServed[];
    /** ask-core's outcome of a shell command; a refusal by default. */
    command?: ShellCommandOutcome | ((askId: string, command: ShellCommand) => ShellCommandOutcome);
  } = {},
): FakeHostCore => {
  const calls: Call[] = [];
  const listeners = new Set<(event: CoreEvent) => void>();
  const fake: FakeHostCore = {
    calls,
    view: options.view ?? plainView,
    pages: new Map((options.pages ?? []).map((page) => [page.file, page])),
    emit: (event) => {
      for (const listener of listeners) listener(event);
    },
    reports: () =>
      calls.flatMap(([kind]) => (kind === "connected" || kind === "disconnected" ? [kind] : [])),
    commands: () => calls.flatMap((call) => (call[0] === "shellCommand" ? [call[2]] : [])),
    core: {
      board: (askId) => (askId === fake.view.askId ? fake.view : undefined),
      // The fake ask has no links: the host's link requests are tested against the real ask-core.
      link: () => ({ kind: "unknown" }),
      shellCommand: (askId, command) => {
        calls.push(["shellCommand", askId, command]);
        const { command: outcome } = options;
        return typeof outcome === "function" ? outcome(askId, command) : (outcome ?? REFUSING);
      },
      page: (askId, file) => {
        calls.push(["page", askId, file]);
        return askId === fake.view.askId ? fake.pages.get(file) : undefined;
      },
      connected: (askId) => {
        calls.push(["connected", askId]);
      },
      disconnected: (askId) => {
        calls.push(["disconnected", askId]);
      },
      loadPreferences: () => {
        calls.push(["loadPreferences"]);
      },
      setPreferences: (patch) => {
        calls.push(["setPreferences", patch]);
      },
      setWorking: (askId, working) => {
        calls.push(["setWorking", askId, working]);
      },
      subscribe: (listener) => {
        listeners.add(listener);
        return () => listeners.delete(listener);
      },
    },
  };
  return fake;
};
