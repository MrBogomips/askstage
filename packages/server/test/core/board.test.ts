import { describe, expect, test } from "bun:test";
import { ANSWER_VALUE_MAX_CHARS } from "@askstage/contract";
import { validateAgainst } from "@askstage/contract/validate";
import { answerOf, created, openView, WHEN } from "./fakes.ts";

describe("the board's commands", () => {
  test("an answer is appended as one event, stamped with the core's clock and who answers", async () => {
    const { core, askId, heard } = await created();
    const outcome = core.boardCommand(askId, {
      kind: "answer",
      itemId: "database",
      rev: 1,
      value: { choice: "PostgreSQL" },
      summary: "PostgreSQL",
    });
    const event = {
      cursor: `${core.epoch}.1`,
      itemId: "database",
      rev: 1,
      who: "Ada Lovelace",
      when: WHEN,
      type: "answer",
      value: { choice: "PostgreSQL" },
      summary: "PostgreSQL",
    };
    expect(outcome).toEqual({ ok: true, event: event as never });
    expect(heard).toEqual([{ type: "appended", askId, events: [event as never] }]);
    expect(validateAgainst("urn:askstage:output:answer-event", event).ok).toBe(true);
  });

  test("answering one item of two makes the ask partly answered, both makes it answered", async () => {
    const { core, askId } = await created();
    core.boardCommand(askId, answerOf("database"));
    expect(core.board(askId)?.state).toBe("partly-answered");
    core.boardCommand(askId, answerOf("region", "eu-west"));
    expect(core.board(askId)?.state).toBe("answered");
  });

  test("decline, postpone and follow-up append their own events", async () => {
    const { core, askId } = await created();
    const declined = core.boardCommand(askId, {
      kind: "decline",
      itemId: "database",
      rev: 1,
      note: "Not mine to decide",
    });
    const postponed = core.boardCommand(askId, { kind: "postpone", itemId: "region", rev: 1 });
    const followUp = core.boardCommand(askId, {
      kind: "follow-up",
      itemId: "region",
      rev: 1,
      text: "Which latency matters?",
    });
    expect(declined.ok && declined.event).toMatchObject({
      type: "declined",
      note: "Not mine to decide",
    });
    expect(postponed.ok && postponed.event.type).toBe("postponed");
    expect(followUp.ok && followUp.event).toMatchObject({
      type: "follow-up",
      text: "Which latency matters?",
    });
    for (const outcome of [declined, postponed, followUp]) {
      if (!outcome.ok) throw new Error("refused");
      expect(validateAgainst("urn:askstage:output:event", outcome.event).ok).toBe(true);
    }
    const view = openView(core.board(askId));
    expect(view.items.map(({ state }) => state)).toEqual(["declined", "postponed"]);
  });

  test("an answered item takes no other answer, decline or postpone at that revision", async () => {
    const { core, askId } = await created();
    core.boardCommand(askId, answerOf("database"));
    for (const command of [
      answerOf("database", "SQLite"),
      { kind: "decline", itemId: "database", rev: 1 } as const,
      { kind: "postpone", itemId: "database", rev: 1 } as const,
    ]) {
      expect(core.boardCommand(askId, command)).toMatchObject({ ok: false, refusal: "not-open" });
    }
  });

  test("a follow-up is taken on an answered item", async () => {
    const { core, askId } = await created();
    core.boardCommand(askId, answerOf("database"));
    const outcome = core.boardCommand(askId, {
      kind: "follow-up",
      itemId: "database",
      rev: 1,
      text: "Why?",
    });
    expect(outcome.ok).toBe(true);
  });

  test("postpones alone never make the ask answered", async () => {
    const { core, askId } = await created();
    core.boardCommand(askId, { kind: "postpone", itemId: "database", rev: 1 });
    core.boardCommand(askId, { kind: "postpone", itemId: "region", rev: 1 });
    expect(core.board(askId)?.state).toBe("partly-answered");
  });

  test("a postponed item can still be answered", async () => {
    const { core, askId } = await created();
    core.boardCommand(askId, { kind: "postpone", itemId: "database", rev: 1 });
    expect(core.boardCommand(askId, answerOf("database")).ok).toBe(true);
    expect(openView(core.board(askId)).items[0]?.state).toBe("answered");
  });

  test("an unknown item, a stale revision and an oversize value are refused, appending nothing", async () => {
    const { core, askId, heard } = await created();
    expect(core.boardCommand(askId, answerOf("nope"))).toMatchObject({
      ok: false,
      refusal: "unknown-item",
    });
    expect(core.boardCommand(askId, answerOf("database", "x", 2))).toMatchObject({
      ok: false,
      refusal: "stale-rev",
    });
    const big = "x".repeat(ANSWER_VALUE_MAX_CHARS + 1);
    expect(core.boardCommand(askId, answerOf("database", big))).toMatchObject({
      ok: false,
      refusal: "too-large",
    });
    expect(heard).toEqual([]);
    expect(core.board(askId)?.state).toBe("waiting");
  });

  test("an ask this session does not hold is refused", async () => {
    const { core } = await created();
    expect(core.boardCommand("other", answerOf())).toMatchObject({
      ok: false,
      refusal: "unknown-ask",
    });
  });

  test("a closed ask takes no command", async () => {
    const { core, askId } = await created();
    core.update({ askId, actions: [{ action: "close" }] });
    expect(core.boardCommand(askId, answerOf())).toMatchObject({ ok: false, refusal: "not-open" });
  });

  test("the board view marks an answer delivered once the agent has received it", async () => {
    const { core, askId } = await created();
    core.boardCommand(askId, answerOf("database"));
    expect(openView(core.board(askId)).items[0]).toMatchObject({ delivered: false });
    core.markRead(askId, `${core.epoch}.1`);
    expect(openView(core.board(askId)).items[0]).toMatchObject({ delivered: true });
  });
});
