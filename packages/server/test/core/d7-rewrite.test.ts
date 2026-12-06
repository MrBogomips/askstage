import { describe, expect, test } from "bun:test";
import { answer, createdPaged, DELIVERY, draft, openView, PROBE, send } from "./fakes.ts";

// D7: a page rewritten and declared again is a new revision; what the user did on an earlier one
// stays, and says which revision produced it.

describe("a page rewritten after the user answered", () => {
  test("D7: keeps the answer, with its earlier page.rev, beside the page's new revision", async () => {
    const { core, askId, pageFiles } = await createdPaged();
    const event = answer(core, askId, "rollout", { order: ["eu", "us"] }, "EU first");
    expect(event.page).toEqual({ file: PROBE, rev: 1 });
    pageFiles.write(PROBE, "<p>Probe page, rewritten</p>");
    const outcome = core.update({
      askId,
      actions: [{ action: "page", file: PROBE, questions: ["rollout"] }],
    });
    expect(outcome).toMatchObject({ kind: "updated", applied: [{ action: "page", rev: 2 }] });
    expect(core.question(askId, "rollout")).toMatchObject({
      question: {
        status: "answered",
        answer: { value: { order: ["eu", "us"] }, source: "page", page: { file: PROBE, rev: 1 } },
        page: { file: PROBE, rev: 2, questions: ["rollout"] },
      },
    });
    expect(openView(core.board(askId)).status.questions[2]?.answer?.page).toEqual({
      file: PROBE,
      rev: 1,
    });
    const read = core.read(askId, `${core.epoch}.0`);
    expect(read).toMatchObject({ events: [{ type: "answer", page: { file: PROBE, rev: 1 } }] });
  });

  test("D7: drafts made on revision 1 come back on revision 2, outdated, and are sent with revision 1", async () => {
    const { core, askId, pageFiles } = await createdPaged();
    draft(core, askId, "guarantee", "At least once", { summary: "At least once" });
    draft(core, askId, "retries", { attempts: 7 }, { summary: "Exponential from 1 s, 7 attempts" });
    pageFiles.write(DELIVERY, "<p>Delivery, revision B</p>");
    core.update({
      askId,
      actions: [
        { action: "page", file: DELIVERY, questions: ["guarantee", "retries"] },
        { action: "reply", text: "Done: the page is rewritten." },
      ],
    });
    const drafts = openView(core.board(askId)).status.questions.flatMap(({ draft }) =>
      draft === undefined ? [] : [draft],
    );
    expect(drafts.map(({ page, outdated }) => ({ page, outdated }))).toEqual([
      { page: { file: DELIVERY, rev: 1 }, outdated: true },
      { page: { file: DELIVERY, rev: 1 }, outdated: true },
    ]);
    const sent = send(core, askId, "guarantee", "retries");
    if (!sent.ok) throw new Error(sent.detail);
    expect(sent.groups.flat().map((event) => event.type === "answer" && event.page)).toEqual([
      { file: DELIVERY, rev: 1 },
      { file: DELIVERY, rev: 1 },
    ]);
    expect(core.question(askId, "retries")).toMatchObject({
      question: {
        answer: { summary: "Exponential from 1 s, 7 attempts", page: { file: DELIVERY, rev: 1 } },
        page: { file: DELIVERY, rev: 2 },
      },
    });
  });

  test("D7: a draft handed over again by the new revision is no longer outdated", async () => {
    const { core, askId } = await createdPaged();
    draft(core, askId, "guarantee", "At least once");
    core.update({
      askId,
      actions: [{ action: "page", file: DELIVERY, questions: ["guarantee", "retries"] }],
    });
    expect(draft(core, askId, "guarantee", "At least once").ok).toBe(true);
    expect(openView(core.board(askId)).status.questions[0]?.draft).toMatchObject({
      page: { file: DELIVERY, rev: 2 },
    });
    expect(openView(core.board(askId)).status.questions[0]?.draft).not.toHaveProperty("outdated");
  });
});
