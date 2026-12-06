import { describe, expect, test } from "bun:test";
import { type Binding, SnapshotWriteError } from "../../src/core/index.ts";
import { ASK_ID, answerOf, askOf } from "./fakes.ts";
import { callOf } from "./push-fakes.ts";
import {
  fakeWriter,
  SHOP_ORIGIN,
  SHOP_OWNER,
  SNAPSHOT_DIR,
  snapshotCoreWith,
} from "./snapshot-fakes.ts";

// Only the owner's agent takes a Snapshot, and a Snapshot changes nothing: the request passes
// `ownerRefusal(askId, caller)`, the check `fetch` applies, after the discard check; and no
// Snapshot, taken or not, appends, publishes or moves anything.

const OTHER = "agent-91c2";

/** The ask, owned by `SHOP_OWNER` unless `unchecked`, with one answer logged. */
const owned = async (writer = fakeWriter(), unchecked = false) => {
  const fixture = snapshotCoreWith({ snapshots: { writer: writer.writer } });
  const { core, table } = fixture;
  table.add({ ownerKey: SHOP_OWNER, tool: "ask", askIds: [ASK_ID], origin: SHOP_ORIGIN });
  const created = await core.ask(askOf(), unchecked ? undefined : callOf("ask", ASK_ID));
  if (created.kind !== "created") throw new Error(`the ask was not created: ${created.kind}`);
  core.boardCommand(ASK_ID, answerOf("database"));
  /** The agent's call from a record of `ownerKey`, bound as `mcp-tools` binds it. */
  const agentOf = async (ownerKey: string): Promise<Binding | undefined> => {
    table.add({ ownerKey, tool: "snapshot", askIds: [ASK_ID] });
    return core.bind(callOf("snapshot", ASK_ID));
  };
  return { ...fixture, ...writer, agentOf };
};

describe("only the owner's agent takes a Snapshot", () => {
  test("another agent's request is refused, and nothing is written", async () => {
    const { core, written, agentOf } = await owned();
    const outcome = await core.snapshot(ASK_ID, await agentOf(OTHER));
    expect(outcome).toEqual({ outcome: "refused", why: "other-owner" });
    expect(written).toEqual([]);
  });

  test("an unbound call on an owned ask is refused, and nothing is written", async () => {
    const { core, written } = await owned();
    expect(await core.snapshot(ASK_ID)).toEqual({ outcome: "refused", why: "no-record" });
    expect(await core.snapshot(ASK_ID, undefined)).toEqual({
      outcome: "refused",
      why: "no-record",
    });
    expect(written).toEqual([]);
  });

  test("the owner's request is taken, and the ask is checked", async () => {
    const { core, written, agentOf } = await owned();
    const outcome = await core.snapshot(ASK_ID, await agentOf(SHOP_OWNER));
    expect(outcome).toMatchObject({ outcome: "saved", unchecked: false });
    expect(written).toHaveLength(1);
  });

  test("an unchecked ask takes any agent's request, bound or not, and says it is unchecked", async () => {
    const { core, written, agentOf } = await owned(fakeWriter(), true);
    for (const caller of [await agentOf(OTHER), undefined]) {
      expect(await core.snapshot(ASK_ID, caller)).toMatchObject({
        outcome: "saved",
        unchecked: true,
      });
    }
    expect(written).toHaveLength(2);
  });

  test("the discard comes first: another agent's request for a discarded ask is `discarded`", async () => {
    const { core, written, agentOf } = await owned();
    core.discardAll("session-exit");
    expect(await core.snapshot(ASK_ID, await agentOf(OTHER))).toEqual({ outcome: "discarded" });
    expect(written).toEqual([]);
  });
});

describe("a Snapshot changes nothing", () => {
  const writers = {
    saved: () => fakeWriter(),
    "no-project-root": () => fakeWriter({ fails: SnapshotWriteError.noProjectRoot() }),
    "write-failed": () => fakeWriter({ fails: SnapshotWriteError.inFolder(SNAPSHOT_DIR, "EROFS") }),
  } as const;
  const cases = [
    ["the owner's, saved", "saved", SHOP_OWNER],
    ["another agent's, refused", "refused", OTHER],
    ["the owner's, without a project root", "no-project-root", SHOP_OWNER],
    ["the owner's, failing in its folder", "write-failed", SHOP_OWNER],
  ] as const;

  test.each(cases)(
    "%s: no event, no publication, `received` and every state as before",
    async (_, outcome, ownerKey) => {
      const writer = outcome === "refused" ? writers.saved() : writers[outcome]();
      const { core, heard, agentOf } = await owned(writer);
      core.markRead(ASK_ID, `${core.epoch}.1`);
      const caller = await agentOf(ownerKey);
      const overview = core.overview();
      const board = core.board(ASK_ID);
      heard.length = 0;
      expect(await core.snapshot(ASK_ID, caller)).toMatchObject({ outcome });
      expect(heard).toEqual([]);
      expect(core.overview()).toEqual(overview);
      expect(core.board(ASK_ID)).toEqual(board);
      expect(core.markRead(ASK_ID, `${core.epoch}.1`)).toBe(false);
    },
  );

  test("the agent then collects: no event for the Snapshot, its cursor and state as before", async () => {
    const { core, agentOf } = await owned();
    await core.snapshot(ASK_ID, await agentOf(SHOP_OWNER));
    await core.snapshot(ASK_ID, await agentOf(SHOP_OWNER));
    const read = core.read(ASK_ID, `${core.epoch}.0`, { ownerKey: SHOP_OWNER });
    expect(read).toMatchObject({
      kind: "events",
      state: "partly-answered",
      cursor: `${core.epoch}.1`,
      events: [{ type: "answer", itemId: "database" }],
    });
  });
});
