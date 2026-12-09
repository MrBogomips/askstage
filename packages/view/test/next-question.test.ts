import { describe, expect, test } from "bun:test";
import type { Board } from "../src/shell/model.ts";
import { movedWords, nextQuestionAfterSend } from "../src/shell/next-question.ts";
import { DEFAULT_PREFERENCES } from "../src/shell/preferences.ts";

// Next question after Send (EXPERIENCE.md, View; FR-25): when the question shown is no longer open to
// answer, the next question in the list's order that is open or postponed, wrapping to the first.

type Status = "open" | "answered" | "postponed" | "declined" | "ready";

const board = (
  statuses: readonly Status[],
  options: {
    readonly topics?: readonly (string | undefined)[];
    readonly pages?: readonly (readonly number[])[];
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
        ? { draft: { number: 1, source: "page", value: "x", summary: "x", outdated: false } }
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

/** A Send of `sent`, by default the answer of the question shown alone. */
const after = (shown: Board, active: string, sent: readonly string[] = [active]) =>
  nextQuestionAfterSend(shown, active, sent);

describe("the next question after a Send", () => {
  test("is the next question of the list that is open, once the one shown is sent", () => {
    expect(after(board(["answered", "open", "open"]), "q0")).toBe("q1");
  });

  test("is the next one that is postponed too, and skips sent, declined and ready ones", () => {
    expect(after(board(["answered", "answered", "declined", "ready", "postponed"]), "q0")).toBe(
      "q4",
    );
    expect(after(board(["answered", "ready", "declined", "open", "postponed"]), "q0")).toBe("q3");
  });

  test("wraps to the first of the list when none is left after the one shown", () => {
    expect(after(board(["open", "answered", "answered"]), "q2")).toBe("q0");
    expect(after(board(["answered", "postponed", "ready", "declined"]), "q3")).toBe("q1");
  });

  test("goes by the list's order, not the ask's, when the topics interleave", () => {
    // The ask's order is q0 (A), q1 (B), q2 (A), q3 (B); the list shows q0, q2, q1, q3.
    const topics = ["A", "B", "A", "B"] as const;
    const statuses = ["answered", "open", "open", "open"] as const;
    expect(after(board(statuses, { topics }), "q0")).toBe("q2");
    expect(after(board(["open", "open", "answered", "open"], { topics }), "q2")).toBe("q1");
  });

  test("does not move when none is left: every other question is sent, declined or ready", () => {
    expect(after(board(["answered"]), "q0")).toBeUndefined();
    expect(after(board(["answered", "declined", "ready", "answered"]), "q0")).toBe(undefined);
  });

  test("does not move while the question shown is still open, postponed or ready to send", () => {
    for (const shown of ["open", "postponed", "ready"] as const) {
      expect(after(board([shown, "open", "open"]), "q0")).toBeUndefined();
    }
  });

  test("a declined question shown also moves on", () => {
    expect(after(board(["declined", "open"]), "q0")).toBe("q1");
  });

  test("a page shown with another of its questions still open stays", () => {
    const pages = [[0, 1]];
    expect(after(board(["answered", "open", "open"], { pages }), "q0")).toBe(undefined);
    expect(after(board(["answered", "postponed", "open"], { pages }), "q0")).toBe(undefined);
  });

  test("a page whose questions are all sent or declined moves on, past its own questions", () => {
    expect(after(board(["answered", "declined", "open"], { pages: [[0, 1]] }), "q1")).toBe("q2");
    expect(after(board(["open", "answered", "answered"], { pages: [[1, 2]] }), "q2")).toBe("q0");
  });

  test("a closed session moves nowhere", () => {
    expect(after(board(["answered", "open"], { closed: true }), "q0")).toBe(undefined);
  });

  test("a question the board does not know moves nowhere", () => {
    expect(after(board(["answered", "open"]), "gone")).toBeUndefined();
  });

  test("a Send that covers none of the page shown moves nowhere (Issue #91)", () => {
    // q0 was sent earlier and is on screen; the Send carried the answers of q1 and q2.
    expect(after(board(["answered", "answered", "answered", "open"]), "q0", ["q1", "q2"])).toBe(
      undefined,
    );
    expect(after(board(["answered", "answered", "open"]), "q0", [])).toBeUndefined();
  });

  test("a Send that covers a question of the page shown moves on, whatever else it carried", () => {
    const pages = [[0, 1]];
    expect(
      after(board(["answered", "answered", "answered", "open"], { pages }), "q0", ["q1", "q2"]),
    ).toBe("q3");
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
