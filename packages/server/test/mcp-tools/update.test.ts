import { afterAll, describe, expect, test } from "bun:test";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { ERROR_TEXT_MAX_CHARS, RESULT_VERSIONS, SCHEMA_IDS } from "@askstage/contract";
import { validateAgainst } from "@askstage/contract/validate";
import type { AskCore, CoreEvent, UpdateOutcome } from "../../src/core/index.ts";
import { pageFilesOf } from "../../src/page-files.ts";
import {
  ASK_ID,
  answerOnBoard,
  connect,
  depsWith,
  EPOCH,
  fakeCore,
  jsonOf,
  memoryPages,
  pageText,
  plainQuestion,
  realCore,
  realSession,
  textOf,
} from "./helpers.ts";

const A = "checkout-plan-p8r3";

const call = async (outcome: UpdateOutcome | (() => UpdateOutcome), args: unknown) => {
  const requests: unknown[] = [];
  const core = fakeCore({
    update: (request) => {
      requests.push(request);
      return typeof outcome === "function" ? outcome() : outcome;
    },
  });
  const { deps, written } = depsWith(core);
  const { client, close } = await connect(deps);
  const result = await client.callTool({ name: "update", arguments: args as never });
  await close();
  return { result, requests, core, written };
};

const rewording = {
  askId: A,
  actions: [
    { action: "add", question: plainQuestion("q4", "When?") },
    { action: "change", questionId: "q2", title: "Which database, for the EU?" },
  ],
};

describe("updating an ask", () => {
  test("adding and changing: each question with its new wording, the ask's state, unchecked, no cursor", async () => {
    const applied = [
      { action: "add", questionId: "q4", wording: 1 },
      { action: "change", questionId: "q2", wording: 2 },
    ] as const;
    const { result, requests } = await call(
      { kind: "updated", askId: A, state: "partly-answered", applied },
      rewording,
    );
    expect(result.isError).toBeFalsy();
    const json = jsonOf(result);
    expect(json).toEqual({
      versions: RESULT_VERSIONS,
      epoch: EPOCH,
      askId: A,
      state: "partly-answered",
      applied,
      unchecked: true,
    });
    expect(validateAgainst(SCHEMA_IDS.updateResult, json).ok).toBe(true);
    expect(textOf(result)).not.toContain("cursor");
    expect(requests).toEqual([rewording]);
  });

  test("every action of a closing update is reported, in order", async () => {
    const applied = [
      { action: "add", questionId: "q4", wording: 1 },
      { action: "delete", questionId: "q1" },
      { action: "page", file: ".askstage/pages/plan.html", rev: 2 },
      { action: "reply", questionId: "q2" },
      { action: "close" },
    ] as const;
    const { result } = await call({ kind: "updated", askId: A, state: "closed", applied }, {});
    const json = jsonOf(result);
    expect(json).toEqual({
      versions: RESULT_VERSIONS,
      epoch: EPOCH,
      askId: A,
      state: "closed",
      applied,
      unchecked: true,
    });
    expect(validateAgainst(SCHEMA_IDS.updateResult, json).ok).toBe(true);
  });

  test("touches nothing but update after the owner check: no read, no markRead", async () => {
    const { core } = await call(
      { kind: "updated", askId: A, state: "waiting", applied: [] },
      { askId: A, actions: [{ action: "close", reason: "Done." }] },
    );
    expect(core.calls).toEqual(["bind", `ownerRefusal ${A}`, "update"]);
  });
});

describe("refused updates", () => {
  test("changing an answered question names the action, the question and why", async () => {
    const { result } = await call(
      {
        kind: "refused",
        askId: A,
        index: 1,
        questionId: "q2",
        detail: "it cannot be changed: the user answered or declined it, which is final",
      },
      rewording,
    );
    expect(result.isError).toBe(true);
    const text = textOf(result);
    expect(text).toContain("actions[1]");
    expect(text).toContain('"q2"');
    expect(text).toContain("which is final");
    expect(text).toContain("nothing was changed");
  });

  test("a refusal without a question names the action only", async () => {
    const { result } = await call(
      {
        kind: "refused",
        askId: A,
        index: 2,
        detail: "an ask holds at most 50 pages",
      },
      rewording,
    );
    expect(result.isError).toBe(true);
    expect(textOf(result)).toContain("actions[2]");
    expect(textOf(result)).not.toContain(" on ");
  });

  test("a refusal of the check after every action names no action", async () => {
    const { result } = await call(
      {
        kind: "refused",
        askId: A,
        detail: 'the question "q1" has neither a plain form nor a page that lists it',
      },
      rewording,
    );
    expect(result.isError).toBe(true);
    expect(textOf(result)).toContain("after the actions");
    expect(textOf(result)).not.toContain("actions[");
  });

  test("stays under 4,000 characters, however long the reason", async () => {
    const { result } = await call(
      { kind: "refused", askId: A, index: 0, questionId: "q1", detail: "x".repeat(10_000) },
      rewording,
    );
    expect(textOf(result).length).toBeLessThan(ERROR_TEXT_MAX_CHARS);
  });

  test("a request outside the input format lists its problems", async () => {
    const { result } = await call(
      {
        kind: "invalid",
        problems: [
          {
            path: "/actions/0/questionId",
            field: "actions[0].questionId",
            expected: "a question ID",
            message: "actions[0].questionId must be a question ID",
          },
        ],
      },
      { askId: A, actions: [{ action: "delete", questionId: "" }] },
    );
    expect(result.isError).toBe(true);
    expect(textOf(result)).toStartWith("The update was not applied");
    expect(textOf(result)).toContain("actions[0].questionId must be a question ID");
  });
});

describe("closed and discarded asks", () => {
  test.each(["closed", "discarded"] as const)(
    "%s is a typed result, not an error",
    async (kind) => {
      const { result } = await call(
        { kind, askId: A },
        { askId: A, actions: [{ action: "close", reason: "Done." }] },
      );
      expect(result.isError).toBeFalsy();
      const json = jsonOf(result);
      expect(json).toEqual({ versions: RESULT_VERSIONS, epoch: EPOCH, askId: A, outcome: kind });
      expect(validateAgainst(SCHEMA_IDS.updateOutcome, json).ok).toBe(true);
    },
  );

  test("a failure inside is an error, and stderr names only its class", async () => {
    const { result, written } = await call(() => {
      throw new Error(`update of ${A} failed`);
    }, rewording);
    expect(result.isError).toBe(true);
    expect(textOf(result)).toContain("failed inside");
    expect(written).toEqual(["askstage: update failed: Error"]);
  });
});

// The tool over the real ask-core, with the user acting through the shell's commands.
describe("updates over ask-core", () => {
  const three = {
    askId: ASK_ID,
    questions: [
      plainQuestion("q1", "First?"),
      plainQuestion("q2", "Second?"),
      plainQuestion("q3", "Third?"),
    ],
  };
  const closing = { action: "close", reason: "I have what I need." };

  const open = async (pages = memoryPages()) => {
    const session = await realSession(realCore({ pages }));
    await session.call("ask", three);
    return { ...session, pages };
  };

  const orderOf = (core: AskCore) => {
    const view = core.board(ASK_ID);
    return view?.state === "discarded" ? [] : view?.document.questions.map((q) => q.id);
  };

  const shown = (core: AskCore, questionId: string) => {
    const view = core.board(ASK_ID);
    if (view === undefined || view.state === "discarded") return undefined;
    return {
      question: view.document.questions.find((q) => q.id === questionId),
      status: view.status.questions.find((q) => q.id === questionId),
    };
  };

  const heard = (core: AskCore) => {
    const events: CoreEvent["type"][] = [];
    core.subscribe((event) => events.push(event.type));
    return events;
  };

  test("a question added after another lands there, at wording 1; a changed question takes the next wording", async () => {
    const { core, call, close } = await open();
    const updated = await call("update", {
      askId: ASK_ID,
      actions: [
        { action: "add", question: plainQuestion("q4", "Fourth?"), after: "q1" },
        { action: "change", questionId: "q3", title: "Third, reworded?" },
      ],
    });
    expect(updated).toEqual({
      versions: RESULT_VERSIONS,
      epoch: core.epoch,
      askId: ASK_ID,
      state: "waiting",
      applied: [
        { action: "add", questionId: "q4", wording: 1 },
        { action: "change", questionId: "q3", wording: 2 },
      ],
      unchecked: true,
    });
    expect(validateAgainst(SCHEMA_IDS.updateResult, updated).ok).toBe(true);
    expect(orderOf(core)).toEqual(["q1", "q4", "q2", "q3"]);
    expect(shown(core, "q3")?.question).toMatchObject({ wording: 2, title: "Third, reworded?" });
    await close();
  });

  test("one update adding, changing and declaring a page reports each action with its wording or revision", async () => {
    const pages = memoryPages({ ".askstage/pages/plan.html": pageText("Plan") });
    const { core, call, close } = await open(pages);
    const updated = await call("update", {
      askId: ASK_ID,
      actions: [
        { action: "add", question: { id: "q4", title: "Fourth?" } },
        { action: "change", questionId: "q4", title: "Fourth, reworded?" },
        { action: "page", file: ".askstage/pages/plan.html", questions: ["q4", "q1"] },
      ],
    });
    expect(updated).toEqual({
      versions: RESULT_VERSIONS,
      epoch: core.epoch,
      askId: ASK_ID,
      state: "waiting",
      applied: [
        { action: "add", questionId: "q4", wording: 1 },
        { action: "change", questionId: "q4", wording: 2 },
        { action: "page", file: ".askstage/pages/plan.html", rev: 1 },
      ],
      unchecked: true,
    });
    expect(validateAgainst(SCHEMA_IDS.updateResult, updated).ok).toBe(true);
    const view = core.board(ASK_ID);
    expect(view?.state !== "discarded" && view?.document.pages).toEqual([
      { file: ".askstage/pages/plan.html", rev: 1, questions: ["q4", "q1"] },
    ]);
    // The page took q1 from its plain form.
    expect(shown(core, "q1")?.question?.plain).toBeUndefined();
    await close();
  });

  test("a page action naming an unreadable file changes nothing, and uses up no revision", async () => {
    const pages = memoryPages({ ".askstage/pages/big.html": "too-large" });
    const { core, callRaw, call, close } = await open(pages);
    const before = core.board(ASK_ID);
    const events = heard(core);
    for (const file of [".askstage/pages/missing.html", ".askstage/pages/big.html"]) {
      const refused = await callRaw("update", {
        askId: ASK_ID,
        actions: [
          { action: "activity", text: "Drafting the plan" },
          { action: "page", file, questions: ["q1"] },
        ],
      });
      expect(refused.isError).toBe(true);
      expect(textOf(refused)).toContain("actions[1]");
      expect(textOf(refused)).toContain(`"${file}"`);
      expect(textOf(refused)).toContain("nothing was changed");
    }
    expect(core.board(ASK_ID)).toEqual(before);
    expect(events).toEqual([]);
    pages.files.set(".askstage/pages/missing.html", pageText("Plan"));
    const updated = await call("update", {
      askId: ASK_ID,
      actions: [{ action: "page", file: ".askstage/pages/missing.html", questions: ["q1"] }],
    });
    expect(updated.applied).toEqual([
      { action: "page", file: ".askstage/pages/missing.html", rev: 1 },
    ]);
    await close();
  });

  test("a page declared again takes the next revision of its file", async () => {
    const pages = memoryPages({ ".askstage/pages/plan.html": pageText("Plan") });
    const { call, close } = await open(pages);
    const page = { action: "page", file: ".askstage/pages/plan.html", questions: ["q1"] };
    await call("update", { askId: ASK_ID, actions: [page] });
    pages.files.set(".askstage/pages/plan.html", pageText("Plan, revised"));
    const again = await call("update", { askId: ASK_ID, actions: [page] });
    expect(again.applied).toEqual([{ action: "page", file: ".askstage/pages/plan.html", rev: 2 }]);
    await close();
  });

  test("an update is all or none: a refused action leaves every earlier one unapplied", async () => {
    const { core, callRaw, close } = await open();
    const result = await callRaw("update", {
      askId: ASK_ID,
      actions: [
        { action: "add", question: plainQuestion("q5", "Fifth?") },
        { action: "change", questionId: "nowhere", title: "Missing" },
      ],
    });
    expect(result.isError).toBe(true);
    const text = textOf(result);
    expect(text).toContain("actions[1]");
    expect(text).toContain('"nowhere"');
    expect(text).toContain("nothing was changed");
    expect(orderOf(core)).toEqual(["q1", "q2", "q3"]);
    await close();
  });

  test("changing or deleting a question the user answered is refused, since the answer is final", async () => {
    const { core, callRaw, close } = await open();
    answerOnBoard(core, ASK_ID, "q2");
    for (const action of [
      { action: "change", questionId: "q2", title: "Reworded" },
      { action: "delete", questionId: "q2" },
      { action: "answer", questionId: "q2", value: "SQLite", summary: "SQLite" },
    ]) {
      const refused = await callRaw("update", { askId: ASK_ID, actions: [action] });
      expect(refused.isError).toBe(true);
      expect(textOf(refused)).toContain("actions[0]");
      expect(textOf(refused)).toContain('"q2"');
      expect(textOf(refused)).toContain("which is final");
    }
    // Nothing changed: the question is still at wording 1 with its answer.
    expect(shown(core, "q2")?.question?.wording).toBe(1);
    expect(shown(core, "q2")?.status).toMatchObject({
      status: "answered",
      answer: { summary: "PostgreSQL", source: "plain" },
    });
    await close();
  });

  test("a question the agent changes keeps no draft made for its earlier wording", async () => {
    const { core, call, close } = await open();
    const drafted = core.shellCommand(ASK_ID, {
      kind: "draft",
      questionId: "q1",
      wording: 1,
      value: { options: ["sqlite"], text: "" },
      summary: "SQLite",
    });
    expect(drafted.ok).toBe(true);
    expect(shown(core, "q1")?.status?.draft).toBeDefined();
    await call("update", {
      askId: ASK_ID,
      actions: [{ action: "change", questionId: "q1", title: "First, reworded?" }],
    });
    expect(shown(core, "q1")?.status?.draft).toBeUndefined();
    // The shell's draft for the earlier wording is refused.
    const stale = core.shellCommand(ASK_ID, {
      kind: "draft",
      questionId: "q1",
      wording: 1,
      value: { options: ["sqlite"], text: "" },
      summary: "SQLite",
    });
    expect(stale).toMatchObject({ ok: false, refusal: "outdated-question" });
    await close();
  });

  test("an answer the agent records appends no event and makes the question answered from the terminal", async () => {
    const { core, call, close } = await open();
    const update = await call("update", {
      askId: ASK_ID,
      actions: [{ action: "answer", questionId: "q1", value: "PostgreSQL", summary: "PostgreSQL" }],
    });
    expect(update).toMatchObject({
      state: "partly-answered",
      applied: [{ action: "answer", questionId: "q1" }],
    });
    expect(core.board(ASK_ID)?.state).toBe("partly-answered");
    expect(shown(core, "q1")?.status).toMatchObject({
      status: "answered",
      answer: { value: "PostgreSQL", summary: "PostgreSQL", source: "terminal" },
    });
    const read = core.read(ASK_ID, `${core.epoch}.0`);
    expect(read).toMatchObject({ kind: "events", events: [] });
    await close();
  });

  test("a deleted question's ID comes back at its next wording, and the last question cannot be deleted", async () => {
    const { core, callRaw, call, close } = await open();
    await call("update", { askId: ASK_ID, actions: [{ action: "delete", questionId: "q2" }] });
    const readded = await call("update", {
      askId: ASK_ID,
      actions: [{ action: "add", question: plainQuestion("q2", "Again?") }],
    });
    expect(readded.applied).toEqual([{ action: "add", questionId: "q2", wording: 2 }]);
    await call("update", {
      askId: ASK_ID,
      actions: [
        { action: "delete", questionId: "q2" },
        { action: "delete", questionId: "q3" },
      ],
    });
    const last = await callRaw("update", {
      askId: ASK_ID,
      actions: [{ action: "delete", questionId: "q1" }],
    });
    expect(last.isError).toBe(true);
    expect(textOf(last)).toContain("an ask keeps at least one question");
    expect(orderOf(core)).toEqual(["q1"]);
    await close();
  });

  test("a question added after one the ask does not hold is refused", async () => {
    const { callRaw, close } = await open();
    const result = await callRaw("update", {
      askId: ASK_ID,
      actions: [{ action: "add", question: plainQuestion("q9", "?"), after: "nowhere" }],
    });
    expect(result.isError).toBe(true);
    expect(textOf(result)).toContain('no question "nowhere" to add after');
    await close();
  });

  test("a question with neither a plain form nor a page is refused after the actions", async () => {
    const { core, callRaw, close } = await open();
    const result = await callRaw("update", {
      askId: ASK_ID,
      actions: [{ action: "add", question: { id: "q9", title: "Unshown?" } }],
    });
    expect(result.isError).toBe(true);
    expect(textOf(result)).toContain("after the actions");
    expect(textOf(result)).toContain('"q9" has neither a plain form nor a page');
    expect(orderOf(core)).toEqual(["q1", "q2", "q3"]);
    await close();
  });

  test("no action may follow close; a closing update closes the ask", async () => {
    const { core, call, callRaw, close } = await open();
    const refused = await callRaw("update", {
      askId: ASK_ID,
      actions: [closing, { action: "add", question: plainQuestion("q9", "?") }],
    });
    expect(refused.isError).toBe(true);
    expect(textOf(refused)).toStartWith("The update was not applied");
    expect(textOf(refused)).toContain("actions[0].action: close ends the ask");
    expect(textOf(refused)).toContain("1 action follows it");
    expect(core.board(ASK_ID)?.state).toBe("waiting");
    const closed = await call("update", { askId: ASK_ID, actions: [closing] });
    expect(closed).toMatchObject({ state: "closed", applied: [{ action: "close" }] });
    const view = core.board(ASK_ID);
    expect(view?.state).toBe("closed");
    expect(view?.state !== "discarded" && view?.status.closed).toEqual({
      by: "agent",
      reason: closing.reason,
      discardedDrafts: 0,
    });
    await close();
  });

  test("a reply answers a chat message of the ask by its cursor", async () => {
    const { core, call, callRaw, close } = await open();
    const postponed = core.shellCommand(ASK_ID, { kind: "postpone", questionId: "q2" });
    const chatted = core.shellCommand(ASK_ID, { kind: "chat", questionId: "q1", text: "Why?" });
    if (!postponed.ok || !chatted.ok) throw new Error("shell command refused");
    const notChat = postponed.groups[0]?.[0]?.cursor;
    const to = chatted.groups[0]?.[0]?.cursor;
    const wrong = await callRaw("update", {
      askId: ASK_ID,
      actions: [{ action: "reply", questionId: "q1", to: notChat, text: "Because." }],
    });
    expect(wrong.isError).toBe(true);
    expect(textOf(wrong)).toContain("is not the cursor of a chat message of this ask");
    const replied = await call("update", {
      askId: ASK_ID,
      actions: [{ action: "reply", questionId: "q1", to, text: "Because." }],
    });
    expect(replied.applied).toEqual([{ action: "reply", questionId: "q1" }]);
    const view = core.board(ASK_ID);
    expect(view?.state !== "discarded" && view?.status.thread.at(-1)).toMatchObject({
      from: "agent",
      text: "Because.",
      questionId: "q1",
      to,
    });
    await close();
  });

  test("a closed ask answers every later update with the typed closed result", async () => {
    const { core, call, close } = await open();
    await call("update", { askId: ASK_ID, actions: [closing] });
    expect(await call("update", { askId: ASK_ID, actions: [closing] })).toEqual({
      versions: RESULT_VERSIONS,
      epoch: core.epoch,
      askId: ASK_ID,
      outcome: "closed",
    });
    await close();
  });

  test("a discarded ask, and one from before a restart, answer discarded, never unknown", async () => {
    const { core, call, close } = await open();
    const typed = (askId: string) => ({
      versions: RESULT_VERSIONS,
      epoch: core.epoch,
      askId,
      outcome: "discarded",
    });
    core.discardAll("session-exit");
    expect(await call("update", { askId: ASK_ID, actions: [closing] })).toEqual(typed(ASK_ID));
    const before = "sent-before-restart-k2m9";
    expect(await call("update", { askId: before, actions: [closing] })).toEqual(typed(before));
    await close();
  });

  test("more actions than an update takes are refused naming the bound", async () => {
    const { callRaw, close } = await open();
    const actions = Array.from({ length: 51 }, (_, n) => ({
      action: "add",
      question: plainQuestion(`n${n}`, "?"),
    }));
    const result = await callRaw("update", { askId: ASK_ID, actions });
    expect(result.isError).toBe(true);
    expect(textOf(result)).toContain("a list of 1 to 50 actions");
    await close();
  });
});

// Issue #127: the tool waits for a page written a moment ago before ask-core applies the update. On
// the real files and the real clock a page written just before the call is young, and the update
// that declares it is applied with the bytes just written, not refused.
describe("the update tool and a page written just before the call", () => {
  const made: string[] = [];
  afterAll(() => {
    for (const folder of made) rmSync(folder, { recursive: true, force: true });
  });

  test("declares the page with the bytes just written", async () => {
    const root = mkdtempSync(join(tmpdir(), "askstage-update-tool-"));
    made.push(root);
    mkdirSync(join(root, ".askstage", "pages"), { recursive: true });
    const file = ".askstage/pages/fresh.html";
    const { core, call, close } = await realSession(realCore({ pages: pageFilesOf(root) }));
    await call("ask", { askId: ASK_ID, questions: [plainQuestion("q1", "First?")] });
    writeFileSync(join(root, file), "<p>just written</p>");
    const updated = await call("update", {
      askId: ASK_ID,
      actions: [{ action: "page", file, questions: ["q1"] }],
    });
    expect(updated).toMatchObject({
      state: "waiting",
      applied: [{ action: "page", file, rev: 1 }],
    });
    expect(Buffer.from(core.page(ASK_ID, file)?.bytes ?? []).toString()).toBe(
      "<p>just written</p>",
    );
    await close();
  });
});
