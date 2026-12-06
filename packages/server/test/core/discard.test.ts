import { describe, expect, test } from "bun:test";
import { GRACE_PERIOD_MS } from "@askstage/contract";
import { answer, askOf, CLOSE, created, fakeClock } from "./fakes.ts";

const withClock = async () => {
  const clock = fakeClock();
  return { ...(await created({}, { clock })), clock };
};

describe("discarding asks at session exit", () => {
  test("every open ask gains a final discarded event, heard before discardAll returns", async () => {
    const { core, askId, heard } = await created();
    expect(core.discardAll("session-exit")).toBe(1);
    const event = { cursor: `${core.epoch}.1`, type: "discarded", reason: "session-exit" };
    expect(heard).toEqual([
      { type: "appended", askId, events: [event as never] },
      { type: "discarded", askId, reason: "session-exit" },
    ]);
    expect(core.board(askId)).toEqual({ askId, state: "discarded" });
  });

  test("a closed ask is never discarded", async () => {
    const { core, askId } = await created();
    core.update({ askId, actions: [CLOSE] });
    expect(core.discardAll("session-exit")).toBe(0);
    expect(core.board(askId)?.state).toBe("closed");
  });

  test("after it, no ask is created", async () => {
    const { core } = await created();
    core.discardAll("session-exit");
    expect(await core.ask(askOf({ askId: "later-1" }))).toEqual({ kind: "ending" });
  });

  test("the tombstone keeps unacknowledged events readable, keeps its ID in use and forgets its questions", async () => {
    const { core, askId } = await created();
    answer(core, askId, "database");
    core.discardAll("session-exit");
    const outcome = core.read(askId, `${core.epoch}.0`);
    expect(outcome.kind === "events" && outcome.events.map(({ type }) => type)).toEqual([
      "answer",
      "discarded",
    ]);
    expect(core.question(askId, "database")).toEqual({ kind: "discarded", askId });
    expect(await core.ask(askOf())).toEqual({ kind: "in-use", askId });
    expect(core.update({ askId, actions: [CLOSE] })).toEqual({
      kind: "discarded",
      askId,
    });
  });

  test("the tombstone drops the events a read named as received", async () => {
    const { core, askId } = await created();
    answer(core, askId, "database");
    core.discardAll("session-exit");
    core.read(askId, `${core.epoch}.1`);
    const outcome = core.read(askId, `${core.epoch}.0`);
    expect(outcome.kind === "events" && outcome.events.map(({ type }) => type)).toEqual([
      "discarded",
    ]);
  });
});

describe("the grace timer", () => {
  test("is the contract's 120 seconds", () => {
    expect(GRACE_PERIOD_MS).toBe(120_000);
  });

  test("a reload that reconnects within the period keeps the ask open", async () => {
    const { core, askId, clock } = await withClock();
    core.connected(askId);
    core.disconnected(askId);
    expect(clock.pending).toBe(1);
    clock.advance(GRACE_PERIOD_MS - 1);
    core.connected(askId);
    expect(clock.pending).toBe(0);
    clock.advance(GRACE_PERIOD_MS * 2);
    expect(core.board(askId)?.state).toBe("waiting");
  });

  test("a closed tab: past the period the ask is discarded with board-closed", async () => {
    const { core, askId, clock, heard } = await withClock();
    core.connected(askId);
    core.disconnected(askId);
    clock.advance(GRACE_PERIOD_MS - 1);
    expect(heard).toEqual([]);
    clock.advance(1);
    const event = { cursor: `${core.epoch}.1`, type: "discarded", reason: "board-closed" };
    expect(heard).toEqual([
      { type: "appended", askId, events: [event as never] },
      { type: "discarded", askId, reason: "board-closed" },
    ]);
  });

  test("a takeover: the new tab connects before the old one closes, and no timer starts", async () => {
    const { core, askId, clock } = await withClock();
    core.connected(askId);
    core.connected(askId);
    core.disconnected(askId);
    expect(clock.pending).toBe(0);
    core.disconnected(askId);
    expect(clock.pending).toBe(1);
  });

  test("an ask never connected starts no timer", async () => {
    const { core, askId, clock } = await withClock();
    core.disconnected(askId);
    expect(clock.pending).toBe(0);
  });

  test("closing cancels a running timer, and a closed ask starts none", async () => {
    const { core, askId, clock } = await withClock();
    core.connected(askId);
    core.disconnected(askId);
    expect(clock.pending).toBe(1);
    core.update({ askId, actions: [CLOSE] });
    expect(clock.pending).toBe(0);
    core.connected(askId);
    core.disconnected(askId);
    expect(clock.pending).toBe(0);
    clock.advance(GRACE_PERIOD_MS * 2);
    expect(core.board(askId)?.state).toBe("closed");
  });
});

describe("a listener that throws", () => {
  test("is reported and does not stop the others", async () => {
    const { core, askId, heard, reported } = await created();
    core.subscribe(() => {
      throw new Error("boom");
    });
    answer(core, askId, "database");
    // The draft is heard as a state change, the send as the appended answer.
    expect(heard.map(({ type }) => type)).toEqual(["state", "appended"]);
    expect(reported).toHaveLength(2);
  });
});
