import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { Window } from "happy-dom";
import type { Board } from "../src/shell/model.ts";
import { barView } from "../src/shell/views.ts";

// One row of the review for each ready answer (EXPERIENCE.md, Answering; DESIGN.md, Marks; threat
// model, T-4; Issue #231): compact, the shell's marks first in the item, then the question's number
// and title, the page's summary as one plain line, and the value on request, which is always there:
// the review is where Send is.

const window = new Window();
const globals = globalThis as unknown as { document?: unknown };
beforeAll(() => {
  globals.document = window.document;
});
afterAll(() => {
  delete globals.document;
});

const board = (draft: Record<string, unknown> = {}): Board =>
  ({
    document: {
      questions: [
        { id: "q1", title: "First", wording: 1 },
        { id: "q2", title: "<b>Second</b> & more", wording: 1 },
      ],
      pages: [],
    },
    state: {
      questions: [
        { id: "q1", status: "open" },
        {
          id: "q2",
          status: "open",
          draft: {
            number: 4,
            source: "page",
            value: { n: 5 },
            summary: "5 <i>attempts</i>",
            outdated: false,
            ...draft,
          },
        },
      ],
    },
  }) as unknown as Board;

const options = (over: Record<string, unknown> = {}) => ({
  board: board(),
  rows: [{ questionId: "q2", number: 4, source: "page" as const }],
  marks: { marksOf: () => ({ changedSinceRead: false }) },
  now: 0,
  open: new Set<string>(),
  toggled: () => {},
  ...over,
});

const row = (over: Record<string, unknown> = {}): HTMLElement => {
  const [first] = barView(options(over));
  if (first === undefined) throw new Error("no row");
  return first;
};

describe("the shape of a row", () => {
  test("an item of the list, with the shell's marks first, then the number, the title, the summary, the value", () => {
    const li = row();
    expect(li.tagName).toBe("LI");
    expect(li.dataset.shell).toBe("row");
    expect(li.dataset.question).toBe("q2");
    // What the user is shown is told by the draft's number: a changed answer is another row.
    expect(li.dataset.draft).toBe("4");
    expect(
      [...li.children].map((child) => (child as HTMLElement).dataset.shell ?? child.className),
    ).toEqual(["marks", "row-no", "row-head", "row-summary", "value"]);
    // The summary is a plain line: the recessed well is gone.
    expect(li.querySelector('[data-shell="row-summary"]')?.className).not.toContain("as-well");
    // The number is the question's place in the ask.
    expect(li.querySelector('[data-shell="row-no"]')?.textContent).toBe("Q2");
  });

  test("the mark of origin is always there, first among the marks", () => {
    const marks = row().querySelector('[data-shell="marks"]') as HTMLElement;
    const first = marks.firstElementChild as HTMLElement;
    expect(first.dataset.shell).toBe("origin");
    // An icon and a word show; the whole sentence is the name and the tooltip.
    expect(first.textContent).toBe("page");
    expect(first.querySelector("svg")).not.toBeNull();
    expect(first.title).toBe("Produced by the page");
    expect(first.getAttribute("aria-label")).toBe("Produced by the page");
    const origin = (over: Record<string, unknown>) =>
      row({ board: board(over) }).querySelector('[data-shell="origin"]') as HTMLElement;
    expect(origin({ source: "plain" }).textContent).toBe("typed");
    expect(origin({ source: "plain" }).title).toBe("Typed in the shell");
    expect(origin({ outdated: true }).title).toBe("Produced by an earlier version of the page");
    expect(origin({ outdated: true }).getAttribute("aria-label")).toBe(
      "Produced by an earlier version of the page",
    );
    expect(origin({ outdated: true }).dataset.mark).toBe("earlier");
  });

  test("what the agent and the page wrote is text, in elements of its own", () => {
    const li = row();
    expect(li.querySelector('[data-shell="row-title"] bdi')?.textContent).toBe(
      "<b>Second</b> & more",
    );
    expect(li.querySelector('[data-shell="row-summary"] bdi')?.textContent).toBe(
      "5 <i>attempts</i>",
    );
    expect(li.querySelector("b, i")).toBeNull();
  });

  test("the cut summary line holds its whole text, and the value view shows all of it above the value", () => {
    const long = `${"a long summary ".repeat(30)}end`;
    const li = row({ board: board({ summary: long }) });
    const line = li.querySelector('[data-shell="row-summary"]') as HTMLElement;
    expect(line.title).toBe(long);
    const whole = li.querySelector('[data-shell="value"] [data-shell="value-summary"]');
    expect(whole?.querySelector("bdi")?.textContent).toBe(long);
    expect(whole?.querySelector(".as-value-label")?.textContent).toBe("Summary");
    // Above the value's well, after the opener.
    const parts = [...(li.querySelector('[data-shell="value"]')?.children ?? [])].map(
      (child) => (child as HTMLElement).dataset.shell ?? child.tagName,
    );
    expect(parts).toEqual(["SUMMARY", "value-summary", "value-text"]);
  });

  test("an empty summary shows no line of it in the value view, and no title", () => {
    const li = row({ board: board({ summary: "" }) });
    expect(li.querySelector('[data-shell="value-summary"]')).toBeNull();
    expect(li.querySelector('[data-shell="row-summary"]')?.hasAttribute("title")).toBe(false);
  });

  test("an empty summary is marked, for the look to say so", () => {
    expect(
      row({ board: board({ summary: "" }) })
        .querySelector('[data-shell="row-summary"]')
        ?.hasAttribute("data-empty"),
    ).toBe(true);
  });
});

describe("the marks that ask for a second look", () => {
  test("changed since read: the words are short and the whole sentence is the title and the name", () => {
    const li = row({ marks: { marksOf: () => ({ changedSinceRead: true }) } });
    const mark = li.querySelector('[data-mark="changed"]') as HTMLElement;
    // A tag after the title, in the same cell.
    expect(mark.previousElementSibling?.getAttribute("data-shell")).toBe("row-title");
    expect(mark.textContent).toBe("changed · read again");
    expect(mark.title).toBe("changed since you read the value: read it again");
    expect(mark.getAttribute("aria-label")).toBe("changed since you read the value: read it again");
    expect(mark.getAttribute("role")).toBe("img");
  });

  test("a value that holds characters that do not show says so", () => {
    const hidden = row({ board: board({ value: "a​b" }) });
    expect(hidden.querySelector('[data-mark="hidden-text"]')?.textContent).toContain("do not show");
  });
});

describe("the value view is where Send is", () => {
  test("a details with the exact value, closed unless the user left it open", () => {
    const details = row().querySelector('[data-shell="value"]') as HTMLDetailsElement;
    expect(details.querySelector("summary")?.textContent).toBe("Value the agent will receive");
    expect(details.open).toBe(false);
    expect(details.querySelector('[data-shell="value-text"]')?.textContent).toBe('{\n  "n": 5\n}');
    expect(
      (row({ open: new Set(["q2"]) }).querySelector('[data-shell="value"]') as HTMLDetailsElement)
        .open,
    ).toBe(true);
  });

  test("opening or closing a value is the user's read, with the draft's number", () => {
    const told: unknown[] = [];
    const li = row({ toggled: (...args: unknown[]) => told.push(args) });
    (li.querySelector("summary") as HTMLElement).click();
    expect(told).toEqual([["q2", 4, true]]);
  });
});

describe("the rows that have no draft draw nothing", () => {
  test("a row whose question has no draft is an empty item", () => {
    const [li] = barView(options({ rows: [{ questionId: "q1", number: 1, source: "page" }] }));
    expect(li?.children.length).toBe(0);
  });
});
