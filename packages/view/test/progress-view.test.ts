import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { Window } from "happy-dom";
import { drawProgress } from "../src/shell/progress.ts";
import type { Progress } from "../src/shell/progress-model.ts";

// The progress as drawn (docs/shell-seams.md, section 2): its parts, their names for the look and
// for a screen reader, and the width of the meter set through the CSSOM.

const window = new Window();
const globals = globalThis as unknown as { document?: unknown };
beforeAll(() => {
  globals.document = window.document;
});
afterAll(() => {
  delete globals.document;
});

const progress = (overrides: Partial<Progress> = {}): Progress => ({
  total: 4,
  sent: 1,
  settled: false,
  segments: [
    { state: "sent", title: "Question 1 · Sent", questionId: "q1" },
    { state: "ready", title: "Question 2 · Ready to send", questionId: "q2" },
    { state: "open", title: "Question 3 · Open", questionId: "q3" },
    { state: "postponed", title: "Question 4 · Postponed", questionId: "q4" },
  ],
  dense: false,
  rest: [
    { state: "ready", n: 1, word: "ready" },
    { state: "open", n: 1, word: "open" },
    { state: "postponed", n: 1, word: "postponed" },
  ],
  sentence: "1 of 4 sent, 1 ready, 1 open, 1 postponed",
  ...overrides,
});

const host = () => window.document.createElement("span") as unknown as HTMLElement;
const part = (root: HTMLElement, name: string) =>
  root.querySelector(`[data-shell="${name}"]`) as HTMLElement;

describe("the progress drawn", () => {
  test("holds the count, the meter and the figures, the three hidden from a screen reader, the sentence in a visually hidden text of the live region", () => {
    const root = host();
    drawProgress(root, progress());
    // A change of a live region's name is not announced reliably; a change of its text is, once.
    expect(root.hasAttribute("aria-label")).toBe(false);
    const sentence = part(root, "progress-text");
    expect(sentence.textContent).toBe("1 of 4 sent, 1 ready, 1 open, 1 postponed");
    expect(sentence.classList.contains("as-visually-hidden")).toBe(true);
    expect(sentence.hasAttribute("aria-hidden")).toBe(false);
    for (const name of ["progress-count", "progress-meter", "progress-rest"]) {
      expect(part(root, name).getAttribute("aria-hidden")).toBe("true");
    }
    expect(part(root, "progress-count").textContent).toBe("1 of 4 sent");
    expect(part(root, "progress-count").querySelector("b")?.textContent).toBe("1");
    expect(root.hidden).toBe(false);
  });

  test("the meter has one segment for each question, each with its state and its name, and its width through the CSSOM", () => {
    const root = host();
    drawProgress(root, progress());
    const meter = part(root, "progress-meter");
    const segments = [...meter.querySelectorAll("i")];
    expect(segments.map((segment) => segment.getAttribute("data-state"))).toEqual([
      "sent",
      "ready",
      "open",
      "postponed",
    ]);
    expect(segments[1]?.getAttribute("title")).toBe("Question 2 · Ready to send");
    expect(meter.style.getPropertyValue("--segments")).toBe("4");
    expect(meter.hasAttribute("data-dense")).toBe(false);
  });

  test("past 16 questions the meter says so", () => {
    const root = host();
    drawProgress(root, progress({ dense: true }));
    expect(part(root, "progress-meter").hasAttribute("data-dense")).toBe(true);
  });

  test("each figure has its state's icon, its number and its word; an open one has the dashed circle", () => {
    const root = host();
    drawProgress(root, progress());
    const counts = [...root.querySelectorAll(".as-count")];
    expect(counts.map((count) => count.getAttribute("data-state"))).toEqual([
      "ready",
      "open",
      "postponed",
    ]);
    expect(
      counts.every((count) => count.querySelector("svg.as-icon[data-size='s']") !== null),
    ).toBe(true);
    expect(counts[1]?.querySelector("b")?.textContent).toBe("1");
    expect(counts[1]?.querySelector(".as-count-word")?.textContent).toBe("open");
    expect(counts[1]?.querySelector("svg")?.innerHTML).toContain("stroke-dasharray");
  });

  test("once every question is sent or declined the count starts with a tick", () => {
    const root = host();
    drawProgress(root, progress({ settled: true }));
    expect(part(root, "progress-count").firstElementChild?.tagName.toLowerCase()).toBe("svg");
    drawProgress(root, progress({ settled: false, sentence: "changed" }));
    expect(part(root, "progress-count").querySelector("svg")).toBeNull();
  });

  test("a change of the sentence is a change of the region's text, and the name stays out of it", () => {
    const root = host();
    drawProgress(root, progress());
    drawProgress(root, progress({ sentence: "2 of 4 sent, 1 open" }));
    expect(part(root, "progress-text").textContent).toBe("2 of 4 sent, 1 open");
    expect(root.hasAttribute("aria-label")).toBe(false);
    expect(root.querySelectorAll('[data-shell="progress-text"]')).toHaveLength(1);
  });

  test("a board with no question shows no progress", () => {
    const root = host();
    drawProgress(
      root,
      progress({ total: 0, sent: 0, segments: [], rest: [], sentence: "0 of 0 sent" }),
    );
    expect(root.hidden).toBe(true);
  });

  test("a state that changes nothing in it draws nothing again", () => {
    const root = host();
    drawProgress(root, progress());
    const meter = part(root, "progress-meter");
    drawProgress(root, progress());
    expect(part(root, "progress-meter")).toBe(meter);
  });
});

describe("a segment of the meter (Issue #91)", () => {
  const segmentsOf = (root: HTMLElement) => [
    ...part(root, "progress-meter").querySelectorAll<HTMLElement>("i"),
  ];

  test("a click on a segment selects the question it stands for, and a click between them none", () => {
    const root = host();
    const selected: string[] = [];
    drawProgress(root, progress(), (id) => selected.push(id));
    segmentsOf(root)[2]?.click();
    segmentsOf(root)[0]?.click();
    part(root, "progress-meter").click();
    expect(selected).toEqual(["q3", "q1"]);
  });

  test("a segment is a pointer's shortcut: no button, no tab stop, still hidden from a screen reader", () => {
    const root = host();
    drawProgress(root, progress(), () => undefined);
    const meter = part(root, "progress-meter");
    expect(meter.querySelectorAll("button, a, [tabindex], [role]")).toHaveLength(0);
    expect(meter.getAttribute("aria-hidden")).toBe("true");
    expect(part(root, "progress-count").querySelector("[tabindex]")).toBeNull();
  });

  test("past 16 questions the one bar selects nothing", () => {
    const root = host();
    const selected: string[] = [];
    drawProgress(root, progress({ dense: true }), (id) => selected.push(id));
    for (const segment of segmentsOf(root)) {
      segment.click();
    }
    expect(selected).toEqual([]);
  });

  test("a redraw that changes nothing keeps the click going to the latest select", () => {
    const root = host();
    const first: string[] = [];
    const second: string[] = [];
    drawProgress(root, progress(), (id) => first.push(id));
    drawProgress(root, progress(), (id) => second.push(id));
    segmentsOf(root)[1]?.click();
    expect(first).toEqual([]);
    expect(second).toEqual(["q2"]);
  });

  test("with no select given a click does nothing", () => {
    const root = host();
    drawProgress(root, progress());
    segmentsOf(root)[1]?.click();
    expect(segmentsOf(root)).toHaveLength(4);
  });
});
