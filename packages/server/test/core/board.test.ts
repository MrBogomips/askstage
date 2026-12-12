import { describe, expect, test } from "bun:test";
import { PAGE_LIMITS } from "@askstage/contract";
import { validateAgainst } from "@askstage/contract/validate";
import {
  act,
  answer,
  created,
  draft,
  draftNumber,
  eventsOf,
  openView,
  plainOf,
  send,
  tryAnswer,
  WHEN,
} from "./fakes.ts";

// The shell's commands: a draft is kept and shown, only Send turns drafts into answers the agent
// receives; postpone, decline, chat and close append their own events. A refused command changes
// nothing.

describe("drafts and Send", () => {
  test("a draft logs nothing, is heard as a state change and is shown with its number", async () => {
    const { core, askId, heard } = await created();
    const outcome = draft(core, askId, "region", plainOf([], "eu-west"), { summary: "EU West" });
    expect(outcome).toEqual({ ok: true, groups: [] });
    expect(heard).toEqual([{ type: "state", askId }]);
    expect(core.read(askId, `${core.epoch}.0`)).toMatchObject({ events: [] });
    expect(openView(core.board(askId)).status.questions[1]).toEqual({
      id: "region",
      status: "open",
      draft: {
        number: 1,
        value: { options: [], text: "eu-west" },
        summary: "EU West",
        source: "plain",
      },
    });
  });

  test("a draft of null withdraws the draft", async () => {
    const { core, askId } = await created();
    draft(core, askId, "region");
    expect(draft(core, askId, "region", null)).toEqual({ ok: true, groups: [] });
    expect(draftNumber(core, askId, "region")).toBeUndefined();
  });

  test("Send appends the answer, stamped with the core's clock and who answers, and drops the draft", async () => {
    const { core, askId, heard } = await created();
    draft(core, askId, "database", plainOf(["postgres"]), { summary: "PostgreSQL" });
    heard.length = 0;
    const outcome = send(core, askId, "database");
    const event = {
      type: "answer",
      questionId: "database",
      value: { options: ["postgres"], text: "" },
      summary: "PostgreSQL",
      source: "plain",
      who: "Ada Lovelace",
      when: WHEN,
      cursor: `${core.epoch}.1`,
    };
    expect(outcome).toEqual({ ok: true, groups: [[event as never]], sent: ["database"] });
    expect(heard).toEqual([{ type: "appended", askId, events: [event as never] }]);
    expect(validateAgainst("urn:askstage:output:answer-event", event).ok).toBe(true);
    expect(openView(core.board(askId)).status.questions[0]).toMatchObject({
      status: "answered",
      answer: { value: event.value, summary: "PostgreSQL", source: "plain", delivered: false },
    });
    expect(draftNumber(core, askId, "database")).toBeUndefined();
  });

  test("one Send of two answers logs one event group per answer, each heard on its own", async () => {
    const { core, askId, heard } = await created();
    draft(core, askId, "database");
    draft(core, askId, "region");
    heard.length = 0;
    const outcome = send(core, askId, "database", "region");
    if (!outcome.ok) throw new Error(outcome.detail);
    expect(outcome.groups.map((group) => group.map(({ cursor }) => cursor))).toEqual([
      [`${core.epoch}.1`],
      [`${core.epoch}.2`],
    ]);
    expect(heard.map((event) => event.type)).toEqual(["appended", "appended"]);
    const read = core.read(askId, `${core.epoch}.0`);
    if (read.kind !== "events") throw new Error(read.kind);
    expect(new Set(read.groups).size).toBe(2);
  });
});

describe("postpone, decline, chat", () => {
  test("each appends its own event, valid against the contract", async () => {
    const { core, askId } = await created();
    const declined = act(core, askId, {
      kind: "decline",
      questionId: "database",
      reason: "Not mine to decide",
    });
    const postponed = act(core, askId, { kind: "postpone", questionId: "region" });
    const chat = act(core, askId, {
      kind: "chat",
      questionId: "region",
      change: true,
      text: "Which latency matters?",
    });
    expect(declined).toMatchObject({ type: "declined", reason: "Not mine to decide" });
    expect(postponed.type).toBe("postponed");
    expect(chat).toMatchObject({ type: "chat", change: true, text: "Which latency matters?" });
    for (const event of [declined, postponed, chat]) {
      expect(validateAgainst("urn:askstage:output:event", event).ok).toBe(true);
    }
    const view = openView(core.board(askId));
    expect(view.status.questions.map(({ status }) => status)).toEqual(["declined", "postponed"]);
    expect(view.status.questions[0]?.declined).toEqual({ reason: "Not mine to decide" });
  });

  test("a postpone or a decline drops the question's draft", async () => {
    const { core, askId } = await created();
    draft(core, askId, "database");
    draft(core, askId, "region");
    act(core, askId, { kind: "postpone", questionId: "database" });
    act(core, askId, { kind: "decline", questionId: "region" });
    expect(draftNumber(core, askId, "database")).toBeUndefined();
    expect(draftNumber(core, askId, "region")).toBeUndefined();
  });

  test("an answered question takes no draft, postpone or decline; a chat message about it is taken", async () => {
    const { core, askId } = await created();
    answer(core, askId, "database");
    for (const command of [
      { kind: "postpone", questionId: "database" },
      { kind: "decline", questionId: "database" },
    ] as const) {
      expect(core.shellCommand(askId, command)).toMatchObject({ ok: false, refusal: "locked" });
    }
    expect(draft(core, askId, "database")).toMatchObject({ ok: false, refusal: "locked" });
    expect(
      eventsOf(core.shellCommand(askId, { kind: "chat", questionId: "database", text: "Why?" })),
    ).toHaveLength(1);
  });

  test("an unknown question, a bad text or reason and a change request with no question are refused, appending nothing", async () => {
    const { core, askId, heard } = await created();
    const refusals = [
      draft(core, askId, "nope"),
      core.shellCommand(askId, { kind: "postpone", questionId: "nope" }),
      core.shellCommand(askId, { kind: "decline", questionId: "nope" }),
      core.shellCommand(askId, { kind: "chat", questionId: "nope", text: "?" }),
      core.shellCommand(askId, { kind: "chat", text: "" }),
      core.shellCommand(askId, { kind: "chat", text: "x".repeat(PAGE_LIMITS.chatChars + 1) }),
      core.shellCommand(askId, { kind: "chat", change: true, text: "Reword it" }),
      core.shellCommand(askId, {
        kind: "decline",
        questionId: "region",
        reason: "x".repeat(PAGE_LIMITS.reasonChars + 1),
      }),
    ].map((outcome) => !outcome.ok && outcome.refusal);
    expect(refusals).toEqual([
      "unknown-question",
      "unknown-question",
      "unknown-question",
      "unknown-question",
      "text",
      "text",
      "change-needs-question",
      "reason",
    ]);
    expect(heard).toEqual([]);
    expect(core.board(askId)?.state).toBe("waiting");
  });
});

describe("a chat message and a decline reason hold the note's rule", () => {
  test.each([
    ["a zero-width space", "ok\u200bnote"],
    ["a tag character", "ok\u{e0041}\u{e0042}"],
    ["a right-to-left override", "ok \u202eevil"],
    ["a stray joiner", "ok\u200dnote"],
    ["a byte-order mark", "\ufeffnote"],
    ["only spaces", "  \n "],
    ["a joiner after a line break", "ok \u{1f600}\n\u200d\u{1f600}"],
    ["a joiner before a line break", "\u{1f600}\u200d\n\u{1f600}"],
    ["a selector after a line break", "ok \u{1f600}\n\ufe0f"],
    ["a selector after a tab, before a keycap's mark", "1\t\ufe0f\u20e3"],
    ["joiners between tabs", "\u{1f600}\t\u200d\u{1f600}\t\u{1f600}\t\u200d\u{1f600}"],
  ])("a message with %s is refused as text, changing and logging nothing", async (_name, text) => {
    const { core, askId, heard } = await created();
    expect(core.shellCommand(askId, { kind: "chat", text })).toMatchObject({
      ok: false,
      refusal: "text",
    });
    expect(
      core.shellCommand(askId, { kind: "chat", questionId: "region", change: true, text }),
    ).toMatchObject({ ok: false, refusal: "text" });
    expect(heard).toEqual([]);
    expect(core.read(askId, `${core.epoch}.0`)).toMatchObject({ events: [] });
    // The same message without it goes through.
    expect(eventsOf(core.shellCommand(askId, { kind: "chat", text: "ok note" }))).toHaveLength(1);
  });

  test("a refusal names the problem, and line breaks, tabs and an emoji pass as written", async () => {
    const { core, askId } = await created();
    const refused = core.shellCommand(askId, { kind: "chat", text: "a\u200bb" });
    expect(refused).toMatchObject({
      ok: false,
      refusal: "text",
      detail: "a message holds a character that does not show or that reorders the text",
    });
    const text = "line one\n\tindented\nDone \u2764\ufe0f \u{1f469}\u200d\u{1f4bb}";
    expect(eventsOf(core.shellCommand(askId, { kind: "chat", text }))[0]).toMatchObject({
      type: "chat",
      text,
    });
  });

  test("a reason with a character that does not show is refused as reason, changing nothing", async () => {
    const { core, askId, heard } = await created();
    draft(core, askId, "region");
    heard.length = 0;
    for (const reason of [
      "no\u200bpe",
      "no\u{e0041}",
      "no\u202epe",
      "no\u200dpe",
      "ok \u{1f600}\n\u200d\u{1f600}",
      "ok \u{1f600}\n\ufe0f",
      "1\t\ufe0f\u20e3",
    ]) {
      expect(
        core.shellCommand(askId, { kind: "decline", questionId: "region", reason }),
      ).toMatchObject({ ok: false, refusal: "reason" });
    }
    expect(heard).toEqual([]);
    expect(core.read(askId, `${core.epoch}.0`)).toMatchObject({ events: [] });
    expect(draftNumber(core, askId, "region")).toBeDefined();
    const reason = "Not mine \u2764\ufe0f\nto decide";
    expect(
      eventsOf(core.shellCommand(askId, { kind: "decline", questionId: "region", reason })),
    ).toMatchObject([{ type: "declined", reason }]);
  });
});

describe("a draft's value and summary", () => {
  test("a summary that is not one line, and a value that breaks the limits, are refused", async () => {
    const { core, askId, heard } = await created();
    const big = "x".repeat(PAGE_LIMITS.valueChars + 1);
    let deep: unknown = "x";
    for (let level = 0; level <= PAGE_LIMITS.valueDepth; level += 1) deep = [deep];
    const refusals = [
      draft(core, askId, "region", undefined, { summary: "two\nlines" }),
      draft(core, askId, "region", undefined, { summary: "" }),
      draft(core, askId, "region", plainOf([], big)),
      draft(core, askId, "region", deep as never),
      draft(core, askId, "region", Number.NaN),
    ].map((outcome) => !outcome.ok && outcome.refusal);
    expect(refusals).toEqual(["summary", "summary", "too-large", "too-deep", "not-json"]);
    expect(heard).toEqual([]);
  });

  test("D2: a value of 10,000 nested arrays is refused, and the session goes on", async () => {
    const { core, askId, heard } = await created();
    let nested: unknown = [];
    for (let level = 0; level < 10_000; level += 1) nested = [nested];
    const outcome = draft(core, askId, "region", nested as never);
    expect(outcome.ok).toBe(false);
    expect(!outcome.ok && ["too-deep", "too-large"]).toContain(!outcome.ok && outcome.refusal);
    expect(heard).toEqual([]);
    expect(draft(core, askId, "region", plainOf([], "fine")).ok).toBe(true);
  });
});

describe("the user's close", () => {
  test("appends the closed event listing what returns unanswered, then is heard as a close", async () => {
    const { core, askId, heard } = await created();
    answer(core, askId, "database");
    heard.length = 0;
    const [event] = eventsOf(core.shellCommand(askId, { kind: "close" }));
    expect(event).toEqual({
      type: "closed",
      by: "user",
      unanswered: ["region"],
      who: "Ada Lovelace",
      when: WHEN,
      cursor: `${core.epoch}.2`,
    });
    expect(validateAgainst("urn:askstage:output:event", event).ok).toBe(true);
    expect(heard).toEqual([
      { type: "appended", askId, events: [event as never] },
      { type: "closed", askId, reason: "user" },
    ]);
    expect(core.board(askId)).toMatchObject({ state: "closed", closed: "user" });
  });
});

describe("asks the shell cannot act on", () => {
  test("an ask this session does not hold is refused closed", async () => {
    const { core } = await created();
    expect(tryAnswer(core, "other")).toMatchObject({ ok: false, refusal: "closed" });
  });

  test("the board view marks an answer delivered once the agent has received it", async () => {
    const { core, askId } = await created();
    answer(core, askId, "database");
    expect(openView(core.board(askId)).status.questions[0]?.answer?.delivered).toBe(false);
    core.markRead(askId, `${core.epoch}.1`);
    expect(openView(core.board(askId)).status.questions[0]?.answer?.delivered).toBe(true);
  });
});
