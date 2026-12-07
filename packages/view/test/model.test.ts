import { describe, expect, test } from "bun:test";
import { DEFAULT_PREFERENCES } from "@askstage/contract";
import {
  type Board,
  barRowsOf,
  isOpenToAnswer,
  listStateOf,
  pageStateOf,
  shownWith,
  topicsOf,
} from "../src/shell/model.ts";

// What the shell derives from the board.

const board = (changes: Partial<Board["state"]> = {}): Board => ({
  document: {
    askId: "order-db-x7k2",
    title: "Orders service",
    agentName: "Agent",
    questions: [
      { id: "guarantee", wording: 1, title: "Delivery guarantee", topic: "Delivery" },
      { id: "retries", wording: 2, title: "Retry policy", topic: "Delivery" },
      { id: "region", wording: 1, title: "Region", plain: { text: "Which region?" } },
      { id: "store", wording: 1, title: "Store", topic: "Data" },
    ],
    pages: [
      { file: "delivery.html", rev: 3, questions: ["guarantee", "retries"] },
      { file: "store.html", rev: 1, questions: ["store"] },
    ],
  },
  state: {
    state: "partly-answered",
    questions: [
      {
        id: "guarantee",
        status: "answered",
        answer: {
          value: "At least once",
          summary: "At least once",
          source: "page",
          delivered: true,
        },
      },
      {
        id: "retries",
        status: "open",
        draft: { number: 7, value: { attempts: 5 }, summary: "5 attempts", source: "page" },
      },
      { id: "region", status: "postponed" },
      { id: "store", status: "declined", declined: { reason: "Not mine" } },
    ],
    thread: [],
    activity: "",
    preferences: DEFAULT_PREFERENCES,
    agent: "working",
    startedAt: "2026-10-31T14:00:00Z",
    ...changes,
  },
});

const THEME = { mode: "dark", tokens: { ground: "#09090B" } } as const;

describe("the list", () => {
  test("groups by topic in the order topics first appear, numbering in the ask's order", () => {
    const groups = topicsOf(board());
    expect(groups.map((group) => group.topic)).toEqual(["Delivery", undefined, "Data"]);
    expect(groups[0]?.entries.map((entry) => [entry.number, entry.state, entry.summary])).toEqual([
      [1, "sent", "At least once"],
      [2, "ready", undefined],
    ]);
    expect(groups[0]?.sent).toBe(1);
    expect(groups[1]?.entries[0]?.state).toBe("postponed");
    expect(groups[2]?.entries[0]?.state).toBe("declined");
  });

  test("once the ask closes, an open question reads as not answered", () => {
    const closed = board({ closed: { by: "agent", reason: "Done", discardedDrafts: 1 } });
    expect(listStateOf(closed, "retries")).toBe("not-answered");
    expect(listStateOf(closed, "guarantee")).toBe("sent");
    expect(isOpenToAnswer(closed, "retries")).toBe(false);
  });
});

describe("what is shown together", () => {
  test("a page's questions together; a plain question alone", () => {
    expect(shownWith(board(), "retries")).toEqual(["guarantee", "retries"]);
    expect(shownWith(board(), "region")).toEqual(["region"]);
  });

  test("the bar's rows are the drafts of the questions shown", () => {
    expect(barRowsOf(board(), ["guarantee", "retries"])).toEqual([
      { questionId: "retries", number: 7, source: "page" },
    ]);
    expect(barRowsOf(board(), ["region"])).toEqual([]);
  });
});

describe("D1: the state a page receives", () => {
  const page = board().document.pages[0] as Board["document"]["pages"][number];

  test("holds its own questions and nothing else, with the answer held for each", () => {
    const state = pageStateOf(board(), page, "retries", THEME);
    expect(state).toEqual({
      askstage: 1,
      type: "state",
      questions: [
        {
          id: "guarantee",
          title: "Delivery guarantee",
          topic: "Delivery",
          status: "answered",
          answer: { value: "At least once", summary: "At least once", sent: true },
        },
        {
          id: "retries",
          title: "Retry policy",
          topic: "Delivery",
          status: "open",
          answer: { value: { attempts: 5 }, summary: "5 attempts", sent: false },
        },
      ],
      active: "retries",
      theme: THEME,
      closed: null,
    });
    expect(JSON.stringify(state)).not.toContain("Region");
    expect(JSON.stringify(state)).not.toContain("store");
  });

  test("names the selection only when it is one of the page's questions", () => {
    expect(pageStateOf(board(), page, "region", THEME).active).toBeNull();
    expect(pageStateOf(board(), page, undefined, THEME).active).toBeNull();
  });

  test("D6: says who closed and why; a subagent's end reads as the agent's", () => {
    const byAgent = board({ closed: { by: "agent", reason: "Done", discardedDrafts: 0 } });
    expect(pageStateOf(byAgent, page, undefined, THEME).closed).toEqual({
      by: "agent",
      reason: "Done",
    });
    const byUser = board({ closed: { by: "user", discardedDrafts: 2 } });
    expect(pageStateOf(byUser, page, undefined, THEME).closed).toEqual({ by: "user" });
    const finished = board({ closed: { by: "askstage", discardedDrafts: 0 } });
    expect(pageStateOf(finished, page, undefined, THEME).closed).toEqual({ by: "agent" });
  });
});
