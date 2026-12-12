import { describe, expect, test } from "bun:test";
import {
  type FetchQuestion,
  PAGE_LIMITS,
  RESULT_MAX_CHARS,
  RESULT_VERSIONS,
  SCHEMA_IDS,
} from "@askstage/contract";
import { validateAgainst } from "@askstage/contract/validate";
import type { QuestionValue } from "../../src/core/index.ts";
import {
  ASK_ID,
  answerOnBoard,
  connect,
  depsWith,
  EPOCH,
  fakeCore,
  jsonOf,
  realSession,
  textOf,
} from "./helpers.ts";

// Fetching a question, and the typed results for a closed, discarded or deleted one, against a
// fake core.

const A = "checkout-plan-p8r3";
const question: FetchQuestion = {
  id: "region",
  wording: 2,
  title: "Which region?",
  status: "answered",
  answer: {
    value: { region: "EU" },
    summary: "EU",
    source: "page",
    page: { file: "region.html", rev: 3 },
    when: "2026-10-31T14:05:12Z",
  },
  page: { file: "region.html", rev: 3, questions: ["region"] },
};

const holding = (value: QuestionValue) => fakeCore({ question: () => value });

const fetcher = async (core: ReturnType<typeof fakeCore>) => {
  const { deps, written } = depsWith(core);
  const { client, close } = await connect(deps);
  const call = (args: unknown) => client.callTool({ name: "fetch", arguments: args as never });
  return { call, close, written };
};

describe("fetching a question", () => {
  test("returns the question as ask-core holds it, unchecked, and reads or marks nothing", async () => {
    const core = holding({ kind: "question", askId: A, state: "partly-answered", question });
    const { call, close } = await fetcher(core);
    const result = await call({ askId: A, questionId: question.id });
    expect(result.isError).toBeFalsy();
    const json = jsonOf(result);
    expect(json).toEqual({
      versions: RESULT_VERSIONS,
      epoch: EPOCH,
      askId: A,
      state: "partly-answered",
      question,
      unchecked: true,
    });
    expect(validateAgainst(SCHEMA_IDS.fetchResult, json).ok).toBe(true);
    // The call is bound and its owner checked first; then the question is read.
    expect(core.calls).toEqual(["bind", `ownerRefusal ${A}`, `question ${A} ${question.id}`]);
    await close();
  });

  test("an open question has no answer, a declined one carries the decline", async () => {
    const open: FetchQuestion = {
      id: "payment",
      wording: 1,
      title: "Which payment?",
      plain: { text: "Which payment?" },
      status: "open",
    };
    const declined: FetchQuestion = {
      id: "rollout",
      wording: 1,
      title: "Which rollout?",
      plain: { text: "Which rollout?" },
      status: "declined",
      declined: { reason: "Not our call", when: "2026-10-31T14:06:00Z" },
    };
    for (const held of [open, declined]) {
      const { call, close } = await fetcher(
        holding({ kind: "question", askId: A, state: "partly-answered", question: held }),
      );
      const json = jsonOf(await call({ askId: A, questionId: held.id })) as {
        question: FetchQuestion;
      };
      expect(json.question).toEqual(held);
      expect(validateAgainst(SCHEMA_IDS.fetchResult, json).ok).toBe(true);
      await close();
    }
  });

  test("a closed ask's question is fetched with the ask's state", async () => {
    const { call, close } = await fetcher(
      holding({ kind: "question", askId: A, state: "closed", question }),
    );
    expect(jsonOf(await call({ askId: A, questionId: question.id }))).toMatchObject({
      state: "closed",
      question,
    });
    await close();
  });

  test("a question the ask never held is the typed outcome unknown-question, not an error", async () => {
    const { call, close } = await fetcher(
      holding({ kind: "missing", askId: A, questionId: "billing" }),
    );
    const result = await call({ askId: A, questionId: "billing" });
    expect(result.isError).toBeFalsy();
    const json = jsonOf(result);
    expect(json).toEqual({
      versions: RESULT_VERSIONS,
      epoch: EPOCH,
      askId: A,
      outcome: "unknown-question",
      questionId: "billing",
      unchecked: true,
    });
    expect(validateAgainst(SCHEMA_IDS.fetchOutcome, json).ok).toBe(true);
    await close();
  });

  test("a deleted question is the typed outcome deleted, naming the ask and the question, not an error", async () => {
    const core = holding({ kind: "deleted", askId: A, questionId: "analytics" });
    const { call, close } = await fetcher(core);
    const result = await call({ askId: A, questionId: "analytics" });
    expect(result.isError).toBeFalsy();
    const json = jsonOf(result);
    // An ask with no agent record is unchecked, so the outcome carries the mark.
    expect(json).toEqual({
      versions: RESULT_VERSIONS,
      epoch: EPOCH,
      askId: A,
      questionId: "analytics",
      outcome: "deleted",
      unchecked: true,
    });
    expect(validateAgainst(SCHEMA_IDS.fetchOutcome, json).ok).toBe(true);
    await close();
  });

  test("a deleted question of an ask with an owner carries no unchecked mark", async () => {
    const core = fakeCore({
      owners: { [A]: { ownerKey: "a1" } },
      question: (askId, questionId) => ({ kind: "deleted", askId, questionId }),
    });
    const { call, close } = await fetcher(core);
    const json = jsonOf(await call({ askId: A, questionId: "analytics" }));
    expect(json).toEqual({
      versions: RESULT_VERSIONS,
      epoch: EPOCH,
      askId: A,
      questionId: "analytics",
      outcome: "deleted",
    });
    expect(validateAgainst(SCHEMA_IDS.fetchOutcome, json).ok).toBe(true);
    await close();
  });

  test("another agent's ask is refused by the owner check before any deleted", async () => {
    const core = fakeCore({
      refusals: { [A]: "other-owner" },
      question: (askId, questionId) => ({ kind: "deleted", askId, questionId }),
    });
    const { call, close } = await fetcher(core);
    const result = await call({ askId: A, questionId: "analytics" });
    expect(result.isError).toBe(true);
    expect(textOf(result)).toContain("belongs to another agent");
    expect(textOf(result)).not.toContain("deleted");
    expect(core.calls).toEqual(["bind", `ownerRefusal ${A}`]);
    await close();
  });

  test("a discarded ask, or one this session does not hold, is a typed discarded result", async () => {
    const { call, close } = await fetcher(holding({ kind: "discarded", askId: A }));
    const result = await call({ askId: A, questionId: question.id });
    expect(result.isError).toBeFalsy();
    const json = jsonOf(result);
    expect(json).toEqual({
      versions: RESULT_VERSIONS,
      epoch: EPOCH,
      askId: A,
      outcome: "discarded",
    });
    expect(validateAgainst(SCHEMA_IDS.fetchOutcome, json).ok).toBe(true);
    await close();
  });

  test.each([
    [{ askId: A, questionId: question.id, continuation: "abc" }, "continuation"],
    [{ askId: A }, "questionId"],
    [{ questionId: question.id }, "askId"],
    [{ askId: A, questionId: "not an id!" }, "questionId"],
  ])(
    "a request outside the envelope (%j) is refused naming %s, before ask-core is asked",
    async (args, field) => {
      const core = holding({ kind: "question", askId: A, state: "waiting", question });
      const { call, close } = await fetcher(core);
      const result = await call(args);
      expect(result.isError).toBe(true);
      expect(textOf(result)).toStartWith("The fetch request was refused");
      expect(textOf(result)).toContain(field);
      expect(core.calls).toEqual([]);
      await close();
    },
  );

  test("a failure inside is an error, and stderr names only its class", async () => {
    const core = fakeCore({
      question: () => {
        throw new Error(`fetch of ${A} failed`);
      },
    });
    const { call, close, written } = await fetcher(core);
    const result = await call({ askId: A, questionId: question.id });
    expect(result.isError).toBe(true);
    expect(textOf(result)).toContain("failed inside");
    expect(written).toEqual(["askstage: fetch failed: Error"]);
    await close();
  });
});

describe("the largest question and the largest answer", () => {
  type Plain = { readonly text: string };
  // A plain question of the size bound, written with the characters JSON escapes at the most.
  const largestPlain = (): Plain => {
    const base = JSON.stringify({ id: "plan", title: "Plan", plain: { text: "" } }).length;
    return { text: "\u0001".repeat(Math.floor((PAGE_LIMITS.questionChars - base) / 6)) };
  };
  // A plain answer of the size bound: free text only, escaped at the most. The session refuses a
  // control character in the user's text, so the most a quote, a backslash or a line break escapes
  // to is two characters.
  const largestValue = () => {
    const base = JSON.stringify({ options: [], text: "" }).length;
    return { options: [], text: '"'.repeat(Math.floor((PAGE_LIMITS.valueChars - base) / 2)) };
  };

  const fetched = async (plain: Plain, value: { options: string[]; text: string }) => {
    const { core, call, callRaw, close } = await realSession();
    const asked = await call("ask", {
      askId: ASK_ID,
      questions: [{ id: "plan", title: "Plan", plain }],
    });
    expect(asked).toMatchObject({ askId: ASK_ID });
    answerOnBoard(core, ASK_ID, "plan", value, '"'.repeat(PAGE_LIMITS.summaryChars));
    const result = await callRaw("fetch", { askId: ASK_ID, questionId: "plan" });
    await close();
    return result;
  };

  test("the largest question with a small answer comes back whole in one result", async () => {
    const plain = largestPlain();
    expect(JSON.stringify({ id: "plan", title: "Plan", plain }).length).toBeLessThanOrEqual(
      PAGE_LIMITS.questionChars,
    );
    const result = await fetched(plain, { options: [], text: "EU" });
    expect(result.isError).toBeFalsy();
    expect(textOf(result).length).toBeLessThan(RESULT_MAX_CHARS);
    const json = jsonOf(result) as { question: FetchQuestion };
    expect(json.question.plain).toEqual(plain);
    expect(json).not.toHaveProperty("continuation");
    expect(validateAgainst(SCHEMA_IDS.fetchResult, json).ok).toBe(true);
  });

  test("a small question with the largest answer comes back whole in one result", async () => {
    const value = largestValue();
    const result = await fetched({ text: "Which?" }, value);
    expect(result.isError).toBeFalsy();
    expect(textOf(result).length).toBeLessThan(RESULT_MAX_CHARS);
    const json = jsonOf(result) as { question: FetchQuestion };
    expect(json.question.answer).toMatchObject({ source: "plain", value });
    expect(validateAgainst(SCHEMA_IDS.fetchResult, json).ok).toBe(true);
  });

  test("the largest question with the largest answer comes back whole in one result", async () => {
    const plain = largestPlain();
    const value = largestValue();
    const result = await fetched(plain, value);
    expect(result.isError).toBeFalsy();
    expect(textOf(result).length).toBeLessThan(RESULT_MAX_CHARS);
    const json = jsonOf(result) as { question: FetchQuestion };
    expect(json.question.plain).toEqual(plain);
    expect(json.question.answer).toMatchObject({ source: "plain", value });
    expect(validateAgainst(SCHEMA_IDS.fetchResult, json).ok).toBe(true);
  });
});
