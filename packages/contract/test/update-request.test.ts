import { describe, expect, test } from "bun:test";
import { SCHEMA_IDS, UPDATE_ACTIONS_MAX } from "../src/index.ts";
import {
  type RequestProblem,
  validateAgainst,
  validateFetchRequest,
  validateUpdateRequest,
} from "../src/validate.ts";

// The update request: actions applied in order, each holding only the fields it uses; a refusal
// names the action's index. And the fetch request.
const item = (id: string, members: Record<string, unknown> = {}) => ({
  id,
  text: `Question ${id}?`,
  ...members,
});

const ACTIONS = {
  add: { action: "add", item: item("q4"), after: "q2" },
  change: { action: "change", item: item("q2", { text: "Which region?" }) },
  delete: { action: "delete", itemId: "q3" },
  reply: { action: "reply", itemId: "q2", followUp: "k3x9.4", text: "Because of the GDPR rule." },
  close: { action: "close" },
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

  test("adding an item at the end, or after another, passes", () => {
    for (const action of [
      { action: "add", item: item("q4") },
      { action: "add", item: item("q0"), after: "scope" },
    ]) {
      expect({ action, ok: validateUpdateRequest(update(action)).ok }).toEqual({
        action,
        ok: true,
      });
    }
  });

  test.each([
    ["add", { ...ACTIONS.add, itemId: "q4" }, "itemId", "action, item and after"],
    ["change", { ...ACTIONS.change, itemId: "q2" }, "itemId", "only the fields its kind names"],
    ["delete", { ...ACTIONS.delete, item: item("q3") }, "item", "only the fields its kind names"],
    ["reply", { ...ACTIONS.reply, item: item("q2") }, "item", "only the fields its kind names"],
    ["close", { ...ACTIONS.close, itemId: "q1" }, "itemId", "only the fields its kind names"],
  ])(
    "a %s action with a field it does not use is refused, naming the action's index",
    (_, action, field) => {
      const problem = only(update(ACTIONS.delete, action));
      expect(problem).toMatchObject({ path: `/actions/1/${field}`, field: `actions[1].${field}` });
      expect(problem.message).toStartWith(`actions[1].${field} is not accepted`);
      expect(problem.itemId).toBeUndefined();
    },
  );

  test("a reply without its follow-up is refused, naming the index and saying followUp is required", () => {
    const { followUp: _, ...noFollowUp } = ACTIONS.reply;
    const problem = only(update(noFollowUp));
    expect(problem).toMatchObject({ path: "/actions/0/followUp", field: "actions[0].followUp" });
    expect(problem.message).toStartWith("actions[0].followUp is required");
  });

  test.each([
    ["no action", { itemId: "q1" }, "is required"],
    ["an action the request does not define", { action: "approve", itemId: "q1" }, "must be"],
    ["an action that is not text", { action: 7 }, "must be"],
    ["an action the contract dropped", { action: "reopen", itemId: "q1" }, "must be"],
  ])("%s is refused at the action's action field", (_, action, says) => {
    const problem = only(update(ACTIONS.close, action));
    expect(problem).toMatchObject({ path: "/actions/1/action", field: "actions[1].action" });
    expect(problem.message).toContain(says);
    expect(problem.expected).toContain('"add"');
  });

  test.each([
    ["a null after", { ...ACTIONS.add, after: null }, "after"],
    ["an after that is no ID", { ...ACTIONS.add, after: "q 2" }, "after"],
    ["a malformed itemId", { ...ACTIONS.delete, itemId: "q 3" }, "itemId"],
    ["a followUp that is no cursor", { ...ACTIONS.reply, followUp: "4" }, "followUp"],
    ["an empty reply", { ...ACTIONS.reply, text: "" }, "text"],
    ["a reply of 2,001 characters", { ...ACTIONS.reply, text: "r".repeat(2_001) }, "text"],
    ["an item that is not an object", { ...ACTIONS.change, item: "x" }, "item"],
  ])("%s is refused, naming the action's index and the field", (_, action, field) => {
    expect(only(update(action))).toMatchObject({
      path: `/actions/0/${field}`,
      field: `actions[0].${field}`,
    });
  });

  test("a reply of 2,000 characters passes", () => {
    expect(validateUpdateRequest(update({ ...ACTIONS.reply, text: "r".repeat(2_000) })).ok).toBe(
      true,
    );
  });

  test("an added or changed item must have an ID", () => {
    const problem = only(update({ action: "add", item: { text: "no id" } }));
    expect(problem).toMatchObject({
      path: "/actions/0/item/id",
      field: "actions[0].item.id",
      message: expect.stringContaining("is required"),
    });
    expect(only(update({ action: "change", item: { id: "a b" } })).field).toBe(
      "actions[0].item.id",
    );
  });

  test("an added item keeps its opaque members, and a too large one is refused", () => {
    const rich = { id: "q4", options: [{ label: "A" }], nested: { deep: [1, 2, 3] } };
    expect(validateUpdateRequest(update({ action: "add", item: rich })).ok).toBe(true);
    const big = { id: "big", text: "x".repeat(20_000) };
    const problem = only(update({ action: "add", item: big }));
    expect(problem).toMatchObject({ path: "/actions/0/item", field: "actions[0].item" });
    expect(problem.message).toContain("is refused");
  });

  test.each([
    ["no actions", { askId: "a", actions: [] }, "/actions"],
    ["no ask ID", { actions: [ACTIONS.close] }, "/askId"],
    ["an unknown field", { ...update(ACTIONS.close), versions: {} }, "/versions"],
  ])("a request with %s is refused", (_, value, path) => {
    expect(problemsOf(value).map((problem) => problem.path)).toEqual([path]);
  });

  test("at most UPDATE_ACTIONS_MAX actions", () => {
    const actions = (count: number) =>
      update(...Array.from({ length: count }, () => ACTIONS.close));
    expect(validateUpdateRequest(actions(UPDATE_ACTIONS_MAX)).ok).toBe(true);
    expect(problemsOf(actions(UPDATE_ACTIONS_MAX + 1)).map((problem) => problem.path)).toEqual([
      "/actions",
    ]);
  });

  test("a request that is not an object is refused", () => {
    expect(only(null)).toMatchObject({ path: "/", field: "(the request)" });
  });

  test("problems come in document order, each naming its action", () => {
    const value = update(
      { ...ACTIONS.delete, item: item("q3") },
      { action: "approve" },
      { ...ACTIONS.reply, text: "" },
    );
    expect(problemsOf(value).map((problem) => problem.field)).toEqual([
      "actions[0].item",
      "actions[1].action",
      "actions[2].text",
    ]);
  });
});

describe("the fetch request", () => {
  const ok = { askId: "checkout-plan-p8r3", itemId: "q2" };

  test("a request of the approved shape passes", () => {
    expect(validateFetchRequest(ok)).toEqual({ ok: true, value: ok });
  });

  test.each([
    ["no item", { askId: ok.askId }, "/itemId"],
    ["no ask", { itemId: ok.itemId }, "/askId"],
    ["a malformed item ID", { ...ok, itemId: "q 2" }, "/itemId"],
    [
      "a continuation, which fetch no longer pages with",
      { ...ok, continuation: "abc" },
      "/continuation",
    ],
    ["an unknown field", { ...ok, page: 2 }, "/page"],
  ])("%s is refused, naming the field", (_, request, path) => {
    const checked = validateFetchRequest(request);
    expect(checked.ok ? [] : checked.problems.map((problem) => problem.path)).toEqual([path]);
  });
});
