import { describe, expect, test } from "bun:test";
import { DEFAULT_PREFERENCES } from "@askstage/contract";
import {
  atBottom,
  authorOf,
  baselineOf,
  CHAT_MAX,
  ChangeMarks,
  chatRefusalText,
  chatRequestOf,
  chipOf,
  placeholderOf,
  type ThreadItem,
  targetWords,
  textToSend,
  threadDiff,
  threadKeys,
} from "../src/shell/chat-model.ts";
import type { Board } from "../src/shell/model.ts";

// Issue #22 (S5): the chat column and the status chip, the parts that need no browser.

const board = (rev = 1, wording = 1, state: Partial<Board["state"]> = {}): Board => ({
  document: {
    askId: "a-1",
    title: "T",
    agentName: "Agent",
    questions: [
      { id: "q1", wording: 1, title: "One" },
      { id: "q2", wording, title: "Two" },
    ],
    pages: [{ file: "p.html", rev, questions: ["q2"] }],
  },
  state: {
    state: "waiting",
    questions: [],
    thread: [],
    activity: "",
    preferences: DEFAULT_PREFERENCES,
    agent: "working",
    startedAt: "2026-12-07T10:00:00Z",
    ...state,
  },
});

const msg = (extra: Partial<ThreadItem> = {}): ThreadItem => ({
  from: "user",
  text: "hello",
  when: "2026-12-07T10:00:00Z",
  ...extra,
});

describe("the thread", () => {
  test("keys follow the cursor, else the content, with a count for twins; read is no part of them", () => {
    const keys = threadKeys([
      msg({ cursor: "c1" as ThreadItem["cursor"] }),
      msg(),
      msg(),
      msg({ read: true }),
    ]);
    expect(keys[0]).toBe("c1");
    expect(new Set(keys).size).toBe(4);
    expect(threadKeys([msg({ read: false })])).toEqual(threadKeys([msg({ read: true })]));
  });

  test("a new state adds the new messages and removes the ones the window slid past", () => {
    expect(threadDiff(["a", "b", "c"], ["b", "c", "d"])).toEqual({ remove: ["a"], add: ["d"] });
    expect(threadDiff(["a"], ["a"])).toEqual({ remove: [], add: [] });
  });

  test("the author line says who, on which question and whether a change was asked", () => {
    const number = (id: string) => (id === "q2" ? 2 : undefined);
    expect(authorOf(msg(), number)).toBe("You");
    expect(authorOf(msg({ questionId: "q2" }), number)).toBe("You · on question 2");
    expect(authorOf(msg({ questionId: "q2", change: true }), number)).toBe(
      "You · change asked on question 2",
    );
    expect(authorOf(msg({ questionId: "gone" }), number)).toBe("You");
    expect(authorOf(msg({ from: "agent" }), number)).toBe("Agent");
    expect(authorOf(msg({ from: "agent", closing: true }), number)).toBe(
      "Agent · closed the session",
    );
  });

  test("the end of a box is the end within a few pixels", () => {
    expect(atBottom({ scrollTop: 100, clientHeight: 100, scrollHeight: 210 })).toBe(true);
    expect(atBottom({ scrollTop: 0, clientHeight: 100, scrollHeight: 210 })).toBe(false);
  });
});

describe("the status chip", () => {
  test("working with and without an activity, waiting, and closed by whom", () => {
    expect(chipOf(board().state)).toEqual({ agent: "working", label: "Agent working" });
    expect(chipOf(board(1, 1, { activity: "rewriting" }).state)).toEqual({
      agent: "working",
      label: "Agent working",
      activity: "rewriting",
    });
    expect(chipOf(board(1, 1, { agent: "waiting" }).state)).toEqual({
      agent: "idle",
      label: "Agent waiting for you",
    });
    const closed = (by: "user" | "agent" | "askstage") =>
      chipOf(board(1, 1, { closed: { by, discardedDrafts: 0 }, agent: "waiting" }).state);
    expect(closed("agent")).toEqual({ agent: "closed", label: "Agent closed the session" });
    expect(closed("user")).toEqual({ agent: "closed", label: "Session closed" });
    expect(closed("askstage").agent).toBe("closed");
  });
});

describe("Change asked · being rewritten", () => {
  test("the mark stays while nothing changed, and clears on a new revision, a new wording or the closing", () => {
    const base = baselineOf(board(), "q2");
    expect(base).toEqual({ page: "p.html:1", wording: 1 });
    expect(baselineOf(board(), "q1")?.page).toBeUndefined();
    expect(baselineOf(board(), "nobody")).toBeUndefined();
    const run = (after: Board) => {
      const marks = new ChangeMarks();
      if (base !== undefined) marks.asked("q2", base);
      marks.sync(board());
      expect(marks.has("q2")).toBe(true);
      expect([...marks.questions]).toEqual(["q2"]);
      marks.sync(after);
      return marks.has("q2");
    };
    expect(run(board())).toBe(true);
    expect(run(board(2))).toBe(false);
    expect(run(board(1, 2))).toBe(false);
    expect(run(board(1, 1, { closed: { by: "user", discardedDrafts: 0 } }))).toBe(false);
  });
});

describe("the composer", () => {
  test("a blank box sends nothing; the text is trimmed and bounded", () => {
    expect(textToSend("  \n ")).toBeUndefined();
    expect(textToSend("  hi ")).toBe("hi");
    expect(textToSend("x".repeat(CHAT_MAX + 5))?.length).toBe(CHAT_MAX);
  });

  test("a request names the question, and a change only when it asks for one", () => {
    expect(chatRequestOf("hi", undefined)).toEqual({ type: "chat", text: "hi" });
    expect(chatRequestOf("hi", { questionId: "q1", change: false })).toEqual({
      type: "chat",
      text: "hi",
      questionId: "q1",
    });
    expect(chatRequestOf("hi", { questionId: "q1", change: true })).toEqual({
      type: "chat",
      text: "hi",
      questionId: "q1",
      change: true,
    });
  });

  test("a refusal is said in words and says the text is kept", () => {
    expect(chatRefusalText("closed")).toContain("the session is closed");
    expect(chatRefusalText("offline")).toContain("connection");
    expect(chatRefusalText("whatever")).toContain("(whatever)");
    expect(chatRefusalText("closed")).toContain("still in the box");
  });
});

describe("the composer bound to a question", () => {
  test("a change request is named above the box, and the box asks what should change", () => {
    const change = { questionId: "q2", change: true };
    expect(targetWords(change, 2)).toBe("Change to question 2");
    expect(placeholderOf(change, 2)).toBe("What should change on question 2?");
  });

  test("a binding that asks for no change keeps its own words", () => {
    const only = { questionId: "q2", change: false };
    expect(targetWords(only, 2)).toBe("On question 2");
    expect(placeholderOf(only, 2)).toBe("Ask or tell the agent");
  });

  test("unbound, the box asks to be told or asked", () => {
    expect(placeholderOf(undefined, undefined)).toBe("Ask or tell the agent");
  });
});
