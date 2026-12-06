// A fake ask-core for board-host's tests: one ask whose board view the test sets, the board
// commands, connection reports and working signals it was given, and a subscription the test emits
// on.

import type { HostCore } from "../../src/board-host/index.ts";
import type {
  AskView,
  BoardCommand,
  BoardCommandOutcome,
  CoreEvent,
} from "../../src/core/index.ts";
import { PLAIN, plainChoiceAsk } from "./helpers.ts";

/** What ask-core shows of an ask that is not discarded. */
export type OpenView = Exclude<AskView, { readonly state: "discarded" }>;

/** The plain ask, waiting, as ask-core shows it to board-host. */
export const plainView: OpenView = {
  askId: PLAIN.askId,
  state: "waiting",
  document: {
    askId: PLAIN.askId,
    title: "Order database",
    items: [{ rev: 1, content: plainChoiceAsk().items[0] as { id: string } }],
  },
  items: [{ itemId: PLAIN.itemId, rev: 1, state: "open" }],
};

/** A refusal as ask-core gives it for an item that is already answered. */
export const REFUSING: BoardCommandOutcome = {
  ok: false,
  refusal: "not-open",
  detail: "the item is already answered",
};

export type Call =
  | readonly ["boardCommand", string, BoardCommand]
  | readonly ["connected" | "disconnected", string]
  | readonly ["setWorking", string, boolean];

export type FakeHostCore = {
  readonly core: HostCore;
  readonly calls: Call[];
  /** What the core shows now; the test replaces it. */
  view: AskView;
  emit(event: CoreEvent): void;
  /** The connection reports, in order. */
  reports(): string[];
  /** The board commands the core was given, in order. */
  commands(): BoardCommand[];
};

export const fakeHostCore = (
  options: {
    view?: AskView;
    /** ask-core's outcome of a board command; a refusal by default. */
    command?: BoardCommandOutcome | ((askId: string, command: BoardCommand) => BoardCommandOutcome);
  } = {},
): FakeHostCore => {
  const calls: Call[] = [];
  const listeners = new Set<(event: CoreEvent) => void>();
  const fake: FakeHostCore = {
    calls,
    view: options.view ?? plainView,
    emit: (event) => {
      for (const listener of listeners) listener(event);
    },
    reports: () =>
      calls.flatMap(([kind]) => (kind === "connected" || kind === "disconnected" ? [kind] : [])),
    commands: () => calls.flatMap((call) => (call[0] === "boardCommand" ? [call[2]] : [])),
    core: {
      board: (askId) => (askId === fake.view.askId ? fake.view : undefined),
      boardCommand: (askId, command) => {
        calls.push(["boardCommand", askId, command]);
        const { command: outcome } = options;
        return typeof outcome === "function" ? outcome(askId, command) : (outcome ?? REFUSING);
      },
      connected: (askId) => {
        calls.push(["connected", askId]);
      },
      disconnected: (askId) => {
        calls.push(["disconnected", askId]);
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
