import { describe, expect, test } from "bun:test";
import { askStateOf } from "../../src/core/lifecycle/states.ts";
import { ASK_ID, act, answer, CLOSE, created, draft, openView } from "./fakes.ts";

// The ask's state is derived from its questions' states; only `closed` and `discarded` are stored.

describe("ask states, derived: the lifecycle as a table", () => {
  const live = { acted: true };
  const cases: [string, Parameters<typeof askStateOf>[0], string][] = [
    ["[*] → waiting: the ask", { acted: false, questions: ["open", "open"] }, "waiting"],
    [
      "waiting → partly-answered: a first answer",
      { ...live, questions: ["answered", "open"] },
      "partly-answered",
    ],
    [
      "waiting → partly-answered: a first decline",
      { ...live, questions: ["declined", "open"] },
      "partly-answered",
    ],
    [
      "waiting → partly-answered: a first postpone",
      { ...live, questions: ["postponed", "open"] },
      "partly-answered",
    ],
    [
      "waiting → partly-answered: an answer the agent records, which is no event",
      { acted: false, questions: ["answered", "open"] },
      "partly-answered",
    ],
    [
      "waiting → answered: the agent records the only answer",
      { acted: false, questions: ["answered"] },
      "answered",
    ],
    [
      "waiting → answered: every question answered or declined at once",
      { ...live, questions: ["answered", "declined"] },
      "answered",
    ],
    [
      "partly-answered → answered: the last open question answered or declined",
      { ...live, questions: ["answered", "declined", "answered"] },
      "answered",
    ],
    [
      "partly-answered → answered: the last open question deleted",
      { ...live, questions: ["answered"] },
      "answered",
    ],
    [
      "answered → partly-answered: the agent adds a question",
      { ...live, questions: ["answered", "answered", "open"] },
      "partly-answered",
    ],
    [
      "answered, with one postponed",
      { ...live, questions: ["answered", "answered", "postponed"] },
      "answered",
    ],
    // The state never claims more than the user has given: `answered` needs an answer or a decline.
    [
      "all questions postponed: partly-answered, since none is answered or declined",
      { ...live, questions: ["postponed", "postponed"] },
      "partly-answered",
    ],
    [
      "one declined, the rest postponed: answered",
      { ...live, questions: ["postponed", "declined", "postponed"] },
      "answered",
    ],
    [
      "no way back to waiting once acted",
      { ...live, questions: ["open", "open"] },
      "partly-answered",
    ],
    ["waiting → closed", { stored: "closed", acted: false, questions: ["open"] }, "closed"],
    [
      "partly-answered → closed",
      { stored: "closed", ...live, questions: ["answered", "open"] },
      "closed",
    ],
    ["waiting → discarded", { stored: "discarded", acted: false, questions: [] }, "discarded"],
    [
      "partly-answered → discarded",
      { stored: "discarded", ...live, questions: ["open"] },
      "discarded",
    ],
  ];

  test.each(cases)("%s", (_, input, state) => {
    expect(askStateOf(input)).toBe(state as never);
  });
});

describe("ask states through the user's commands and the agent's updates", () => {
  const statuses = (core: Awaited<ReturnType<typeof created>>["core"]) =>
    Object.fromEntries(
      openView(core.board(ASK_ID)).status.questions.map(({ id, status }) => [id, status]),
    );

  const withThird = async () => {
    const fixture = await created();
    fixture.core.update({
      askId: ASK_ID,
      actions: [
        {
          action: "add",
          question: { id: "budget", title: "Budget?", plain: { text: "How much?" } },
        },
      ],
    });
    return fixture;
  };

  test("waiting → partly-answered → answered as the user sends one answer, then the other", async () => {
    const { core } = await created();
    expect(core.board(ASK_ID)?.state).toBe("waiting");
    answer(core, ASK_ID, "database");
    expect(core.board(ASK_ID)?.state).toBe("partly-answered");
    answer(core, ASK_ID, "region");
    expect(core.board(ASK_ID)?.state).toBe("answered");
    expect(core.read(ASK_ID, `${core.epoch}.0`)).toMatchObject({ state: "answered" });
  });

  test("a draft, a chat message and a reply leave the ask waiting", async () => {
    const { core } = await created();
    draft(core, ASK_ID, "database");
    const chat = act(core, ASK_ID, { kind: "chat", text: "Which one?" });
    core.update({
      askId: ASK_ID,
      actions: [
        { action: "reply", to: chat.cursor, text: "The first." },
        { action: "activity", text: "Reading" },
      ],
    });
    expect(core.board(ASK_ID)?.state).toBe("waiting");
  });

  test("an answer the agent records leaves waiting, though no event was logged", async () => {
    const { core } = await created();
    core.update({
      askId: ASK_ID,
      actions: [{ action: "answer", questionId: "region", value: "eu-west", summary: "EU West" }],
    });
    expect(core.board(ASK_ID)?.state).toBe("partly-answered");
    expect(core.read(ASK_ID, `${core.epoch}.0`)).toMatchObject({ events: [] });
    answer(core, ASK_ID, "database");
    expect(core.board(ASK_ID)?.state).toBe("answered");
  });

  test("of three questions, two answered and one postponed: answered", async () => {
    const { core } = await withThird();
    answer(core, ASK_ID, "database");
    answer(core, ASK_ID, "region");
    act(core, ASK_ID, { kind: "postpone", questionId: "budget" });
    expect(statuses(core)).toEqual({
      database: "answered",
      region: "answered",
      budget: "postponed",
    });
    expect(core.board(ASK_ID)?.state).toBe("answered");
  });

  test("every question postponed: partly-answered, never answered", async () => {
    const { core } = await withThird();
    for (const questionId of ["database", "region", "budget"]) {
      act(core, ASK_ID, { kind: "postpone", questionId });
    }
    expect(core.board(ASK_ID)?.state).toBe("partly-answered");
    answer(core, ASK_ID, "region");
    expect(core.board(ASK_ID)?.state).toBe("answered");
  });

  test("a postponed question can still be answered or declined, and then it is final", async () => {
    const { core } = await created();
    act(core, ASK_ID, { kind: "postpone", questionId: "region" });
    expect(statuses(core).region).toBe("postponed");
    act(core, ASK_ID, { kind: "chat", questionId: "region", text: "Why?" });
    expect(statuses(core).region).toBe("postponed");
    answer(core, ASK_ID, "region");
    expect(statuses(core).region).toBe("answered");
    for (const command of [
      { kind: "postpone", questionId: "region" },
      { kind: "decline", questionId: "region" },
    ] as const) {
      expect(core.shellCommand(ASK_ID, command)).toMatchObject({ ok: false, refusal: "locked" });
    }
    expect(statuses(core).region).toBe("answered");
  });

  test("nothing leads back to waiting: a postponed question deleted, a question added", async () => {
    const { core } = await created();
    act(core, ASK_ID, { kind: "postpone", questionId: "region" });
    core.update({ askId: ASK_ID, actions: [{ action: "delete", questionId: "region" }] });
    expect(statuses(core)).toEqual({ database: "open" });
    expect(core.board(ASK_ID)?.state).toBe("partly-answered");
    core.update({
      askId: ASK_ID,
      actions: [{ action: "add", question: { id: "region", title: "R", plain: { text: "?" } } }],
    });
    expect(core.board(ASK_ID)?.state).toBe("partly-answered");
  });

  test("declines alone make the ask answered", async () => {
    const { core } = await created();
    act(core, ASK_ID, { kind: "decline", questionId: "database", reason: "no" });
    act(core, ASK_ID, { kind: "decline", questionId: "region" });
    expect(core.board(ASK_ID)?.state).toBe("answered");
  });

  test("closed and discarded are stored and stand over what the questions say", async () => {
    const closed = await created();
    answer(closed.core, ASK_ID, "database");
    closed.core.update({ askId: ASK_ID, actions: [CLOSE] });
    expect(closed.core.board(ASK_ID)?.state).toBe("closed");
    const discarded = await created();
    answer(discarded.core, ASK_ID, "database");
    discarded.core.discardAll("session-exit");
    expect(discarded.core.board(ASK_ID)).toEqual({ askId: ASK_ID, state: "discarded" });
  });
});
