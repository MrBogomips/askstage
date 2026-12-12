import { describe, expect, test } from "bun:test";
import type { QuestionInput } from "@askstage/contract";
import {
  ASK_ID,
  answer,
  coreWith,
  createdPaged,
  draft,
  eventsOf,
  openView,
  send,
} from "./fakes.ts";

// E8: the value of a plain answer is `{ options, text }`, options in the order of the declaration,
// and the session process refuses any other shape; `source` is `page`, `plain` or, for an answer
// the agent recorded, `terminal`, which `fetch` returns and `collect` never does.

const SHAPES: readonly [QuestionInput, ...QuestionInput[]] = [
  {
    id: "one",
    title: "One of",
    plain: {
      text: "?",
      options: [
        { id: "a", label: "A" },
        { id: "b", label: "B" },
      ],
    },
  },
  {
    id: "many",
    title: "Several of",
    plain: {
      text: "?",
      options: [
        { id: "a", label: "A" },
        { id: "b", label: "B" },
        { id: "c", label: "C" },
      ],
      multiple: true,
      free: false,
    },
  },
  { id: "told", title: "Told in the terminal", plain: { text: "?" } },
];

const shapes = async () => {
  const fixture = coreWith();
  expect((await fixture.core.ask({ askId: ASK_ID, questions: SHAPES })).kind).toBe("created");
  return { ...fixture, askId: ASK_ID };
};

type Core = Awaited<ReturnType<typeof shapes>>["core"];
const refusal = (core: Core, questionId: string, value: unknown) => {
  const outcome = draft(core, ASK_ID, questionId, value as never);
  return outcome.ok ? "ok" : outcome.refusal;
};

describe("the value of a plain answer", () => {
  test("E8: is {options, text} and nothing else: every other shape is refused value", async () => {
    const { core } = await shapes();
    const wrong: [string, unknown][] = [
      ["one", "a"],
      ["one", ["a"]],
      ["one", { options: ["a"] }],
      ["one", { options: ["a"], text: "", more: 1 }],
      ["one", { options: ["z"], text: "" }],
      ["one", { options: ["a", "b"], text: "" }],
      ["one", { options: ["a", "a"], text: "" }],
      ["one", { options: [], text: "  " }],
      ["one", { options: ["a"], text: 7 }],
      ["one", { options: [1], text: "" }],
      ["many", { options: ["a"], text: "typed where no free answer is offered" }],
      ["many", { options: [], text: "" }],
    ];
    expect(wrong.map(([questionId, value]) => refusal(core, questionId, value))).toEqual(
      wrong.map(() => "value"),
    );
    expect(openView(core.board(ASK_ID)).status.questions.map(({ draft }) => draft)).toEqual([
      undefined,
      undefined,
      undefined,
    ]);
  });

  test("E8: options are held in the order of the declaration, in the draft and in the sent answer", async () => {
    const { core } = await shapes();
    expect(refusal(core, "one", { options: ["b"], text: "and a note" })).toBe("ok");
    expect(refusal(core, "many", { options: ["c", "a"], text: "" })).toBe("ok");
    const [, many] = openView(core.board(ASK_ID)).status.questions;
    expect(many?.draft?.value).toEqual({ options: ["a", "c"], text: "" });
    const sent = eventsOf(send(core, ASK_ID, "one", "many"));
    expect(sent.map((event) => event.type === "answer" && event.value)).toEqual([
      { options: ["b"], text: "and a note" },
      { options: ["a", "c"], text: "" },
    ]);
    expect(core.question(ASK_ID, "many")).toMatchObject({
      question: { answer: { value: { options: ["a", "c"], text: "" }, source: "plain" } },
    });
  });
});

describe("the free text of a plain answer is the user's own", () => {
  test("a text with a character that does not show, or nothing that shows, is refused whole and nothing changes", async () => {
    const { core } = await shapes();
    const hidden: [string, string][] = [
      ["tag characters", "ok\u{E0041}\u{E0042}"],
      ["a zero-width space", "ok\u200Bgo"],
      ["a stray joiner beside a line break", "ok\n\u200Dgo"],
      ["a right-to-left override", "ok\u202Ego"],
      ["blank letters only", "\u3164\u2800"],
    ];
    for (const [, text] of hidden) {
      expect(refusal(core, "one", { options: ["a"], text })).toBe("value");
      expect(refusal(core, "one", { options: [], text })).toBe("value");
    }
    expect(openView(core.board(ASK_ID)).status.questions.map(({ draft }) => draft)).toEqual([
      undefined,
      undefined,
      undefined,
    ]);
  });

  test("a refused text leaves the draft held as it was", async () => {
    const { core } = await shapes();
    expect(refusal(core, "one", { options: ["a"], text: "fine" })).toBe("ok");
    expect(refusal(core, "one", { options: ["b"], text: "no\u200Bpe" })).toBe("value");
    const [one] = openView(core.board(ASK_ID)).status.questions;
    expect(one?.draft?.value).toEqual({ options: ["a"], text: "fine" });
  });

  test("line breaks, tabs, an emoji with its joiner and a subdivision flag are kept as typed", async () => {
    const { core } = await shapes();
    const flag = "\u{1F3F4}\u{E0067}\u{E0062}\u{E0065}\u{E006E}\u{E0067}\u{E007F}";
    const text = `first\n\tsecond\n\u{1F469}\u200D\u{1F4BB} done ${flag}`;
    expect(refusal(core, "one", { options: [], text })).toBe("ok");
    const [one] = openView(core.board(ASK_ID)).status.questions;
    expect(one?.draft?.value).toEqual({ options: [], text });
  });
});

describe("where an answer came from", () => {
  test("E8: the plain form's answer says plain, a page's says page, and its value is kept as the page gave it", async () => {
    const { core, askId } = await createdPaged();
    const given = { attempts: 7, backoff: [1, 2, 4], note: null };
    const fromPage = answer(core, askId, "retries", given, "7 attempts");
    expect(fromPage).toMatchObject({ source: "page", value: given });
    const fromPlain = answer(core, askId, "retention", { options: ["d30"], text: "" }, "30 days");
    expect(fromPlain.source).toBe("plain");
    expect(fromPlain).not.toHaveProperty("page");
    expect(core.question(askId, "retries")).toMatchObject({
      question: { answer: { value: given, source: "page" } },
    });
  });

  test("E8: an answer the agent recorded says terminal, which fetch returns and collect never does", async () => {
    const { core } = await shapes();
    const outcome = core.update({
      askId: ASK_ID,
      actions: [
        {
          action: "answer",
          questionId: "told",
          value: "yes",
          summary: "Yes, said in the terminal",
        },
      ],
    });
    expect(outcome).toMatchObject({
      kind: "updated",
      applied: [{ action: "answer", questionId: "told" }],
    });
    expect(core.question(ASK_ID, "told")).toMatchObject({
      question: { status: "answered", answer: { value: "yes", source: "terminal" } },
    });
    expect(openView(core.board(ASK_ID)).status.questions[2]?.answer).toMatchObject({
      source: "terminal",
    });
    expect(refusal(core, "one", { options: ["a"], text: "" })).toBe("ok");
    send(core, ASK_ID, "one");
    const read = core.read(ASK_ID, `${core.epoch}.0`);
    const answers =
      read.kind === "events" ? read.events.filter(({ type }) => type === "answer") : [];
    expect(answers).toEqual([expect.objectContaining({ questionId: "one", source: "plain" })]);
  });
});
