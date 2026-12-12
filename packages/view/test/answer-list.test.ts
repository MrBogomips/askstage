import { afterAll, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import { Window } from "happy-dom";
import {
  askWithList,
  CANCEL,
  closeListDialog,
  confirmReview,
  reviewOpen,
} from "../src/shell/answer-list.ts";
import { AnswerMarks } from "../src/shell/answers.ts";
import type { Board } from "../src/shell/model.ts";
import { UNSHOWN_NOTE } from "../src/shell/notes.ts";
import type { ProofDeps } from "../src/shell/review-proof.ts";
import { coverOf, SendKeys } from "../src/shell/send-keys.ts";
import { queueDialogClose } from "./queued-close.ts";

// The review and the question before closing are modals over the board: whichever way they close,
// the board hears of it in the same task, once for each opening, and a button that sends is held
// for a second from the opening and off until every row has been in view (threat model, T-4, Rules).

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

/**
 * A clock the test moves and the rectangles of what is in view: the box scrolls and the rows lie
 * in it, in the dialog's own coordinates, as a browser would say them.
 */
const fake = () => {
  let now = 0;
  const timers: { at: number; run: () => void }[] = [];
  const state = {
    covered: false,
    /** The top of the first row, and each row's height; the box shows `view` px from its top. */
    scroll: 0,
    view: 300,
    heights: new Map<string, number>(),
  };
  const BOX = { left: 0, top: 100 };
  const rectOf = (node: Element) => {
    const row = (node as HTMLElement).dataset?.question;
    if (row !== undefined) {
      let top = BOX.top - state.scroll;
      for (const [id, height] of state.heights) {
        if (id === row) return { left: 10, top, right: 400, bottom: top + height };
        top += height + 8;
      }
    }
    if ((node as HTMLElement).tagName === "DIALOG")
      return { left: 0, top: 0, right: 500, bottom: 800 };
    return { left: 0, top: BOX.top, right: 500, bottom: BOX.top + state.view };
  };
  const deps: ProofDeps = {
    clock: {
      now: () => now,
      after: (ms, run) => {
        const timer = { at: now + ms, run };
        timers.push(timer);
        return () => timers.splice(timers.indexOf(timer), 1);
      },
    },
    covered: () => state.covered,
    rectOf,
    viewport: () => ({ left: 0, top: 0, right: 1000, bottom: 1000 }),
  };
  const advance = (ms: number): void => {
    now += ms;
    for (const timer of [...timers].filter((t) => t.at <= now)) {
      timers.splice(timers.indexOf(timer), 1);
      timer.run();
    }
  };
  /** The user scrolls the rows' box: the shell hears the scroll. */
  const scrollTo = (to: number): void => {
    state.scroll = to;
    doc.querySelector(".as-answers")?.dispatchEvent(new window.Event("scroll") as unknown as Event);
  };
  return { deps, state, advance, scrollTo };
};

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
    marks: { marksOf: () => ({ changedSinceRead: false }) } as never,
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
      marks: { marksOf: () => ({ changedSinceRead: false }) } as never,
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
      proof: fake().deps,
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
      proof: fake().deps,
    });
    expect(button("send").disabled).toBe(true);
    expect((doc.querySelector('[data-shell="list-held"]') as HTMLElement).hidden).toBe(true);
    button(CANCEL).click();
    await pending;
  });
});

describe("a button that sends: held from the opening, off until every row has been in view", () => {
  const board = {
    document: {
      questions: [
        { id: "q1", title: "First", wording: 1 },
        { id: "q2", title: "Second", wording: 1 },
      ],
      pages: [],
    },
    state: {
      questions: ["q1", "q2"].map((id, n) => ({
        id,
        status: "open",
        draft: { number: n + 1, source: "page", value: id, summary: id, outdated: false },
      })),
    },
  } as unknown as Board;

  const open = (proof: ReturnType<typeof fake>) => {
    doc.body.innerHTML = "";
    return askWithList({
      title: "Review and send",
      intro: "Intro.",
      board,
      rows: [
        { questionId: "q1", number: 1, source: "page" },
        { questionId: "q2", number: 2, source: "page" },
      ],
      held: [],
      heldNote: "",
      marks: new AnswerMarks(),
      actions: [
        { value: CANCEL, label: "Cancel" },
        { value: "send", label: "Send 2 answers", primary: true, needsAnswers: true },
      ],
      closed: () => {},
      proof: proof.deps,
    });
  };
  const note = () => doc.querySelector('[data-shell="list-note"]') as HTMLElement;
  const waiting = () => button("send").getAttribute("aria-disabled");

  test("a click in the second after the opening does nothing at all, and the button looks held", async () => {
    const clock = fake();
    clock.state.heights.set("q1", 80);
    clock.state.heights.set("q2", 80);
    const pending = open(clock);
    expect(waiting()).toBe("true");
    button("send").click();
    expect(dialog()).not.toBeNull();
    expect(note().hidden).toBe(true);
    clock.advance(999);
    button("send").click();
    expect(dialog()).not.toBeNull();
    clock.advance(1);
    expect(waiting()).toBe("false");
    button("send").click();
    expect(await pending).toBe("send");
  });

  test("Ctrl+Enter in the review is the Send's own click: nothing in the hold, the note while a row is unseen, then it sends", async () => {
    const clock = fake();
    clock.state.heights.set("q1", 80);
    clock.state.heights.set("q2", 400);
    doc.body.innerHTML = "";
    const pending = askWithList({
      title: "Review and send",
      intro: "Intro.",
      board,
      rows: [
        { questionId: "q1", number: 1, source: "page" },
        { questionId: "q2", number: 2, source: "page" },
      ],
      held: [],
      heldNote: "",
      marks: new AnswerMarks(),
      confirmByKey: true,
      actions: [
        { value: CANCEL, label: "Cancel" },
        { value: "send", label: "Send 2 answers", primary: true, needsAnswers: true },
      ],
      closed: () => {},
      proof: clock.deps,
    });
    expect(reviewOpen()).toBe(true);
    confirmReview();
    expect(dialog()).not.toBeNull();
    expect(note().hidden).toBe(true);
    clock.advance(1000);
    confirmReview();
    expect(dialog()).not.toBeNull();
    expect(note().textContent).toBe(UNSHOWN_NOTE);
    clock.scrollTo(300);
    confirmReview();
    expect(await pending).toBe("send");
    expect(reviewOpen()).toBe(false);
  });

  test("a list that did not ask for the key has none: the question before closing is not confirmed by it", async () => {
    const clock = fake();
    doc.body.innerHTML = "";
    const pending = askWithList({
      title: "Close?",
      intro: "Intro.",
      board,
      rows: [{ questionId: "q1", number: 1, source: "page" }],
      held: [],
      heldNote: "",
      marks: new AnswerMarks(),
      actions: [
        { value: CANCEL, label: "Cancel" },
        { value: "send", label: "Send and close", needsAnswers: true },
      ],
      closed: () => {},
      proof: clock.deps,
    });
    expect(reviewOpen()).toBe(false);
    confirmReview();
    expect(dialog()).not.toBeNull();
    button(CANCEL).click();
    await pending;
  });

  test("a held key never acts: the repeat of Enter on Send is cancelled", async () => {
    const clock = fake();
    clock.state.heights.set("q1", 80);
    clock.state.heights.set("q2", 80);
    const pending = open(clock);
    const repeat = new window.KeyboardEvent("keydown", {
      key: "Enter",
      repeat: true,
      cancelable: true,
    });
    button("send").dispatchEvent(repeat as unknown as Event);
    expect(repeat.defaultPrevented).toBe(true);
    button(CANCEL).click();
    await pending;
  });

  test("a row that has not been in view keeps Send off: the click says why and sends nothing, until the row is scrolled into view", async () => {
    const clock = fake();
    // The box shows 120 px: the first row is in view, the second lies below it.
    clock.state.view = 120;
    clock.state.heights.set("q1", 80);
    clock.state.heights.set("q2", 80);
    const pending = open(clock);
    clock.advance(1_000);
    expect(waiting()).toBe("true");
    button("send").click();
    expect(dialog()).not.toBeNull();
    expect(note().hidden).toBe(false);
    expect(note().textContent).toBe(UNSHOWN_NOTE);
    // Scrolled so that the second row is whole in the box: both have been in view now.
    clock.scrollTo(60);
    expect(waiting()).toBe("false");
    expect(note().hidden).toBe(true);
    button("send").click();
    expect(await pending).toBe("send");
  });

  test("a row taller than the box counts a part at a time, and not before the last part has shown", async () => {
    const clock = fake();
    clock.state.view = 100;
    clock.state.heights.set("q1", 250);
    clock.state.heights.set("q2", 40);
    const pending = open(clock);
    clock.advance(1_000);
    expect(waiting()).toBe("true");
    clock.scrollTo(100);
    expect(waiting()).toBe("true");
    clock.scrollTo(150);
    clock.scrollTo(250);
    expect(waiting()).toBe("false");
    button(CANCEL).click();
    await pending;
  });

  test("what is in view while something covers the dialog does not count", async () => {
    const clock = fake();
    clock.state.heights.set("q1", 80);
    clock.state.heights.set("q2", 80);
    clock.state.covered = true;
    const pending = open(clock);
    clock.advance(1_000);
    expect(waiting()).toBe("true");
    clock.state.covered = false;
    clock.scrollTo(0);
    expect(waiting()).toBe("false");
    button(CANCEL).click();
    await pending;
  });

  test("Cancel is never held, and a button that does not send needs no proof", async () => {
    const clock = fake();
    clock.state.heights.set("q1", 80);
    clock.state.heights.set("q2", 80);
    const pending = open(clock);
    expect(button(CANCEL).getAttribute("aria-disabled")).toBeNull();
    button(CANCEL).click();
    expect(await pending).toBe(CANCEL);
  });
});

describe("the note for the agent in the review (Issue #231)", () => {
  const board = {
    document: { questions: [{ id: "q1", title: "First", wording: 1 }], pages: [] },
    state: {
      questions: [
        {
          id: "q1",
          status: "open",
          draft: { number: 1, source: "page", value: "keep", summary: "Keep it", outdated: false },
        },
      ],
    },
  } as unknown as Board;
  const field = () => doc.querySelector('[data-shell="note-field"]') as HTMLTextAreaElement;
  const opener = () => doc.querySelector('[data-shell="note-open"]') as HTMLButtonElement;
  const typed = (text: string) => {
    field().value = text;
    field().dispatchEvent(new window.Event("input") as unknown as Event);
  };

  const openReview = (clock: ReturnType<typeof fake>, text = "", changes: string[] = []) => {
    doc.body.innerHTML = "";
    return askWithList({
      title: "Review and send",
      count: "1 answer",
      board,
      rows: [{ questionId: "q1", number: 1, source: "page" }],
      held: [],
      heldNote: "",
      marks: new AnswerMarks(),
      confirmByKey: true,
      note: { text, changed: (now) => changes.push(now) },
      actions: [
        { value: CANCEL, label: "Cancel" },
        { value: "send", label: "Send 1 answer", primary: true, needsAnswers: true },
      ],
      closed: () => {},
      proof: clock.deps,
    });
  };

  test("closed at first behind a quiet button; opening it shows the field, labelled, with its counter and limit", async () => {
    const clock = fake();
    clock.state.heights.set("q1", 80);
    const pending = openReview(clock);
    expect(doc.querySelector('[data-shell="list-count"]')?.textContent).toBe("1 answer");
    expect(opener().textContent).toBe("＋ Add a note for the agent");
    expect((doc.querySelector('[data-shell="note-box"]') as HTMLElement).hidden).toBe(true);
    opener().click();
    expect(opener().hidden).toBe(true);
    expect(field().maxLength).toBe(2_000);
    expect(field().placeholder).toBe("Anything else the agent should know with these answers…");
    expect(doc.querySelector("label.as-note-label")?.textContent).toContain(
      "Note for the agent (optional)",
    );
    expect(doc.querySelector(".as-note-count")?.textContent).toBe("0 / 2000");
    typed("héllo\n😀");
    expect(doc.querySelector(".as-note-count")?.textContent).toBe("8 / 2000");
    button(CANCEL).click();
    await pending;
  });

  test("what is typed is told at each change, Cancel loses nothing, and the next review opens with the field open and holding it", async () => {
    const clock = fake();
    clock.state.heights.set("q1", 80);
    const changes: string[] = [];
    const pending = openReview(clock, "", changes);
    opener().click();
    typed("Ship it");
    typed("Ship it, then tell me");
    expect(changes).toEqual(["Ship it", "Ship it, then tell me"]);
    button(CANCEL).click();
    expect(await pending).toBe(CANCEL);
    const again = openReview(clock, changes.at(-1));
    expect((doc.querySelector('[data-shell="note-box"]') as HTMLElement).hidden).toBe(false);
    expect(opener().hidden).toBe(true);
    expect(field().value).toBe("Ship it, then tell me");
    expect(doc.querySelector(".as-note-count")?.textContent).toBe("21 / 2000");
    button(CANCEL).click();
    await again;
  });

  test("a note with a character that does not show says so, naming it, and the Send stays off until it is removed; the text is never altered", async () => {
    const clock = fake();
    clock.state.heights.set("q1", 80);
    const pending = openReview(clock);
    clock.advance(1_000);
    opener().click();
    const problem = () => doc.querySelector('[data-shell="note-problem"]') as HTMLElement;
    const waiting = () => button("send").getAttribute("aria-disabled");
    expect(problem().hidden).toBe(true);
    expect(waiting()).toBe("false");
    typed("fine\u200b text");
    expect(problem().hidden).toBe(false);
    expect(problem().textContent).toBe(
      "Holds a character that does not show: ⟨U+200B⟩. Remove it to send.",
    );
    expect(field().value).toBe("fine\u200b text");
    expect(waiting()).toBe("true");
    // Neither the button nor the key sends it.
    button("send").click();
    confirmReview();
    expect(dialog()).not.toBeNull();
    // Two kinds are both named; an emoji with its selector is no problem.
    typed("a\u200b b\u202e c\u200b \u2764\ufe0f");
    expect(problem().textContent).toBe(
      "Holds a character that does not show: ⟨U+200B⟩ ⟨U+202E⟩. Remove it to send.",
    );
    // Many at once: the line stays one line, naming two and counting the rest.
    typed("a\u200b\u200c\u200d\u202e\u2060 b");
    expect(problem().textContent).toBe(
      "Holds a character that does not show: ⟨U+200B⟩ ⟨U+200C⟩ and 3 more. Remove it to send.",
    );
    typed("fine text \u2764\ufe0f");
    expect(problem().hidden).toBe(true);
    expect(waiting()).toBe("false");
    button("send").click();
    expect(await pending).toBe("send");
  });

  test("a list with no note option has none: the question before closing", async () => {
    const clock = fake();
    doc.body.innerHTML = "";
    const pending = askWithList({
      title: "Close?",
      intro: "Intro.",
      board,
      rows: [{ questionId: "q1", number: 1, source: "page" }],
      held: [],
      heldNote: "",
      marks: new AnswerMarks(),
      actions: [{ value: CANCEL, label: "Cancel" }],
      closed: () => {},
      proof: clock.deps,
    });
    expect(doc.querySelector('[data-shell="note"]')).toBeNull();
    button(CANCEL).click();
    await pending;
  });

  test("Enter in the field is a new line; Ctrl+Enter in it sends only through the Send's own click: not in the hold, not before every row was in view", async () => {
    const clock = fake();
    clock.state.heights.set("q1", 400);
    const pending = openReview(clock);
    const keys = new SendKeys({
      mac: false,
      cover: () => coverOf(reviewOpen),
      openReview: () => {},
      confirmReview,
      armed: () => true,
      typing: () => false,
      why: () => "changed",
      rows: () => undefined,
      split: (rows) => ({ included: rows, held: [] }),
      titleOf: (id) => id,
      send: async () => false,
      closeMenus: () => {},
      say: () => {},
    });
    doc.addEventListener("keydown", (event) => keys.onKeydown(event as unknown as KeyboardEvent), {
      capture: true,
    });
    opener().click();
    const press = (init: Record<string, unknown>) => {
      const event = new window.KeyboardEvent("keydown", {
        key: "Enter",
        bubbles: true,
        cancelable: true,
        ...init,
      });
      field().dispatchEvent(event as unknown as Event);
      return event;
    };
    // A plain Enter is the field's own: no key of the review.
    expect(press({}).defaultPrevented).toBe(false);
    expect(dialog()).not.toBeNull();
    // Ctrl+Enter in the second after the opening does nothing at all.
    press({ ctrlKey: true });
    expect(dialog()).not.toBeNull();
    clock.advance(1_000);
    // With a row not yet in view it says why and sends nothing.
    press({ ctrlKey: true });
    expect(dialog()).not.toBeNull();
    expect((doc.querySelector('[data-shell="list-note"]') as HTMLElement).textContent).toBe(
      UNSHOWN_NOTE,
    );
    clock.scrollTo(300);
    press({ ctrlKey: true });
    expect(await pending).toBe("send");
  });
});
