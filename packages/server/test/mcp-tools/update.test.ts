import { describe, expect, test } from "bun:test";
import { ERROR_TEXT_MAX_CHARS, RESULT_VERSIONS, SCHEMA_IDS } from "@askstage/contract";
import { validateAgainst } from "@askstage/contract/validate";
import type { AskCore, UpdateOutcome } from "../../src/core/index.ts";
import {
  ASK_ID,
  connect,
  depsWith,
  EPOCH,
  fakeCore,
  jsonOf,
  realSession,
  textOf,
} from "./helpers.ts";

const A = "checkout-plan-p8r3";

const call = async (outcome: UpdateOutcome | (() => UpdateOutcome), args: unknown) => {
  const requests: unknown[] = [];
  const core = fakeCore({
    update: (request) => {
      requests.push(request);
      return typeof outcome === "function" ? outcome() : outcome;
    },
  });
  const { deps, written } = depsWith(core);
  const { client, close } = await connect(deps);
  const result = await client.callTool({ name: "update", arguments: args as never });
  await close();
  return { result, requests, core, written };
};

const rewording = {
  askId: A,
  actions: [
    { action: "add", item: { id: "q4", text: "When?" } },
    { action: "change", item: { id: "q2", text: "Which database, for the EU?" } },
  ],
};

describe("updating an ask", () => {
  test("adding and changing: each item with its new rev, the ask's state, unchecked, no cursor", async () => {
    const applied = [
      { action: "add", itemId: "q4", rev: 1 },
      { action: "change", itemId: "q2", rev: 2 },
    ] as const;
    const { result, requests } = await call(
      { kind: "updated", askId: A, state: "partly-answered", applied },
      rewording,
    );
    expect(result.isError).toBeFalsy();
    const json = jsonOf(result);
    expect(json).toEqual({
      versions: RESULT_VERSIONS,
      epoch: EPOCH,
      askId: A,
      state: "partly-answered",
      applied,
      unchecked: true,
    });
    expect(validateAgainst(SCHEMA_IDS.updateResult, json).ok).toBe(true);
    expect(textOf(result)).not.toContain("cursor");
    expect(requests).toEqual([rewording]);
  });

  test("every action of a closing update is reported, in order", async () => {
    const applied = [
      { action: "add", itemId: "q4", rev: 1 },
      { action: "delete", itemId: "q1" },
      { action: "reply", itemId: "q2" },
      { action: "close" },
    ] as const;
    const { result } = await call({ kind: "updated", askId: A, state: "closed", applied }, {});
    const json = jsonOf(result);
    expect(json).toEqual({
      versions: RESULT_VERSIONS,
      epoch: EPOCH,
      askId: A,
      state: "closed",
      applied,
      unchecked: true,
    });
    expect(validateAgainst(SCHEMA_IDS.updateResult, json).ok).toBe(true);
  });

  test("touches nothing but update after the owner check: no read, no markRead", async () => {
    const { core } = await call(
      { kind: "updated", askId: A, state: "waiting", applied: [] },
      { askId: A, actions: [{ action: "close" }] },
    );
    expect(core.calls).toEqual(["bind", `ownerRefusal ${A}`, "update"]);
  });
});

describe("refused updates", () => {
  test("changing an answered item names the action, the item and its answer's cursor", async () => {
    const cursor = `${EPOCH}.2`;
    const { result } = await call(
      {
        kind: "refused",
        askId: A,
        index: 1,
        itemId: "q2",
        cursor,
        detail: `the user answered "q2" at cursor ${cursor}, which you have not collected; collect it first`,
      },
      rewording,
    );
    expect(result.isError).toBe(true);
    const text = textOf(result);
    expect(text).toContain("actions[1]");
    expect(text).toContain('"q2"');
    expect(text).toContain(cursor);
    expect(text).toContain("collect it first");
    expect(text).toContain("nothing was changed");
  });

  test("names the answer's cursor even when the reason does not", async () => {
    const { result } = await call(
      {
        kind: "refused",
        askId: A,
        index: 0,
        itemId: "q1",
        cursor: `${EPOCH}.7`,
        detail: "the item is answered",
      },
      rewording,
    );
    expect(textOf(result)).toContain(`${EPOCH}.7`);
  });

  test("a refusal without an item names the action only", async () => {
    const { result } = await call(
      {
        kind: "refused",
        askId: A,
        index: 2,
        detail: "no action may follow close in the same update",
      },
      rewording,
    );
    expect(result.isError).toBe(true);
    expect(textOf(result)).toContain("actions[2]");
    expect(textOf(result)).not.toContain(" on ");
  });

  test("stays under 4,000 characters, however long the reason", async () => {
    const { result } = await call(
      { kind: "refused", askId: A, index: 0, itemId: "q1", detail: "x".repeat(10_000) },
      rewording,
    );
    expect(textOf(result).length).toBeLessThan(ERROR_TEXT_MAX_CHARS);
  });

  test("a request outside the input format lists its problems", async () => {
    const { result } = await call(
      {
        kind: "invalid",
        problems: [
          {
            path: "/actions/0/itemId",
            field: "actions[0].itemId",
            expected: "an item ID",
            message: "actions[0].itemId must be an item ID",
          },
        ],
      },
      { askId: A, actions: [{ action: "delete", itemId: "" }] },
    );
    expect(result.isError).toBe(true);
    expect(textOf(result)).toStartWith("The update was not applied");
    expect(textOf(result)).toContain("actions[0].itemId must be an item ID");
  });
});

describe("closed and discarded asks", () => {
  test.each(["closed", "discarded"] as const)(
    "%s is a typed result, not an error",
    async (kind) => {
      const { result } = await call(
        { kind, askId: A },
        { askId: A, actions: [{ action: "close" }] },
      );
      expect(result.isError).toBeFalsy();
      const json = jsonOf(result);
      expect(json).toEqual({ versions: RESULT_VERSIONS, epoch: EPOCH, askId: A, outcome: kind });
      expect(validateAgainst(SCHEMA_IDS.updateOutcome, json).ok).toBe(true);
    },
  );

  test("a failure inside is an error, and stderr names only its class", async () => {
    const { result, written } = await call(() => {
      throw new Error(`update of ${A} failed`);
    }, rewording);
    expect(result.isError).toBe(true);
    expect(textOf(result)).toContain("failed inside");
    expect(written).toEqual(["askstage: update failed: Error"]);
  });
});

// The tool over the real ask-core, with the user answering through the board's commands.
describe("updates over ask-core", () => {
  const three = {
    askId: ASK_ID,
    items: [
      { id: "q1", text: "First?" },
      { id: "q2", text: "Second?" },
      { id: "q3", text: "Third?" },
    ],
  };

  const open = async () => {
    const session = await realSession();
    await session.call("ask", three);
    return session;
  };

  const orderOf = (core: AskCore) => {
    const view = core.board(ASK_ID);
    return view?.state === "discarded" ? [] : view?.document.items.map((i) => i.content.id);
  };

  const answer = (core: AskCore, itemId: string, rev = 1) => {
    const outcome = core.boardCommand(ASK_ID, { kind: "answer", itemId, rev, value: "yes" });
    if (!outcome.ok) throw new Error(`refused: ${outcome.detail}`);
    return outcome.event.cursor;
  };

  test("an item added after another lands there, at rev 1; a changed item takes the next rev", async () => {
    const { core, call, close } = await open();
    const updated = await call("update", {
      askId: ASK_ID,
      actions: [
        { action: "add", item: { id: "q4", text: "Fourth?" }, after: "q1" },
        { action: "change", item: { id: "q3", text: "Third, reworded?" } },
      ],
    });
    expect(updated).toEqual({
      versions: RESULT_VERSIONS,
      epoch: core.epoch,
      askId: ASK_ID,
      state: "waiting",
      applied: [
        { action: "add", itemId: "q4", rev: 1 },
        { action: "change", itemId: "q3", rev: 2 },
      ],
      unchecked: true,
    });
    expect(validateAgainst(SCHEMA_IDS.updateResult, updated).ok).toBe(true);
    expect(orderOf(core)).toEqual(["q1", "q4", "q2", "q3"]);
    await close();
  });

  test("an update is all or none: a refused action leaves every earlier one unapplied", async () => {
    const { core, callRaw, close } = await open();
    const result = await callRaw("update", {
      askId: ASK_ID,
      actions: [
        { action: "add", item: { id: "q5", text: "Fifth?" } },
        { action: "change", item: { id: "nowhere", text: "Missing" } },
      ],
    });
    expect(result.isError).toBe(true);
    const text = textOf(result);
    expect(text).toContain("actions[1]");
    expect(text).toContain('"nowhere"');
    expect(text).toContain("nothing was changed");
    expect(orderOf(core)).toEqual(["q1", "q2", "q3"]);
    await close();
  });

  test("changing or deleting an item the agent has not received the answer of is refused, with the answer's cursor", async () => {
    const { core, call, callRaw, close } = await open();
    const asked = await call("ask", three);
    const cursor = answer(core, "q2");
    for (const action of [
      { action: "change", item: { id: "q2", text: "Reworded" } },
      { action: "delete", itemId: "q2" },
    ]) {
      const refused = await callRaw("update", { askId: ASK_ID, actions: [action] });
      expect(refused.isError).toBe(true);
      expect(textOf(refused)).toContain("actions[0]");
      expect(textOf(refused)).toContain('"q2"');
      expect(textOf(refused)).toContain(cursor);
    }
    // Nothing changed: the item is still at rev 1 with its answer.
    const view = core.board(ASK_ID);
    expect(view?.state !== "discarded" && view?.items.find((i) => i.itemId === "q2")).toMatchObject(
      { rev: 1, state: "answered" },
    );
    // Once collected, the same change goes through and opens the item at its next rev.
    await call("collect", { asks: [{ askId: ASK_ID, after: asked.cursor }] });
    const changed = await call("update", {
      askId: ASK_ID,
      actions: [{ action: "change", item: { id: "q2", text: "Reworded" } }],
    });
    expect(changed.applied).toEqual([{ action: "change", itemId: "q2", rev: 2 }]);
    expect(changed.state).toBe("partly-answered");
    const after = core.board(ASK_ID);
    expect(
      after?.state !== "discarded" && after?.items.find((i) => i.itemId === "q2"),
    ).toMatchObject({ rev: 2, state: "open" });
    await close();
  });

  test("a deleted item's ID is never reused, and the last item cannot be deleted", async () => {
    const { core, callRaw, call, close } = await open();
    await call("update", { askId: ASK_ID, actions: [{ action: "delete", itemId: "q2" }] });
    const reused = await callRaw("update", {
      askId: ASK_ID,
      actions: [{ action: "add", item: { id: "q2", text: "Again" } }],
    });
    expect(reused.isError).toBe(true);
    expect(textOf(reused)).toContain("belonged to a deleted item");
    await call("update", { askId: ASK_ID, actions: [{ action: "delete", itemId: "q3" }] });
    const last = await callRaw("update", {
      askId: ASK_ID,
      actions: [{ action: "delete", itemId: "q1" }],
    });
    expect(last.isError).toBe(true);
    expect(textOf(last)).toContain("always holds an item");
    expect(orderOf(core)).toEqual(["q1"]);
    await close();
  });

  test("an item added after one the ask does not hold is refused", async () => {
    const { callRaw, close } = await open();
    const result = await callRaw("update", {
      askId: ASK_ID,
      actions: [{ action: "add", item: { id: "q9", text: "?" }, after: "nowhere" }],
    });
    expect(result.isError).toBe(true);
    expect(textOf(result)).toContain('no item "nowhere" to add after');
    await close();
  });

  test("no action may follow close; a closing update closes the ask", async () => {
    const { core, call, callRaw, close } = await open();
    const refused = await callRaw("update", {
      askId: ASK_ID,
      actions: [{ action: "close" }, { action: "add", item: { id: "q9", text: "?" } }],
    });
    expect(refused.isError).toBe(true);
    expect(textOf(refused)).toContain("actions[1]");
    expect(textOf(refused)).toContain("no action may follow close");
    expect(core.board(ASK_ID)?.state).toBe("waiting");
    const closed = await call("update", { askId: ASK_ID, actions: [{ action: "close" }] });
    expect(closed).toMatchObject({ state: "closed", applied: [{ action: "close" }] });
    expect(core.board(ASK_ID)?.state).toBe("closed");
    await close();
  });

  test("a reply must name a follow-up the user asked on that item", async () => {
    const { core, call, callRaw, close } = await open();
    const asked = core.boardCommand(ASK_ID, {
      kind: "follow-up",
      itemId: "q1",
      rev: 1,
      text: "Why?",
    });
    if (!asked.ok) throw new Error("follow-up refused");
    const followUp = asked.event.cursor;
    const wrong = await callRaw("update", {
      askId: ASK_ID,
      actions: [{ action: "reply", itemId: "q2", followUp, text: "Because." }],
    });
    expect(wrong.isError).toBe(true);
    expect(textOf(wrong)).toContain("is not the cursor of a follow-up");
    const replied = await call("update", {
      askId: ASK_ID,
      actions: [{ action: "reply", itemId: "q1", followUp, text: "Because." }],
    });
    expect(replied.applied).toEqual([{ action: "reply", itemId: "q1" }]);
    const view = core.board(ASK_ID);
    expect(view?.state !== "discarded" && view?.items[0]?.replies).toEqual([
      { followUp, text: "Because." },
    ]);
    await close();
  });

  test("a closed ask answers every later update with the typed closed result", async () => {
    const { core, call, close } = await open();
    await call("update", { askId: ASK_ID, actions: [{ action: "close" }] });
    expect(await call("update", { askId: ASK_ID, actions: [{ action: "close" }] })).toEqual({
      versions: RESULT_VERSIONS,
      epoch: core.epoch,
      askId: ASK_ID,
      outcome: "closed",
    });
    await close();
  });

  test("a discarded ask, and one from before a restart, answer discarded, never unknown", async () => {
    const { core, call, close } = await open();
    const typed = (askId: string) => ({
      versions: RESULT_VERSIONS,
      epoch: core.epoch,
      askId,
      outcome: "discarded",
    });
    core.discardAll("session-exit");
    expect(await call("update", { askId: ASK_ID, actions: [{ action: "close" }] })).toEqual(
      typed(ASK_ID),
    );
    const before = "sent-before-restart-k2m9";
    expect(await call("update", { askId: before, actions: [{ action: "close" }] })).toEqual(
      typed(before),
    );
    await close();
  });

  test("more actions than an update takes are refused naming the bound", async () => {
    const { callRaw, close } = await open();
    const actions = Array.from({ length: 51 }, (_, n) => ({
      action: "add",
      item: { id: `n${n}`, text: "?" },
    }));
    const result = await callRaw("update", { askId: ASK_ID, actions });
    expect(result.isError).toBe(true);
    expect(textOf(result)).toContain("a list of 1 to 50 actions");
    await close();
  });
});
