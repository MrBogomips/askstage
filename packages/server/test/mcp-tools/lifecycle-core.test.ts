import { describe, expect, test } from "bun:test";
import { RESULT_VERSIONS, SCHEMA_IDS } from "@askstage/contract";
import { validateAgainst } from "@askstage/contract/validate";
import type { AskCore } from "../../src/core/index.ts";
import { ASK_ID, jsonOf, plainAsk, realSession } from "./helpers.ts";

// The tools over the real ask-core, with the user answering through the board's commands: a
// session without hooks, fetch after a revision, closing, and a wait that follows the ask's state.

const answerOf = (core: AskCore, askId: string, itemId: string, value: unknown, rev = 1) => {
  const outcome = core.boardCommand(askId, { kind: "answer", itemId, rev, value: value as never });
  if (!outcome.ok) throw new Error(`refused: ${outcome.refusal}`);
  return outcome.event;
};

describe("a session without hooks", () => {
  test("ask warns, and update, collect and fetch mark the ask unchecked", async () => {
    const { call, close } = await realSession();
    const asked = await call("ask", {
      askId: ASK_ID,
      items: [
        { id: "region", text: "Which region?" },
        { id: "rollout", text: "How do we roll out?" },
      ],
    });
    expect(asked.warnings).toEqual([{ code: "no-hooks", message: expect.any(String) }]);
    const updated = await call("update", {
      askId: ASK_ID,
      actions: [{ action: "change", item: { id: "rollout", text: "How do we roll it out?" } }],
    });
    expect(updated).toMatchObject({ askId: ASK_ID, state: "waiting", unchecked: true });
    expect(updated.applied).toEqual([{ action: "change", itemId: "rollout", rev: 2 }]);
    expect(validateAgainst(SCHEMA_IDS.updateResult, updated).ok).toBe(true);
    const collected = await call("collect", { asks: [{ askId: ASK_ID, after: asked.cursor }] });
    expect(collected.asks).toEqual([expect.objectContaining({ askId: ASK_ID, unchecked: true })]);
    const fetched = await call("fetch", { askId: ASK_ID, itemId: "rollout" });
    expect(fetched).toMatchObject({
      askId: ASK_ID,
      unchecked: true,
      item: { id: "rollout", rev: 2, state: "open" },
    });
    expect(validateAgainst(SCHEMA_IDS.fetchResult, fetched).ok).toBe(true);
    await close();
  });
});

describe("fetch over ask-core", () => {
  test("holds an item at its rev with its latest answer and that answer's cursor", async () => {
    const { core, call, close } = await realSession();
    await call("ask", plainAsk());
    // A change opens the item at rev 2; the user answers rev 2 after answering rev 1.
    answerOf(core, ASK_ID, "database", "PostgreSQL");
    await call("collect", { asks: [{ askId: ASK_ID, after: `${core.epoch}.0` }] });
    await call("update", {
      askId: ASK_ID,
      actions: [{ action: "change", item: { id: "database", text: "Which database, now?" } }],
    });
    const second = answerOf(core, ASK_ID, "database", "SQLite", 2);
    const fetched = (await call("fetch", { askId: ASK_ID, itemId: "database" })) as {
      state: string;
      item: { rev: number; state: string; content: unknown; answer: Record<string, unknown> };
    };
    expect(fetched.item).toMatchObject({
      rev: 2,
      state: "answered",
      content: { id: "database", text: "Which database, now?" },
    });
    expect(fetched.item.answer).toEqual({
      cursor: second.cursor,
      type: "answer",
      itemId: "database",
      rev: 2,
      who: "Paola Greco",
      when: expect.any(String),
      value: "SQLite",
    });
    expect(fetched.state).toBe("answered");
    // fetch raises no `received`: the answer is still undelivered on the board.
    const view = core.board(ASK_ID);
    expect(view?.state !== "discarded" && view?.items[0]?.delivered).toBe(false);
    await close();
  });

  test("an item opened again by a change has no answer until the user answers its new rev", async () => {
    const { core, call, close } = await realSession();
    await call("ask", plainAsk());
    answerOf(core, ASK_ID, "database", "PostgreSQL");
    await call("collect", { asks: [{ askId: ASK_ID, after: `${core.epoch}.0` }] });
    await call("update", {
      askId: ASK_ID,
      actions: [{ action: "change", item: { id: "database", text: "Again?" } }],
    });
    const fetched = (await call("fetch", { askId: ASK_ID, itemId: "database" })) as {
      item: Record<string, unknown>;
    };
    expect(fetched.item).toMatchObject({ rev: 2, state: "open" });
    expect(fetched.item).not.toHaveProperty("answer");
    await close();
  });

  test("a closed ask's item holds its answer as it was at the close", async () => {
    const { core, call, close } = await realSession();
    await call("ask", plainAsk());
    answerOf(core, ASK_ID, "database", "PostgreSQL");
    expect(await call("update", { askId: ASK_ID, actions: [{ action: "close" }] })).toMatchObject({
      state: "closed",
      applied: [{ action: "close" }],
    });
    const fetched = await call("fetch", { askId: ASK_ID, itemId: "database" });
    expect(fetched).toMatchObject({
      state: "closed",
      item: { state: "answered", answer: { value: "PostgreSQL" } },
    });
    expect(await call("update", { askId: ASK_ID, actions: [{ action: "close" }] })).toEqual({
      versions: RESULT_VERSIONS,
      epoch: core.epoch,
      askId: ASK_ID,
      outcome: "closed",
    });
    await close();
  });

  test("a deleted item is deleted, an item never held is unknown, whatever the ask's state", async () => {
    const { call, close } = await realSession();
    await call("ask", {
      askId: ASK_ID,
      items: [
        { id: "q1", text: "First?" },
        { id: "q2", text: "Second?" },
      ],
    });
    await call("update", { askId: ASK_ID, actions: [{ action: "delete", itemId: "q2" }] });
    expect(await call("fetch", { askId: ASK_ID, itemId: "q2" })).toMatchObject({
      outcome: "deleted",
      itemId: "q2",
    });
    expect(await call("fetch", { askId: ASK_ID, itemId: "q9" })).toMatchObject({
      outcome: "unknown-item",
      itemId: "q9",
    });
    await close();
  });

  test("a deleted item of an ask later discarded answers discarded, not deleted", async () => {
    const { core, call, close } = await realSession();
    await call("ask", {
      askId: ASK_ID,
      items: [
        { id: "q1", text: "First?" },
        { id: "q2", text: "Second?" },
      ],
    });
    await call("update", { askId: ASK_ID, actions: [{ action: "delete", itemId: "q2" }] });
    core.discardAll("session-exit");
    for (const itemId of ["q1", "q2"]) {
      expect(await call("fetch", { askId: ASK_ID, itemId })).toEqual({
        versions: RESULT_VERSIONS,
        epoch: core.epoch,
        askId: ASK_ID,
        outcome: "discarded",
      });
    }
    await close();
  });

  test("an ask from before a restart is discarded in update and fetch, never unknown", async () => {
    const { core, call, close } = await realSession();
    const askId = "sent-before-restart-k2m9";
    const typed = { versions: RESULT_VERSIONS, epoch: core.epoch, askId, outcome: "discarded" };
    expect(await call("update", { askId, actions: [{ action: "close" }] })).toEqual(typed);
    expect(await call("fetch", { askId, itemId: "database" })).toEqual(typed);
    await close();
  });
});

describe("a wait over ask-core", () => {
  const askId = "wait-states-k4p2";
  const item = (id: string) => ({ id, text: `${id}?` });
  type Entry = { state: string; cursor: string; events: { itemId?: string }[] };

  // An ask of q1 and q2, both answered and collected, and a collect waiting on q1 from there.
  const answeredThenWaiting = async () => {
    const opened = await realSession();
    const { core, client, call } = opened;
    const asked = await call("ask", { askId, items: [item("q1"), item("q2")] });
    answerOf(core, askId, "q1", "Yes");
    answerOf(core, askId, "q2", "Yes");
    const read = await call("collect", { asks: [{ askId, after: asked.cursor }] });
    const [entry] = read.asks as Entry[];
    expect(entry?.state).toBe("answered");
    let ended = false;
    const waited = client
      .callTool({
        name: "collect",
        arguments: { asks: [{ askId, after: entry?.cursor }], wait: { askId, itemId: "q1" } },
      })
      .finally(() => {
        ended = true;
      });
    await Bun.sleep(10);
    expect(ended).toBe(false);
    return { ...opened, waited, ended: () => ended };
  };

  test("an update that changes the state goes on; a command changing it back ends the wait", async () => {
    const { core, call, close, waited, ended } = await answeredThenWaiting();
    const added = { action: "add", item: item("q3"), after: "q2" };
    expect(await call("update", { askId, actions: [added] })).toMatchObject({
      state: "partly-answered",
    });
    await Bun.sleep(10);
    expect(ended()).toBe(false);
    answerOf(core, askId, "q3", "Yes");
    const [entry] = (jsonOf(await waited) as { asks: Entry[] }).asks;
    expect(entry?.state).toBe("answered");
    expect(entry?.events.map((event) => event.itemId)).toEqual(["q3"]);
    await close();
  });

  test("a command that leaves the state as the waiter last heard it does not end the wait", async () => {
    const { core, call, close, waited, ended } = await answeredThenWaiting();
    const actions = [
      { action: "add", item: item("q3"), after: "q2" },
      { action: "add", item: item("q4"), after: "q3" },
    ];
    expect(await call("update", { askId, actions })).toMatchObject({ state: "partly-answered" });
    answerOf(core, askId, "q3", "Yes");
    await Bun.sleep(10);
    expect(ended()).toBe(false);
    answerOf(core, askId, "q4", "Yes");
    const [entry] = (jsonOf(await waited) as { asks: Entry[] }).asks;
    expect(entry?.state).toBe("answered");
    expect(entry?.events.map((event) => event.itemId)).toEqual(["q3", "q4"]);
    await close();
  });

  test("the agent changing the waited item, which opens it again, ends the wait", async () => {
    const { call, close, waited } = await answeredThenWaiting();
    await call("update", {
      askId,
      actions: [{ action: "change", item: { id: "q1", text: "q1, reworded?" } }],
    });
    const json = jsonOf(await waited) as { outcome?: string; asks: Entry[] };
    expect(json.outcome).toBeUndefined();
    expect(json.asks[0]?.events).toEqual([]);
    expect(json.asks[0]?.state).toBe("partly-answered");
    await close();
  });

  test("a postponed item ends a wait on it at once, with outcome postponed", async () => {
    const { core, call, close } = await realSession();
    const asked = await call("ask", { askId, items: [item("q1"), item("q2")] });
    expect(core.boardCommand(askId, { kind: "postpone", itemId: "q1", rev: 1 }).ok).toBe(true);
    const read = await call("collect", { asks: [{ askId, after: asked.cursor }] });
    const [entry] = read.asks as Entry[];
    const waited = await call("collect", {
      asks: [{ askId, after: entry?.cursor }],
      wait: { askId, itemId: "q1" },
    });
    expect(waited).toMatchObject({ outcome: "postponed", asks: [{ state: "partly-answered" }] });
    await close();
  });
});
