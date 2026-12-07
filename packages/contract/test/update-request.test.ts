import { describe, expect, test } from "bun:test";
import { PAGE_LIMITS, PAGES_FOLDER, SCHEMA_IDS } from "../src/index.ts";
import {
  type RequestProblem,
  validateAgainst,
  validateFetchRequest,
  validateUpdateRequest,
} from "../src/validate.ts";

// The update request: actions applied in order, each holding only the fields its kind names; a
// refusal names the action's index. What depends on the ask as it is (an unknown or final question)
// is ask-core's. And the fetch request.
const question = (id: string, members: Record<string, unknown> = {}) => ({
  id,
  title: `Question ${id}`,
  plain: { text: `Question ${id}?` },
  ...members,
});

const ACTIONS = {
  add: { action: "add", question: question("q4"), after: "q2" },
  change: { action: "change", questionId: "q2", title: "Which region?" },
  delete: { action: "delete", questionId: "q3" },
  page: { action: "page", file: `${PAGES_FOLDER}/delivery.html`, questions: ["q1", "q2"] },
  answer: {
    action: "answer",
    questionId: "q5",
    value: { options: [], text: "EU only" },
    summary: "EU only",
  },
  reply: { action: "reply", questionId: "q2", to: "k3x9.4", text: "Because of the GDPR rule." },
  activity: { action: "activity", text: "Reading the delivery spec" },
  feedback: {
    action: "feedback",
    kind: "bug",
    title: "Send hides on a short window",
    environment: "Askstage 1.0.0 · a harness 2.1 · Firefox 140 · macOS 26 · local",
    happened: "Send moved below the edge.",
    expected: "Send stays in view.",
    steps: "Make the window 400 px high.",
  },
  close: { action: "close", reason: "I have what I need." },
} as const;

const update = (...actions: readonly object[]) => ({ askId: "checkout-plan-p8r3", actions });

const problemsOf = (value: unknown): readonly RequestProblem[] => {
  const checked = validateUpdateRequest(value);
  return checked.ok ? [] : checked.problems;
};
const only = (value: unknown): RequestProblem => {
  const problems = problemsOf(value);
  expect(problems).toHaveLength(1);
  return problems[0] as RequestProblem;
};

describe("the update request", () => {
  test("a request of every action, in order, passes, and passes the update schema", () => {
    const value = update(...Object.values(ACTIONS));
    expect(validateUpdateRequest(value)).toEqual({ ok: true, value: value as never });
    expect(validateAgainst(SCHEMA_IDS.update, value).ok).toBe(true);
  });

  test.each(Object.entries(ACTIONS))("a lone %s action passes", (_, action) => {
    expect(validateUpdateRequest(update(action)).ok).toBe(true);
  });

  test("the optional fields may be left out: add without after, reply without question or cursor", () => {
    for (const action of [
      { action: "add", question: question("q4") },
      { action: "reply", text: "Hello." },
      { action: "change", questionId: "q2" },
      { action: "activity", text: "" },
    ]) {
      expect({ action, ok: validateUpdateRequest(update(action)).ok }).toEqual({
        action,
        ok: true,
      });
    }
  });

  test.each([
    ["add", { ...ACTIONS.add, questionId: "q4" }, "questionId"],
    ["change", { ...ACTIONS.change, question: question("q2") }, "question"],
    ["delete", { ...ACTIONS.delete, title: "x" }, "title"],
    ["page", { ...ACTIONS.page, html: "<p>" }, "html"],
    ["answer", { ...ACTIONS.answer, source: "page" }, "source"],
    ["reply", { ...ACTIONS.reply, followUp: "k3x9.4" }, "followUp"],
    ["activity", { ...ACTIONS.activity, questionId: "q1" }, "questionId"],
    ["close", { ...ACTIONS.close, questionId: "q1" }, "questionId"],
    ["feedback", { ...ACTIONS.feedback, questionId: "q1" }, "questionId"],
  ])(
    "a %s action with a field it does not use is refused, naming the action's index",
    (_, action, field) => {
      const problem = only(update(ACTIONS.delete, action));
      expect(problem).toMatchObject({ path: `/actions/1/${field}`, field: `actions[1].${field}` });
      expect(problem.message).toStartWith(`actions[1].${field} is not accepted`);
    },
  );

  test.each([
    ["no action", { questionId: "q1" }, "is required"],
    ["an action the request does not define", { action: "approve", questionId: "q1" }, "must be"],
    ["an action that is not text", { action: 7 }, "must be"],
    ["reopen, which does not exist", { action: "reopen", questionId: "q1" }, "must be"],
    // D2: an inherited name is no action (no look-up on a prototype).
    ["constructor", { action: "constructor", questionId: "q1" }, "must be"],
    ["__proto__", { action: "__proto__", questionId: "q1" }, "must be"],
    ["toString", { action: "toString", questionId: "q1" }, "must be"],
  ])("%s is refused at the action's action field", (_, action, says) => {
    const problem = only(update(ACTIONS.delete, action));
    expect(problem).toMatchObject({ path: "/actions/1/action", field: "actions[1].action" });
    expect(problem.message).toContain(says);
    expect(problem.expected).toContain('"add"');
  });

  test.each([
    ["a null after", { ...ACTIONS.add, after: null }, "after"],
    ["an after that is no ID", { ...ACTIONS.add, after: "q 2" }, "after"],
    ["a malformed questionId", { ...ACTIONS.delete, questionId: "q 3" }, "questionId"],
    ["a to that is no cursor", { ...ACTIONS.reply, to: "4" }, "to"],
    ["an empty reply", { ...ACTIONS.reply, text: "" }, "text"],
    ["a reply of 2,001 characters", { ...ACTIONS.reply, text: "r".repeat(2_001) }, "text"],
    ["an activity of 121 characters", { ...ACTIONS.activity, text: "a".repeat(121) }, "text"],
    ["an activity on two lines", { ...ACTIONS.activity, text: "one\ntwo" }, "text"],
    ["a close without its reason", { action: "close" }, "reason"],
    ["a reason of 501 characters", { ...ACTIONS.close, reason: "r".repeat(501) }, "reason"],
    ["a reason on two lines", { ...ACTIONS.close, reason: "Done.\nBye." }, "reason"],
    ["an answer without its summary", { ...ACTIONS.answer, summary: undefined }, "summary"],
    ["a summary on two lines", { ...ACTIONS.answer, summary: "EU\nonly" }, "summary"],
    ["a summary of 201 characters", { ...ACTIONS.answer, summary: "s".repeat(201) }, "summary"],
    ["a page outside the pages folder", { ...ACTIONS.page, file: "page.html" }, "file"],
    ["a page with no question", { ...ACTIONS.page, questions: [] }, "questions"],
    ["a page listing a question twice", { ...ACTIONS.page, questions: ["q1", "q1"] }, "questions"],
    ["a change of title on two lines", { ...ACTIONS.change, title: "a\nb" }, "title"],
    ["a question that is not an object", { ...ACTIONS.add, question: "x" }, "question"],
  ])("%s is refused, naming the action's index and the field", (_, action, field) => {
    const value = JSON.parse(JSON.stringify(update(action)));
    expect(only(value)).toMatchObject({
      path: `/actions/0/${field}`,
      field: `actions[0].${field}`,
    });
  });

  test("the limits at the boundary pass", () => {
    for (const action of [
      { ...ACTIONS.reply, text: "r".repeat(2_000) },
      { ...ACTIONS.activity, text: "a".repeat(120) },
      { ...ACTIONS.close, reason: "r".repeat(500) },
      { ...ACTIONS.answer, summary: "s".repeat(200) },
    ]) {
      expect({ action: action.action, ok: validateUpdateRequest(update(action)).ok }).toEqual({
        action: action.action,
        ok: true,
      });
    }
  });

  test("E7: an answer's value over the limits, or not plain JSON, is refused", () => {
    let deep: unknown = 0;
    for (let level = 0; level <= PAGE_LIMITS.valueDepth; level += 1) deep = [deep];
    for (const [value, says] of [
      ["x".repeat(PAGE_LIMITS.valueChars), "more than"],
      [deep, "nested deeper"],
    ] as const) {
      const problem = only(update({ ...ACTIONS.answer, value }));
      expect(problem).toMatchObject({ path: "/actions/0/value", field: "actions[0].value" });
      expect(problem.message).toContain(says);
    }
    const fits = "x".repeat(PAGE_LIMITS.valueChars - 2);
    expect(validateUpdateRequest(update({ ...ACTIONS.answer, value: fits })).ok).toBe(true);
  });

  test("an added question must have an ID and a title, and follows the ask's rules", () => {
    const problem = only(
      update({ action: "add", question: { title: "no id", plain: { text: "Q?" } } }),
    );
    expect(problem).toMatchObject({
      path: "/actions/0/question/id",
      field: "actions[0].question.id",
      message: expect.stringContaining("is required"),
    });
    expect(
      only(update({ action: "add", question: question("q4", { title: "a\tb" }) })),
    ).toMatchObject({
      path: "/actions/0/question/title",
      questionId: "q4",
    });
    const big = question("big", {
      plain: {
        text: "x".repeat(4_000),
        options: [
          { id: "o", label: "L", description: "d".repeat(4_000) },
          { id: "p", label: "L", description: "d".repeat(4_000) },
        ],
      },
    });
    expect(only(update({ action: "add", question: big }))).toMatchObject({
      path: "/actions/0/question",
      field: "actions[0].question",
      message: expect.stringContaining("more than the 12000 allowed"),
    });
  });

  test("E3: close is the last action of its update", () => {
    expect(validateUpdateRequest(update(ACTIONS.reply, ACTIONS.close)).ok).toBe(true);
    const problem = only(update(ACTIONS.close, ACTIONS.reply));
    expect(problem).toMatchObject({ path: "/actions/0/action" });
    expect(problem.message).toContain("nothing may follow it");
  });

  test.each([
    ["no actions", { askId: "a", actions: [] }, "/actions"],
    ["no ask ID", { actions: [ACTIONS.close] }, "/askId"],
    ["an unknown field", { ...update(ACTIONS.close), versions: {} }, "/versions"],
  ])("a request with %s is refused", (_, value, path) => {
    expect(problemsOf(value).map((problem) => problem.path)).toEqual([path]);
  });

  test("at most 50 actions", () => {
    const actions = (count: number) =>
      update(...Array.from({ length: count }, () => ACTIONS.activity));
    expect(validateUpdateRequest(actions(PAGE_LIMITS.actions)).ok).toBe(true);
    expect(problemsOf(actions(PAGE_LIMITS.actions + 1)).map((problem) => problem.path)).toEqual([
      "/actions",
    ]);
  });

  test("a request that is not an object is refused", () => {
    expect(only(null)).toMatchObject({ path: "/", field: "(the request)" });
  });

  test("problems come in document order, each naming its action", () => {
    const value = update(
      { ...ACTIONS.delete, title: "x" },
      { action: "approve" },
      { ...ACTIONS.reply, text: "" },
    );
    expect(problemsOf(value).map((problem) => problem.field)).toEqual([
      "actions[0].title",
      "actions[1].action",
      "actions[2].text",
    ]);
  });
});

describe("the fetch request", () => {
  const ok = { askId: "checkout-plan-p8r3", questionId: "q2" };

  test("a request of the approved shape passes", () => {
    expect(validateFetchRequest(ok)).toEqual({ ok: true, value: ok });
  });

  test.each([
    ["no question", { askId: ok.askId }, "/questionId"],
    ["no ask", { questionId: ok.questionId }, "/askId"],
    ["a malformed question ID", { ...ok, questionId: "q 2" }, "/questionId"],
    ["an item ID, which questions replaced", { ...ok, itemId: "q2" }, "/itemId"],
    ["an unknown field", { ...ok, page: 2 }, "/page"],
  ])("%s is refused, naming the field", (_, request, path) => {
    const checked = validateFetchRequest(request);
    expect(checked.ok ? [] : checked.problems.map((problem) => problem.path)).toEqual([path]);
  });
});

describe("the feedback action", () => {
  const FEEDBACK = {
    action: "feedback",
    kind: "feedback",
    title: "A key to send",
    environment: "Askstage 1.0.0 · a harness 2.1 · Chrome 150 · Linux · local",
    change: "A key to send, because I keep my hands on the keyboard.",
  };

  test("a feedback with its one section passes, line breaks and tabs included", () => {
    expect(validateUpdateRequest(update(FEEDBACK)).ok).toBe(true);
    const lines = { ...FEEDBACK, change: "1. Open it.\n\t2. Send. 👩‍💻" };
    expect(validateUpdateRequest(update(lines)).ok).toBe(true);
    expect(validateAgainst(SCHEMA_IDS.update, update(FEEDBACK)).ok).toBe(true);
  });

  test.each([
    ["a bug without its steps", { ...ACTIONS.feedback, steps: undefined }, "steps", "is required"],
    [
      "a bug with a feedback's section",
      { ...ACTIONS.feedback, change: "x" },
      "change",
      "is not accepted",
    ],
    [
      "a feedback with a bug's section",
      { ...FEEDBACK, happened: "x" },
      "happened",
      "is not accepted",
    ],
    ["a feedback without its section", { ...FEEDBACK, change: undefined }, "change", "is required"],
    ["another kind", { ...FEEDBACK, kind: "question" }, "kind", ""],
    ["a title on two lines", { ...FEEDBACK, title: "A key\nto send" }, "title", ""],
    ["a title of 201 characters", { ...FEEDBACK, title: "t".repeat(201) }, "title", ""],
    [
      "an environment of 501 characters",
      { ...FEEDBACK, environment: "e".repeat(501) },
      "environment",
      "",
    ],
    ["an empty section", { ...FEEDBACK, change: "" }, "change", ""],
    ["a section of 2,001 characters", { ...FEEDBACK, change: "c".repeat(2_001) }, "change", ""],
    [
      "a section holding the board's link",
      { ...FEEDBACK, change: "It broke at http://127.0.0.1:4317/b/checkout-plan-p8r3?t=x" },
      "change",
      "a board, launch or page address",
    ],
    ...(
      [
        ["a lone surrogate", "x\ud800y"],
        ["tag characters", "visible\u{e0069}\u{e0067} text"],
        ["a direction override", "a\u202eb"],
        ["a zero-width space", "a\u200bb"],
        ["a carriage return", "a\r\nb"],
      ] as const
    ).map(
      ([what, text]) =>
        [
          `a section holding ${what}`,
          { ...FEEDBACK, change: text },
          "change",
          "a character that does not show",
        ] as const,
    ),
    [
      "a section holding joiners outside an emoji",
      { ...FEEDBACK, change: "Send\u200c\u200d\u200c\u200dhides" },
      "change",
      "a character that does not show",
    ],
    [
      "a title holding joiners outside an emoji",
      { ...FEEDBACK, title: "Send\u200c\u200d\u200chides" },
      "title",
      "a character that does not show",
    ],
    [
      "a title starting with a no-break space, which the prefix's space would join",
      { ...FEEDBACK, title: "\u00a0Send hides" },
      "title",
      "a character that does not show",
    ],
    [
      "an environment holding joiners outside an emoji",
      { ...FEEDBACK, environment: "Askstage 1.0.0\u200d\u200c · local" },
      "environment",
      "a character that does not show",
    ],
    [
      "a title holding a token parameter",
      { ...FEEDBACK, title: "Lost at ?t=AbCdEfGhIjKlMnOpQrStUv" },
      "title",
      "a t= parameter",
    ],
  ])("%s is refused at its field", (_, action, field, words) => {
    const problems = problemsOf(update(action));
    const problem = problems.find((candidate) => candidate.field === `actions[0].${field}`);
    expect(problem).toBeDefined();
    expect(problem?.message).toContain(words);
  });
});
