import { describe, expect, test } from "bun:test";
import { createdPaged, DELIVERY, draft, OTHER, openView, PROBE, plainOf } from "./fakes.ts";

// D10: an unsent answer does not outlive a change to its question. A change drops it; so does a
// move to another page, or between a page and the plain form; a question that stays on a page
// declared again keeps it, marked as made by an earlier revision. A form or a frame that shows an
// earlier wording or revision cannot hand over an answer.

type Core = Awaited<ReturnType<typeof createdPaged>>["core"];
const held = (core: Core, askId: string) =>
  Object.fromEntries(
    openView(core.board(askId)).status.questions.flatMap(({ id, draft }) =>
      draft === undefined ? [] : [[id, draft]],
    ),
  );
const refusal = (outcome: ReturnType<typeof draft>) => (outcome.ok ? "ok" : outcome.refusal);

// The paged ask with a draft on each of its four questions.
const fourDrafts = async () => {
  const fixture = await createdPaged();
  const { core, askId } = fixture;
  draft(core, askId, "guarantee", "At least once");
  draft(core, askId, "retries", { attempts: 3 });
  draft(core, askId, "rollout", 1);
  draft(core, askId, "retention", plainOf(["d7"]));
  expect(Object.keys(held(core, askId)).sort()).toEqual([
    "guarantee",
    "retention",
    "retries",
    "rollout",
  ]);
  return fixture;
};

describe("a change", () => {
  test("D10: drops the draft of a page question and of a plain one, and only theirs", async () => {
    const { core, askId } = await fourDrafts();
    core.update({
      askId,
      actions: [
        { action: "change", questionId: "rollout", title: "Rollout order, by region" },
        {
          action: "change",
          questionId: "retention",
          plain: { text: "How long?", options: [{ id: "d7", label: "7 years" }] },
        },
      ],
    });
    expect(Object.keys(held(core, askId)).sort()).toEqual(["guarantee", "retries"]);
  });

  test("D10: a draft naming the earlier wording is refused outdated-question; the current one is taken", async () => {
    const { core, askId } = await fourDrafts();
    core.update({
      askId,
      actions: [
        {
          action: "change",
          questionId: "retention",
          plain: { text: "How long?", options: [{ id: "d7", label: "7 years" }] },
        },
      ],
    });
    expect(refusal(draft(core, askId, "retention", plainOf(["d7"]), { wording: 1 }))).toBe(
      "outdated-question",
    );
    expect(refusal(draft(core, askId, "retention", plainOf(["d7"])))).toBe("ok");
    expect(held(core, askId).retention).toMatchObject({ value: { options: ["d7"], text: "" } });
  });

  test("D10: plain given in a change takes the question off its page; the page, left empty, is removed", async () => {
    const { core, askId } = await fourDrafts();
    core.update({
      askId,
      actions: [{ action: "change", questionId: "rollout", plain: { text: "?" } }],
    });
    const { document } = openView(core.board(askId));
    expect(document.pages.map(({ file }) => file)).toEqual([DELIVERY]);
    expect(core.page(askId, PROBE)).toBeUndefined();
    const question = core.question(askId, "rollout");
    expect(question.kind === "question" && question.question).toMatchObject({
      plain: { text: "?" },
    });
    expect(question.kind === "question" && "page" in question.question).toBe(false);
    expect(held(core, askId).rollout).toBeUndefined();
    // The frame of the removed page cannot hand over an answer; the plain form can.
    expect(refusal(draft(core, askId, "rollout", 2, { page: { file: PROBE, rev: 1 } }))).toBe(
      "outdated-page",
    );
    expect(refusal(draft(core, askId, "rollout", plainOf([], "typed")))).toBe("ok");
  });
});

describe("a page declared again", () => {
  test("D10: a question moved to another page loses its draft; one that stays keeps it, shown outdated", async () => {
    const { core, askId } = await fourDrafts();
    core.update({
      askId,
      actions: [
        { action: "page", file: DELIVERY, questions: ["retries"] },
        { action: "page", file: PROBE, questions: ["rollout", "guarantee"] },
      ],
    });
    const drafts = held(core, askId);
    expect(Object.keys(drafts).sort()).toEqual(["retention", "retries", "rollout"]);
    expect(drafts.retries).toMatchObject({ page: { file: DELIVERY, rev: 1 }, outdated: true });
    expect(drafts.rollout).toMatchObject({ page: { file: PROBE, rev: 1 }, outdated: true });
    expect(drafts.retention).not.toHaveProperty("outdated");
  });

  test("D10: a draft naming the replaced revision is refused outdated-page; at the new one it is taken", async () => {
    const { core, askId } = await fourDrafts();
    core.update({
      askId,
      actions: [{ action: "page", file: DELIVERY, questions: ["guarantee", "retries"] }],
    });
    expect(
      refusal(draft(core, askId, "retries", { attempts: 4 }, { page: { file: DELIVERY, rev: 1 } })),
    ).toBe("outdated-page");
    expect(refusal(draft(core, askId, "retries", { attempts: 4 }))).toBe("ok");
    expect(held(core, askId).retries).toMatchObject({ page: { file: DELIVERY, rev: 2 } });
    expect(held(core, askId).retries).not.toHaveProperty("outdated");
  });

  test("D10: another file at the same revision is another page: a draft naming the removed one is refused", async () => {
    const { core, askId } = await createdPaged();
    core.update({ askId, actions: [{ action: "page", file: OTHER, questions: ["rollout"] }] });
    expect(openView(core.board(askId)).document.pages.map(({ file, rev }) => [file, rev])).toEqual([
      [DELIVERY, 1],
      [OTHER, 1],
    ]);
    expect(refusal(draft(core, askId, "rollout", "stale", { page: { file: PROBE, rev: 1 } }))).toBe(
      "outdated-page",
    );
    expect(refusal(draft(core, askId, "rollout", "fresh", { page: { file: OTHER, rev: 1 } }))).toBe(
      "ok",
    );
  });

  test("D10: a plain question a page takes loses its draft, and the plain form then hands over nothing", async () => {
    const { core, askId } = await fourDrafts();
    core.update({ askId, actions: [{ action: "page", file: OTHER, questions: ["retention"] }] });
    expect(held(core, askId).retention).toBeUndefined();
    const question = core.question(askId, "retention");
    expect(question.kind === "question" && question.question).not.toHaveProperty("plain");
    expect(question.kind === "question" && question.question.page).toEqual({
      file: OTHER,
      rev: 1,
      questions: ["retention"],
    });
    expect(refusal(draft(core, askId, "retention", plainOf(["d7"]), { page: null }))).toBe(
      "outdated-page",
    );
    expect(refusal(draft(core, askId, "retention", { days: 7 }))).toBe("ok");
  });

  test("D10: a page draft naming a page for a plain question is refused outdated-page", async () => {
    const { core, askId } = await createdPaged();
    expect(
      refusal(
        draft(core, askId, "retention", plainOf(["d7"]), { page: { file: DELIVERY, rev: 1 } }),
      ),
    ).toBe("outdated-page");
  });

  test("D10: a question named by two page actions of one update is refused, with nothing changed", async () => {
    const { core, askId } = await fourDrafts();
    const before = core.board(askId);
    const outcome = core.update({
      askId,
      actions: [
        { action: "page", file: DELIVERY, questions: ["guarantee", "retries"] },
        { action: "page", file: OTHER, questions: ["guarantee"] },
      ],
    });
    expect(outcome).toMatchObject({ kind: "refused", index: 1, questionId: "guarantee" });
    expect(core.board(askId)).toEqual(before as never);
  });
});

describe("a page left with no question", () => {
  test("D10: is removed when its last question is deleted, or taken by another page", async () => {
    const { core, askId } = await createdPaged();
    core.update({ askId, actions: [{ action: "delete", questionId: "rollout" }] });
    expect(core.page(askId, PROBE)).toBeUndefined();
    core.update({
      askId,
      actions: [{ action: "page", file: OTHER, questions: ["guarantee", "retries"] }],
    });
    expect(openView(core.board(askId)).document.pages.map(({ file }) => file)).toEqual([OTHER]);
    expect(core.page(askId, DELIVERY)).toBeUndefined();
  });

  test("D10: a page declared again without one of its questions leaves that question uncovered, and is refused", async () => {
    const { core, askId } = await createdPaged();
    const outcome = core.update({
      askId,
      actions: [{ action: "page", file: DELIVERY, questions: ["guarantee"] }],
    });
    expect(outcome).toMatchObject({ kind: "refused" });
    expect(outcome.kind === "refused" && outcome.index).toBeUndefined();
    expect(outcome.kind === "refused" && outcome.detail).toContain('"retries"');
  });
});
