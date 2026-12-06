import { describe, expect, test } from "bun:test";
import {
  COLLECT_ASKS_MAX,
  ITEM_MAX_CHARS,
  ITEMS_MAX,
  JSON_MAX_DEPTH,
  TOOL_DEFINITIONS,
  type ToolDefinition,
} from "../src/index.ts";
import {
  jsonSizeProblem,
  type RequestProblem,
  toolInputProblems,
  validateAskRequest,
  validateCollectRequest,
  validateSnapshotRequest,
} from "../src/validate.ts";

// The contract's validation function for tool requests: every problem, in document order, each with
// its item ID when it is in an item, its field and the expected shape.
const problemsOf = (checked: { ok: boolean; problems?: readonly RequestProblem[] }) =>
  checked.ok ? [] : (checked.problems ?? []);

const nested = (depth: number): unknown => {
  let value: unknown = "leaf";
  for (let level = 0; level < depth; level += 1) value = { next: value };
  return value;
};

describe("an ask request", () => {
  const ok = {
    askId: "order-db-choice-x7k2",
    title: "Which database?",
    agentName: "Retry review",
    expectedUser: "Marco Rossi",
    items: [{ id: "database", kind: "choice", options: ["Postgres", "SQLite"] }, { id: "cache" }],
  };

  test("a request of the approved shape validates, items keeping their opaque members", () => {
    expect(validateAskRequest(ok)).toEqual({ ok: true, value: ok } as never);
    const minimal = { askId: "a", items: [{ id: "i" }] };
    expect(validateAskRequest(minimal)).toEqual({ ok: true, value: minimal } as never);
  });

  describe("with many problems", () => {
    const request = {
      askId: "u order",
      agentName: "",
      items: [{ id: "a b" }, { id: "cache" }, { id: "cache" }, { name: "no id" }],
      locale: "fr-FR",
      colour: "red",
    };
    const problems = problemsOf(validateAskRequest(request));

    test("every problem is reported once, in document order", () => {
      expect(problems.map(({ path }) => path)).toEqual([
        "/askId",
        "/agentName",
        "/items/0/id",
        "/items/2/id",
        "/items/3/id",
        "/locale",
        "/colour",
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
      expect(problems.find((p) => p.path === "/colour")).toMatchObject({
        message: expect.stringContaining("is not accepted"),
      });
    });

    test("a problem in an item with a usable ID names that item", () => {
      const repeated = problems.find((p) => p.path === "/items/2/id");
      expect(repeated).toMatchObject({ itemId: "cache", field: "id" });
      expect(repeated?.message).toContain('item "cache"');
      expect(repeated?.message).toContain("used twice");
    });

    test("a problem in an item without a usable ID names it by its position", () => {
      const unusable = problems.find((p) => p.path === "/items/0/id");
      expect(unusable?.itemId).toBeUndefined();
      expect(unusable?.field).toBe("items[0].id");
      expect(problems.find((p) => p.path === "/items/3/id")).toMatchObject({
        field: "items[3].id",
        message: expect.stringContaining("is required"),
      });
    });
  });

  test.each([
    ["no ask ID", { items: [{ id: "i" }] }, "/askId"],
    ["no items", { askId: "a" }, "/items"],
    ["an empty list of items", { askId: "a", items: [] }, "/items"],
    ["an item that is not an object", { askId: "a", items: ["i"] }, "/items/0"],
    ["an empty title", { askId: "a", title: "", items: [{ id: "i" }] }, "/title"],
    [
      "a title of 257 characters",
      { askId: "a", title: "t".repeat(257), items: [{ id: "i" }] },
      "/title",
    ],
    [
      "an expected user that is not text",
      { askId: "a", expectedUser: 7, items: [{ id: "i" }] },
      "/expectedUser",
    ],
  ])("%s is refused, naming the field", (_, request, path) => {
    expect(problemsOf(validateAskRequest(request)).map((problem) => problem.path)).toEqual([path]);
  });

  test("a title of 256 characters validates", () => {
    expect(
      validateAskRequest({ askId: "a", title: "t".repeat(256), items: [{ id: "i" }] }).ok,
    ).toBe(true);
  });

  test("at most ITEMS_MAX items", () => {
    const items = (count: number) => ({
      askId: "a",
      items: Array.from({ length: count }, (_, n) => ({ id: `i${n}` })),
    });
    expect(validateAskRequest(items(ITEMS_MAX)).ok).toBe(true);
    expect(problemsOf(validateAskRequest(items(ITEMS_MAX + 1))).map((p) => p.path)).toEqual([
      "/items",
    ]);
  });

  test("a request that is not an object is refused", () => {
    for (const value of [null, [], "ask", 1]) {
      expect(problemsOf(validateAskRequest(value))).toMatchObject([
        { path: "/", field: "(the request)" },
      ]);
    }
  });

  test("an item whose JSON is over the item limit is refused, naming its ID", () => {
    const big = { id: "big", text: "x".repeat(ITEM_MAX_CHARS) };
    const [problem] = problemsOf(validateAskRequest({ askId: "a", items: [{ id: "i" }, big] }));
    expect(problem).toMatchObject({ path: "/items/1", itemId: "big", field: "" });
    expect(problem?.message).toContain("is refused");
    expect(problem?.message).toContain(`more than the ${ITEM_MAX_CHARS} allowed`);
    const fits = {
      id: "fits",
      text: "x".repeat(ITEM_MAX_CHARS - JSON.stringify({ id: "fits", text: "" }).length),
    };
    expect(JSON.stringify(fits)).toHaveLength(ITEM_MAX_CHARS);
    expect(validateAskRequest({ askId: "a", items: [fits] }).ok).toBe(true);
  });

  test("an item nested deeper than the limit is refused, and the deepest allowed passes", () => {
    const deep = { id: "deep", body: nested(JSON_MAX_DEPTH) };
    const [problem] = problemsOf(validateAskRequest({ askId: "a", items: [deep] }));
    expect(problem).toMatchObject({ itemId: "deep" });
    expect(problem?.message).toContain(`nested deeper than ${JSON_MAX_DEPTH} levels`);
    const allowed = { id: "ok", body: nested(JSON_MAX_DEPTH - 1) };
    expect(validateAskRequest({ askId: "a", items: [allowed] }).ok).toBe(true);
  });

  test("a deep item is answered, with its nesting as the problem", () => {
    const deep = { id: "deep", body: nested(1_000) };
    const [problem] = problemsOf(validateAskRequest({ askId: "a", items: [deep] }));
    expect(problem?.message).toContain("nested deeper");
  });

  test("an item nested 100,000 levels deep is answered, not thrown on", () => {
    const deep = { id: "deep", body: nested(100_000) };
    const [problem] = problemsOf(validateAskRequest({ askId: "a", items: [deep] }));
    expect(problem?.message).toContain("nested deeper");
  });
});

describe("jsonSizeProblem", () => {
  test("is undefined for a value that fits, and says why for one that does not", () => {
    expect(jsonSizeProblem({ a: [1, 2, { b: "c" }] }, 100)).toBeUndefined();
    expect(jsonSizeProblem("x".repeat(10), 5)).toBe(
      "it takes 12 characters of JSON, more than the 5 allowed",
    );
    expect(jsonSizeProblem(nested(JSON_MAX_DEPTH + 1), 1_000_000)).toBe(
      `it is nested deeper than ${JSON_MAX_DEPTH} levels`,
    );
  });

  test("counts levels of arrays as well as objects", () => {
    let value: unknown = 0;
    for (let level = 0; level <= JSON_MAX_DEPTH; level += 1) value = [value];
    expect(jsonSizeProblem(value, 1_000_000)).toContain("nested deeper");
    expect(jsonSizeProblem([[0]], 1_000_000)).toBeUndefined();
  });
});

describe("the collect request", () => {
  const ok = { asks: [{ askId: "order-db-choice-x7k2", after: "k3x9.0" }] };

  test("a request of the approved shape validates, with or without wait", () => {
    expect(validateCollectRequest(ok)).toEqual({ ok: true, value: ok });
    const waiting = { ...ok, wait: { askId: "order-db-choice-x7k2", itemId: "database" } };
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
      { ...ok, wait: { askId: "other", itemId: "q" } },
      "/wait/askId",
      "wait.askId",
    ],
    [
      "a wait on a malformed item ID",
      { ...ok, wait: { askId: "order-db-choice-x7k2", itemId: "a b" } },
      "/wait/itemId",
      "wait.itemId",
    ],
    [
      "a wait without its item",
      { ...ok, wait: { askId: "order-db-choice-x7k2" } },
      "/wait/itemId",
      "wait.itemId",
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
