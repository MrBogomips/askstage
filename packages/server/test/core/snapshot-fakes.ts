// Helpers for the Snapshot tests: a fake writer that records what it was handed, a core with the
// Snapshot port beside push delivery's record table, and one ask played through the user's
// commands and the agent's updates on a core whose clock the test sets.

import {
  AskCore,
  type CoreEvent,
  type HeaderPorts,
  type Origin,
  type SnapshotData,
  type SnapshotPorts,
  type SnapshotWriter,
} from "../../src/core/index.ts";
import { ASK_ID, askOf, type FakeOptions, fakeClock, fakePorts } from "./fakes.ts";
import { callOf, fakeRecordTable } from "./push-fakes.ts";

/** The folder the Snapshots go to, and the path the fake writer gives. */
export const SNAPSHOT_DIR = "/home/sara/shop/.askstage/snapshots";
export const SNAPSHOT_PATH = `${SNAPSHOT_DIR}/${ASK_ID}-20261031T143000Z-k3x9a1.json`;

/**
 * A writer that records each data it is handed and answers as `answer` says: the path, or a
 * rejection with that error. With `held`, each write waits until the test calls `release`.
 */
export const fakeWriter = (answer: { readonly fails?: unknown; readonly held?: boolean } = {}) => {
  const written: SnapshotData[] = [];
  const waiting: (() => void)[] = [];
  const writer: SnapshotWriter = {
    write: async (data) => {
      written.push(data);
      if (answer.held) await new Promise<void>((resolve) => waiting.push(resolve));
      if (answer.fails !== undefined) throw answer.fails;
      return { path: SNAPSHOT_PATH };
    },
  };
  const release = () => {
    for (const resolve of waiting.splice(0)) resolve();
  };
  return { writer, written, release };
};

/** The record table's owner key of the agent that asked: it must never reach a Snapshot. */
export const SHOP_OWNER = "agent-7f3e";

/** Where the main agent asked from. */
export const SHOP_ORIGIN: Origin = {
  label: "Main agent",
  cwd: "/home/sara/shop-checkout",
  root: "/home/sara/shop-checkout",
  directory: ".",
  branch: "feat/checkout",
};

export type SnapshotFakeOptions = FakeOptions & {
  /** The core's Snapshot port: without it, the core has no Snapshot writer. */
  readonly snapshots?: SnapshotPorts;
  /** The context header's ports, for the expected answerer. */
  readonly header?: HeaderPorts;
};

/** ask-core with the basic fake ports, a fake record table and, when given, the Snapshot port. */
export const snapshotCoreWith = (options: SnapshotFakeOptions = {}) => {
  const fakes = fakePorts(options);
  const table = fakeRecordTable();
  const { snapshots, header } = options;
  const core = new AskCore({
    ...fakes.ports,
    records: table.port,
    ...(header === undefined ? {} : { header }),
    ...(snapshots === undefined ? {} : { snapshots }),
  });
  const heard: CoreEvent[] = [];
  core.subscribe((event) => heard.push(event));
  return { core, heard, table, ...fakes };
};

const applied = (outcome: { readonly ok: boolean } | { readonly kind: string }) => {
  if ("ok" in outcome ? outcome.ok : outcome.kind === "updated") return;
  throw new Error(`the step was not applied: ${JSON.stringify(outcome)}`);
};

/**
 * One ask played on an owned ask with the context header's ports, the clock standing at 14:00:
 * the user answers `database` (event 1), asks a follow-up on `region` at 14:09:30 (event 2); the
 * agent rewords `region` (revision 2) and replies to the follow-up; `received` passes the first
 * answer; the agent adds the `launch` item at 14:16; the user postpones `region` and answers
 * `launch` (events 3 and 4). The clock ends at the Snapshot's time, 14:30.
 */
export const playedAsk = async (snapshots?: SnapshotPorts) => {
  const clock = fakeClock(Date.parse("2026-10-31T14:00:00Z"));
  const header = { backgroundThresholdMs: 120_000 };
  const options = { clock, git: "Paolo Ferri", header };
  const fixture = snapshotCoreWith(snapshots === undefined ? options : { ...options, snapshots });
  const { core, table } = fixture;
  table.add({ ownerKey: SHOP_OWNER, tool: "ask", askIds: [ASK_ID], origin: SHOP_ORIGIN });
  const request = askOf({ agentName: "Planner", expectedUser: "Sara Conti" });
  const outcome = await core.ask(request, callOf("ask", ASK_ID));
  if (outcome.kind !== "created") throw new Error(`the ask was not created: ${outcome.kind}`);
  const until = (time: string) => clock.advance(Date.parse(time) - clock.now());
  applied(
    core.boardCommand(ASK_ID, { kind: "answer", itemId: "database", rev: 1, value: "SQLite" }),
  );
  until("2026-10-31T14:09:30Z");
  applied(
    core.boardCommand(ASK_ID, { kind: "follow-up", itemId: "region", rev: 1, text: "Which one?" }),
  );
  applied(
    core.update({
      askId: ASK_ID,
      actions: [
        { action: "change", item: { id: "region", text: "Which region should it run in?" } },
        {
          action: "reply",
          itemId: "region",
          followUp: `${core.epoch}.2`,
          text: "The data region.",
        },
      ],
    }),
  );
  core.markRead(ASK_ID, `${core.epoch}.1`);
  until("2026-10-31T14:16:00Z");
  applied(
    core.update({
      askId: ASK_ID,
      actions: [{ action: "add", item: { id: "launch", text: "When should it launch?" } }],
    }),
  );
  applied(core.boardCommand(ASK_ID, { kind: "postpone", itemId: "region", rev: 2 }));
  applied(core.boardCommand(ASK_ID, { kind: "answer", itemId: "launch", rev: 1, value: "Friday" }));
  until("2026-10-31T14:30:00Z");
  return { ...fixture, link: outcome.ask.board };
};
