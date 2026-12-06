import { describe, expect, test } from "bun:test";
import { PAGE_LIMITS, type QuestionInput, type UpdateAction } from "@askstage/contract";
import {
  ASK_ID,
  act,
  answer,
  coreWith,
  createdPaged,
  DELIVERY,
  draft,
  draftNumber,
  OTHER,
  openView,
  PROBE,
  plainOf,
} from "./fakes.ts";

// E7: what the user answered or declined is final for the agent too; a deleted ID comes back as a
// new wording; the limits; and the coverage check, applied once all actions have applied.

type Core = Awaited<ReturnType<typeof createdPaged>>["core"];

// The paged ask with `retention` (plain) answered, `rollout` (on a page) answered and `retries`
// (on a page) declined.
const withFinals = async () => {
  const fixture = await createdPaged();
  const { core, askId } = fixture;
  answer(core, askId, "retention", plainOf(["d7"]), "7 days");
  answer(core, askId, "rollout", { order: ["eu"] }, "EU first");
  act(core, askId, { kind: "decline", questionId: "retries", reason: "Not mine" });
  fixture.heard.length = 0;
  return fixture;
};

const refusedWhole = (core: Core, askId: string, actions: UpdateAction[]) => {
  const before = core.board(askId);
  const outcome = core.update({ askId, actions: actions as never });
  expect(outcome).toMatchObject({ kind: "refused" });
  expect(core.board(askId)).toEqual(before as never);
  return outcome;
};

describe("finals", () => {
  test("E7: change, delete and answer are refused for an answered question and a declined one", async () => {
    const { core, askId, heard } = await withFinals();
    for (const questionId of ["retention", "rollout", "retries"]) {
      for (const action of [
        { action: "change", questionId, title: "Delete all payloads now?" },
        { action: "delete", questionId },
        { action: "answer", questionId, value: "no", summary: "No" },
      ] as UpdateAction[]) {
        expect(refusedWhole(core, askId, [action])).toMatchObject({ index: 0, questionId });
      }
    }
    expect(heard).toEqual([]);
    expect(core.question(askId, "retention")).toMatchObject({
      question: {
        title: "Retention of payloads",
        answer: { value: { options: ["d7"], text: "" } },
      },
    });
    const declined = core.question(askId, "retries");
    expect(declined.kind === "question" && declined.question.status).toBe("declined");
    expect(declined.kind === "question" && "answer" in declined.question).toBe(false);
  });

  test("E7: a page action may not take a plain question the user answered out of its form", async () => {
    const { core, askId } = await withFinals();
    const outcome = refusedWhole(core, askId, [
      { action: "page", file: PROBE, questions: ["rollout", "retention"] },
    ]);
    expect(outcome).toMatchObject({ index: 0, questionId: "retention" });
  });

  test("E7: a page action may not take a plain question the user declined out of its form", async () => {
    const { core, askId } = await createdPaged();
    act(core, askId, { kind: "decline", questionId: "retention" });
    refusedWhole(core, askId, [{ action: "page", file: OTHER, questions: ["retention"] }]);
  });

  test("E7: a page question the user answered may still move to another page, keeping its answer", async () => {
    const { core, askId } = await withFinals();
    const outcome = core.update({
      askId,
      actions: [{ action: "page", file: OTHER, questions: ["rollout"] }],
    });
    expect(outcome.kind).toBe("updated");
    expect(core.question(askId, "rollout")).toMatchObject({
      question: { answer: { page: { file: PROBE, rev: 1 } }, page: { file: OTHER, rev: 1 } },
    });
  });

  test("E7: a delete and an add again under the ID cannot reword an answer: the delete refuses the whole update", async () => {
    const { core, askId } = await withFinals();
    refusedWhole(core, askId, [
      { action: "delete", questionId: "retries" },
      { action: "add", question: { id: "retries", title: "Wipe staging?", plain: { text: "?" } } },
      { action: "answer", questionId: "retries", value: "yes", summary: "Yes, wipe" },
    ]);
  });
});

describe("a deleted ID used again", () => {
  test("E7: is a new wording, open, and no earlier postpone or draft is taken for it", async () => {
    const { core, askId } = await createdPaged();
    act(core, askId, { kind: "postpone", questionId: "retention" });
    core.update({ askId, actions: [{ action: "delete", questionId: "retention" }] });
    core.update({
      askId,
      actions: [
        {
          action: "add",
          question: { id: "retention", title: "Retention", plain: { text: "Keep?" } },
        },
      ],
    });
    expect(core.question(askId, "retention")).toMatchObject({
      kind: "question",
      question: { wording: 2, status: "open", title: "Retention" },
    });
    const value = core.question(askId, "retention");
    expect(value.kind === "question" && "answer" in value.question).toBe(false);
    expect(draft(core, askId, "retention", plainOf([], "x"), { wording: 1 })).toMatchObject({
      ok: false,
      refusal: "outdated-question",
    });
  });

  test("E7: deleted and added again in one update, its draft is gone", async () => {
    const { core, askId } = await createdPaged();
    draft(core, askId, "retention");
    core.update({
      askId,
      actions: [
        { action: "delete", questionId: "retention" },
        { action: "add", question: { id: "retention", title: "Retention", plain: { text: "?" } } },
      ],
    });
    expect(draftNumber(core, askId, "retention")).toBeUndefined();
    expect(openView(core.board(askId)).document.questions.at(-1)).toMatchObject({
      id: "retention",
      wording: 2,
    });
  });
});

describe("the limits", () => {
  const plainQuestion = (id: string): QuestionInput => ({ id, title: id, plain: { text: "?" } });

  test(`E7: at most ${PAGE_LIMITS.questions} questions: an add past the limit is refused at its index`, async () => {
    const { core } = coreWith();
    const questions = Array.from({ length: PAGE_LIMITS.questions }, (_, n) =>
      plainQuestion(`q${n}`),
    );
    expect((await core.ask({ askId: ASK_ID, questions })).kind).toBe("created");
    const outcome = core.update({
      askId: ASK_ID,
      actions: [
        { action: "activity", text: "x" },
        { action: "add", question: plainQuestion("one-more") },
      ],
    });
    expect(outcome).toMatchObject({ kind: "refused", index: 1 });
    expect(outcome.kind === "refused" && outcome.detail).toContain(
      `at most ${PAGE_LIMITS.questions}`,
    );
    const swap = core.update({
      askId: ASK_ID,
      actions: [
        { action: "delete", questionId: "q0" },
        { action: "add", question: plainQuestion("one-more") },
      ],
    });
    expect(swap.kind).toBe("updated");
  });

  test(`E7: at most ${PAGE_LIMITS.pages} pages: a page action past the limit is refused`, async () => {
    const ids = Array.from({ length: PAGE_LIMITS.pages + 1 }, (_, n) => `p${n}`);
    const files = Object.fromEntries(
      ids.map((id) => [`.askstage/pages/${id}.html`, `<p>${id}</p>`]),
    );
    const { core } = coreWith({ pages: files });
    const declared = ids.slice(0, PAGE_LIMITS.pages);
    const created = await core.ask({
      askId: ASK_ID,
      questions: [...declared.map((id) => ({ id, title: id })), plainQuestion("extra")] as never,
      pages: declared.map((id) => ({ file: `.askstage/pages/${id}.html`, questions: [id] })),
    });
    expect(created.kind).toBe("created");
    const last = `.askstage/pages/${ids.at(-1)}.html`;
    const outcome = core.update({
      askId: ASK_ID,
      actions: [{ action: "page", file: last, questions: ["extra"] }],
    });
    expect(outcome).toMatchObject({ kind: "refused", index: 0 });
    expect(outcome.kind === "refused" && outcome.detail).toContain(
      `at most ${PAGE_LIMITS.pages} pages`,
    );
  });

  test("E7: an ask keeps at least one question: deleting the last is refused, even when an add follows", async () => {
    const { core } = coreWith();
    await core.ask({ askId: ASK_ID, questions: [plainQuestion("a"), plainQuestion("b")] });
    for (const actions of [
      [
        { action: "delete", questionId: "a" },
        { action: "delete", questionId: "b" },
      ],
      [
        { action: "delete", questionId: "a" },
        { action: "delete", questionId: "b" },
        { action: "add", question: plainQuestion("c") },
      ],
    ]) {
      const outcome = core.update({ askId: ASK_ID, actions: actions as never });
      expect(outcome).toMatchObject({ kind: "refused", index: 1 });
      expect(outcome.kind === "refused" && outcome.detail).toContain("at least one question");
    }
  });

  test(`E7: an update holds 1 to ${PAGE_LIMITS.actions} actions`, async () => {
    const { core, askId } = await createdPaged();
    const activity = { action: "activity", text: "x" } as const;
    const many = Array.from({ length: PAGE_LIMITS.actions + 1 }, () => activity);
    expect(core.update({ askId, actions: many }).kind).toBe("invalid");
    expect(core.update({ askId, actions: many.slice(1) }).kind).toBe("updated");
  });
});

describe("the coverage check", () => {
  test("E7: is applied after all actions: a question added with no form may be paged by a later action", async () => {
    const { core, askId } = await createdPaged();
    const outcome = core.update({
      askId,
      actions: [
        { action: "add", question: { id: "launch", title: "Launch date" } },
        { action: "page", file: DELIVERY, questions: ["guarantee"] },
        { action: "page", file: OTHER, questions: ["retries", "launch"] },
      ],
    });
    expect(outcome.kind).toBe("updated");
    expect(
      openView(core.board(askId)).document.pages.map(({ file, questions }) => [file, questions]),
    ).toEqual([
      [DELIVERY, ["guarantee"]],
      [PROBE, ["rollout"]],
      [OTHER, ["retries", "launch"]],
    ]);
  });

  test("E7: a question left with neither a page nor a form refuses the whole update, naming no action", async () => {
    const { core, askId } = await createdPaged();
    const outcome = refusedWhole(core, askId, [
      { action: "activity", text: "x" },
      { action: "add", question: { id: "launch", title: "Launch date" } },
    ]);
    expect(outcome).not.toHaveProperty("index");
    expect(outcome.kind === "refused" && outcome.detail).toContain('"launch" has neither');
  });
});

describe("failing closed", () => {
  test("E7: an ask this session does not hold is discarded for update, question and snapshot, and for a read at another epoch", async () => {
    const { core } = await createdPaged();
    expect(core.update({ askId: "gone", actions: [{ action: "activity", text: "x" }] })).toEqual({
      kind: "discarded",
      askId: "gone",
    });
    expect(core.question("gone", "a")).toEqual({ kind: "discarded", askId: "gone" });
    expect(await core.snapshot("gone")).toEqual({ outcome: "discarded" });
    expect(core.read("gone", "zzzzzzzz.0")).toMatchObject({ kind: "discarded" });
  });

  // Contract 6 says every tool answers discarded for an ask it does not know, never invalid; core
  // returns `unknown` here and the collect tool turns that into a problem (invalid).
  test("E7: a read of an ask this session does not know, at a cursor of this epoch, is discarded", async () => {
    const { core } = await createdPaged();
    expect(core.read("gone", `${core.epoch}.0`)).toMatchObject({
      kind: "discarded",
      askId: "gone",
    });
  });
});
