import { afterAll, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import { BOARD_PROTOCOL_VERSION } from "@askstage/contract";
import { Window } from "happy-dom";
import type { Reply, Request } from "../src/shell/connection.ts";
import { SHELL_BODY } from "../src/shell/document.ts";
import type { HoldClock } from "../src/shell/links/hold.ts";
import type { Board } from "../src/shell/model.ts";
import { PageCommands } from "../src/shell/page-commands.ts";
import { queueDialogClose } from "./queued-close.ts";

// Postpone and Decline… in the page's head line (EXPERIENCE.md, Layout and Answering; threat model,
// T-4): each applies to every question of the page shown that is still open to an answer, each at
// the wording the user sees; held for a second from a new page and from the close of an overlay.

const window = new Window();
const globals = globalThis as unknown as Record<string, unknown>;
let restoreClose = (): void => undefined;
beforeAll(() => {
  restoreClose = queueDialogClose(window);
  globals.document = window.document;
  globals.MutationObserver = window.MutationObserver;
});
afterAll(() => {
  restoreClose();
  delete globals.document;
  delete globals.MutationObserver;
});
const doc = window.document as unknown as Document;
const part = (name: string) => doc.querySelector(`[data-shell="${name}"]`) as HTMLButtonElement;
const later = () => new Promise<void>((done) => setTimeout(done, 0));

const makeClock = () => {
  let at = 0;
  const timers: { at: number; run: () => void }[] = [];
  const clock: HoldClock = {
    now: () => at,
    after: (ms, run) => {
      const timer = { at: at + ms, run };
      timers.push(timer);
      return () => {
        const index = timers.indexOf(timer);
        if (index >= 0) timers.splice(index, 1);
      };
    },
  };
  const advance = (ms: number) => {
    at += ms;
    for (const timer of [...timers].filter((t) => t.at <= at)) {
      timers.splice(timers.indexOf(timer), 1);
      timer.run();
    }
  };
  return { clock, advance };
};

const board = (over: { closed?: boolean; statuses?: Record<string, string> } = {}): Board =>
  ({
    document: {
      questions: [
        { id: "q1", title: "First", wording: 3 },
        { id: "q2", title: "Second", wording: 1 },
        { id: "q3", title: "Third", wording: 1 },
      ],
      pages: [{ file: "a.html", rev: 1, questions: ["q1", "q2"] }],
    },
    state: {
      closed: over.closed === true ? { by: "user" } : undefined,
      questions: ["q1", "q2", "q3"].map((id) => ({
        id,
        status: over.statuses?.[id] ?? "open",
        ...(id === "q1" ? { draft: { number: 1, source: "page", value: "x", summary: "x" } } : {}),
      })),
    },
  }) as unknown as Board;

let requests: Request[];
let reply: Reply;
let hold: ReturnType<typeof makeClock>;
let commands: PageCommands;
let redrawn: number;
let current: Board;

beforeEach(() => {
  doc.body.innerHTML = SHELL_BODY;
  requests = [];
  redrawn = 0;
  reply = { version: BOARD_PROTOCOL_VERSION, type: "done", id: 1 };
  hold = makeClock();
  current = board();
  commands = new PageCommands({
    board: () => current,
    request: async (request) => {
      requests.push(request);
      return reply;
    },
    overlayClosed: () => undefined,
    redrawPlain: () => {
      redrawn += 1;
    },
    clock: hold.clock,
  });
  commands.render(current, ["q1", "q2"], "a.html", false);
});

describe("what the buttons apply to", () => {
  test("every question of the page shown that is still open, each at the wording the user sees", async () => {
    current = board({ statuses: { q2: "answered" } });
    commands.render(current, ["q1", "q2"], "a.html", false);
    hold.advance(1_000);
    part("postpone").click();
    await later();
    expect(requests).toEqual([{ type: "postpone", questions: [{ questionId: "q1", wording: 3 }] }]);
  });

  test("a question of another page is not touched", async () => {
    hold.advance(1_000);
    part("postpone").click();
    await later();
    const asked = requests[0] as Extract<Request, { type: "postpone" }>;
    expect(asked.questions?.map((q) => q.questionId)).toEqual(["q1", "q2"]);
  });

  test("nothing open to answer: both are off; a closed board shows neither", () => {
    current = board({ statuses: { q1: "declined", q2: "answered" } });
    commands.render(current, ["q1", "q2"], "a.html", false);
    expect(part("postpone").disabled).toBe(true);
    expect(part("decline").disabled).toBe(true);
    current = board({ closed: true });
    commands.render(current, ["q1", "q2"], "a.html", false);
    expect(part("postpone").hidden).toBe(true);
    expect(part("decline").hidden).toBe(true);
  });

  test("a plain question is named as a question, a page's as its open questions", () => {
    commands.render(current, ["q3"], "plain:q3", true);
    expect(part("postpone").getAttribute("aria-label")).toBe("Postpone this question");
    commands.render(current, ["q1", "q2"], "a.html", false);
    expect(part("postpone").getAttribute("aria-label")).toBe("Postpone this page's open questions");
  });
});

describe("the hold", () => {
  test("a page just shown holds both for a second: a click does nothing, and they look held", async () => {
    expect(part("postpone").getAttribute("aria-disabled")).toBe("true");
    part("postpone").click();
    part("decline").click();
    await later();
    expect(requests).toEqual([]);
    expect(doc.querySelector('[data-shell="decline-dialog"], dialog[open]')).toBeNull();
    hold.advance(1_000);
    expect(part("postpone").getAttribute("aria-disabled")).toBeNull();
    part("postpone").click();
    await later();
    expect(requests.length).toBe(1);
  });

  test("another page held again; the same page drawn again is not", () => {
    hold.advance(1_000);
    commands.render(current, ["q1", "q2"], "a.html", false);
    expect(part("postpone").getAttribute("aria-disabled")).toBeNull();
    commands.render(current, ["q3"], "plain:q3", true);
    expect(part("postpone").getAttribute("aria-disabled")).toBe("true");
  });

  test("something drawn over the board closing holds them again", () => {
    hold.advance(1_000);
    commands.holdAgain();
    expect(part("decline").getAttribute("aria-disabled")).toBe("true");
  });

  // The layout happy-dom has none of: the buttons stand below the notices that show, and Links, when
  // it shows, pushes the group right (the page's head line, `page-head.css`).
  const layOut = (heights: Record<string, number>) => {
    for (const name of ["postpone", "decline"]) {
      (part(name) as unknown as { getBoundingClientRect: () => object }).getBoundingClientRect =
        () => {
          const top = Object.entries(heights).reduce(
            (sum, [notice, height]) => sum + (part(notice).hidden ? 0 : height),
            0,
          );
          const left = (name === "postpone" ? 400 : 440) - (part("links-open").hidden ? 0 : 60);
          return { top, left };
        };
    }
  };

  test("a notice above the page that appears, grows or goes holds them", async () => {
    layOut({ refused: 40 });
    commands.holdAgain();
    hold.advance(1_000);
    const refused = part("refused");
    refused.hidden = false;
    await later();
    expect(part("postpone").getAttribute("aria-disabled")).toBe("true");
    hold.advance(1_000);
    // Its words change and its height does not: the buttons stay where they are.
    refused.textContent = "A page's messages were refused (3).";
    await later();
    expect(part("postpone").getAttribute("aria-disabled")).toBeNull();
    // The words grow a line, and the buttons move under the pointer.
    layOut({ refused: 60 });
    refused.textContent = "A page's messages were refused (3), of several kinds.";
    await later();
    expect(part("postpone").getAttribute("aria-disabled")).toBe("true");
    hold.advance(1_000);
    refused.hidden = true;
    await later();
    expect(part("decline").getAttribute("aria-disabled")).toBe("true");
  });

  test("a notice set hidden again, or shown again with the same words, holds nothing: a page streaming answers cannot keep them held", async () => {
    layOut({ "notice-box": 30 });
    commands.holdAgain();
    hold.advance(1_000);
    const box = part("notice-box");
    box.hidden = true;
    await later();
    box.hidden = true;
    await later();
    expect(part("postpone").getAttribute("aria-disabled")).toBeNull();
    expect(part("decline").getAttribute("aria-disabled")).toBeNull();
  });

  test("Links appearing or changing its count moves the group sideways and holds them", async () => {
    layOut({});
    commands.holdAgain();
    hold.advance(1_000);
    part("links-open").hidden = false;
    await later();
    expect(part("postpone").getAttribute("aria-disabled")).toBe("true");
    hold.advance(1_000);
    // A count that changes the button's width in a browser moves the group; here nothing moved.
    (part("links-open").querySelector(".as-links-count") as HTMLElement).textContent = "2";
    await later();
    expect(part("postpone").getAttribute("aria-disabled")).toBeNull();
  });

  test("a repeated Enter on a button is cancelled", () => {
    const repeat = new window.KeyboardEvent("keydown", {
      key: "Enter",
      repeat: true,
      cancelable: true,
    });
    part("postpone").dispatchEvent(repeat as unknown as Event);
    expect(repeat.defaultPrevented).toBe(true);
  });
});

describe("what the session says", () => {
  test("a refusal for a reworded question says so and shows the form again; nothing else is touched", async () => {
    hold.advance(1_000);
    reply = {
      version: BOARD_PROTOCOL_VERSION,
      type: "refused",
      id: 1,
      reason: "outdated-question",
      detail: "",
    };
    part("postpone").click();
    await later();
    const note = part("send-note");
    expect(note.hidden).toBe(false);
    expect(note.textContent).toContain("the question was reworded as you clicked");
    expect(redrawn).toBe(1);
  });

  test("Decline… confirms nothing: the dialog opens first, and only its Decline n sends the request, with its reason", async () => {
    hold.advance(1_000);
    part("decline").click();
    await later();
    expect(requests).toEqual([]);
    const dialog = doc.querySelector("dialog[open]") as HTMLDialogElement;
    expect(dialog).not.toBeNull();
    expect(dialog.textContent).toContain("This includes 1 with an answer ready to send.");
    (dialog.querySelector("input") as HTMLInputElement).value = "not now";
    hold.advance(1_000);
    (dialog.querySelector('[data-shell="decline-confirm"]') as HTMLButtonElement).click();
    await later();
    await later();
    expect(requests).toEqual([
      {
        type: "decline",
        questions: [
          { questionId: "q1", wording: 3 },
          { questionId: "q2", wording: 1 },
        ],
        reason: "not now",
      },
    ]);
  });
});
