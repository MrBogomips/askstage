import { describe, expect, test } from "bun:test";
import { BOARD_PROTOCOL_VERSION, THREAD_WINDOW } from "@askstage/contract";
import { validateBoardMessage } from "@askstage/contract/validate";
import { created, createdPaged, draft, openView, tryAnswer } from "./fakes.ts";

// What ask-core shows the shell of an ask: the declaration as `document`, and as `status` every
// question's state, its answer, its draft, the thread's latest messages and the activity line.

const version = BOARD_PROTOCOL_VERSION;

describe("the view", () => {
  test("holds the document and the status, each a valid board-protocol message once versioned", async () => {
    const { core, askId } = await createdPaged();
    draft(core, askId, "guarantee", "At least once", { summary: "At least once" });
    tryAnswer(core, askId, "retention", { options: ["d7"], text: "" }, "7 days");
    core.shellCommand(askId, { kind: "chat", text: "Why both?", questionId: "retries" });
    core.update({ askId, actions: [{ action: "activity", text: "Reading the code" }] });
    const view = openView(core.board(askId));
    expect(Object.keys(view).sort()).toEqual(["askId", "document", "state", "status"]);
    expect(view.document.questions.map(({ id }) => id)).toEqual([
      "guarantee",
      "retries",
      "rollout",
      "retention",
    ]);
    expect(view.status.state).toBe(view.state);
    expect(view.status.activity).toBe("Reading the code");
    const board = validateBoardMessage("toPage", {
      version,
      type: "board",
      document: view.document,
    });
    expect(board.ok ? "ok" : board.problems).toBe("ok");
    const state = validateBoardMessage("toPage", { version, type: "state", ...view.status });
    expect(state.ok ? "ok" : state.problems).toBe("ok");
  });

  test("a closed ask's view says how it closed, and its status still validates", async () => {
    const { core, askId } = await created();
    draft(core, askId, "database");
    core.shellCommand(askId, { kind: "close" });
    const view = openView(core.board(askId));
    expect(view).toMatchObject({ state: "closed", closed: "user" });
    expect(view.status.closed).toMatchObject({ by: "user", discardedDrafts: 1 });
    expect(validateBoardMessage("toPage", { version, type: "state", ...view.status }).ok).toBe(
      true,
    );
  });
});

describe("the thread", () => {
  test(`shows the latest ${THREAD_WINDOW} messages`, async () => {
    const { core, askId } = await created();
    for (let n = 1; n <= THREAD_WINDOW + 10; n += 1) {
      expect(core.shellCommand(askId, { kind: "chat", text: `message ${n}` }).ok).toBe(true);
    }
    const { thread } = openView(core.board(askId)).status;
    expect(thread).toHaveLength(THREAD_WINDOW);
    expect(thread[0]?.text).toBe("message 11");
    expect(thread.at(-1)?.text).toBe(`message ${THREAD_WINDOW + 10}`);
  });

  test("a user's message carries its cursor and a read flag that follows what the agent received", async () => {
    const { core, askId } = await created();
    core.shellCommand(askId, { kind: "chat", text: "First" });
    core.shellCommand(askId, { kind: "chat", text: "Second" });
    const before = openView(core.board(askId)).status.thread;
    expect(before.map(({ read }) => read)).toEqual([false, false]);
    const [first, second] = before;
    if (first?.cursor === undefined || second?.cursor === undefined) throw new Error("no cursor");
    expect(core.markRead(askId, first.cursor)).toBe(true);
    expect(openView(core.board(askId)).status.thread.map(({ read }) => read)).toEqual([
      true,
      false,
    ]);
    core.update({ askId, actions: [{ action: "reply", text: "Noted.", to: second.cursor }] });
    core.markRead(askId, second.cursor);
    const after = openView(core.board(askId)).status.thread;
    expect(after.map(({ from, read }) => [from, read])).toEqual([
      ["user", true],
      ["user", true],
      ["agent", undefined],
    ]);
    expect(after[2]).not.toHaveProperty("cursor");
    expect(after[2]).toMatchObject({ text: "Noted.", to: second.cursor });
  });
});
