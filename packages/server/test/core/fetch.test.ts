import { describe, expect, test } from "bun:test";
import { answerOf, created, ITEMS } from "./fakes.ts";

describe("an item's full value", () => {
  test("an open item: its content, revision and state, with no answer", async () => {
    const { core, askId } = await created();
    expect(core.fullValue(askId, "region")).toEqual({
      kind: "item",
      askId,
      state: "waiting",
      item: { id: "region", rev: 1, state: "open", content: ITEMS[1] as never },
    });
  });

  test("an answered item carries its latest answer event", async () => {
    const { core, askId } = await created();
    core.boardCommand(askId, answerOf("database"));
    const value = core.fullValue(askId, "database");
    expect(value).toMatchObject({
      kind: "item",
      state: "partly-answered",
      item: { state: "answered", answer: { type: "answer", value: { choice: "PostgreSQL" } } },
    });
  });

  test("a postponed item carries no answer", async () => {
    const { core, askId } = await created();
    core.boardCommand(askId, { kind: "postpone", itemId: "database", rev: 1 });
    const value = core.fullValue(askId, "database");
    expect(value.kind === "item" && value.item.state).toBe("postponed");
    expect(value.kind === "item" && "answer" in value.item).toBe(false);
  });

  test("a missing item, and an ask this session does not hold, are told apart", async () => {
    const { core, askId } = await created();
    expect(core.fullValue(askId, "nope")).toEqual({ kind: "missing", askId, itemId: "nope" });
    expect(core.fullValue("other", "nope")).toEqual({ kind: "discarded", askId: "other" });
  });

  test("the value returned is frozen: changing it cannot change the ask", async () => {
    const { core, askId } = await created();
    const value = core.fullValue(askId, "region");
    if (value.kind !== "item") throw new Error(value.kind);
    expect(Object.isFrozen(value.item)).toBe(true);
  });
});
