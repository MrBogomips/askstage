import { describe, expect, test } from "bun:test";
import type { AskCore, SnapshotData } from "../../src/core/index.ts";
import {
  gatherSnapshot,
  SNAPSHOT_DATA_VERSION,
  type SnapshotSources,
} from "../../src/core/snapshot/gather.ts";
import {
  ASK_ID,
  answer,
  asTheAskShows,
  CLOSE,
  created,
  DELIVERY,
  draft,
  openView,
  PAGE_FILES,
  PROBE,
  pagedAskOf,
} from "./fakes.ts";
import {
  fakeWriter,
  playedAsk,
  SHOP_ORIGIN,
  SHOP_OWNER,
  snapshotCoreWith,
} from "./snapshot-fakes.ts";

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
  ask: asTheAskShows(core.board(ASK_ID)),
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
      () => answer(core, ASK_ID, "database"),
      () => core.shellCommand(ASK_ID, { kind: "chat", questionId: "region", text: "?" }),
      () => core.markRead(ASK_ID, `${core.epoch}.1`),
      () =>
        core.update({
          askId: ASK_ID,
          actions: [{ action: "reply", questionId: "region", to: `${core.epoch}.2`, text: "Eu" }],
        }),
      () => core.shellCommand(ASK_ID, { kind: "decline", questionId: "region", reason: "no" }),
      () => core.update({ askId: ASK_ID, actions: [CLOSE] }),
    ];
    const states: string[] = [];
    for (const step of steps) {
      step();
      const data = gather(core);
      // The board's view, less what a Snapshot never holds: the drafts and the count of discarded ones.
      const seen = asTheAskShows(core.board(ASK_ID)) as {
        status: { closed?: Record<string, unknown> };
      };
      const { discardedDrafts: _count, ...closed } = seen.status.closed ?? {};
      const expected =
        seen.status.closed === undefined ? seen : { ...seen, status: { ...seen.status, closed } };
      expect(data.ask).toEqual(expected as never);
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
    answer(core, ASK_ID, "database");
    answer(core, ASK_ID, "region");
    core.markRead(ASK_ID, `${core.epoch}.1`);
    const [database, region] = gather(core).ask.status.questions;
    expect(database).toMatchObject({ id: "database", status: "answered" });
    expect(database?.answer?.delivered).toBe(true);
    expect(region?.answer?.delivered).toBe(false);
  });
});

describe("what a Snapshot holds", () => {
  test("the version, the epoch, the time, the ask and the whole log, each event with its cursor", async () => {
    const { core } = await playedAsk();
    const data = gather(core);
    expect(data.version).toBe(SNAPSHOT_DATA_VERSION);
    expect(SNAPSHOT_DATA_VERSION).toBe("1.1");
    expect(data.epoch).toBe(core.epoch);
    expect(data.takenAt).toBe(TAKEN_AT);
    expect(data.ask).toEqual(asTheAskShows(core.board(ASK_ID)) as never);
    expect(data.log.map(({ cursor, type }) => [cursor, type])).toEqual([
      [`${core.epoch}.1`, "answer"],
      [`${core.epoch}.2`, "chat"],
      [`${core.epoch}.3`, "postponed"],
      [`${core.epoch}.4`, "answer"],
    ]);
  });

  test("a sent answer stays in the log beside the current document", async () => {
    const { core } = await created({}, { git: "Ada Lovelace" });
    answer(core, ASK_ID, "database");
    core.update({
      askId: ASK_ID,
      actions: [{ action: "change", questionId: "region", title: "Where?" }],
    });
    const data = gather(core);
    expect(data.log).toMatchObject([{ type: "answer", questionId: "database" }]);
    expect(data.ask.document.questions[1]).toMatchObject({
      id: "region",
      wording: 2,
      title: "Where?",
    });
    expect(data.ask.status.questions[0]).toMatchObject({ id: "database", status: "answered" });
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
    answer(core, ASK_ID, "database");
    core.update({
      askId: ASK_ID,
      actions: [{ action: "change", questionId: "region", title: "New" }],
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
    const agentStatus = core.agentStatus(ASK_ID) ?? "working";
    for (const absent of [link, "127.0.0.1", token, SHOP_OWNER, `"${agentStatus}"`, '"agent":']) {
      expect(text).not.toContain(absent);
    }
  });
});

describe("snapshots hold no draft", () => {
  test("a draft the board shows is in neither the Snapshot's ask nor its log", async () => {
    const { core } = await created();
    draft(
      core,
      ASK_ID,
      "region",
      { options: [], text: "UNSENT-DRAFT" },
      { summary: "UNSENT-SUMMARY" },
    );
    expect(openView(core.board(ASK_ID)).status.questions[1]?.draft).toBeDefined();
    const data = gather(core);
    expect(data.ask.status.questions.every((question) => !("draft" in question))).toBe(true);
    const text = JSON.stringify(data);
    expect(text).not.toContain("UNSENT-DRAFT");
    expect(text).not.toContain("UNSENT-SUMMARY");
  });

  test("the snapshot command hands the writer no draft and no page content", async () => {
    const writer = fakeWriter();
    const { core } = snapshotCoreWith({ snapshots: { writer: writer.writer } });
    expect((await core.ask(pagedAskOf())).kind).toBe("created");
    draft(core, ASK_ID, "rollout", "UNSENT-VALUE", { summary: "UNSENT-SUMMARY" });
    draft(core, ASK_ID, "retention", undefined, { summary: "UNSENT-PLAIN" });
    expect(await core.snapshot(ASK_ID)).toMatchObject({ outcome: "saved" });
    const text = JSON.stringify(writer.written);
    for (const absent of [
      "UNSENT",
      PAGE_FILES[DELIVERY] ?? "?",
      PAGE_FILES[PROBE] ?? "?",
      "bytes",
    ]) {
      expect(text).not.toContain(absent);
    }
    expect(writer.written[0]?.ask.document.pages).toEqual([
      { file: DELIVERY, rev: 1, questions: ["guarantee", "retries"] },
      { file: PROBE, rev: 1, questions: ["rollout"] },
    ]);
  });

  test("a closed ask's Snapshot keeps no draft either", async () => {
    const writer = fakeWriter();
    const { core } = snapshotCoreWith({ snapshots: { writer: writer.writer } });
    await core.ask(pagedAskOf());
    draft(core, ASK_ID, "rollout", "UNSENT-VALUE", { summary: "UNSENT-SUMMARY" });
    core.update({ askId: ASK_ID, actions: [CLOSE] });
    await core.snapshot(ASK_ID);
    expect(JSON.stringify(writer.written)).not.toContain("UNSENT");
  });
});
