import { describe, expect, test } from "bun:test";
import {
  ANSWER_VALUE_MAX_CHARS,
  type FetchItem,
  ITEM_MAX_CHARS,
  RESULT_MAX_CHARS,
  RESULT_VERSIONS,
  SCHEMA_IDS,
  SUMMARY_MAX_CHARS,
} from "@askstage/contract";
import { validateAgainst } from "@askstage/contract/validate";
import type { FullValue } from "../../src/core/index.ts";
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

// Fetching an item, and the typed results for a closed, discarded or deleted one, against a fake
// core.

const A = "checkout-plan-p8r3";
const item: FetchItem = {
  id: "region",
  rev: 2,
  state: "answered",
  content: { id: "region", text: "Which region?", options: ["EU", "US"] },
  answer: {
    cursor: `${EPOCH}.3`,
    type: "answer",
    itemId: "region",
    rev: 2,
    who: "Sara Conti",
    when: "2026-10-31T14:05:12Z",
    value: "EU",
    summary: "EU",
  },
};

const holding = (value: FullValue) => fakeCore({ fullValue: () => value });

const fetcher = async (core: ReturnType<typeof fakeCore>) => {
  const { deps, written } = depsWith(core);
  const { client, close } = await connect(deps);
  const call = (args: unknown) => client.callTool({ name: "fetch", arguments: args as never });
  return { call, close, written };
};

describe("fetching an item", () => {
  test("returns the item as ask-core holds it, unchecked, and reads or marks nothing", async () => {
    const core = holding({ kind: "item", askId: A, state: "partly-answered", item });
    const { call, close } = await fetcher(core);
    const result = await call({ askId: A, itemId: item.id });
    expect(result.isError).toBeFalsy();
    const json = jsonOf(result);
    expect(json).toEqual({
      versions: RESULT_VERSIONS,
      epoch: EPOCH,
      askId: A,
      state: "partly-answered",
      item,
      unchecked: true,
    });
    expect(validateAgainst(SCHEMA_IDS.fetchResult, json).ok).toBe(true);
    // The call is bound and its owner checked first; then the item is read.
    expect(core.calls).toEqual(["bind", `ownerRefusal ${A}`, `fullValue ${A} ${item.id}`]);
    await close();
  });

  test("an open item has no answer, a declined one carries the decline", async () => {
    const open: FetchItem = { id: "payment", rev: 1, state: "open", content: { id: "payment" } };
    const declined: FetchItem = {
      id: "rollout",
      rev: 1,
      state: "declined",
      content: { id: "rollout" },
      answer: {
        cursor: `${EPOCH}.4`,
        type: "declined",
        itemId: "rollout",
        rev: 1,
        who: "Sara Conti",
        when: "2026-10-31T14:06:00Z",
        note: "Not our call",
      },
    };
    for (const held of [open, declined]) {
      const { call, close } = await fetcher(
        holding({ kind: "item", askId: A, state: "partly-answered", item: held }),
      );
      const json = jsonOf(await call({ askId: A, itemId: held.id })) as { item: FetchItem };
      expect(json.item).toEqual(held);
      expect(validateAgainst(SCHEMA_IDS.fetchResult, json).ok).toBe(true);
      await close();
    }
  });

  test("a closed ask's item is fetched with the ask's state", async () => {
    const { call, close } = await fetcher(
      holding({ kind: "item", askId: A, state: "closed", item }),
    );
    expect(jsonOf(await call({ askId: A, itemId: item.id }))).toMatchObject({
      state: "closed",
      item,
    });
    await close();
  });

  test("an item the ask never held is the typed outcome unknown-item, not an error", async () => {
    const { call, close } = await fetcher(
      holding({ kind: "missing", askId: A, itemId: "billing" }),
    );
    const result = await call({ askId: A, itemId: "billing" });
    expect(result.isError).toBeFalsy();
    const json = jsonOf(result);
    expect(json).toEqual({
      versions: RESULT_VERSIONS,
      epoch: EPOCH,
      askId: A,
      outcome: "unknown-item",
      itemId: "billing",
      unchecked: true,
    });
    expect(validateAgainst(SCHEMA_IDS.fetchOutcome, json).ok).toBe(true);
    await close();
  });

  test("a deleted item is the typed outcome deleted, naming the ask and the item, not an error", async () => {
    const core = holding({ kind: "deleted", askId: A, itemId: "analytics" });
    const { call, close } = await fetcher(core);
    const result = await call({ askId: A, itemId: "analytics" });
    expect(result.isError).toBeFalsy();
    const json = jsonOf(result);
    // An ask with no agent record is unchecked, so the outcome carries the mark.
    expect(json).toEqual({
      versions: RESULT_VERSIONS,
      epoch: EPOCH,
      askId: A,
      itemId: "analytics",
      outcome: "deleted",
      unchecked: true,
    });
    expect(validateAgainst(SCHEMA_IDS.fetchOutcome, json).ok).toBe(true);
    await close();
  });

  test("a deleted item of an ask with an owner carries no unchecked mark", async () => {
    const core = fakeCore({
      owners: { [A]: { ownerKey: "a1" } },
      fullValue: (askId, itemId) => ({ kind: "deleted", askId, itemId }),
    });
    const { call, close } = await fetcher(core);
    const json = jsonOf(await call({ askId: A, itemId: "analytics" }));
    expect(json).toEqual({
      versions: RESULT_VERSIONS,
      epoch: EPOCH,
      askId: A,
      itemId: "analytics",
      outcome: "deleted",
    });
    expect(validateAgainst(SCHEMA_IDS.fetchOutcome, json).ok).toBe(true);
    await close();
  });

  test("another agent's ask is refused by the owner check before any deleted", async () => {
    const core = fakeCore({
      refusals: { [A]: "other-owner" },
      fullValue: (askId, itemId) => ({ kind: "deleted", askId, itemId }),
    });
    const { call, close } = await fetcher(core);
    const result = await call({ askId: A, itemId: "analytics" });
    expect(result.isError).toBe(true);
    expect(textOf(result)).toContain("belongs to another agent");
    expect(textOf(result)).not.toContain("deleted");
    expect(core.calls).toEqual(["bind", `ownerRefusal ${A}`]);
    await close();
  });

  test("a discarded ask, or one this session does not hold, is a typed discarded result", async () => {
    const { call, close } = await fetcher(holding({ kind: "discarded", askId: A }));
    const result = await call({ askId: A, itemId: item.id });
    expect(result.isError).toBeFalsy();
    const json = jsonOf(result);
    expect(json).toEqual({
      versions: RESULT_VERSIONS,
      epoch: EPOCH,
      askId: A,
      outcome: "discarded",
    });
    expect(validateAgainst(SCHEMA_IDS.fetchOutcome, json).ok).toBe(true);
    await close();
  });

  test.each([
    [{ askId: A, itemId: item.id, continuation: "abc" }, "continuation"],
    [{ askId: A }, "itemId"],
    [{ itemId: item.id }, "askId"],
    [{ askId: A, itemId: "not an id!" }, "itemId"],
  ])(
    "a request outside the envelope (%j) is refused naming %s, before ask-core is asked",
    async (args, field) => {
      const core = holding({ kind: "item", askId: A, state: "waiting", item });
      const { call, close } = await fetcher(core);
      const result = await call(args);
      expect(result.isError).toBe(true);
      expect(textOf(result)).toStartWith("The fetch request was refused");
      expect(textOf(result)).toContain(field);
      expect(core.calls).toEqual([]);
      await close();
    },
  );

  test("a failure inside is an error, and stderr names only its class", async () => {
    const core = fakeCore({
      fullValue: () => {
        throw new Error(`fetch of ${A} failed`);
      },
    });
    const { call, close, written } = await fetcher(core);
    const result = await call({ askId: A, itemId: item.id });
    expect(result.isError).toBe(true);
    expect(textOf(result)).toContain("failed inside");
    expect(written).toEqual(["askstage: fetch failed: Error"]);
    await close();
  });
});

describe("the largest item and the largest answer", () => {
  // An item of the size bound, written with the characters JSON escapes at the most.
  const largestItem = () => {
    const base = JSON.stringify({ id: "plan", text: "" }).length;
    return { id: "plan", text: "\u0001".repeat(Math.floor((ITEM_MAX_CHARS - base) / 6)) };
  };
  const largestValue = () => "\u0001".repeat((ANSWER_VALUE_MAX_CHARS - 2) / 6);

  const fetched = async (content: { id: string; text: string }, value: string) => {
    const { core, call, callRaw, close } = await realSession();
    await call("ask", { askId: ASK_ID, items: [content] });
    const answered = core.boardCommand(ASK_ID, {
      kind: "answer",
      itemId: "plan",
      rev: 1,
      value,
      summary: '"'.repeat(SUMMARY_MAX_CHARS),
    });
    expect(answered.ok).toBe(true);
    const result = await callRaw("fetch", { askId: ASK_ID, itemId: "plan" });
    await close();
    return result;
  };

  test("the largest item with a small answer comes back whole in one result", async () => {
    const content = largestItem();
    expect(JSON.stringify(content).length).toBeLessThanOrEqual(ITEM_MAX_CHARS);
    const result = await fetched(content, "EU");
    expect(result.isError).toBeFalsy();
    expect(textOf(result).length).toBeLessThan(RESULT_MAX_CHARS);
    const json = jsonOf(result) as { item: FetchItem };
    expect(json.item.content).toEqual(content);
    expect(json).not.toHaveProperty("continuation");
    expect(validateAgainst(SCHEMA_IDS.fetchResult, json).ok).toBe(true);
  });

  test("a small item with the largest answer comes back whole in one result", async () => {
    const value = largestValue();
    const result = await fetched({ id: "plan", text: "Which?" }, value);
    expect(result.isError).toBeFalsy();
    expect(textOf(result).length).toBeLessThan(RESULT_MAX_CHARS);
    const json = jsonOf(result) as { item: FetchItem };
    expect(json.item.answer).toMatchObject({ type: "answer", value });
    expect(validateAgainst(SCHEMA_IDS.fetchResult, json).ok).toBe(true);
  });

  test("the largest item with the largest answer comes back whole in one result", async () => {
    const content = largestItem();
    const value = largestValue();
    const result = await fetched(content, value);
    expect(result.isError).toBeFalsy();
    expect(textOf(result).length).toBeLessThan(RESULT_MAX_CHARS);
    const json = jsonOf(result) as { item: FetchItem };
    expect(json.item.content).toEqual(content);
    expect(json.item.answer).toMatchObject({ type: "answer", value });
    expect(validateAgainst(SCHEMA_IDS.fetchResult, json).ok).toBe(true);
  });
});
