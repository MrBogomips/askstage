import { describe, expect, test } from "bun:test";
import { type FeedbackAction, issueBody, issueTitle } from "@askstage/contract";
import { CLOSE, created, createdPaged, DELIVERY, openView } from "./fakes.ts";

// The agent's drafted Issue (page contract, section 6.2, `feedback`): the session process writes
// the body in the fixed format with its own counts, keeps the latest draft at a revision that goes
// up, shows it in the board's state, and refuses one whose GitHub address would be too long.

const BUG: FeedbackAction = {
  action: "feedback",
  kind: "bug",
  title: "Send hides on a short window",
  environment: "AskStage 1.0.0 · a harness 2.1 · Firefox 140 · macOS 26 · local",
  happened: "Send moved below the edge.",
  expected: "Send stays in view.",
  steps: "Make the window 400 px high.",
};

describe("the drafted Issue", () => {
  test("is held at revision 1 with the session's counts, heard as a state change", async () => {
    const { core, askId, heard } = await created();
    expect(core.update({ askId, actions: [BUG] })).toEqual({
      kind: "updated",
      askId,
      state: "waiting",
      applied: [{ action: "feedback" }],
    });
    const { action: _, ...draft } = BUG;
    expect(openView(core.board(askId)).status.feedback).toEqual({
      rev: 1,
      kind: "bug",
      title: issueTitle(draft),
      body: issueBody(draft, { questions: 2, pages: 0, rewrites: 0 }, 0),
    });
    expect(heard).toEqual([{ type: "state", askId }]);
  });

  test("a later draft replaces it at the next revision, and counts pages and rewrites", async () => {
    const { core, askId, pageFiles } = await createdPaged();
    core.update({ askId, actions: [BUG] });
    pageFiles.write(DELIVERY, "<p>Delivery, revision B</p>");
    core.update({
      askId,
      actions: [{ action: "page", file: DELIVERY, questions: ["guarantee", "retries"] }],
    });
    const feedback = {
      action: "feedback",
      kind: "feedback",
      title: "A key to send",
      environment: "AskStage 1.0.0 · local",
      change: "A key to send the ready answers.",
    } as const;
    core.update({ askId, actions: [feedback] });
    const held = openView(core.board(askId)).status.feedback;
    expect(held).toMatchObject({ rev: 2, kind: "feedback", title: "[feedback] A key to send" });
    expect(held?.body).toContain("4 questions, 2 pages, 1 rewrite.");
  });

  test("a draft whose GitHub address would pass 8,000 characters is refused, naming the length", async () => {
    const { core, askId } = await created();
    const long = "a b ".repeat(500);
    const outcome = core.update({
      askId,
      actions: [{ ...BUG, happened: long, expected: long, steps: long }],
    });
    expect(outcome).toMatchObject({ kind: "refused", index: 0 });
    expect(JSON.stringify(outcome)).toContain("over 8000");
    expect(openView(core.board(askId)).status.feedback).toBeUndefined();
  });

  test("a closed ask takes no draft", async () => {
    const { core, askId } = await created();
    core.update({ askId, actions: [CLOSE] });
    expect(core.update({ askId, actions: [BUG] })).toEqual({ kind: "closed", askId });
  });
});
