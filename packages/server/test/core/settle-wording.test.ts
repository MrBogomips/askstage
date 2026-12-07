import { describe, expect, test } from "bun:test";
import { createdPaged, draft, eventsOf, openView, PROBE, plainOf } from "./fakes.ts";

// A Postpone or a Decline names the wording of each question it applies to, as a draft does
// (board protocol 1.2, Issue #27): one that names an earlier wording is refused outdated-question,
// the whole request, and changes nothing. A request that names no wording is the 1.0 form and applies.

type Core = Awaited<ReturnType<typeof createdPaged>>["core"];
const statuses = (core: Core, askId: string) =>
  Object.fromEntries(
    openView(core.board(askId)).status.questions.map(({ id, status }) => [id, status]),
  );
const reword = (core: Core, askId: string, questionId: string) =>
  core.update({
    askId,
    actions: [{ action: "change", questionId, title: `${questionId}, reworded` }],
  });

describe.each(["postpone", "decline"] as const)("%s names wordings", (kind) => {
  const settled = kind === "postpone" ? "postponed" : "declined";

  test("every named question at its current wording applies, one event each, in order", async () => {
    const { core, askId } = await createdPaged();
    draft(core, askId, "guarantee", "At least once");
    const outcome = core.shellCommand(askId, {
      kind,
      questions: [
        { questionId: "guarantee", wording: 1 },
        { questionId: "retries", wording: 1 },
      ],
    });
    const events = eventsOf(outcome);
    expect(events.map((event) => [event.type, "questionId" in event && event.questionId])).toEqual([
      [settled, "guarantee"],
      [settled, "retries"],
    ]);
    expect(statuses(core, askId)).toMatchObject({ guarantee: settled, retries: settled });
    expect(openView(core.board(askId)).status.questions[0]?.draft).toBeUndefined();
  });

  test("a question reworded since is refused outdated-question, and nothing else applies", async () => {
    const { core, askId, heard } = await createdPaged();
    reword(core, askId, "retries");
    heard.length = 0;
    const outcome = core.shellCommand(askId, {
      kind,
      questions: [
        { questionId: "guarantee", wording: 1 },
        { questionId: "retries", wording: 1 },
      ],
    });
    expect(outcome).toMatchObject({ ok: false, refusal: "outdated-question" });
    expect(statuses(core, askId)).toMatchObject({ guarantee: "open", retries: "open" });
    expect(heard).toEqual([]);
  });

  test("a deleted question added again under its ID is at a new wording, so the old one is refused", async () => {
    const { core, askId } = await createdPaged();
    const update = core.update({
      askId,
      actions: [
        { action: "delete", questionId: "rollout" },
        { action: "add", question: { id: "rollout", title: "Rollout order" } },
        { action: "page", file: PROBE, questions: ["rollout"] },
      ],
    });
    expect(update).toMatchObject({ kind: "updated" });
    const outcome = core.shellCommand(askId, {
      kind,
      questions: [{ questionId: "rollout", wording: 1 }],
    });
    expect(outcome).toMatchObject({ ok: false, refusal: "outdated-question" });
  });

  test("a question named twice, an unknown one and a final one refuse the whole request", async () => {
    const { core, askId } = await createdPaged();
    const named = (questionId: string) => ({ questionId, wording: 1 });
    expect(
      core.shellCommand(askId, { kind, questions: [named("guarantee"), named("guarantee")] }),
    ).toMatchObject({ ok: false, refusal: "repeated" });
    expect(
      core.shellCommand(askId, { kind, questions: [named("guarantee"), named("nope")] }),
    ).toMatchObject({ ok: false, refusal: "unknown-question" });
    draft(core, askId, "retention", plainOf(["d7"]));
    core.shellCommand(askId, { kind: "decline", questionId: "retries" });
    expect(
      core.shellCommand(askId, { kind, questions: [named("guarantee"), named("retries")] }),
    ).toMatchObject({ ok: false, refusal: "locked" });
    expect(statuses(core, askId).guarantee).toBe("open");
  });

  test("the 1.0 form, a question ID alone, still applies", async () => {
    const { core, askId } = await createdPaged();
    reword(core, askId, "retries");
    const outcome = core.shellCommand(askId, { kind, questionId: "retries" });
    expect(eventsOf(outcome)).toHaveLength(1);
    expect(statuses(core, askId).retries).toBe(settled);
  });
});

describe("a decline with several questions", () => {
  test("gives each question its own event and the one reason", async () => {
    const { core, askId } = await createdPaged();
    const events = eventsOf(
      core.shellCommand(askId, {
        kind: "decline",
        reason: "Not needed",
        questions: [
          { questionId: "guarantee", wording: 1 },
          { questionId: "retries", wording: 1 },
        ],
      }),
    );
    expect(events.map((event) => event.type === "declined" && event.reason)).toEqual([
      "Not needed",
      "Not needed",
    ]);
    const questions = openView(core.board(askId)).status.questions;
    expect(questions.slice(0, 2).map(({ declined }) => declined)).toEqual([
      { reason: "Not needed" },
      { reason: "Not needed" },
    ]);
  });
});
