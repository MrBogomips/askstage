import { describe, expect, test } from "bun:test";
import type { AskCore, SnapshotData } from "../../src/core/index.ts";
import {
  gatherSnapshot,
  SNAPSHOT_DATA_VERSION,
  type SnapshotSources,
} from "../../src/core/snapshot/gather.ts";
import { ASK_ID, answerOf, created, openView } from "./fakes.ts";
import { playedAsk, SHOP_ORIGIN, SHOP_OWNER } from "./snapshot-fakes.ts";

// What a Snapshot holds and never holds: the pure gathering over what ask-core shows of an ask at
// one moment, built from the board's view, who asked and the whole log.

const TAKEN_AT = "2026-10-31T14:30:00Z";

// The whole log, read as its owner reads it.
const logOf = (core: AskCore) => {
  const read = core.read(ASK_ID, `${core.epoch}.0`, { ownerKey: SHOP_OWNER });
  if (read.kind !== "events") throw new Error(`the log was not read: ${read.kind}`);
  return read.events;
};

const sourcesOf = (core: AskCore): SnapshotSources => ({
  epoch: core.epoch,
  ask: openView(core.board(ASK_ID)),
  log: logOf(core),
  takenAt: TAKEN_AT,
});

const gather = (core: AskCore, fields: Partial<SnapshotSources> = {}): SnapshotData =>
  gatherSnapshot({ ...sourcesOf(core), ...fields });

describe("the gathering follows the board", () => {
  test("after every command and update, the Snapshot's ask equals the view the board got", async () => {
    const { core } = await created({}, { git: "Ada Lovelace" });
    const steps: (() => unknown)[] = [
      () => undefined,
      () => core.boardCommand(ASK_ID, answerOf("database")),
      () => core.boardCommand(ASK_ID, { kind: "follow-up", itemId: "region", rev: 1, text: "?" }),
      () => core.markRead(ASK_ID, `${core.epoch}.1`),
      () =>
        core.update({
          askId: ASK_ID,
          actions: [{ action: "reply", itemId: "region", followUp: `${core.epoch}.2`, text: "Eu" }],
        }),
      () => core.boardCommand(ASK_ID, { kind: "decline", itemId: "region", rev: 1, note: "no" }),
      () => core.update({ askId: ASK_ID, actions: [{ action: "close" }] }),
    ];
    const states: string[] = [];
    for (const step of steps) {
      step();
      const data = gather(core);
      expect(data.ask).toEqual(core.board(ASK_ID) as never);
      states.push(data.ask.state);
    }
    expect(states).toEqual([
      "waiting",
      "partly-answered",
      "partly-answered",
      "partly-answered",
      "partly-answered",
      "answered",
      "closed",
    ]);
  });

  test("an answer `received` has passed is delivered; the others are not", async () => {
    const { core } = await created();
    core.boardCommand(ASK_ID, answerOf("database"));
    core.boardCommand(ASK_ID, { kind: "decline", itemId: "region", rev: 1, note: "later" });
    core.markRead(ASK_ID, `${core.epoch}.1`);
    const [database, region] = gather(core).ask.items;
    expect(database).toMatchObject({ itemId: "database", state: "answered", delivered: true });
    expect(region).toMatchObject({ itemId: "region", state: "declined", delivered: false });
  });
});

describe("what a Snapshot holds", () => {
  test("the version, the epoch, the time, the ask and the whole log, each event with its cursor", async () => {
    const { core } = await playedAsk();
    const data = gather(core);
    expect(data.version).toBe(SNAPSHOT_DATA_VERSION);
    expect(SNAPSHOT_DATA_VERSION).toBe("1.0");
    expect(data.epoch).toBe(core.epoch);
    expect(data.takenAt).toBe(TAKEN_AT);
    expect(data.ask).toEqual(core.board(ASK_ID) as never);
    expect(data.log.map(({ cursor, type }) => [cursor, type])).toEqual([
      [`${core.epoch}.1`, "answer"],
      [`${core.epoch}.2`, "follow-up"],
      [`${core.epoch}.3`, "postponed"],
      [`${core.epoch}.4`, "answer"],
    ]);
  });

  test("an answer on an older revision stays in the log beside the current document", async () => {
    const { core } = await created({}, { git: "Ada Lovelace" });
    core.boardCommand(ASK_ID, answerOf("database"));
    core.markRead(ASK_ID, `${core.epoch}.1`);
    core.update({
      askId: ASK_ID,
      actions: [{ action: "change", item: { id: "database", text: "Which engine?" } }],
    });
    const data = gather(core);
    expect(data.log).toMatchObject([{ type: "answer", itemId: "database", rev: 1 }]);
    expect(data.ask.document.items[0]).toEqual({
      rev: 2,
      content: { id: "database", text: "Which engine?" },
    });
    expect(data.ask.items[0]).toEqual({ itemId: "database", rev: 2, state: "open" });
  });

  test("who asked is put in as given: the owner's origin, the agent's name and the expected user", async () => {
    const { core } = await playedAsk();
    const asked = core.whoAsked(ASK_ID);
    expect(gather(core, asked === undefined ? {} : { asked }).asked).toEqual({
      origin: SHOP_ORIGIN,
      agentName: "Planner",
      forUser: "Sara Conti",
    });
  });

  test("without who asked, the data has no `asked` key", async () => {
    const { core } = await playedAsk();
    expect(gather(core)).not.toHaveProperty("asked");
  });

  test("an answer logged after the gathering is absent from it", async () => {
    const { core } = await created({}, { git: "Ada Lovelace" });
    const data = gather(core);
    const before = structuredClone(data);
    core.boardCommand(ASK_ID, answerOf("database"));
    core.update({
      askId: ASK_ID,
      actions: [{ action: "change", item: { id: "region", text: "New" } }],
    });
    expect(data).toEqual(before);
    expect(data.log).toEqual([]);
    expect(data.ask.state).toBe("waiting");
    expect(core.board(ASK_ID)?.state).toBe("partly-answered");
  });
});

describe("what a Snapshot never holds", () => {
  test("no board link, token, agent record or agent status, searched as text", async () => {
    const { core, link } = await playedAsk();
    expect(core.agentStatus(ASK_ID)).toBeDefined();
    const asked = core.whoAsked(ASK_ID) ?? {};
    const text = JSON.stringify(gather(core, { asked }));
    const token = new URL(link).searchParams.get("t") ?? "a token";
    for (const absent of [link, "127.0.0.1", token, SHOP_OWNER, '"status"', '"agent":']) {
      expect(text).not.toContain(absent);
    }
  });
});
