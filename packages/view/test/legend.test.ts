import { afterAll, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import { Window } from "happy-dom";
import { Legend, legendRows } from "../src/shell/legend.ts";
import { queueDialogClose } from "./queued-close.ts";

// The legend (EXPERIENCE.md, "Help and the legend"): for each state its segment in the meter, its
// icon in the list, its name and one line on what it means; one dialog, opened from Help.

const window = new Window();
const globals = globalThis as unknown as { document?: unknown };
// A browser queues the dialog's `close` event: only a tell at the click or the key passes.
let restoreClose = (): void => undefined;
beforeAll(() => {
  restoreClose = queueDialogClose(window);
  globals.document = window.document;
});
afterAll(() => {
  restoreClose();
  delete globals.document;
});
const doc = window.document as unknown as Document;
const later = () => new Promise<void>((done) => setTimeout(done, 0));
const part = (name: string) => doc.querySelector(`[data-shell="${name}"]`) as HTMLElement;

const cells = (row: HTMLElement) => {
  const [meter, list, state] = [...row.children] as HTMLElement[];
  return {
    segment: meter?.querySelector(".as-legend-mark > i")?.getAttribute("data-state") ?? null,
    dash: meter?.querySelector(".as-legend-none")?.textContent ?? null,
    icon: list?.querySelector(".as-legend-icon")?.getAttribute("data-state"),
    word: state?.querySelector(".as-legend-word")?.textContent,
    meaning: state?.querySelector(".as-legend-meaning")?.textContent,
  };
};

describe("the rows", () => {
  test("one row a state, in the order and the words of EXPERIENCE.md", () => {
    expect(legendRows(false).map(cells)).toEqual([
      {
        segment: "sent",
        dash: null,
        icon: "sent",
        word: "Sent",
        meaning: "Your agent has it. A sent answer is final.",
      },
      {
        segment: "ready",
        dash: null,
        icon: "ready",
        word: "Ready to send",
        meaning: "Answered here, not sent yet.",
      },
      {
        segment: null,
        dash: "–",
        icon: "ready",
        word: "Ready · changed",
        meaning:
          "The page changed the answer after you read its value. Read it again before you send.",
      },
      {
        segment: "open",
        dash: null,
        icon: "unanswered",
        word: "Open",
        meaning: "Waiting for your answer.",
      },
      {
        segment: "postponed",
        dash: null,
        icon: "postponed",
        word: "Postponed",
        meaning: "Set aside. You can still answer it in this session.",
      },
      {
        segment: "declined",
        dash: null,
        icon: "declined",
        word: "Declined",
        meaning: "You chose not to answer it.",
      },
      {
        segment: null,
        dash: "–",
        icon: "change",
        word: "Change asked",
        meaning: "The agent is rewriting the page. The question keeps its state.",
      },
    ]);
  });

  test("once the session is closed, Not answered stands in place of Open", () => {
    const rows = legendRows(true).map(cells);
    expect(rows).toHaveLength(7);
    expect(rows[3]).toEqual({
      segment: "unanswered",
      dash: null,
      icon: "unanswered",
      word: "Not answered",
      meaning: "The session closed before it was answered.",
    });
  });

  test("a segment is the meter's own, hidden from a screen reader; the icon is the list's, an icon of the set", () => {
    const row = legendRows(false)[0] as HTMLElement;
    const meter = row.querySelector(".as-meter.as-legend-mark");
    expect(meter?.getAttribute("aria-hidden")).toBe("true");
    expect(meter?.children).toHaveLength(1);
    const icon = row.querySelector(".as-state.as-legend-icon");
    expect(icon?.querySelector("svg.as-icon")).not.toBeNull();
    expect(row.querySelector("th")?.getAttribute("scope")).toBe("row");
  });
});

describe("the dialog", () => {
  let closed: boolean;
  let overlays: number;
  let legend: Legend;
  beforeEach(() => {
    doc.body.innerHTML = '<button data-shell="help" type="button">Help</button>';
    closed = false;
    overlays = 0;
    legend = new Legend({ closed: () => closed, overlayClosed: () => void overlays++ });
  });

  test("is made when needed, once, and opens as a modal", () => {
    expect(part("legend")).toBeNull();
    legend.open();
    const dialog = part("legend") as HTMLDialogElement;
    expect(dialog.open).toBe(true);
    expect(dialog.getAttribute("class")).toBe("as-dialog as-legend");
    const title = doc.getElementById(dialog.getAttribute("aria-labelledby") ?? "") as HTMLElement;
    expect(title.textContent).toBe("What the marks mean");
    expect(title.getAttribute("class")).toBe("as-dialog-title");
    legend.open();
    expect(doc.querySelectorAll('[data-shell="legend"]')).toHaveLength(1);
  });

  test("tells the board at the click on Close, once, and at the close event when the shell closes it", async () => {
    legend.open();
    expect(overlays).toBe(0);
    (part("legend-close") as HTMLElement).click();
    expect(overlays).toBe(1);
    await later();
    expect(overlays).toBe(1);
    legend.open();
    (part("legend") as HTMLDialogElement).close();
    await later();
    expect(overlays).toBe(2);
  });

  test("holds the table's heads, its rows, the foot line and Close", () => {
    legend.open();
    const heads = [...part("legend").querySelectorAll("thead th")].map((th) => th.textContent);
    expect(heads).toEqual(["Meter", "List", "State"]);
    expect(part("legend").querySelectorAll("tbody tr")).toHaveLength(7);
    expect(part("legend").querySelector(".as-legend-foot")?.textContent).toBe(
      "The meter has one segment for each question, in the list’s order. Point at a segment to see its question.",
    );
    const close = part("legend-close");
    expect(close.textContent).toBe("Close");
    expect(close.getAttribute("class")).toBe("as-btn");
  });

  test("the rows follow the session as it is each time it opens", () => {
    legend.open();
    const words = () =>
      [...part("legend").querySelectorAll(".as-legend-word")].map((word) => word.textContent);
    expect(words()[3]).toBe("Open");
    (part("legend") as HTMLDialogElement).close();
    closed = true;
    legend.open();
    expect(words()[3]).toBe("Not answered");
    expect(part("legend").querySelectorAll("tbody tr")).toHaveLength(7);
  });

  test("Close shuts it and the focus goes back to Help", async () => {
    legend.open();
    part("legend-close").click();
    expect((part("legend") as HTMLDialogElement).open).toBe(false);
    await later();
    expect(doc.activeElement).toBe(part("help"));
  });

  test("the focus is on the title when it opens, not on Close", () => {
    legend.open();
    const title = part("legend").querySelector(".as-dialog-title");
    expect(doc.activeElement).toBe(title);
    expect(title?.getAttribute("tabindex")).toBe("-1");
  });
});
