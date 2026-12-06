import { describe, expect, test } from "bun:test";
import {
  act,
  CLOSE,
  created,
  createdPaged,
  DELIVERY,
  draft,
  draftNumber,
  openView,
  WHEN,
} from "./fakes.ts";

// The agent's update: actions applied in order to a copy of the ask, kept only when all apply. It
// appends no event; the subscribers hear the document, the state and the closing.

type Core = Awaited<ReturnType<typeof created>>["core"];
const ids = (core: Core, askId: string) =>
  openView(core.board(askId)).document.questions.map(({ id }) => id);
const questionOf = (core: Core, askId: string, id: string) =>
  openView(core.board(askId)).document.questions.find((question) => question.id === id);

describe("add, change and delete", () => {
  test("adds a question after another, at wording 1, heard as a document and a state change", async () => {
    const { core, askId, heard } = await created();
    const outcome = core.update({
      askId,
      actions: [
        {
          action: "add",
          question: { id: "budget", title: "Budget?", plain: { text: "How much?" } },
          after: "database",
        },
      ],
    });
    expect(outcome).toEqual({
      kind: "updated",
      askId,
      state: "waiting",
      applied: [{ action: "add", questionId: "budget", wording: 1 }],
    });
    expect(ids(core, askId)).toEqual(["database", "budget", "region"]);
    expect(heard).toEqual([
      { type: "document", askId },
      { type: "state", askId },
    ]);
  });

  test("an ID the ask holds, and an add after an unknown question, are refused", async () => {
    const { core, askId } = await created();
    const question = { id: "region", title: "R", plain: { text: "?" } };
    expect(core.update({ askId, actions: [{ action: "add", question }] })).toMatchObject({
      kind: "refused",
      index: 0,
      questionId: "region",
    });
    const after = core.update({
      askId,
      actions: [{ action: "add", question: { ...question, id: "x" }, after: "nope" }],
    });
    expect(after).toMatchObject({ kind: "refused", index: 0 });
  });

  test("a change raises the wording, keeps the fields it leaves out and replaces the plain form whole", async () => {
    const { core, askId } = await created();
    const outcome = core.update({
      askId,
      actions: [
        { action: "change", questionId: "database", title: "Which engine?" },
        { action: "change", questionId: "database", plain: { text: "Pick one" } },
      ],
    });
    expect(outcome).toMatchObject({
      kind: "updated",
      applied: [
        { action: "change", questionId: "database", wording: 2 },
        { action: "change", questionId: "database", wording: 3 },
      ],
    });
    expect(questionOf(core, askId, "database")).toEqual({
      id: "database",
      wording: 3,
      title: "Which engine?",
      topic: "Storage",
      plain: { text: "Pick one" },
    });
  });

  test("a change refused for its size changes nothing", async () => {
    const { core, askId } = await created();
    const outcome = core.update({
      askId,
      actions: [
        { action: "change", questionId: "region", plain: { text: "x".repeat(4_000) } },
        {
          action: "change",
          questionId: "region",
          plain: {
            text: "x".repeat(4_000),
            options: [1, 2, 3].map((n) => ({
              id: `o${n}`,
              label: "L",
              description: "d".repeat(3_000),
            })),
          },
        },
      ],
    });
    expect(outcome).toMatchObject({ kind: "refused", index: 1, questionId: "region" });
    expect(questionOf(core, askId, "region")?.wording).toBe(1);
  });

  test("a delete removes the question and its draft; the question is then told apart as deleted", async () => {
    const { core, askId } = await created();
    draft(core, askId, "region");
    expect(
      core.update({ askId, actions: [{ action: "delete", questionId: "region" }] }),
    ).toMatchObject({ kind: "updated", applied: [{ action: "delete", questionId: "region" }] });
    expect(ids(core, askId)).toEqual(["database"]);
    expect(draftNumber(core, askId, "region")).toBeUndefined();
    expect(core.question(askId, "region")).toEqual({
      kind: "deleted",
      askId,
      questionId: "region",
    });
    const change = core.update({
      askId,
      actions: [{ action: "change", questionId: "region", title: "R" }],
    });
    expect(change).toMatchObject({ kind: "refused", detail: 'the question "region" was deleted' });
    const missing = core.update({ askId, actions: [{ action: "delete", questionId: "nope" }] });
    expect(missing).toMatchObject({ kind: "refused", detail: 'the ask has no question "nope"' });
  });
});

describe("all or none", () => {
  test("a refused action leaves every earlier one unapplied, and nothing is heard", async () => {
    const { core, askId, heard } = await created();
    const outcome = core.update({
      askId,
      actions: [
        { action: "add", question: { id: "budget", title: "B", plain: { text: "?" } } },
        { action: "activity", text: "Thinking" },
        { action: "change", questionId: "missing", title: "M" },
      ],
    });
    expect(outcome).toMatchObject({ kind: "refused", index: 2, questionId: "missing" });
    expect(ids(core, askId)).toEqual(["database", "region"]);
    expect(openView(core.board(askId)).status.activity).toBe("");
    expect(heard).toEqual([]);
  });

  test("a page action reports the file and its revision", async () => {
    const { core, askId } = await createdPaged();
    const outcome = core.update({
      askId,
      actions: [{ action: "page", file: DELIVERY, questions: ["guarantee", "retries"] }],
    });
    expect(outcome).toMatchObject({ applied: [{ action: "page", file: DELIVERY, rev: 2 }] });
  });
});

describe("the agent's answer, reply and activity", () => {
  test("an answer recorded from the terminal: source terminal, the core's time, no event, heard as state", async () => {
    const { core, askId, heard } = await created();
    draft(core, askId, "region");
    heard.length = 0;
    const outcome = core.update({
      askId,
      actions: [{ action: "answer", questionId: "region", value: "eu-west", summary: "EU West" }],
    });
    expect(outcome).toMatchObject({
      kind: "updated",
      applied: [{ action: "answer", questionId: "region" }],
    });
    expect(heard).toEqual([{ type: "state", askId }]);
    expect(core.read(askId, `${core.epoch}.0`)).toMatchObject({ events: [] });
    expect(core.question(askId, "region")).toMatchObject({
      question: {
        status: "answered",
        answer: { value: "eu-west", summary: "EU West", source: "terminal", when: WHEN },
      },
    });
    expect(draftNumber(core, askId, "region")).toBeUndefined();
    expect(openView(core.board(askId)).status.questions[1]?.answer?.delivered).toBe(true);
  });

  test("a reply speaks first, or answers a chat message of this ask, and is shown in the thread", async () => {
    const { core, askId } = await created();
    const chat = act(core, askId, { kind: "chat", questionId: "region", text: "Which latency?" });
    const outcome = core.update({
      askId,
      actions: [
        { action: "reply", text: "I am reading the logs." },
        { action: "reply", questionId: "region", to: chat.cursor, text: "Under 50 ms." },
      ],
    });
    expect(outcome).toMatchObject({
      kind: "updated",
      applied: [{ action: "reply" }, { action: "reply", questionId: "region" }],
    });
    expect(openView(core.board(askId)).status.thread.slice(1)).toEqual([
      { from: "agent", text: "I am reading the logs.", when: WHEN },
      { from: "agent", text: "Under 50 ms.", when: WHEN, questionId: "region", to: chat.cursor },
    ]);
  });

  test("a reply's `to` must be the cursor of a chat message of this ask", async () => {
    const { core, askId } = await created();
    const postponed = act(core, askId, { kind: "postpone", questionId: "region" });
    const other = await created({ askId: "other-ask-z9q1" });
    const elsewhere = act(other.core, "other-ask-z9q1", { kind: "chat", text: "Hello" });
    for (const to of [postponed.cursor, `${core.epoch}.9`, elsewhere.cursor, `${core.epoch}.0`]) {
      expect(core.update({ askId, actions: [{ action: "reply", to, text: "Hi" }] })).toMatchObject({
        kind: "refused",
        index: 0,
      });
    }
    const sameCore = await core.ask({
      askId: "second-ask-k2",
      questions: [{ id: "q", title: "Q", plain: { text: "?" } }],
    });
    expect(sameCore.kind).toBe("created");
    const second = act(core, "second-ask-k2", { kind: "chat", text: "From the second ask" });
    expect(
      core.update({ askId, actions: [{ action: "reply", to: second.cursor, text: "Hi" }] }),
    ).toMatchObject({ kind: "refused" });
    expect(
      core.update({ askId, actions: [{ action: "reply", questionId: "nope", text: "Hi" }] }),
    ).toMatchObject({ kind: "refused", questionId: "nope" });
  });

  test("the activity line is set, and an empty text clears it", async () => {
    const { core, askId } = await created();
    core.update({ askId, actions: [{ action: "activity", text: "Reading the schema" }] });
    expect(openView(core.board(askId)).status.activity).toBe("Reading the schema");
    core.update({ askId, actions: [{ action: "activity", text: "" }] });
    expect(openView(core.board(askId)).status.activity).toBe("");
  });
});

describe("requests the core does not apply", () => {
  test("an invalid request, a closed ask and an ask this session does not hold are told apart", async () => {
    const { core, askId } = await created();
    expect(core.update({ askId, actions: [] }).kind).toBe("invalid");
    expect(core.update({ askId: "other", actions: [CLOSE] })).toEqual({
      kind: "discarded",
      askId: "other",
    });
    core.update({ askId, actions: [CLOSE] });
    expect(core.update({ askId, actions: [{ action: "activity", text: "x" }] })).toEqual({
      kind: "closed",
      askId,
    });
  });
});
