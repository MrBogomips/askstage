// Fake ports for ask-core's tests: each records how it was called.

import type { AskInput, Item, Json } from "@askstage/contract";
import {
  AskCore,
  type AskView,
  type BoardCommand,
  type Clock,
  type CoreEvent,
  type CorePorts,
  type Showing,
} from "../../src/core/index.ts";

export type Calls = string[];

export type FakeOptions = {
  readonly bytes?: readonly number[];
  readonly showing?: Showing;
  readonly git?: string;
  readonly login?: string;
  readonly linkFails?: boolean;
  readonly clock?: FakeClock;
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

export const LINK = (askId: string) => `http://127.0.0.1:47313/b/${askId}?t=pV3xK9qLmT2wR7nB4cYh8A`;

export const fakePorts = (options: FakeOptions = {}) => {
  const calls: Calls = [];
  const opened: string[] = [];
  const reported: unknown[] = [];
  seed += 1;
  const source = options.bytes ?? Array.from({ length: 8 }, (_, i) => (seed * 8 + i) % 252);
  let position = 0;
  const clock = options.clock ?? fakeClock();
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
    report: (error) => reported.push(error),
    clock,
  };
  return { ports, calls, opened, reported, clock };
};

export const coreWith = (options: FakeOptions = {}) => {
  const fakes = fakePorts(options);
  const core = new AskCore(fakes.ports);
  const heard: CoreEvent[] = [];
  core.subscribe((event) => heard.push(event));
  return { core, heard, ...fakes };
};

export const ASK_ID = "pick-db-x7k2";

/** Two opaque items: Askstage reads only their IDs. */
export const ITEMS: readonly [Item, ...Item[]] = [
  { id: "database", text: "Which database?", options: ["PostgreSQL", "SQLite"] },
  { id: "region", text: "Which region?" },
];

export const askOf = (fields: Partial<AskInput> = {}): AskInput =>
  JSON.parse(JSON.stringify({ askId: ASK_ID, items: ITEMS, ...fields }));

/** A core holding one created ask, its subscription's events cleared. */
export const created = async (fields: Partial<AskInput> = {}, options: FakeOptions = {}) => {
  const fixture = coreWith({ git: "Ada Lovelace", ...options });
  const outcome = await fixture.core.ask(askOf(fields));
  if (outcome.kind !== "created") throw new Error(`not created: ${JSON.stringify(outcome)}`);
  fixture.heard.length = 0;
  return { ...fixture, askId: outcome.ask.askId, summary: outcome.ask };
};

export const answerOf = (
  itemId = "database",
  value: Json = { choice: "PostgreSQL" },
  rev = 1,
): BoardCommand => ({ kind: "answer", itemId, rev, value });

/** The board view of an ask that is not discarded. */
export const openView = (view: AskView | undefined) => {
  if (view === undefined || view.state === "discarded") {
    throw new Error(`no open view: ${JSON.stringify(view)}`);
  }
  return view;
};
