import { describe, expect, test } from "bun:test";
import type { Board } from "../src/shell/model.ts";
import { DEFAULT_PREFERENCES } from "../src/shell/preferences.ts";
import { DENSE_OVER, progressOf } from "../src/shell/progress-model.ts";

// What the header's progress says, from the model's states (EXPERIENCE.md, section 1, "Progress";
// DESIGN.md, section 1, "Progress"): the count, a segment for each question in the list's order, and
// a figure for every other state that has a question.

type Status = "open" | "answered" | "postponed" | "declined" | "ready" | "none";

const board = (
  statuses: readonly Status[],
  closed = false,
  topics: readonly (string | undefined)[] = [],
): Board => ({
  document: {
    askId: "progress-x7k2",
    title: "Progress",
    agentName: "Agent",
    questions: statuses.map((_, index) => ({
      id: `q${index}`,
      wording: 1,
      title: `Question ${index}`,
      ...(topics[index] === undefined ? {} : { topic: topics[index] }),
    })),
    pages: [],
  },
  state: {
    state: closed ? "closed" : "waiting",
    questions: statuses.flatMap((status, index) =>
      status === "none"
        ? []
        : [
            {
              id: `q${index}`,
              status: status === "ready" ? "open" : status,
              ...(status === "ready"
                ? {
                    draft: { number: 1, source: "page", value: "x", summary: "x", outdated: false },
                  }
                : {}),
            },
          ],
    ),
    thread: [],
    activity: "",
    preferences: DEFAULT_PREFERENCES,
    agent: "waiting",
    startedAt: "2026-12-07T10:00:00Z",
    ...(closed ? { closed: { by: "user", discardedDrafts: 0 } } : {}),
  } as unknown as Board["state"],
});

describe("the count", () => {
  test("says how many of the questions are sent, and is not settled while one is open or ready", () => {
    const progress = progressOf(board(["answered", "answered", "open", "ready"]));
    expect(progress.sent).toBe(2);
    expect(progress.total).toBe(4);
    expect(progress.settled).toBe(false);
  });

  test("is settled once every question is sent or declined", () => {
    expect(progressOf(board(["answered", "declined", "answered"])).settled).toBe(true);
    expect(progressOf(board(["declined"])).settled).toBe(true);
    expect(progressOf(board(["answered", "postponed"])).settled).toBe(false);
  });
});

describe("the meter", () => {
  test("follows the list when topics interleave: the segments are in the rail's order, each named by the number the list shows", () => {
    // Questions 1 (topic A), 2 (topic B), 3 (topic A): the list shows 1, 3, 2.
    const { segments } = progressOf(board(["answered", "open", "ready"], false, ["A", "B", "A"]));
    expect(segments.map((segment) => segment.title)).toEqual([
      "Question 1 · Sent",
      "Question 3 · Ready to send",
      "Question 2 · Open",
    ]);
    expect(segments.map((segment) => segment.state)).toEqual(["sent", "ready", "open"]);
  });

  test("each segment names the question it stands for, in the list's order (Issue #91)", () => {
    // Questions 1 (topic A), 2 (topic B), 3 (topic A): the list, and so the meter, is q0, q2, q1.
    const { segments } = progressOf(board(["answered", "open", "ready"], false, ["A", "B", "A"]));
    expect(segments.map((segment) => segment.questionId)).toEqual(["q0", "q2", "q1"]);
  });

  test("a question with no topic keeps its place among the topics as the list does", () => {
    const { segments } = progressOf(
      board(["open", "open", "answered", "open"], false, ["A", undefined, "A", undefined]),
    );
    expect(segments.map((segment) => segment.title)).toEqual([
      "Question 1 · Open",
      "Question 3 · Sent",
      "Question 2 · Open",
      "Question 4 · Open",
    ]);
  });

  test("has a segment for each question in the list's order, each with its state and its words", () => {
    const { segments } = progressOf(
      board(["answered", "ready", "open", "postponed", "declined", "none"]),
    );
    expect(segments.map((segment) => segment.state)).toEqual([
      "sent",
      "ready",
      "open",
      "postponed",
      "declined",
      "open",
    ]);
    expect(segments.map((segment) => segment.title)).toEqual([
      "Question 1 · Sent",
      "Question 2 · Ready to send",
      "Question 3 · Open",
      "Question 4 · Postponed",
      "Question 5 · Declined",
      "Question 6 · Open",
    ]);
  });

  test("in a closed session an unfinished question is not answered, whatever it held", () => {
    const { segments, rest } = progressOf(
      board(["answered", "ready", "open", "postponed", "declined"], true),
    );
    expect(segments.map((segment) => segment.state)).toEqual([
      "sent",
      "unanswered",
      "unanswered",
      "unanswered",
      "declined",
    ]);
    expect(segments[1]?.title).toBe("Question 2 · Not answered");
    expect(rest.map((figure) => [figure.state, figure.n])).toEqual([
      ["declined", 1],
      ["unanswered", 3],
    ]);
  });

  test("is one bar past 16 questions", () => {
    expect(DENSE_OVER).toBe(16);
    expect(progressOf(board(Array<Status>(16).fill("open"))).dense).toBe(false);
    expect(progressOf(board(Array<Status>(17).fill("open"))).dense).toBe(true);
  });
});

describe("the figures", () => {
  test("are one for each other state that has a question, in a fixed order, with its word", () => {
    const { rest } = progressOf(
      board(["answered", "declined", "postponed", "ready", "ready", "open", "open", "open"]),
    );
    expect(rest).toEqual([
      { state: "ready", n: 2, word: "ready" },
      { state: "open", n: 3, word: "open" },
      { state: "postponed", n: 1, word: "postponed" },
      { state: "declined", n: 1, word: "declined" },
    ]);
  });

  test("a state with no question has no figure, and sent has none: the count says it", () => {
    expect(progressOf(board(["answered", "answered"])).rest).toEqual([]);
  });

  test('a session closed has "not answered" for them, as the word', () => {
    expect(progressOf(board(["open", "answered"], true)).rest).toEqual([
      { state: "unanswered", n: 1, word: "not answered" },
    ]);
  });
});

describe("the sentence a screen reader hears", () => {
  test("holds the count and every figure", () => {
    expect(
      progressOf(
        board([
          "answered",
          "answered",
          "answered",
          "ready",
          "ready",
          "open",
          "postponed",
          "declined",
        ]),
      ).sentence,
    ).toBe("3 of 8 sent, 2 ready, 1 open, 1 postponed, 1 declined");
  });

  test("is the count alone when every question is sent", () => {
    expect(progressOf(board(["answered", "answered"])).sentence).toBe("2 of 2 sent");
  });

  test("says not answered for a closed session", () => {
    expect(progressOf(board(["answered", "open", "open"], true)).sentence).toBe(
      "1 of 3 sent, 2 not answered",
    );
  });
});
