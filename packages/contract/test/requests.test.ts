import { describe, expect, test } from "bun:test";
import {
  COLLECT_ASKS_MAX,
  PAGE_LIMITS,
  PAGES_FOLDER,
  TOOL_DEFINITIONS,
  type ToolDefinition,
} from "../src/index.ts";
import {
  type RequestProblem,
  toolInputProblems,
  validateAskRequest,
  validateCollectRequest,
  validateSnapshotRequest,
} from "../src/validate.ts";

// The contract's validation function for tool requests: every problem, in document order, each with
// its question ID when it is in a question, its field and the expected shape.
const problemsOf = (checked: { ok: boolean; problems?: readonly RequestProblem[] }) =>
  checked.ok ? [] : (checked.problems ?? []);
const pathsOf = (value: unknown) => problemsOf(validateAskRequest(value)).map((p) => p.path);

const PAGE = `${PAGES_FOLDER}/delivery.html`;
const plain = { text: "How long are payloads kept?", options: [{ id: "d7", label: "7 days" }] };

describe("an ask request", () => {
  const ok = {
    askId: "order-db-choice-x7k2",
    title: "Notification service · requirements review",
    agentName: "Retry review",
    expectedUser: "Marco Rossi",
    questions: [
      { id: "guarantee", title: "Delivery guarantee", topic: "Delivery" },
      { id: "retries", title: "Retry policy", topic: "Delivery" },
      { id: "retention", title: "Retention of payloads", plain: { ...plain, free: true } },
    ],
    pages: [{ file: PAGE, questions: ["guarantee", "retries"] }],
  };
  const ask = (questions: readonly unknown[], pages: readonly unknown[] = []) => ({
    askId: "a",
    questions,
    pages,
  });

  test("a request of the approved shape validates", () => {
    expect(validateAskRequest(ok)).toEqual({ ok: true, value: ok } as never);
    const minimal = { askId: "a", questions: [{ id: "q", title: "Q", plain: { text: "Q?" } }] };
    expect(validateAskRequest(minimal)).toEqual({ ok: true, value: minimal } as never);
  });

  describe("with many problems", () => {
    const request = {
      askId: "u order",
      agentName: "",
      questions: [
        { id: "a b", title: "A", plain },
        { id: "cache", title: "Cache", plain },
        { id: "cache", title: "Cache again", plain },
        { title: "no id", plain },
      ],
      locale: "fr-FR",
    };
    const problems = problemsOf(validateAskRequest(request));

    test("every problem is reported once, in document order", () => {
      expect(problems.map(({ path }) => path)).toEqual([
        "/askId",
        "/agentName",
        "/questions/0/id",
        "/questions/2/id",
        "/questions/3/id",
        "/locale",
      ]);
    });

    test("each problem names its field and the expected shape", () => {
      for (const problem of problems) {
        expect(problem.field.length).toBeGreaterThan(0);
        expect(problem.expected.length).toBeGreaterThan(0);
        expect(problem.message).toContain(problem.field);
      }
      expect(problems.find((p) => p.path === "/askId")).toMatchObject({
        field: "askId",
        expected: "an ID of 1 to 64 characters from A-Z, a-z, 0-9, _ and -",
      });
      expect(problems.find((p) => p.path === "/locale")).toMatchObject({
        message: expect.stringContaining("is not accepted"),
      });
    });

    test("a problem in a question with a usable ID names that question", () => {
      const repeated = problems.find((p) => p.path === "/questions/2/id");
      expect(repeated).toMatchObject({ questionId: "cache", field: "id" });
      expect(repeated?.message).toContain('question "cache"');
      expect(repeated?.message).toContain("used twice");
    });

    test("a problem in a question without a usable ID names it by its position", () => {
      const unusable = problems.find((p) => p.path === "/questions/0/id");
      expect(unusable?.questionId).toBeUndefined();
      expect(unusable?.field).toBe("questions[0].id");
      expect(problems.find((p) => p.path === "/questions/3/id")).toMatchObject({
        field: "questions[3].id",
        message: expect.stringContaining("is required"),
      });
    });
  });

  test.each([
    ["no ask ID", { questions: [{ id: "q", title: "Q", plain }] }, "/askId"],
    ["no questions", { askId: "a" }, "/questions"],
    ["an empty list of questions", { askId: "a", questions: [] }, "/questions"],
    ["a question that is not an object", { askId: "a", questions: ["q"] }, "/questions/0"],
    ["a question without a title", ask([{ id: "q", plain }]), "/questions/0/title"],
    ["an empty title", { ...ask([{ id: "q", title: "Q", plain }]), title: "" }, "/title"],
    [
      "a title of 201 characters",
      { ...ask([{ id: "q", title: "Q", plain }]), title: "t".repeat(201) },
      "/title",
    ],
    [
      "an agent name of 81 characters",
      { ...ask([{ id: "q", title: "Q", plain }]), agentName: "n".repeat(81) },
      "/agentName",
    ],
    [
      "an expected user that is not text",
      { ...ask([{ id: "q", title: "Q", plain }]), expectedUser: 7 },
      "/expectedUser",
    ],
    [
      "a topic of 81 characters",
      ask([{ id: "q", title: "Q", topic: "t".repeat(81), plain }]),
      "/questions/0/topic",
    ],
    [
      "a plain form without its text",
      ask([{ id: "q", title: "Q", plain: { options: [] } }]),
      "/questions/0/plain/text",
    ],
    [
      "a plain form with an unknown field",
      ask([{ id: "q", title: "Q", plain: { ...plain, default: "d7" } }]),
      "/questions/0/plain/default",
    ],
    [
      "an option label of 201 characters",
      ask([
        {
          id: "q",
          title: "Q",
          plain: { text: "Q?", options: [{ id: "o", label: "l".repeat(201) }] },
        },
      ]),
      "/questions/0/plain/options/0/label",
    ],
    [
      "an option ID used twice in a question",
      ask([
        {
          id: "q",
          title: "Q",
          plain: {
            text: "Q?",
            options: [
              { id: "o", label: "One" },
              { id: "o", label: "Two" },
            ],
          },
        },
      ]),
      "/questions/0/plain/options/1/id",
    ],
    [
      "a page with an empty list of questions",
      ask([{ id: "q", title: "Q", plain }], [{ file: PAGE, questions: [] }]),
      "/pages/0/questions",
    ],
    [
      "a page with an unknown field",
      ask([{ id: "q", title: "Q" }], [{ file: PAGE, questions: ["q"], html: "<p>" }]),
      "/pages/0/html",
    ],
  ])("%s is refused, naming the field", (_, request, path) => {
    expect(pathsOf(request)).toEqual([path]);
  });

  test("the limits at the boundary pass: a title of 200, a topic of 80, 20 options", () => {
    const options = Array.from({ length: PAGE_LIMITS.options }, (_, n) => ({
      id: `o${n}`,
      label: `${n}`,
    }));
    const question = {
      id: "q",
      title: "t".repeat(200),
      topic: "t".repeat(80),
      plain: { text: "Q?", options },
    };
    expect(
      validateAskRequest({ ...ask([question]), title: "t".repeat(200), agentName: "n".repeat(80) })
        .ok,
    ).toBe(true);
    const tooMany = {
      ...question,
      plain: { text: "Q?", options: [...options, { id: "x", label: "x" }] },
    };
    expect(pathsOf(ask([tooMany]))).toEqual(["/questions/0/plain/options"]);
  });

  test.each([
    ["a line break", "Delivery\nguarantee"],
    ["a tab", "Delivery\tguarantee"],
    ["a right-to-left override", "Delivery\u202Eguarantee"],
    ["only blanks and invisible characters", " \u200B\u3000"],
    ["a zero-width space", "Delivery\u200Bguarantee"],
  ])("a title with %s is refused: one line that shows something", (_, title) => {
    const [problem] = problemsOf(validateAskRequest(ask([{ id: "q", title, plain }])));
    expect(problem).toMatchObject({ path: "/questions/0/title", questionId: "q", field: "title" });
    expect(problem?.message).toContain("one line");
  });

  test("a title with an emoji sequence joined by U+200D and U+FE0F passes", () => {
    expect(
      validateAskRequest(ask([{ id: "q", title: "Team \u{1F469}\u200D\u{1F4BB}\uFE0F", plain }]))
        .ok,
    ).toBe(true);
  });

  test("at most 100 questions and 50 pages", () => {
    const questions = (count: number) =>
      Array.from({ length: count }, (_, n) => ({ id: `q${n}`, title: `Q${n}`, plain }));
    expect(validateAskRequest(ask(questions(PAGE_LIMITS.questions))).ok).toBe(true);
    expect(pathsOf(ask(questions(PAGE_LIMITS.questions + 1)))).toEqual(["/questions"]);
    const paged = (count: number) => {
      const list = Array.from({ length: count }, (_, n) => ({ id: `q${n}`, title: `Q${n}` }));
      const pages = list.map(({ id }) => ({ file: `${PAGES_FOLDER}/${id}.html`, questions: [id] }));
      return ask(list, pages);
    };
    expect(validateAskRequest(paged(PAGE_LIMITS.pages)).ok).toBe(true);
    expect(pathsOf(paged(PAGE_LIMITS.pages + 1))).toEqual(["/pages"]);
  });

  test("a request that is not an object is refused", () => {
    for (const value of [null, [], "ask", 1]) {
      expect(problemsOf(validateAskRequest(value))).toMatchObject([
        { path: "/", field: "(the request)" },
      ]);
    }
  });

  test("a question whose JSON is over 12,000 characters is refused, naming its ID", () => {
    const big = {
      id: "big",
      title: "Big",
      plain: { text: "x".repeat(PAGE_LIMITS.plainTextChars) },
    };
    const huge = {
      ...big,
      plain: {
        text: "Q?",
        options: Array.from({ length: 4 }, (_, n) => ({
          id: `o${n}`,
          label: "L",
          description: "d".repeat(3_500),
        })),
      },
    };
    expect(validateAskRequest(ask([big])).ok).toBe(true);
    const [problem] = problemsOf(validateAskRequest(ask([{ id: "q", title: "Q", plain }, huge])));
    expect(problem).toMatchObject({ path: "/questions/1", questionId: "big" });
    expect(problem?.message).toContain(`more than the ${PAGE_LIMITS.questionChars} allowed`);
  });

  describe("pages and the one way of answering", () => {
    test.each([
      ["outside the pages folder", "pages/delivery.html"],
      ["with a parent segment", `${PAGES_FOLDER}/../secret.html`],
      ["with a dot segment", `${PAGES_FOLDER}/./delivery.html`],
      ["not ending in .html", `${PAGES_FOLDER}/delivery.htm`],
      ["absolute", `/${PAGES_FOLDER}/delivery.html`],
      ["with a space", `${PAGES_FOLDER}/my page.html`],
      ["with a backslash", `${PAGES_FOLDER}\\delivery.html`],
      ["of 256 characters", `${PAGES_FOLDER}/${"p".repeat(256 - PAGES_FOLDER.length - 6)}.html`],
    ])("a file %s is refused", (_, file) => {
      expect(pathsOf(ask([{ id: "q", title: "Q" }], [{ file, questions: ["q"] }]))).toEqual([
        "/pages/0/file",
      ]);
    });

    test("a file in a subfolder of the pages folder, of 255 characters, passes", () => {
      const file = `${PAGES_FOLDER}/a/${"p".repeat(255 - PAGES_FOLDER.length - 8)}.html`;
      expect(file).toHaveLength(255);
      expect(
        validateAskRequest(ask([{ id: "q", title: "Q" }], [{ file, questions: ["q"] }])).ok,
      ).toBe(true);
    });

    test("a page that lists a question the ask does not declare is refused", () => {
      const [problem] = problemsOf(
        validateAskRequest(
          ask([{ id: "q", title: "Q" }], [{ file: PAGE, questions: ["q", "ghost"] }]),
        ),
      );
      expect(problem).toMatchObject({ path: "/pages/0/questions/1" });
      expect(problem?.message).toContain('no question "ghost"');
    });

    test("a page declared twice is refused", () => {
      const request = ask(
        [
          { id: "a", title: "A" },
          { id: "b", title: "B" },
        ],
        [
          { file: PAGE, questions: ["a"] },
          { file: PAGE, questions: ["b"] },
        ],
      );
      const [problem] = problemsOf(validateAskRequest(request));
      expect(problem).toMatchObject({ path: "/pages/1/file" });
      expect(problem?.message).toContain("declared twice");
    });

    test("a question listed by two pages is refused", () => {
      const request = ask(
        [{ id: "a", title: "A" }],
        [
          { file: PAGE, questions: ["a"] },
          { file: `${PAGES_FOLDER}/other.html`, questions: ["a"] },
        ],
      );
      const [problem] = problemsOf(validateAskRequest(request));
      expect(problem).toMatchObject({ path: "/pages/1/questions/0" });
      expect(problem?.message).toContain("one page only");
    });

    test("a page that lists a question twice is refused", () => {
      expect(
        pathsOf(ask([{ id: "a", title: "A" }], [{ file: PAGE, questions: ["a", "a"] }])),
      ).toEqual(["/pages/0/questions"]);
    });

    test("a question with a plain form and a page is refused, and so is one with neither", () => {
      const both = problemsOf(
        validateAskRequest(
          ask([{ id: "a", title: "A", plain }], [{ file: PAGE, questions: ["a"] }]),
        ),
      );
      expect(both).toMatchObject([{ path: "/questions/0", questionId: "a" }]);
      expect(both[0]?.message).toContain("exactly one way");
      const neither = problemsOf(validateAskRequest(ask([{ id: "a", title: "A" }])));
      expect(neither).toMatchObject([{ path: "/questions/0", questionId: "a" }]);
      expect(neither[0]?.message).toContain("neither a plain form nor a page");
    });
  });
});

describe("the collect request", () => {
  const ok = { asks: [{ askId: "order-db-choice-x7k2", after: "k3x9.0" }] };

  test("a request of the approved shape validates, with or without wait", () => {
    expect(validateCollectRequest(ok)).toEqual({ ok: true, value: ok });
    const waiting = { ...ok, wait: { askId: "order-db-choice-x7k2", questionId: "database" } };
    expect(validateCollectRequest(waiting)).toEqual({ ok: true, value: waiting });
  });

  test.each([
    ["no asks", {}, "/asks", "asks"],
    ["an empty list", { asks: [] }, "/asks", "asks"],
    [
      "a cursor that is not <epoch>.<seq>",
      { asks: [{ askId: "a", after: "1" }] },
      "/asks/0/after",
      "asks[0].after",
    ],
    [
      "a seq past the safe integers",
      { asks: [{ askId: "a", after: "k3x9.9007199254740992" }] },
      "/asks/0/after",
      "asks[0].after",
    ],
    [
      "a malformed ask ID",
      { asks: [{ askId: "a b", after: "k3x9.0" }] },
      "/asks/0/askId",
      "asks[0].askId",
    ],
    ["an unknown field", { ...ok, versions: {} }, "/versions", "versions"],
    [
      "a wait on an ask it does not pass",
      { ...ok, wait: { askId: "other", questionId: "q" } },
      "/wait/askId",
      "wait.askId",
    ],
    [
      "a wait on a malformed question ID",
      { ...ok, wait: { askId: "order-db-choice-x7k2", questionId: "a b" } },
      "/wait/questionId",
      "wait.questionId",
    ],
    [
      "a wait without its question",
      { ...ok, wait: { askId: "order-db-choice-x7k2" } },
      "/wait/questionId",
      "wait.questionId",
    ],
  ])("%s is refused, naming the field", (_, request, path, field) => {
    const problems = problemsOf(validateCollectRequest(request));
    expect(problems.map((problem) => [problem.path, problem.field])).toEqual([[path, field]]);
    expect(problems[0]?.message).toStartWith(field);
  });

  test("at most COLLECT_ASKS_MAX asks per collect, so a result's entries always fit", () => {
    const asks = (count: number) => ({
      asks: Array.from({ length: count }, (_, n) => ({ askId: `ask-${n}`, after: "k3x9.0" })),
    });
    expect(validateCollectRequest(asks(COLLECT_ASKS_MAX)).ok).toBe(true);
    const problems = problemsOf(validateCollectRequest(asks(COLLECT_ASKS_MAX + 1)));
    expect(problems.map(({ path, field }) => [path, field])).toEqual([["/asks", "asks"]]);
    expect(problems[0]?.message).toContain(`at most ${COLLECT_ASKS_MAX} asks`);
  });

  test("an ask passed twice is refused, naming the second entry", () => {
    const twice = { asks: [ok.asks[0], { askId: "order-db-choice-x7k2", after: "k3x9.1" }] };
    const [problem] = problemsOf(validateCollectRequest(twice));
    expect(problem).toMatchObject({ path: "/asks/1/askId", field: "asks[1].askId" });
    expect(problem?.message).toContain("once");
  });

  test("a request that is not an object is refused", () => {
    expect(problemsOf(validateCollectRequest(null))).toMatchObject([{ path: "/" }]);
  });
});

describe("the snapshot request", () => {
  test("holds only the ask ID", () => {
    const ok = { askId: "order-db-choice-x7k2" };
    expect(validateSnapshotRequest(ok)).toEqual({ ok: true, value: ok });
    expect(problemsOf(validateSnapshotRequest({}))).toMatchObject([
      { path: "/askId", field: "askId" },
    ]);
    expect(problemsOf(validateSnapshotRequest({ ...ok, folder: "x" }))).toMatchObject([
      { path: "/folder", field: "folder" },
    ]);
    expect(problemsOf(validateSnapshotRequest({ askId: "a b" })).map((p) => p.path)).toEqual([
      "/askId",
    ]);
  });
});

describe("the rule on tool inputs", () => {
  test("the listed definitions follow it", () => {
    expect(toolInputProblems(TOOL_DEFINITIONS)).toEqual([]);
  });

  const withSchema = (inputSchema: Record<string, unknown>): ToolDefinition => ({
    name: "probe",
    description: "A probe.",
    inputSchema,
    annotations: {},
  });

  test.each([
    ["holds a space", "ask id"],
    ["is empty", ""],
    ["is 65 characters long", "a".repeat(65)],
    ["holds a colon", "ask:id"],
  ])("a top-level property name that %s fails", (_, name) => {
    const definition = withSchema({ type: "object", properties: { [name]: { type: "string" } } });
    expect(toolInputProblems([definition])).toEqual([
      `probe: the top-level property name ${JSON.stringify(name)} is not 1 to 64 characters from A-Z, a-z, 0-9, _, . and -`,
    ]);
  });

  test("a 64-character name with dots and dashes passes", () => {
    const name = `a.b-c_${"d".repeat(58)}`;
    const definition = withSchema({ type: "object", properties: { [name]: { type: "string" } } });
    expect(toolInputProblems([definition])).toEqual([]);
  });

  test.each(["oneOf", "anyOf", "allOf"])("a root %s fails", (keyword) => {
    const definition = withSchema({ type: "object", [keyword]: [{ required: ["a"] }] });
    expect(toolInputProblems([definition])).toEqual([`probe: root ${keyword} in the input schema`]);
  });

  test("an input schema that is not an object fails", () => {
    expect(toolInputProblems([withSchema({ type: "string" })])).toEqual([
      'probe: the input schema has type "string", not "object"',
    ]);
  });
});

describe("D4: an ask carries no delivery mode", () => {
  test('AskBoard\'s delivery: "immediate" is refused at the field', () => {
    const request = {
      askId: "immediate-1",
      delivery: "immediate",
      questions: [{ id: "q", title: "Q", plain: { text: "?" } }],
    };
    const problems = problemsOf(validateAskRequest(request));
    expect(problems.map(({ path }) => path)).toEqual(["/delivery"]);
    expect(problems[0]?.message).toContain("is not accepted");
  });
});
