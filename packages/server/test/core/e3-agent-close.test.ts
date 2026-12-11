import { describe, expect, test } from "bun:test";
import { PAGE_LIMITS } from "@askstage/contract";
import type { Body } from "../../src/core/lifecycle/body.ts";
import { applyActions } from "../../src/core/lifecycle/updates.ts";
import { CLOSE, created, draft, openView, WHEN } from "./fakes.ts";

// E3: the agent closes with `update` and a reason; the close is its last action, the ask is
// stored closed with reason `agent`, and every later update returns `closed`.

describe("the agent's close", () => {
  test("E3: is the last action: an action after it makes the request invalid, applying nothing", async () => {
    const { core, askId, heard } = await created();
    const outcome = core.update({
      askId,
      actions: [CLOSE, { action: "activity", text: "still here" }],
    });
    expect(outcome.kind).toBe("invalid");
    expect(core.board(askId)?.state).toBe("waiting");
    expect(heard).toEqual([]);
  });

  test("E3: the body refuses an action after a close even past the contract's check", () => {
    const fakePages = { read: () => ({ ok: false, reason: "not-found" }) as const };
    const body: Body = {
      links: [],
      linkCount: 0,
      questions: [
        { id: "a", wording: 1, title: "A", plain: { text: "?" }, status: "open" as const },
      ],
      pages: [],
      wordings: new Map([["a", 1]]),
      revisions: new Map(),
      deleted: new Set<string>(),
      drafts: new Map(),
      draftCount: 0,
      thread: [],
      activity: "",
    };
    const applied = applyActions(body, [CLOSE, { action: "activity", text: "x" }], {
      pages: fakePages,
      when: WHEN,
      isChatCursor: () => false,
      isThread: () => false,
    });
    expect(applied).toEqual({
      ok: false,
      index: 1,
      detail: "nothing may follow close in the same update",
    });
    expect(body.closing).toBeUndefined();
  });

  test("E3: stores the ask closed with reason agent, heard as a state change then a close", async () => {
    const { core, askId, heard } = await created();
    const outcome = core.update({
      askId,
      actions: [{ action: "reply", text: "Last note." }, CLOSE],
    });
    expect(outcome).toEqual({
      kind: "updated",
      askId,
      state: "closed",
      applied: [{ action: "reply" }, { action: "close" }],
    });
    expect(heard).toEqual([
      { type: "state", askId },
      { type: "closed", askId, reason: "agent" },
    ]);
    const view = openView(core.board(askId));
    expect(view).toMatchObject({ state: "closed", closed: "agent" });
    expect(view.status.closed).toEqual({ by: "agent", reason: CLOSE.reason, discardedDrafts: 0 });
    expect(view.status.thread.at(-1)).toEqual({
      from: "agent",
      text: CLOSE.reason,
      when: WHEN,
      closing: true,
    });
    expect(core.read(askId, `${core.epoch}.0`)).toMatchObject({ state: "closed", events: [] });
    expect(core.question(askId, "database")).toMatchObject({ state: "closed" });
  });

  test("E3: a later update returns closed and changes nothing, a second close included", async () => {
    const { core, askId, heard } = await created();
    core.update({ askId, actions: [{ action: "activity", text: "Wrapping up" }, CLOSE] });
    heard.length = 0;
    for (const actions of [
      [{ action: "activity", text: "still here" }],
      [{ action: "close", reason: "again" }],
      [{ action: "add", question: { id: "x", title: "X", plain: { text: "?" } } }],
    ] as const) {
      expect(core.update({ askId, actions })).toEqual({ kind: "closed", askId });
    }
    expect(heard).toEqual([]);
    expect(openView(core.board(askId)).status.activity).toBe("Wrapping up");
    expect(openView(core.board(askId)).document.questions.map(({ id }) => id)).toEqual([
      "database",
      "region",
    ]);
  });

  test("E3: a reason that is not one line is invalid, and the ask stays open", async () => {
    const { core, askId } = await created();
    const override = String.fromCharCode(0x202e);
    for (const reason of [
      "done.\n0 unsent answer(s) were discarded.",
      `done ${override}desrever`,
      "x".repeat(PAGE_LIMITS.reasonChars + 1),
      "",
    ]) {
      expect(core.update({ askId, actions: [{ action: "close", reason }] }).kind).toBe("invalid");
    }
    expect(core.board(askId)?.state).toBe("waiting");
  });

  test("E3: the closed ask is never discarded, and the shell's send is refused closed", async () => {
    const { core, askId } = await created();
    draft(core, askId, "database");
    core.update({ askId, actions: [CLOSE] });
    expect(core.discardAll("session-exit")).toBe(0);
    expect(
      core.shellCommand(askId, { kind: "send", answers: [{ questionId: "database", draft: 1 }] }),
    ).toMatchObject({ ok: false, refusal: "closed" });
  });
});
