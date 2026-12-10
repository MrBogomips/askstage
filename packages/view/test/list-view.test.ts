import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { DEFAULT_PREFERENCES } from "@askstage/contract";
import { Window } from "happy-dom";
import { listView } from "../src/shell/list-view.ts";
import type { Board } from "../src/shell/model.ts";
import { stripView } from "../src/shell/strip-view.ts";

// The question list as drawn (EXPERIENCE.md, section 1 "Question list" and section 2; DESIGN.md,
// section 6, "List"): the rail's item and the strip's step, the state's icon and words, and no
// agent text in an attribute.

const window = new Window();
const globals = globalThis as unknown as { document?: unknown };
beforeAll(() => {
  globals.document = window.document;
});
afterAll(() => {
  delete globals.document;
});

const board = (): Board => ({
  document: {
    askId: "order-db-x7k2",
    title: "Orders service",
    agentName: "Agent",
    questions: [
      { id: "q1", wording: 1, title: "Delivery guarantee", topic: "Delivery" },
      { id: "q2", wording: 1, title: "Retry policy", topic: "Delivery" },
      { id: "q3", wording: 1, title: "Region", topic: "Data" },
      { id: "q4", wording: 1, title: "Store", topic: "Data" },
      { id: "q5", wording: 1, title: "Backups" },
      { id: "q6", wording: 1, title: "Retention" },
    ],
    pages: [],
  },
  state: {
    state: "partly-answered",
    questions: [
      {
        id: "q1",
        status: "answered",
        answer: { value: "x", summary: "At least once", source: "page", delivered: true },
      },
      { id: "q2", status: "open", draft: { number: 1, value: 1, summary: "5", source: "page" } },
      { id: "q3", status: "open" },
      { id: "q4", status: "postponed" },
      { id: "q5", status: "declined", declined: { reason: "no" } },
      { id: "q6", status: "open" },
    ],
    thread: [],
    activity: "",
    preferences: DEFAULT_PREFERENCES,
    agent: "working",
    startedAt: "2026-10-31T14:00:00Z",
  },
});

const none = () => {};
const rail = (
  changeAsked: ReadonlySet<string> = new Set(),
  changed: ReadonlySet<string> = new Set(),
) => {
  const host = window.document.createElement("div") as unknown as HTMLElement;
  host.append(...listView(board(), "q2", none, changeAsked, changed));
  return host;
};
const strip = (
  changeAsked: ReadonlySet<string> = new Set(),
  changed: ReadonlySet<string> = new Set(),
) => {
  const host = window.document.createElement("div") as unknown as HTMLElement;
  host.append(...stripView(board(), "q2", none, changeAsked, changed));
  return host;
};
const item = (host: HTMLElement, id: string) =>
  host.querySelector(`[data-shell="question"][data-question="${id}"]`) as HTMLElement;
const inside = (node: HTMLElement, name: string) =>
  node.querySelector(`[data-shell="${name}"]`) as HTMLElement | null;

describe("a question of the rail", () => {
  test("has its number in a column of its own, then a body with the title and one line of state", () => {
    const q2 = item(rail(), "q2");
    expect(
      [...q2.children].map((child) => child.getAttribute("data-shell") ?? child.className),
    ).toEqual(["question-number", "as-q-body"]);
    expect(inside(q2, "question-number")?.className).toBe("as-q-no");
    expect(inside(q2, "question-number")?.textContent).toBe("2");
    const body = q2.querySelector(".as-q-body") as HTMLElement;
    const title = body.firstElementChild as HTMLElement;
    expect(title.tagName).toBe("BDI");
    expect(title.className).toBe("as-q-title");
    expect(title.textContent).toBe("Retry policy");
    expect(body.children).toHaveLength(2);
  });

  test("shows the state as an icon and its words, with the look's name of the state", () => {
    const state = inside(item(rail(), "q2"), "question-state") as HTMLElement;
    expect(state.className).toBe("as-state as-q-state");
    expect(state.getAttribute("data-state")).toBe("ready");
    expect(state.firstElementChild?.getAttribute("class")).toBe("as-icon");
    expect(state.firstElementChild?.getAttribute("data-size")).toBe("s");
    expect(state.querySelector(".as-q-words")?.textContent).toBe("Ready to send");
    const words = (id: string) => inside(item(rail(), id), "question-state")?.textContent;
    expect(words("q4")).toBe("Postponed");
    expect(words("q5")).toBe("Declined");
  });

  test("an open question has no state: not even the word Open", () => {
    const q3 = item(rail(), "q3");
    expect(inside(q3, "question-state")).toBeNull();
    expect(inside(q3, "question-change")).toBeNull();
    expect(q3.textContent).not.toContain("Open");
    expect(q3.getAttribute("data-state")).toBe("open");
  });

  test("a sent answer's summary follows the state, in an element of its own within a bdi", () => {
    const q1 = item(rail(), "q1");
    const words = q1.querySelector(".as-q-words") as HTMLElement;
    expect(words.textContent).toBe("Sent · At least once");
    const summary = inside(q1, "question-summary") as HTMLElement;
    expect(summary.className).toBe("as-q-sum");
    expect(summary.firstElementChild?.tagName).toBe("BDI");
    expect(summary.textContent).toBe("At least once");
    expect(words.contains(summary)).toBe(true);
  });

  test("a change asked stands in place of the state, on the same line", () => {
    const host = rail(new Set(["q2", "q3"]));
    for (const id of ["q2", "q3"]) {
      const node = item(host, id);
      expect(inside(node, "question-state")).toBeNull();
      const change = inside(node, "question-change") as HTMLElement;
      expect(change.className).toBe("as-state as-q-state");
      expect(change.getAttribute("data-state")).toBe("change");
      expect(change.textContent).toBe("Change asked · rewriting");
      expect(change.querySelector(".as-q-words")?.textContent).toBe("Change asked · rewriting");
      expect(node.querySelectorAll(".as-q-state")).toHaveLength(1);
    }
  });

  test("the button says the number, the title and the state in its text, and no text of the agent is in an attribute", () => {
    const host = rail(new Set(["q3"]));
    expect(item(host, "q2").textContent).toBe("2Retry policyReady to send");
    expect(item(host, "q1").textContent).toBe("1Delivery guaranteeSent · At least once");
    for (const node of host.querySelectorAll("*")) {
      for (const name of ["title", "aria-label", "alt"])
        expect(node.hasAttribute(name)).toBe(false);
    }
  });

  test("a topic's head keeps its count in one element, after the name", () => {
    const head = rail().querySelector('[data-shell="topic-head"]') as HTMLElement;
    expect(head.firstElementChild?.tagName).toBe("BDI");
    expect(head.firstElementChild?.textContent).toBe("Delivery");
    expect(inside(head, "topic-count")?.textContent).toBe("1 / 2 sent");
    const none = [...rail().querySelectorAll('[data-shell="topic-head"]')].find((node) =>
      node.textContent?.startsWith("Questions"),
    ) as HTMLElement;
    expect(none.firstElementChild?.textContent).toBe("Questions");
  });
});

describe("Ready · changed (Issue #154)", () => {
  test("a ready answer the page changed after the user read its value says so in the rail and in the strip", () => {
    for (const host of [rail(new Set(), new Set(["q2"])), strip(new Set(), new Set(["q2"]))]) {
      const state = inside(item(host, "q2"), "question-state") as HTMLElement;
      expect(state.getAttribute("data-state")).toBe("ready");
      expect(state.hasAttribute("data-changed")).toBe(true);
      expect(state.querySelector(".as-q-words")?.textContent).toBe("Ready · changed");
      expect(item(host, "q2").textContent).toContain("Ready · changed");
    }
  });

  test("only a ready answer is changed: another state keeps its words, and so does a ready one not in the set", () => {
    const host = rail(new Set(), new Set(["q1", "q3"]));
    expect(inside(item(host, "q1"), "question-state")?.textContent).toBe("Sent · At least once");
    expect(inside(item(host, "q1"), "question-state")?.hasAttribute("data-changed")).toBe(false);
    expect(inside(item(host, "q3"), "question-state")).toBeNull();
    const none = rail();
    expect(inside(item(none, "q2"), "question-state")?.textContent).toBe("Ready to send");
    expect(inside(item(none, "q2"), "question-state")?.hasAttribute("data-changed")).toBe(false);
  });

  test("a change asked still stands in its place", () => {
    const host = rail(new Set(["q2"]), new Set(["q2"]));
    expect(inside(item(host, "q2"), "question-change")).not.toBeNull();
    expect(inside(item(host, "q2"), "question-state")).toBeNull();
  });
});

describe("a step of the strip", () => {
  test("holds the number and the title in one part, then the state", () => {
    const q1 = item(strip(), "q1");
    expect(q1.className).toBe("as-step");
    const title = inside(q1, "question-title") as HTMLElement;
    expect(title.className).toBe("as-step-title");
    expect(title.firstElementChild?.className).toBe("as-q-no");
    expect(title.firstElementChild?.textContent).toBe("1");
    expect(title.lastElementChild?.tagName).toBe("BDI");
    expect(title.lastElementChild?.textContent).toBe("Delivery guarantee");
    expect(q1.children[1]).toBe(inside(q1, "question-state") as HTMLElement);
  });

  test("shows the state's icon and words without the summary; an open step has none", () => {
    const host = strip();
    const state = inside(item(host, "q1"), "question-state") as HTMLElement;
    expect(state.className).toBe("as-state as-q-state");
    expect(state.getAttribute("data-state")).toBe("sent");
    expect(state.textContent).toBe("Sent");
    expect(inside(item(host, "q1"), "question-summary")).toBeNull();
    expect(state.querySelector("svg.as-icon")).not.toBeNull();
    expect(inside(item(host, "q3"), "question-state")).toBeNull();
  });

  test("a change asked stands in place of the state", () => {
    const q2 = item(strip(new Set(["q2"])), "q2");
    expect(inside(q2, "question-state")).toBeNull();
    expect(inside(q2, "question-change")?.textContent).toBe("Change asked · rewriting");
  });

  test("marks the questions of the shown page together and the selected one as current", () => {
    const paged = board();
    const withPage: Board = {
      ...paged,
      document: {
        ...paged.document,
        pages: [{ file: "delivery.html", rev: 1, questions: ["q2", "q3"] }],
      },
    };
    const host = window.document.createElement("div") as unknown as HTMLElement;
    host.append(...stripView(withPage, "q2", none, new Set()));
    for (const id of ["q2", "q3"]) expect(item(host, id).hasAttribute("data-shown")).toBe(true);
    for (const id of ["q1", "q4", "q5", "q6"]) {
      expect(item(host, id).hasAttribute("data-shown")).toBe(false);
    }
  });

  test("marks the selected question as current and puts no title or label on a step", () => {
    const host = strip();
    expect(item(host, "q2").getAttribute("aria-current")).toBe("true");
    expect(item(host, "q1").getAttribute("aria-current")).toBe("false");
    for (const node of host.querySelectorAll("*")) {
      for (const name of ["title", "aria-label"]) expect(node.hasAttribute(name)).toBe(false);
    }
  });
});

describe("choosing a question", () => {
  test("a click on an item of the rail or a step of the strip selects its question", () => {
    const picked: string[] = [];
    const host = window.document.createElement("div") as unknown as HTMLElement;
    host.append(...listView(board(), "q2", (id) => picked.push(id), new Set()));
    host.append(...stripView(board(), "q2", (id) => picked.push(id), new Set()));
    item(host, "q3").click();
    host.querySelector<HTMLElement>('.as-step[data-question="q4"]')?.click();
    expect(picked).toEqual(["q3", "q4"]);
  });
});
