import { describe, expect, test } from "bun:test";
import { RESULT_VERSIONS, SCHEMA_IDS } from "@askstage/contract";
import { validateAgainst } from "@askstage/contract/validate";
import { SNAPSHOT_DATA_VERSION, type SnapshotData } from "../../src/core/index.ts";
import { ASK_ID, answerOnBoard, plainAsk, plainValue, realCore, realSession } from "./helpers.ts";

// Taking a Snapshot with the tool, the Snapshot of a discarded ask and of an unchecked ask, over
// the real ask-core with a writer that keeps what it is handed.

const askId = ASK_ID;
const PATH = `/home/sara/shop/.askstage/snapshots/${askId}-20261103T094127Z-k3x9a1.json`;

const session = async () => {
  const written: SnapshotData[] = [];
  const core = realCore({
    snapshots: {
      writer: {
        write: async (data) => {
          written.push(data);
          return { path: PATH };
        },
      },
    },
  });
  return { ...(await realSession(core)), written };
};

describe("the snapshot tool over ask-core", () => {
  test("an answer not yet collected: the Snapshot holds it, and collect after the last cursor still returns it", async () => {
    const { core, call, close, written } = await session();
    const asked = await call("ask", plainAsk());
    expect(answerOnBoard(core, askId, "database").ok).toBe(true);
    const taken = await call("snapshot", { askId });
    expect(taken).toEqual({
      versions: RESULT_VERSIONS,
      epoch: core.epoch,
      askId,
      state: "answered",
      path: PATH,
      unchecked: true,
    });
    expect(validateAgainst(SCHEMA_IDS.snapshotResult, taken).ok).toBe(true);
    const [data] = written;
    expect(data).toMatchObject({
      version: SNAPSHOT_DATA_VERSION,
      epoch: core.epoch,
      takenAt: expect.any(String),
      ask: {
        askId,
        state: "answered",
        status: { questions: [{ id: "database", status: "answered" }] },
      },
    });
    expect(data?.log).toEqual([
      expect.objectContaining({ type: "answer", questionId: "database", value: plainValue() }),
    ]);
    // The Snapshot raised no `received`: the answer is still undelivered on the board.
    const view = core.board(askId);
    expect(view?.state !== "discarded" && view?.status.questions[0]?.answer?.delivered).toBe(false);
    const collected = await call("collect", { asks: [{ askId, after: asked.cursor }] });
    expect(collected.asks).toEqual([
      expect.objectContaining({
        askId,
        events: [expect.objectContaining({ type: "answer", value: plainValue() })],
      }),
    ]);
    await close();
  });

  test("the Snapshot holds the ask's questions as the board shows them, and the whole log", async () => {
    const { core, call, close, written } = await session();
    await call("ask", plainAsk());
    core.shellCommand(askId, { kind: "chat", questionId: "database", text: "Why?" });
    core.shellCommand(askId, { kind: "decline", questionId: "database", reason: "Skip" });
    await call("snapshot", { askId });
    const [data] = written;
    expect(data?.log.map((event) => event.type)).toEqual(["chat", "declined"]);
    expect(data?.ask).toMatchObject({
      state: "answered",
      document: { askId, questions: [{ id: "database", wording: 1 }], pages: [] },
      status: { questions: [{ id: "database", status: "declined", declined: { reason: "Skip" } }] },
    });
    await close();
  });

  test("the Snapshot holds no draft", async () => {
    const { core, call, close, written } = await session();
    await call("ask", plainAsk());
    core.shellCommand(askId, {
      kind: "draft",
      questionId: "database",
      wording: 1,
      value: plainValue(),
      summary: "PostgreSQL",
    });
    const view = core.board(askId);
    expect(view?.state !== "discarded" && view?.status.questions[0]?.draft).toBeDefined();
    await call("snapshot", { askId });
    expect(written[0]?.ask.status.questions[0]).toEqual({ id: "database", status: "open" });
    await close();
  });

  test("an ask from before a restart is discarded, never unknown, and nothing reaches the writer", async () => {
    const { core, callRaw, close, written } = await session();
    const before = "sent-before-restart-k2m9";
    const result = await callRaw("snapshot", { askId: before });
    expect(result.isError).toBeFalsy();
    const json = JSON.parse((result.content as { text: string }[])[0]?.text ?? "null");
    expect(json).toEqual({
      versions: RESULT_VERSIONS,
      epoch: core.epoch,
      askId: before,
      outcome: "discarded",
    });
    expect(validateAgainst(SCHEMA_IDS.snapshotOutcome, json).ok).toBe(true);
    expect(written).toEqual([]);
    await close();
  });

  test("a discarded ask is discarded, and nothing reaches the writer", async () => {
    const { core, call, close, written } = await session();
    await call("ask", plainAsk());
    core.discardAll("session-exit");
    expect(await call("snapshot", { askId })).toMatchObject({ askId, outcome: "discarded" });
    expect(written).toEqual([]);
    await close();
  });

  test("a closed ask's Snapshot is taken, with the state closed", async () => {
    const { call, close, written } = await session();
    await call("ask", plainAsk());
    await call("update", { askId, actions: [{ action: "close", reason: "Done." }] });
    expect(await call("snapshot", { askId })).toMatchObject({ state: "closed", path: PATH });
    expect(written).toHaveLength(1);
    expect(written[0]?.ask).toMatchObject({ state: "closed", closed: "agent" });
    await close();
  });

  test("a path in the request is an error naming it, and nothing reaches the writer", async () => {
    const { callRaw, call, close, written } = await session();
    await call("ask", plainAsk());
    const result = await callRaw("snapshot", { askId, path: "/tmp/board.json" });
    expect(result.isError).toBe(true);
    expect(JSON.stringify(result.content)).toContain("path");
    expect(written).toEqual([]);
    await close();
  });

  test("without a writer, a Snapshot is refused for want of a project root, writing nothing", async () => {
    const { call, callRaw, close } = await realSession(realCore());
    await call("ask", plainAsk());
    const result = await callRaw("snapshot", { askId });
    expect(result.isError).toBe(true);
    expect(JSON.stringify(result.content)).toContain("CLAUDE_PROJECT_DIR is not set");
    await close();
  });
});
