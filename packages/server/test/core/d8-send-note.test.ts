import { describe, expect, test } from "bun:test";
import { created, draft, draftNumber, openView } from "./fakes.ts";

// The note that goes with a Send (Issue #231, board protocol 1.9): the user's own text, judged by the
// session process before anything changes. A note it does not accept refuses the whole Send; an
// accepted one is logged once, after the Send's answers, and a Send without one logs what it did.

const sendOf = (core: Awaited<ReturnType<typeof created>>["core"], askId: string, note?: string) =>
  core.shellCommand(askId, {
    kind: "send",
    answers: ["database", "region"].map((questionId) => ({
      questionId,
      draft: draftNumber(core, askId, questionId) ?? 0,
    })),
    ...(note === undefined ? {} : { note }),
  });

const logged = (core: Awaited<ReturnType<typeof created>>["core"], askId: string) =>
  core.read(askId, `${core.epoch}.0`);

const ready = async () => {
  const fixture = await created();
  draft(fixture.core, fixture.askId, "database");
  draft(fixture.core, fixture.askId, "region");
  fixture.heard.length = 0;
  return fixture;
};

describe("a note refused: the whole Send, nothing changed, nothing logged", () => {
  test.each([
    ["too long", "x".repeat(2_001)],
    ["empty", ""],
    ["only spaces and breaks", " \n\t \n"],
    ["a zero-width space", "ok​note"],
    ["a right-to-left override", "ok ‮note"],
    ["a byte-order mark", "﻿note"],
    ["a control character", "bell\u0007"],
    ["a carriage return", "two\r\nlines"],
    ["a line separator", "two lines"],
    ["a tag character", "ok\u{e0041}"],
    ["a lone surrogate", "ok\ud800"],
    ["a blank letter", "ㅤㅤ"],
  ])("%s", async (_name, note) => {
    const { core, askId, heard } = await ready();
    expect(sendOf(core, askId, note)).toMatchObject({ ok: false, refusal: "note" });
    expect(heard).toEqual([]);
    expect(logged(core, askId)).toMatchObject({ events: [] });
    expect(openView(core.board(askId)).status.questions.map((q) => q.status)).toEqual([
      "open",
      "open",
    ]);
    // The drafts are still there: the same Send without the note goes through.
    expect(sendOf(core, askId).ok).toBe(true);
  });

  test("a stale Send with a good note logs no note either", async () => {
    const { core, askId } = await ready();
    const shown = draftNumber(core, askId, "database") ?? 0;
    draft(core, askId, "database", { options: ["sqlite"], text: "" }, { summary: "SQLite" });
    const outcome = core.shellCommand(askId, {
      kind: "send",
      answers: [{ questionId: "database", draft: shown }],
      note: "careful with this one",
    });
    expect(outcome).toMatchObject({ ok: false, refusal: "stale" });
    expect(logged(core, askId)).toMatchObject({ events: [] });
  });
});

describe("a note accepted: one event, after the Send's answers", () => {
  test("line breaks, tabs, and an emoji with its variation selector pass, as written", async () => {
    const { core, askId } = await ready();
    const note = "First line\n\tindented\nThanks ❤️ \u{1f469}‍\u{1f4bb}";
    const outcome = sendOf(core, askId, note);
    expect(outcome.ok && outcome.sent).toEqual(["database", "region"]);
    const { events } = logged(core, askId) as unknown as { events: Record<string, unknown>[] };
    expect(events.map((event) => event.type)).toEqual(["answer", "answer", "note"]);
    expect(events[2]).toMatchObject({
      type: "note",
      text: note,
      questionIds: ["database", "region"],
      who: "Ada Lovelace",
    });
    expect(events.map((event) => event.cursor)).toEqual(
      [1, 2, 3].map((seq) => `${core.epoch}.${seq}`),
    );
    // The note changes no state: both questions are answered, as without it.
    expect(openView(core.board(askId)).status.questions.map((q) => q.status)).toEqual([
      "answered",
      "answered",
    ]);
  });

  test("a note of exactly 2,000 characters passes", async () => {
    const { core, askId } = await ready();
    expect(sendOf(core, askId, "n".repeat(2_000)).ok).toBe(true);
  });

  test("a Send without a note logs exactly its answers", async () => {
    const { core, askId } = await ready();
    expect(sendOf(core, askId).ok).toBe(true);
    const { events } = logged(core, askId) as unknown as { events: Record<string, unknown>[] };
    expect(events.map((event) => event.type)).toEqual(["answer", "answer"]);
  });

  test("the note names the questions that Send answered, in the order sent", async () => {
    const { core, askId } = await ready();
    const outcome = core.shellCommand(askId, {
      kind: "send",
      answers: [
        { questionId: "region", draft: draftNumber(core, askId, "region") ?? 0 },
        { questionId: "database", draft: draftNumber(core, askId, "database") ?? 0 },
      ],
      note: "region first",
    });
    expect(outcome.ok).toBe(true);
    const { events } = logged(core, askId) as unknown as { events: Record<string, unknown>[] };
    expect(events.at(-1)).toMatchObject({ type: "note", questionIds: ["region", "database"] });
  });
});
