import { describe, expect, test } from "bun:test";
import { REPLIES_MAX } from "@askstage/contract";
import { answerOf, created, openView } from "./fakes.ts";

const ids = (core: Awaited<ReturnType<typeof created>>["core"], askId: string) =>
  openView(core.board(askId)).document.items.map(({ content }) => content.id);

describe("the agent's update", () => {
  test("adds an item after another, at revision 1, and is heard as a document change", async () => {
    const { core, askId, heard } = await created();
    const outcome = core.update({
      askId,
      actions: [{ action: "add", item: { id: "budget", text: "Budget?" }, after: "database" }],
    });
    expect(outcome).toEqual({
      kind: "updated",
      askId,
      state: "waiting",
      applied: [{ action: "add", itemId: "budget", rev: 1 }],
    });
    expect(ids(core, askId)).toEqual(["database", "budget", "region"]);
    expect(heard).toEqual([{ type: "document", askId }]);
  });

  test("a change raises the revision and reopens the item, once its answer was received", async () => {
    const { core, askId } = await created();
    core.boardCommand(askId, answerOf("database"));
    core.markRead(askId, `${core.epoch}.1`);
    const outcome = core.update({
      askId,
      actions: [{ action: "change", item: { id: "database", text: "Which database, really?" } }],
    });
    expect(outcome).toMatchObject({ kind: "updated", applied: [{ action: "change", rev: 2 }] });
    const view = openView(core.board(askId));
    expect(view.items[0]).toMatchObject({ itemId: "database", rev: 2, state: "open" });
    expect(view.document.items[0]?.content).toEqual({
      id: "database",
      text: "Which database, really?",
    });
    expect(core.boardCommand(askId, answerOf("database", 1, 1))).toMatchObject({
      refusal: "stale-rev",
    });
  });

  test("a change or delete is refused while the item holds an answer the agent has not received", async () => {
    const { core, askId } = await created();
    core.boardCommand(askId, answerOf("database"));
    const cursor = `${core.epoch}.1`;
    for (const action of [
      { action: "change", item: { id: "database" } } as const,
      { action: "delete", itemId: "database" } as const,
    ]) {
      expect(core.update({ askId, actions: [action] })).toMatchObject({
        kind: "refused",
        index: 0,
        itemId: "database",
        cursor,
      });
    }
  });

  test("a postponed item can be changed without collecting first", async () => {
    const { core, askId } = await created();
    core.boardCommand(askId, { kind: "postpone", itemId: "database", rev: 1 });
    const outcome = core.update({
      askId,
      actions: [{ action: "change", item: { id: "database" } }],
    });
    expect(outcome.kind).toBe("updated");
  });

  test("is all or none: a refused action leaves every earlier one unapplied", async () => {
    const { core, askId, heard } = await created();
    const outcome = core.update({
      askId,
      actions: [
        { action: "add", item: { id: "budget" } },
        { action: "change", item: { id: "missing" } },
      ],
    });
    expect(outcome).toMatchObject({ kind: "refused", index: 1, itemId: "missing" });
    expect(ids(core, askId)).toEqual(["database", "region"]);
    expect(heard).toEqual([]);
  });

  test("a deleted ID is never reused, and the last item cannot be deleted", async () => {
    const { core, askId } = await created();
    expect(core.update({ askId, actions: [{ action: "delete", itemId: "region" }] }).kind).toBe(
      "updated",
    );
    expect(core.fullValue(askId, "region")).toEqual({ kind: "deleted", askId, itemId: "region" });
    expect(
      core.update({ askId, actions: [{ action: "add", item: { id: "region" } }] }),
    ).toMatchObject({ kind: "refused", index: 0 });
    expect(
      core.update({ askId, actions: [{ action: "delete", itemId: "database" }] }),
    ).toMatchObject({ kind: "refused", index: 0, itemId: "database" });
  });

  test("a duplicate add and an add after an unknown item are refused", async () => {
    const { core, askId } = await created();
    expect(core.update({ askId, actions: [{ action: "add", item: { id: "region" } }] }).kind).toBe(
      "refused",
    );
    expect(
      core.update({ askId, actions: [{ action: "add", item: { id: "x" }, after: "nope" }] }).kind,
    ).toBe("refused");
  });

  test("a reply answers a follow-up the user asked on that item, and is shown on the board", async () => {
    const { core, askId, heard } = await created();
    const followUp = core.boardCommand(askId, {
      kind: "follow-up",
      itemId: "region",
      rev: 1,
      text: "Which latency matters?",
    });
    if (!followUp.ok) throw new Error("refused");
    heard.length = 0;
    const cursor = followUp.event.cursor;
    const outcome = core.update({
      askId,
      actions: [{ action: "reply", itemId: "region", followUp: cursor, text: "Under 50 ms." }],
    });
    expect(outcome).toMatchObject({
      kind: "updated",
      applied: [{ action: "reply", itemId: "region" }],
    });
    expect(heard).toEqual([{ type: "state", askId }]);
    expect(openView(core.board(askId)).items[1]?.replies).toEqual([
      { followUp: cursor, text: "Under 50 ms." },
    ]);
  });

  test(`an item holds at most ${REPLIES_MAX} replies: one more is refused`, async () => {
    const { core, askId } = await created();
    const replyTo = () => {
      const followUp = core.boardCommand(askId, {
        kind: "follow-up",
        itemId: "region",
        rev: 1,
        text: "And?",
      });
      if (!followUp.ok) throw new Error("refused");
      return core.update({
        askId,
        actions: [
          { action: "reply", itemId: "region", followUp: followUp.event.cursor, text: "Ok" },
        ],
      });
    };
    for (let at = 0; at < REPLIES_MAX; at += 1) expect(replyTo().kind).toBe("updated");
    const outcome = replyTo();
    expect(outcome).toMatchObject({ kind: "refused", index: 0 });
    expect(JSON.stringify(outcome)).toContain(`at most ${REPLIES_MAX} replies`);
    expect(openView(core.board(askId)).items[1]?.replies).toHaveLength(REPLIES_MAX);
  });

  test("a reply to a cursor that is not a follow-up on the item is refused", async () => {
    const { core, askId } = await created();
    core.boardCommand(askId, answerOf("database"));
    const outcome = core.update({
      askId,
      actions: [{ action: "reply", itemId: "database", followUp: `${core.epoch}.1`, text: "Hi" }],
    });
    expect(outcome).toMatchObject({ kind: "refused", index: 0 });
  });

  test("close closes the ask, is heard, and no action may follow it", async () => {
    const { core, askId, heard } = await created();
    expect(
      core.update({
        askId,
        actions: [{ action: "close" }, { action: "delete", itemId: "region" }],
      }),
    ).toMatchObject({ kind: "refused", index: 1 });
    expect(core.update({ askId, actions: [{ action: "close" }] })).toMatchObject({
      kind: "updated",
      state: "closed",
    });
    expect(heard).toEqual([{ type: "closed", askId, reason: "agent" }]);
    expect(openView(core.board(askId)).closed).toBe("agent");
    expect(core.update({ askId, actions: [{ action: "close" }] })).toEqual({
      kind: "closed",
      askId,
    });
  });

  test("an invalid request, and an ask this session does not hold, are told apart", async () => {
    const { core } = await created();
    expect(core.update({ askId: "pick-db-x7k2", actions: [] }).kind).toBe("invalid");
    expect(core.update({ askId: "other", actions: [{ action: "close" }] })).toEqual({
      kind: "discarded",
      askId: "other",
    });
  });
});
