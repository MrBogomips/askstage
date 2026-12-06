import { describe, expect, test } from "bun:test";
import { RESULT_VERSIONS, SCHEMA_IDS } from "@askstage/contract";
import { validateAgainst } from "@askstage/contract/validate";
import {
  ASK_ID,
  answerOnBoard,
  draftAnswer,
  jsonOf,
  plainAsk,
  plainQuestion,
  plainValue,
  realSession,
} from "./helpers.ts";

// The tools over the real ask-core, with the user acting through the shell's commands: a session
// without hooks, fetch after a rewording, closing, and a wait that follows the ask's state.

const closing = { action: "close", reason: "I have what I need." };

describe("a session without hooks", () => {
  test("ask warns, and update, collect and fetch mark the ask unchecked", async () => {
    const { call, close } = await realSession();
    const asked = await call("ask", {
      askId: ASK_ID,
      questions: [
        plainQuestion("region", "Which region?"),
        plainQuestion("rollout", "How do we roll out?"),
      ],
    });
    expect(asked.warnings).toEqual([{ code: "no-hooks", message: expect.any(String) }]);
    const updated = await call("update", {
      askId: ASK_ID,
      actions: [{ action: "change", questionId: "rollout", title: "How do we roll it out?" }],
    });
    expect(updated).toMatchObject({ askId: ASK_ID, state: "waiting", unchecked: true });
    expect(updated.applied).toEqual([{ action: "change", questionId: "rollout", wording: 2 }]);
    expect(validateAgainst(SCHEMA_IDS.updateResult, updated).ok).toBe(true);
    const collected = await call("collect", { asks: [{ askId: ASK_ID, after: asked.cursor }] });
    expect(collected.asks).toEqual([expect.objectContaining({ askId: ASK_ID, unchecked: true })]);
    const fetched = await call("fetch", { askId: ASK_ID, questionId: "rollout" });
    expect(fetched).toMatchObject({
      askId: ASK_ID,
      unchecked: true,
      question: { id: "rollout", wording: 2, title: "How do we roll it out?", status: "open" },
    });
    expect(validateAgainst(SCHEMA_IDS.fetchResult, fetched).ok).toBe(true);
    await close();
  });
});

describe("fetch over ask-core", () => {
  test("holds a question at its wording with the answer the user sent to it", async () => {
    const { core, call, close } = await realSession();
    await call("ask", plainAsk());
    // A change rewords the question at wording 2; the user answers that wording.
    await call("update", {
      askId: ASK_ID,
      actions: [{ action: "change", questionId: "database", title: "Which database, now?" }],
    });
    answerOnBoard(core, ASK_ID, "database", plainValue(["sqlite"]), "SQLite");
    const fetched = (await call("fetch", { askId: ASK_ID, questionId: "database" })) as {
      state: string;
      question: Record<string, unknown>;
    };
    expect(fetched.question).toMatchObject({
      id: "database",
      wording: 2,
      title: "Which database, now?",
      status: "answered",
    });
    expect(fetched.question.answer).toEqual({
      value: { options: ["sqlite"], text: "" },
      summary: "SQLite",
      source: "plain",
      when: expect.any(String),
    });
    expect(fetched.state).toBe("answered");
    // fetch raises no `received`: the answer is still undelivered on the board.
    const view = core.board(ASK_ID);
    expect(view?.state !== "discarded" && view?.status.questions[0]?.answer?.delivered).toBe(false);
    await close();
  });

  test("a question the user only drafted has no answer, and fetch never returns the draft", async () => {
    const { core, call, close } = await realSession();
    await call("ask", plainAsk());
    expect(draftAnswer(core, ASK_ID, "database").ok).toBe(true);
    const fetched = (await call("fetch", { askId: ASK_ID, questionId: "database" })) as {
      question: Record<string, unknown>;
    };
    expect(fetched.question).toMatchObject({ wording: 1, status: "open" });
    expect(fetched.question).not.toHaveProperty("answer");
    expect(fetched.question).not.toHaveProperty("draft");
    await close();
  });

  test("a closed ask's question holds its answer as it was at the close", async () => {
    const { core, call, close } = await realSession();
    await call("ask", plainAsk());
    answerOnBoard(core, ASK_ID, "database");
    expect(await call("update", { askId: ASK_ID, actions: [closing] })).toMatchObject({
      state: "closed",
      applied: [{ action: "close" }],
    });
    const fetched = await call("fetch", { askId: ASK_ID, questionId: "database" });
    expect(fetched).toMatchObject({
      state: "closed",
      question: { status: "answered", answer: { value: plainValue(), summary: "PostgreSQL" } },
    });
    expect(await call("update", { askId: ASK_ID, actions: [closing] })).toEqual({
      versions: RESULT_VERSIONS,
      epoch: core.epoch,
      askId: ASK_ID,
      outcome: "closed",
    });
    await close();
  });

  test("a deleted question is deleted, a question never held is unknown, whatever the ask's state", async () => {
    const { call, close } = await realSession();
    await call("ask", {
      askId: ASK_ID,
      questions: [plainQuestion("q1", "First?"), plainQuestion("q2", "Second?")],
    });
    await call("update", { askId: ASK_ID, actions: [{ action: "delete", questionId: "q2" }] });
    expect(await call("fetch", { askId: ASK_ID, questionId: "q2" })).toMatchObject({
      outcome: "deleted",
      questionId: "q2",
    });
    expect(await call("fetch", { askId: ASK_ID, questionId: "q9" })).toMatchObject({
      outcome: "unknown-question",
      questionId: "q9",
    });
    await close();
  });

  test("a deleted question of an ask later discarded answers discarded, not deleted", async () => {
    const { core, call, close } = await realSession();
    await call("ask", {
      askId: ASK_ID,
      questions: [plainQuestion("q1", "First?"), plainQuestion("q2", "Second?")],
    });
    await call("update", { askId: ASK_ID, actions: [{ action: "delete", questionId: "q2" }] });
    core.discardAll("session-exit");
    for (const questionId of ["q1", "q2"]) {
      expect(await call("fetch", { askId: ASK_ID, questionId })).toEqual({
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
    expect(await call("update", { askId, actions: [closing] })).toEqual(typed);
    expect(await call("fetch", { askId, questionId: "database" })).toEqual(typed);
    await close();
  });
});

describe("a wait over ask-core", () => {
  const askId = "wait-states-k4p2";
  const question = (id: string) => plainQuestion(id, `${id}?`);
  type Entry = { state: string; cursor: string; events: { questionId?: string }[] };

  // An ask of q1 and q2, both answered and collected, and a collect waiting on q1 from there.
  const answeredThenWaiting = async () => {
    const opened = await realSession();
    const { core, client, call } = opened;
    const asked = await call("ask", { askId, questions: [question("q1"), question("q2")] });
    answerOnBoard(core, askId, "q1");
    answerOnBoard(core, askId, "q2");
    const read = await call("collect", { asks: [{ askId, after: asked.cursor }] });
    const [entry] = read.asks as Entry[];
    expect(entry?.state).toBe("answered");
    let ended = false;
    const waited = client
      .callTool({
        name: "collect",
        arguments: { asks: [{ askId, after: entry?.cursor }], wait: { askId, questionId: "q1" } },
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
    const added = { action: "add", question: question("q3"), after: "q2" };
    expect(await call("update", { askId, actions: [added] })).toMatchObject({
      state: "partly-answered",
    });
    await Bun.sleep(10);
    expect(ended()).toBe(false);
    answerOnBoard(core, askId, "q3");
    const [entry] = (jsonOf(await waited) as { asks: Entry[] }).asks;
    expect(entry?.state).toBe("answered");
    expect(entry?.events.map((event) => event.questionId)).toEqual(["q3"]);
    await close();
  });

  test("a command that leaves the state as the waiter last heard it does not end the wait", async () => {
    const { core, call, close, waited, ended } = await answeredThenWaiting();
    const actions = [
      { action: "add", question: question("q3"), after: "q2" },
      { action: "add", question: question("q4"), after: "q3" },
    ];
    expect(await call("update", { askId, actions })).toMatchObject({ state: "partly-answered" });
    answerOnBoard(core, askId, "q3");
    await Bun.sleep(10);
    expect(ended()).toBe(false);
    answerOnBoard(core, askId, "q4");
    const [entry] = (jsonOf(await waited) as { asks: Entry[] }).asks;
    expect(entry?.state).toBe("answered");
    expect(entry?.events.map((event) => event.questionId)).toEqual(["q3", "q4"]);
    await close();
  });

  test("the agent recording the waited question's answer, which appends no event, ends the wait", async () => {
    const { client, call, close } = await realSession();
    const asked = await call("ask", { askId, questions: [question("q1"), question("q2")] });
    const waited = client.callTool({
      name: "collect",
      arguments: { asks: [{ askId, after: asked.cursor }], wait: { askId, questionId: "q1" } },
    });
    await Bun.sleep(10);
    await call("update", {
      askId,
      actions: [{ action: "answer", questionId: "q1", value: "Yes", summary: "Yes" }],
    });
    const json = jsonOf(await waited) as { outcome?: string; asks: Entry[] };
    expect(json.outcome).toBeUndefined();
    expect(json.asks[0]?.events).toEqual([]);
    expect(json.asks[0]?.state).toBe("partly-answered");
    await close();
  });

  test("a postponed question ends a wait on it at once, with outcome postponed", async () => {
    const { core, call, close } = await realSession();
    const asked = await call("ask", { askId, questions: [question("q1"), question("q2")] });
    expect(core.shellCommand(askId, { kind: "postpone", questionId: "q1" }).ok).toBe(true);
    const read = await call("collect", { asks: [{ askId, after: asked.cursor }] });
    const [entry] = read.asks as Entry[];
    const waited = await call("collect", {
      asks: [{ askId, after: entry?.cursor }],
      wait: { askId, questionId: "q1" },
    });
    expect(waited).toMatchObject({ outcome: "postponed", asks: [{ state: "partly-answered" }] });
    await close();
  });
});
