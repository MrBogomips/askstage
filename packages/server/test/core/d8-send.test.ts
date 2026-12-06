import { describe, expect, test } from "bun:test";
import { created, draft, draftNumber, openView, plainOf } from "./fakes.ts";

// D8: Send sends what the answers bar showed. It names each draft by the number the user was shown;
// if the session holds another one by then, or a question is named twice or has no draft, nothing
// is sent.

type Core = Awaited<ReturnType<typeof created>>["core"];
const numbers = (core: Core, askId: string) =>
  Object.fromEntries(
    openView(core.board(askId)).status.questions.map(({ id, draft }) => [id, draft?.number]),
  );

describe("draft numbers", () => {
  test("D8: count the ask's drafts across questions; a new draft of a question takes the next one", async () => {
    const { core, askId } = await created();
    draft(core, askId, "database");
    expect(numbers(core, askId)).toEqual({ database: 1, region: undefined });
    draft(core, askId, "region");
    draft(core, askId, "database", plainOf(["sqlite"]));
    expect(numbers(core, askId)).toEqual({ database: 3, region: 2 });
  });

  test("D8: a withdrawal takes no number, and a refused draft takes none either", async () => {
    const { core, askId } = await created();
    draft(core, askId, "database");
    draft(core, askId, "database", null);
    draft(core, askId, "region", plainOf([], ""));
    draft(core, askId, "region");
    expect(numbers(core, askId)).toEqual({ database: undefined, region: 2 });
  });
});

describe("a Send the session refuses whole", () => {
  test("D8: naming an earlier draft number is refused stale, and nothing is sent", async () => {
    const { core, askId, heard } = await created();
    draft(core, askId, "database", plainOf(["postgres"]), { summary: "Keep PostgreSQL" });
    const shown = draftNumber(core, askId, "database") ?? 0;
    draft(core, askId, "database", plainOf(["sqlite"]), { summary: "Keep PostgreSQL" });
    heard.length = 0;
    const outcome = core.shellCommand(askId, {
      kind: "send",
      answers: [{ questionId: "database", draft: shown }],
    });
    expect(outcome).toMatchObject({ ok: false, refusal: "stale" });
    expect(heard).toEqual([]);
    expect(core.read(askId, `${core.epoch}.0`)).toMatchObject({ events: [] });
    expect(openView(core.board(askId)).status.questions[0]).toMatchObject({
      status: "open",
      draft: { number: 2, value: { options: ["sqlite"], text: "" } },
    });
    const fresh = core.shellCommand(askId, {
      kind: "send",
      answers: [{ questionId: "database", draft: 2 }],
    });
    expect(fresh.ok && fresh.groups.flat()).toMatchObject([
      { type: "answer", value: { options: ["sqlite"], text: "" } },
    ]);
  });

  test("D8: one stale answer among good ones refuses the whole Send", async () => {
    const { core, askId } = await created();
    draft(core, askId, "database");
    draft(core, askId, "region");
    const outcome = core.shellCommand(askId, {
      kind: "send",
      answers: [
        { questionId: "database", draft: 1 },
        { questionId: "region", draft: 1 },
      ],
    });
    expect(outcome).toMatchObject({ ok: false, refusal: "stale" });
    expect(numbers(core, askId)).toEqual({ database: 1, region: 2 });
    expect(core.board(askId)?.state).toBe("waiting");
  });

  test("D8: naming a question twice is refused repeated: the agent never reads one answer as two", async () => {
    const { core, askId } = await created();
    draft(core, askId, "database");
    draft(core, askId, "region");
    const outcome = core.shellCommand(askId, {
      kind: "send",
      answers: [
        { questionId: "database", draft: 1 },
        { questionId: "region", draft: 2 },
        { questionId: "database", draft: 1 },
      ],
    });
    expect(outcome).toMatchObject({ ok: false, refusal: "repeated" });
    expect(core.read(askId, `${core.epoch}.0`)).toMatchObject({ events: [] });
    const once = core.shellCommand(askId, {
      kind: "send",
      answers: [{ questionId: "database", draft: 1 }],
    });
    expect(once.ok && once.groups.flat()).toHaveLength(1);
  });

  test("D8: naming a question with no draft is refused no-draft, and the other draft stays unsent", async () => {
    const { core, askId } = await created();
    draft(core, askId, "database");
    const outcome = core.shellCommand(askId, {
      kind: "send",
      answers: [
        { questionId: "database", draft: 1 },
        { questionId: "region", draft: 1 },
      ],
    });
    expect(outcome).toMatchObject({ ok: false, refusal: "no-draft" });
    expect(numbers(core, askId)).toEqual({ database: 1, region: undefined });
    for (const questionId of ["nope", "region"]) {
      expect(
        core.shellCommand(askId, { kind: "send", answers: [{ questionId, draft: 1 }] }),
      ).toMatchObject({ ok: false, refusal: "no-draft" });
    }
  });

  test("D8: a draft already sent cannot be sent again", async () => {
    const { core, askId } = await created();
    draft(core, askId, "database");
    const send = { kind: "send", answers: [{ questionId: "database", draft: 1 }] } as const;
    expect(core.shellCommand(askId, send).ok).toBe(true);
    expect(core.shellCommand(askId, send)).toMatchObject({ ok: false, refusal: "no-draft" });
  });
});
