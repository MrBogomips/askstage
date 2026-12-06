import { describe, expect, test } from "bun:test";
import { act, answer, created } from "./fakes.ts";

describe("reading an ask's events", () => {
  test("returns the events after a cursor, the ask's state and its latest cursor", async () => {
    const { core, askId } = await created();
    answer(core, askId, "database");
    act(core, askId, { kind: "postpone", questionId: "region" });
    const outcome = core.read(askId, `${core.epoch}.0`);
    if (outcome.kind !== "events") throw new Error(outcome.kind);
    // A postponed question counts as settled: one answer and one postpone make the ask answered.
    expect(outcome.state).toBe("answered");
    expect(outcome.cursor).toBe(`${core.epoch}.2`);
    expect(outcome.events.map(({ type }) => type)).toEqual(["answer", "postponed"]);
    expect(outcome.groups).toHaveLength(2);
    const later = core.read(askId, `${core.epoch}.1`);
    expect(later.kind === "events" && later.events.map(({ cursor }) => cursor)).toEqual([
      `${core.epoch}.2`,
    ]);
  });

  test("reading does not raise the received watermark; markRead does, once, and is heard", async () => {
    const { core, askId, heard } = await created();
    answer(core, askId, "database");
    heard.length = 0;
    core.read(askId, `${core.epoch}.0`);
    expect(heard).toEqual([]);
    expect(core.markRead(askId, `${core.epoch}.1`)).toBe(true);
    expect(core.markRead(askId, `${core.epoch}.1`)).toBe(false);
    expect(heard).toEqual([{ type: "received", askId, cursor: `${core.epoch}.1` }]);
  });

  test("markRead never raises past the latest event", async () => {
    const { core, askId, heard } = await created();
    answer(core, askId, "database");
    heard.length = 0;
    core.markRead(askId, `${core.epoch}.9`);
    expect(heard).toEqual([{ type: "received", askId, cursor: `${core.epoch}.1` }]);
  });

  test("markRead of a cursor of another epoch or of an unknown ask is a bug, and throws", async () => {
    const { core, askId } = await created();
    expect(() => core.markRead(askId, "zzzzzzzz.1")).toThrow();
    expect(() => core.markRead("other", `${core.epoch}.0`)).toThrow();
  });

  test("a cursor of another epoch reports the ask discarded", async () => {
    const { core, askId } = await created();
    expect(core.read(askId, "zzzzzzzz.0")).toEqual({
      kind: "discarded",
      askId,
      cursor: "zzzzzzzz.0",
    });
  });

  test("a malformed cursor, an unknown ask (discarded: fail closed) and a cursor past the latest event are told apart", async () => {
    const { core, askId } = await created();
    expect(core.read(askId, "nonsense").kind).toBe("malformed");
    expect(core.read("other", `${core.epoch}.0`)).toEqual({
      kind: "discarded",
      askId: "other",
      cursor: `${core.epoch}.0`,
    });
    expect(core.read(askId, `${core.epoch}.5`)).toEqual({
      kind: "beyond",
      askId,
      cursor: `${core.epoch}.5`,
      latest: `${core.epoch}.0`,
    });
  });
});
