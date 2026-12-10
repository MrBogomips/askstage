import { afterAll, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import { Window } from "happy-dom";
import { askWithList, CANCEL, closeListDialog } from "../src/shell/answer-list.ts";
import { AnswerMarks } from "../src/shell/answers.ts";
import type { Board } from "../src/shell/model.ts";
import { queueDialogClose } from "./queued-close.ts";

// The list of "Send n answers" and of the question before closing is a modal over the answers drawer:
// whichever way it closes, the board hears of it in the same task, once for each opening (threat
// model, T-4, Rules).

const window = new Window();
const globals = globalThis as unknown as Record<string, unknown>;
let restoreClose: () => void;
beforeAll(() => {
  globals.document = window.document;
  // A browser queues the dialog's `close` event: only a tell at the click or the key passes.
  restoreClose = queueDialogClose(window);
});
afterAll(() => {
  restoreClose();
  delete globals.document;
});

const doc = window.document as unknown as Document;
const dialog = () => doc.querySelector('[data-shell="list-dialog"]') as HTMLDialogElement | null;
const button = (name: string) =>
  doc.querySelector(`[data-shell="list-${name}"]`) as HTMLButtonElement;

const BOARD = { document: { questions: [] }, state: { questions: [] } } as unknown as Board;

let told: number;
let settled: Promise<string>;

beforeEach(() => {
  doc.body.innerHTML = "";
  told = 0;
  settled = askWithList({
    title: "Send 0 answers?",
    intro: "Intro.",
    board: BOARD,
    rows: [],
    held: [],
    heldNote: "Left out:",
    marks: { marksOf: () => ({ changedSinceRead: false, fresh: false }) } as never,
    actions: [
      { value: CANCEL, label: "Cancel" },
      { value: "send", label: "Send", primary: true },
    ],
    closed: () => {
      told += 1;
    },
  });
});

describe("one opening, one tell, in the task of the click or the key", () => {
  test.each([
    ["Cancel", CANCEL],
    ["send", "send"],
  ])(
    "its %s button tells the board at the click and settles with its value",
    async (name, value) => {
      button(name === "Cancel" ? CANCEL : name).click();
      expect(told).toBe(1);
      expect(await settled).toBe(value);
      expect(dialog()).toBeNull();
      expect(told).toBe(1);
    },
  );

  test("Escape, which is a `cancel` and then a close, tells once and settles with Cancel", async () => {
    dialog()?.dispatchEvent(new window.Event("cancel", { cancelable: true }) as unknown as Event);
    expect(told).toBe(1);
    dialog()?.close();
    expect(await settled).toBe(CANCEL);
    expect(told).toBe(1);
  });

  test("the shell closing it (the session closed, the board ended) tells at once, and once", async () => {
    closeListDialog();
    expect(told).toBe(1);
    expect(await settled).toBe(CANCEL);
    expect(told).toBe(1);
  });

  test("a close by script on the element, that no handler of ours made, still tells, once", async () => {
    dialog()?.close(CANCEL);
    expect(await settled).toBe(CANCEL);
    expect(told).toBe(1);
  });

  test("closing with none open does nothing", () => {
    button(CANCEL).click();
    expect(() => closeListDialog()).not.toThrow();
    expect(told).toBe(1);
  });

  test("the next opening tells its own close", async () => {
    button(CANCEL).click();
    await settled;
    settled = askWithList({
      title: "Send 0 answers?",
      intro: "Intro.",
      board: BOARD,
      rows: [],
      held: [],
      heldNote: "",
      marks: { marksOf: () => ({ changedSinceRead: false, fresh: false }) } as never,
      actions: [{ value: CANCEL, label: "Cancel" }],
      closed: () => {
        told += 1;
      },
    });
    button(CANCEL).click();
    await settled;
    expect(told).toBe(2);
  });
});

describe("the answers it lists", () => {
  const board = {
    document: {
      questions: [
        { id: "q1", title: "First", wording: 1 },
        { id: "q2", title: "Second", wording: 1 },
      ],
      pages: [],
    },
    state: {
      questions: [
        {
          id: "q1",
          status: "open",
          draft: { number: 2, source: "page", value: "keep", summary: "Keep it", outdated: false },
        },
        {
          id: "q2",
          status: "open",
          draft: { number: 1, source: "page", value: "drop", summary: "Drop it", outdated: false },
        },
      ],
    },
  } as unknown as Board;

  test("a row with its marks and its value on request, the user's read recorded, and the ones left out named", async () => {
    const marks = new AnswerMarks();
    // The user read the first answer's earlier draft: the list marks the new one as changed.
    marks.read("q1", 1);
    doc.body.innerHTML = "";
    const pending = askWithList({
      title: "Send 1 answer?",
      intro: "Intro.",
      board,
      rows: [{ questionId: "q1", number: 2, source: "page" }],
      held: [{ questionId: "q2", number: 1, source: "page" }],
      heldNote: "Left out:",
      marks,
      actions: [
        { value: CANCEL, label: "Cancel" },
        { value: "send", label: "Send", primary: true, needsAnswers: true },
      ],
      closed: () => {},
    });
    expect(doc.querySelector('[data-mark="changed"]')).not.toBeNull();
    expect((doc.querySelector('[data-shell="list-held"]') as HTMLElement).hidden).toBe(false);
    expect(doc.querySelector('[data-shell="list-held"]')?.textContent).toBe("Left out: Second.");
    expect(button("send").disabled).toBe(false);
    (doc.querySelector("summary") as HTMLElement).click();
    expect(marks.readAnother("q1", 2)).toBe(false);
    button(CANCEL).click();
    await pending;
  });

  test("with nothing to send, the Send that needs answers is off", async () => {
    doc.body.innerHTML = "";
    const pending = askWithList({
      title: "Send 0 answers?",
      intro: "Intro.",
      board,
      rows: [],
      held: [],
      heldNote: "",
      marks: new AnswerMarks(),
      actions: [
        { value: CANCEL, label: "Cancel" },
        { value: "send", label: "Send", needsAnswers: true },
      ],
      closed: () => {},
    });
    expect(button("send").disabled).toBe(true);
    expect((doc.querySelector('[data-shell="list-held"]') as HTMLElement).hidden).toBe(true);
    button(CANCEL).click();
    await pending;
  });
});
