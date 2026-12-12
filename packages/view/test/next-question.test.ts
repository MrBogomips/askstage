import { describe, expect, test } from "bun:test";
import type { Board } from "../src/shell/model.ts";
import {
  answeredByOneAct,
  movedWords,
  nextOpenAfter,
  nextQuestionAfterAnswer,
} from "../src/shell/next-question.ts";
import { DEFAULT_PREFERENCES } from "../src/shell/preferences.ts";

// Next question after an answer (EXPERIENCE.md, View; FR-25; Issue #230): when the question shown
// gets its answer from one act, the next question in the list's order that is open or postponed.

type Status = "open" | "answered" | "postponed" | "declined" | "ready";
type Plain = { readonly multiple?: boolean; readonly value?: unknown };

const board = (
  statuses: readonly Status[],
  options: {
    readonly topics?: readonly (string | undefined)[];
    readonly pages?: readonly (readonly number[])[];
    readonly plain?: Plain;
    readonly closed?: boolean;
  } = {},
): Board => ({
  document: {
    askId: "next-x7k2",
    title: "Next",
    agentName: "Agent",
    questions: statuses.map((_, index) => ({
      id: `q${index}`,
      wording: 1,
      title: `Question ${index}`,
      ...(options.topics?.[index] === undefined ? {} : { topic: options.topics[index] }),
      ...(options.pages === undefined
        ? { plain: { text: "Which?", ...(options.plain?.multiple ? { multiple: true } : {}) } }
        : {}),
    })),
    pages: (options.pages ?? []).map((members, at) => ({
      file: `page-${at}.html`,
      rev: 1,
      questions: members.map((index) => `q${index}`),
    })),
  },
  state: {
    state: options.closed === true ? "closed" : "waiting",
    questions: statuses.map((status, index) => ({
      id: `q${index}`,
      status: status === "ready" ? "open" : status,
      ...(status === "ready"
        ? {
            draft: {
              number: 1,
              source: options.pages === undefined ? "plain" : "page",
              value: options.plain?.value ?? { options: ["a"], text: "" },
              summary: "x",
              outdated: false,
            },
          }
        : {}),
    })),
    thread: [],
    activity: "",
    preferences: DEFAULT_PREFERENCES,
    agent: "waiting",
    startedAt: "2026-12-08T10:00:00Z",
    ...(options.closed === true ? { closed: { by: "user", discardedDrafts: 0 } } : {}),
  } as unknown as Board["state"],
});

/** The answer of q0 given between two states: `then` is the board once it holds the draft. */
const given = (
  statuses: readonly Status[],
  options: Parameters<typeof board>[1] = {},
  active = "q0",
) => {
  const first = statuses[0] === "ready" ? "open" : statuses[0];
  const before = board([first ?? "open", ...statuses.slice(1)], options);
  return nextQuestionAfterAnswer(before, board(statuses, options), active);
};

describe("the next question after an answer", () => {
  test("a plain single-choice question answered by an option moves to the next open one", () => {
    expect(given(["ready", "open", "open"])).toBe("q1");
  });

  test("an option clicked while the free text is empty moves; text typed does not", () => {
    expect(given(["ready", "open"], { plain: { value: { options: ["a"], text: "" } } })).toBe("q1");
    expect(
      given(["ready", "open"], { plain: { value: { options: ["a"], text: "words" } } }),
    ).toBeUndefined();
    expect(
      given(["ready", "open"], { plain: { value: { options: [], text: "words" } } }),
    ).toBeUndefined();
  });

  test("a question that takes several options does not move", () => {
    expect(given(["ready", "open"], { plain: { multiple: true } })).toBeUndefined();
  });

  test("an answer already ready, changed again, does not move", () => {
    const before = board(["ready", "open"]);
    const now = board(["ready", "open"], { plain: { value: { options: ["b"], text: "" } } });
    expect(nextQuestionAfterAnswer(before, now, "q0")).toBeUndefined();
  });

  test("a question that already moved the board does not move it again after a take-back (R-2)", () => {
    const first = board(["open", "open"]);
    const ready = board(["ready", "open"]);
    expect(nextQuestionAfterAnswer(first, ready, "q0", new Set())).toBe("q1");
    // Taken back, then answered again: the first time has passed.
    expect(nextQuestionAfterAnswer(first, ready, "q0", new Set(["q0"]))).toBeUndefined();
  });

  test("an answer taken back or turned into text by the time the move falls due stops it (R-1)", () => {
    expect(answeredByOneAct(board(["ready", "open"]), "q0")).toBe(true);
    expect(answeredByOneAct(board(["open", "open"]), "q0")).toBe(false);
    expect(
      answeredByOneAct(
        board(["ready", "open"], { plain: { value: { options: ["a"], text: "only on" } } }),
        "q0",
      ),
    ).toBe(false);
  });

  test("a withdrawn or sent answer is not a first answer", () => {
    expect(nextQuestionAfterAnswer(board(["ready", "open"]), board(["open", "open"]), "q0")).toBe(
      undefined,
    );
    expect(
      nextQuestionAfterAnswer(board(["ready", "open"]), board(["answered", "open"]), "q0"),
    ).toBeUndefined();
  });

  test("the first state of a board, or a state with no change, moves nowhere", () => {
    expect(nextQuestionAfterAnswer(undefined, board(["ready", "open"]), "q0")).toBeUndefined();
    expect(given(["open", "open"])).toBeUndefined();
  });

  test("a page whose confirm act leaves no question of it open moves on, past its own", () => {
    expect(given(["ready", "ready", "open"], { pages: [[0, 1]] })).toBe("q2");
    expect(given(["ready", "declined", "open"], { pages: [[0, 1]] })).toBe("q2");
  });

  test("a page with a question still open stays", () => {
    expect(given(["ready", "open", "open"], { pages: [[0, 1]] })).toBeUndefined();
  });

  test("a closed session moves nowhere", () => {
    expect(given(["ready", "open"], { closed: true })).toBeUndefined();
  });

  test("nothing open or postponed left: no move", () => {
    expect(given(["ready", "answered", "declined", "ready"])).toBeUndefined();
  });

  test("an unknown question moves nowhere", () => {
    expect(given(["ready", "open"], {}, "gone")).toBeUndefined();
  });
});

describe("the next open question", () => {
  test("is open or postponed, skips sent, declined and ready ones, and wraps", () => {
    expect(nextOpenAfter(board(["open", "answered", "declined", "ready", "postponed"]), "q0")).toBe(
      "q4",
    );
    expect(nextOpenAfter(board(["open", "answered", "answered"]), "q2")).toBe("q0");
    expect(nextOpenAfter(board(["answered", "postponed", "ready", "declined"]), "q3")).toBe("q1");
  });

  test("goes by the list's order, not the ask's, when the topics interleave", () => {
    // The ask's order is q0 (A), q1 (B), q2 (A), q3 (B); the list shows q0, q2, q1, q3.
    const topics = ["A", "B", "A", "B"] as const;
    expect(nextOpenAfter(board(["ready", "open", "open", "open"], { topics }), "q0")).toBe("q2");
    expect(nextOpenAfter(board(["open", "open", "ready", "open"], { topics }), "q2")).toBe("q1");
  });
});

describe("the words that announce the move (Issue #111)", () => {
  test("are the question's number and title, by its place in the ask", () => {
    const shown = board(["answered", "open"]);
    expect(movedWords(shown, "q1")).toEqual({ lead: "Question 2 · ", title: "Question 1" });
  });

  test("are nothing for a question the ask does not have", () => {
    expect(movedWords(board(["open"]), "nope")).toBeUndefined();
  });
});
