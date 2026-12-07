import { describe, expect, test } from "bun:test";
import { GRACE_PERIOD_MS } from "@askstage/contract";
import { SNAPSHOT_DATA_VERSION, SnapshotWriteError } from "../../src/core/index.ts";
import { ASK_ID, answer, askOf, asTheAskShows, CLOSE, openView } from "./fakes.ts";
import {
  fakeWriter,
  playedAsk,
  SHOP_ORIGIN,
  SHOP_OWNER,
  SNAPSHOT_DIR,
  SNAPSHOT_PATH,
  type SnapshotFakeOptions,
  snapshotCoreWith,
} from "./snapshot-fakes.ts";

// Taking a Snapshot and no Snapshot of a discarded ask: the `snapshot` command's outcomes against a
// fake writer, which the core's `snapshots` port carries.

/** An unchecked ask on a core with this writer. */
const openAsk = async (writer = fakeWriter(), options: SnapshotFakeOptions = {}) => {
  const fixture = snapshotCoreWith({ snapshots: { writer: writer.writer }, ...options });
  const created = await fixture.core.ask(askOf());
  if (created.kind !== "created") throw new Error(`the ask was not created: ${created.kind}`);
  return { ...fixture, ...writer };
};

describe("taking a Snapshot", () => {
  test("of an open ask: the writer gets the answer and the open question, and its path is the result", async () => {
    const { core, written } = await openAsk();
    answer(core, ASK_ID, "region");
    expect(await core.snapshot(ASK_ID)).toEqual({
      outcome: "saved",
      path: SNAPSHOT_PATH,
      state: "partly-answered",
      unchecked: true,
    });
    expect(written).toHaveLength(1);
    const [data] = written;
    expect(data?.ask.state).toBe("partly-answered");
    expect(openView(data?.ask).status.questions).toMatchObject([
      { id: "database", status: "open" },
      {
        id: "region",
        status: "answered",
        answer: { value: { options: [], text: "eu-west" }, delivered: false },
      },
    ]);
    expect(data?.log.map(({ cursor }) => cursor)).toEqual([`${core.epoch}.1`]);
  });

  test("the data holds what the board shows, its time from the clock and who asked", async () => {
    const writer = fakeWriter();
    const { core } = await playedAsk({ writer: writer.writer });
    const outcome = await core.snapshot(ASK_ID, { ownerKey: SHOP_OWNER });
    expect(outcome).toEqual({
      outcome: "saved",
      path: SNAPSHOT_PATH,
      state: "answered",
      unchecked: false,
    });
    const [data] = writer.written;
    expect(data).toMatchObject({
      version: SNAPSHOT_DATA_VERSION,
      epoch: core.epoch,
      takenAt: "2026-10-31T14:30:00Z",
      ask: asTheAskShows(core.board(ASK_ID)),
      asked: { origin: SHOP_ORIGIN, agentName: "Planner", forUser: "Sara Conti" },
    });
    expect(data?.log).toHaveLength(4);
    // The preferences are the user's, the agent status is presence, and the start is the board's.
    const text = JSON.stringify(data);
    for (const absent of ["preferences", "startedAt", '"agent":"']) {
      expect(text).not.toContain(absent);
    }
  });

  test("the data is plain JSON: it survives being written and read back", async () => {
    const writer = fakeWriter();
    const { core } = await playedAsk({ writer: writer.writer });
    await core.snapshot(ASK_ID, { ownerKey: SHOP_OWNER });
    const [data] = writer.written;
    expect(JSON.parse(JSON.stringify(data))).toEqual(data as never);
  });

  test("an ask no agent record owns has no origin in who asked, and the user who answers signs the events", async () => {
    const { core, written } = await openAsk(fakeWriter(), { git: "Paolo Ferri" });
    answer(core, ASK_ID, "database");
    await core.snapshot(ASK_ID);
    expect(written[0]?.asked).toEqual({});
    expect(written[0]?.log[0]).toMatchObject({ type: "answer", who: "Paolo Ferri" });
  });

  test("of a closed ask: taken, with the ask's state `closed` and its reason", async () => {
    const { core, written } = await openAsk();
    core.update({ askId: ASK_ID, actions: [CLOSE] });
    expect(await core.snapshot(ASK_ID)).toMatchObject({ outcome: "saved", state: "closed" });
    expect(written[0]?.ask).toMatchObject({ state: "closed", closed: "agent" });
  });

  test("of an ask whose subagent finished: taken, with the final closed event in the log", async () => {
    const writer = fakeWriter();
    const { core } = await playedAsk({ writer: writer.writer });
    core.agentFinished(SHOP_OWNER);
    expect(await core.snapshot(ASK_ID, { ownerKey: SHOP_OWNER })).toMatchObject({
      outcome: "saved",
      state: "closed",
    });
    const [data] = writer.written;
    expect(data?.ask).toMatchObject({ state: "closed", closed: "agent-finished" });
    expect(data?.log.at(-1)).toEqual({
      cursor: `${core.epoch}.5`,
      type: "closed",
      reason: "agent-finished",
    });
  });

  test("an answer appended while the file is written is not in it", async () => {
    const { core, written, release } = await openAsk(fakeWriter({ held: true }));
    const taking = core.snapshot(ASK_ID);
    // The data is gathered in one synchronous step, and the writer holds it before anything awaits.
    expect(written).toHaveLength(1);
    expect(answer(core, ASK_ID, "database").type).toBe("answer");
    release();
    expect(await taking).toMatchObject({ outcome: "saved", state: "waiting" });
    expect(written[0]?.log).toEqual([]);
    expect(written[0]?.ask.state).toBe("waiting");
    expect(core.board(ASK_ID)?.state).toBe("partly-answered");
  });
});

describe("no Snapshot of a discarded ask", () => {
  test("after the tab closed and the grace period ended: `discarded`, and no write", async () => {
    const { core, clock, written } = await openAsk();
    core.connected(ASK_ID);
    core.disconnected(ASK_ID);
    clock.advance(GRACE_PERIOD_MS);
    expect(core.board(ASK_ID)?.state).toBe("discarded");
    expect(await core.snapshot(ASK_ID)).toEqual({ outcome: "discarded" });
    expect(written).toEqual([]);
  });

  test("after the session's asks were discarded at its exit: `discarded`, and no write", async () => {
    const { core, written } = await openAsk();
    core.discardAll("session-exit");
    expect(await core.snapshot(ASK_ID)).toEqual({ outcome: "discarded" });
    expect(written).toEqual([]);
  });

  test("an ask ID this epoch does not hold, as after a restart: `discarded`, never unknown", async () => {
    const { core, written } = await openAsk();
    expect(await core.snapshot("checkout-copy-m2d5")).toEqual({ outcome: "discarded" });
    expect(written).toEqual([]);
  });
});

describe("when the writer refuses", () => {
  test("for want of a session project root: `no-project-root`, naming CLAUDE_PROJECT_DIR", async () => {
    const { core } = await openAsk(fakeWriter({ fails: SnapshotWriteError.noProjectRoot() }));
    expect(await core.snapshot(ASK_ID)).toEqual({
      outcome: "no-project-root",
      variable: "CLAUDE_PROJECT_DIR",
    });
  });

  test("in its folder: `write-failed`, naming the folder and the code", async () => {
    const fails = SnapshotWriteError.inFolder(SNAPSHOT_DIR, "EACCES");
    const { core } = await openAsk(fakeWriter({ fails }));
    expect(await core.snapshot(ASK_ID)).toEqual({
      outcome: "write-failed",
      folder: SNAPSHOT_DIR,
      code: "EACCES",
    });
  });

  test("a folder whose real path leaves the project is a write failure with its own code", async () => {
    const fails = SnapshotWriteError.inFolder("/elsewhere", "outside-project");
    const { core } = await openAsk(fakeWriter({ fails }));
    expect(await core.snapshot(ASK_ID)).toEqual({
      outcome: "write-failed",
      folder: "/elsewhere",
      code: "outside-project",
    });
  });

  test("a session with no writer takes no Snapshot, as one without a project root", async () => {
    const { core } = snapshotCoreWith();
    await core.ask(askOf());
    expect(await core.snapshot(ASK_ID)).toEqual({
      outcome: "no-project-root",
      variable: "CLAUDE_PROJECT_DIR",
    });
  });

  test("a writer that breaks its port, rejecting with another error, rejects the command with it", async () => {
    const fails = new TypeError("the writer is broken");
    const { core } = await openAsk(fakeWriter({ fails }));
    await expect(core.snapshot(ASK_ID)).rejects.toBe(fails);
  });
});
