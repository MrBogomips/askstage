import { describe, expect, test } from "bun:test";
import {
  answer,
  CLOSE,
  created,
  createdPaged,
  DELIVERY,
  draft,
  PAGE_FILES,
  PROBE,
  plainOf,
  QUESTIONS,
  WHEN,
} from "./fakes.ts";

// `fetch`'s source: one question as the ask holds it now. It never holds a page's bytes and never a
// draft.

describe("a question as the ask holds it", () => {
  test("E4: an open plain question: its declaration at its wording and its status, with no answer", async () => {
    const { core, askId } = await created();
    expect(core.question(askId, "region")).toEqual({
      kind: "question",
      askId,
      state: "waiting",
      question: { ...QUESTIONS[1], wording: 1, status: "open" } as never,
    });
  });

  test("E4: a page question carries its page as {file, rev, questions}, never the page's bytes", async () => {
    const { core, askId } = await createdPaged();
    const value = core.question(askId, "retries");
    expect(value).toEqual({
      kind: "question",
      askId,
      state: "waiting",
      question: {
        id: "retries",
        wording: 1,
        title: "Retry policy",
        topic: "Delivery",
        status: "open",
        page: { file: DELIVERY, rev: 1, questions: ["guarantee", "retries"] },
      },
    });
    const text = JSON.stringify(value);
    expect(text).not.toContain(PAGE_FILES[DELIVERY] ?? "?");
    expect(text).not.toContain("bytes");
  });

  test("E4: never a draft, of a page question or of a plain one", async () => {
    const { core, askId } = await createdPaged();
    draft(core, askId, "rollout", { order: ["eu"] }, { summary: "UNSENT-DRAFT-SUMMARY" });
    draft(core, askId, "retention", plainOf(["d7"]), { summary: "UNSENT-PLAIN-SUMMARY" });
    for (const questionId of ["rollout", "retention"]) {
      const value = core.question(askId, questionId);
      if (value.kind !== "question") throw new Error(value.kind);
      expect(value.question).not.toHaveProperty("draft");
      expect(value.question).not.toHaveProperty("answer");
      expect(JSON.stringify(value)).not.toContain("UNSENT");
    }
    const probe = core.question(askId, "rollout");
    expect(JSON.stringify(probe)).not.toContain(PAGE_FILES[PROBE] ?? "?");
  });

  test("E4: a sent answer carries its value, summary, source, page and time", async () => {
    const { core, askId } = await createdPaged();
    answer(core, askId, "rollout", { order: ["eu", "us"] }, "EU first");
    answer(core, askId, "retention", plainOf(["d30"]), "30 days");
    expect(core.question(askId, "rollout")).toMatchObject({
      state: "partly-answered",
      question: {
        status: "answered",
        answer: {
          value: { order: ["eu", "us"] },
          summary: "EU first",
          source: "page",
          page: { file: PROBE, rev: 1 },
          when: WHEN,
        },
        page: { file: PROBE, rev: 1, questions: ["rollout"] },
      },
    });
    expect(core.question(askId, "retention")).toMatchObject({
      question: {
        answer: { value: { options: ["d30"], text: "" }, source: "plain", summary: "30 days" },
      },
    });
  });

  test("E4: a declined question carries its reason and time; a postponed one carries neither", async () => {
    const { core, askId } = await created();
    core.shellCommand(askId, { kind: "decline", questionId: "database", reason: "Not mine" });
    core.shellCommand(askId, { kind: "postpone", questionId: "region" });
    expect(core.question(askId, "database")).toMatchObject({
      question: { status: "declined", declined: { reason: "Not mine", when: WHEN } },
    });
    const postponed = core.question(askId, "region");
    expect(postponed.kind === "question" && postponed.question.status).toBe("postponed");
    expect(postponed.kind === "question" && "answer" in postponed.question).toBe(false);
  });

  test("E4: deleted, missing and an ask this session does not hold are told apart", async () => {
    const { core, askId } = await created();
    core.update({ askId, actions: [{ action: "delete", questionId: "region" }] });
    expect(core.question(askId, "region")).toEqual({
      kind: "deleted",
      askId,
      questionId: "region",
    });
    expect(core.question(askId, "nope")).toEqual({ kind: "missing", askId, questionId: "nope" });
    expect(core.question("other", "nope")).toEqual({ kind: "discarded", askId: "other" });
    core.update({
      askId,
      actions: [
        { action: "add", question: { id: "region", title: "Again", plain: { text: "?" } } },
      ],
    });
    expect(core.question(askId, "region")).toMatchObject({
      kind: "question",
      question: { wording: 2, status: "open" },
    });
  });

  test("E4: a closed ask's question reports the state closed; a discarded ask's is discarded", async () => {
    const closed = await created();
    closed.core.update({ askId: closed.askId, actions: [CLOSE] });
    expect(closed.core.question(closed.askId, "database")).toMatchObject({ state: "closed" });
    const gone = await created();
    gone.core.discardAll("session-exit");
    expect(gone.core.question(gone.askId, "database")).toEqual({
      kind: "discarded",
      askId: gone.askId,
    });
  });

  test("the value returned is frozen: changing it cannot change the ask", async () => {
    const { core, askId } = await created();
    const value = core.question(askId, "region");
    if (value.kind !== "question") throw new Error(value.kind);
    expect(Object.isFrozen(value.question)).toBe(true);
    expect(Object.isFrozen(value.question.plain)).toBe(true);
  });
});
