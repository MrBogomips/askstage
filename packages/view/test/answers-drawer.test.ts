import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import { Window } from "happy-dom";
import { AnswerMarks } from "../src/shell/answers.ts";
import { AnswersDrawer } from "../src/shell/answers-drawer.ts";
import type { Reply, Request } from "../src/shell/connection.ts";
import { SHELL_BODY } from "../src/shell/document.ts";
import type { HoldClock } from "../src/shell/links/hold.ts";
import type { Board } from "../src/shell/model.ts";
import { UNSHOWN_NOTE } from "../src/shell/notes.ts";

// The drawer's content and its commands (EXPERIENCE.md, Layout, "Answers drawer"; threat model,
// T-4): the tab, the cards, Send with its holds, Postpone, Decline… and what a page left does to
// them, on a clock the test moves and a session that answers as the test says.

const window = new Window({ width: 1200, height: 800 });
const globals = globalThis as unknown as Record<string, unknown>;
const NAMES = [
  "document",
  "Element",
  "innerWidth",
  "innerHeight",
  "addEventListener",
  "getComputedStyle",
];
beforeAll(() => {
  globals.document = window.document;
  globals.Element = window.Element;
  globals.innerWidth = 1200;
  globals.innerHeight = 800;
  globals.addEventListener = window.addEventListener.bind(window);
  globals.getComputedStyle = window.getComputedStyle.bind(window);
});
afterAll(() => {
  for (const name of NAMES) delete globals[name];
});
const doc = window.document as unknown as Document;
const part = (name: string) => doc.querySelector(`[data-shell="${name}"]`) as HTMLElement;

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
    for (const due of timers.filter((timer) => timer.at <= at)) {
      const index = timers.indexOf(due);
      if (index < 0) continue;
      timers.splice(index, 1);
      due.run();
    }
  };
  return { clock, advance };
};

const board = (ready: readonly string[]): Board =>
  ({
    document: {
      questions: [
        { id: "a", title: "Alpha", wording: 1 },
        { id: "b", title: "Beta", wording: 2 },
      ],
      pages: [],
    },
    state: {
      questions: ["a", "b"].map((id) => ({
        id,
        status: "open",
        ...(ready.includes(id)
          ? {
              draft: {
                number: id === "a" ? 3 : 7,
                source,
                value: { id },
                summary: `Summary of ${id}`,
                outdated: false,
              },
            }
          : {}),
      })),
    },
  }) as unknown as Board;

/** Where the drafts come from: a page's answer is held for a moment when it arrives, one typed in the shell is not. */
let source: "page" | "plain" = "plain";
let advance: (ms: number) => void;
let requests: Request[];
let reply: Reply;
let drawer: AnswersDrawer;
let marks: AnswerMarks;
let current: Board;
let covered: boolean;
let sent: { from: string | undefined; ids: readonly string[] }[];
let overlays: number;

beforeEach(() => {
  doc.body.innerHTML = SHELL_BODY;
  const made = makeClock();
  advance = made.advance;
  requests = [];
  reply = { version: 1, type: "done", id: 1 } as unknown as Reply;
  marks = new AnswerMarks();
  current = board([]);
  covered = false;
  sent = [];
  overlays = 0;
  drawer = new AnswersDrawer({
    board: () => current,
    active: () => "a",
    request: async (request) => {
      requests.push(request);
      return reply;
    },
    marks,
    menuClosed: () => false,
    overlayClosed: () => void overlays++,
    sent: (from, ids) => void sent.push({ from, ids }),
    redrawPlain: () => undefined,
    read: () => undefined,
    drawer: { clock: made.clock, covered: () => covered },
  });
});
afterEach(() => drawer.drawer.dispose());

const draw = (ready: readonly string[], page = "page.html", shown = ["a", "b"]) => {
  current = board(ready);
  drawer.render(current, shown, page);
};
const tab = () => part("drawer-tab");
const flush = () => new Promise<void>((done) => setTimeout(done, 0));

describe("the tab", () => {
  test("says what is ready, and nothing left once every question of the page is settled", () => {
    draw([]);
    expect(part("drawer-tab-text").textContent).toBe("No answers ready");
    expect(tab().dataset.dot).toBe("none");
    draw(["a"]);
    expect(part("drawer-tab-text").textContent).toBe("1 ready");
    expect(tab().dataset.dot).toBe("ready");
    draw(["a", "b"]);
    expect(part("drawer-tab-text").textContent).toBe("2 ready");
    current = board([]);
    current.state.questions.forEach((question) => {
      (question as { status: string }).status = "answered";
    });
    drawer.render(current, ["a", "b"], "page.html");
    expect(part("drawer-tab-text").textContent).toBe("Nothing left to answer");
  });

  test("a card for each ready answer, in the question's number and title", () => {
    draw(["b", "a"]);
    const cards = [...part("rows").children] as HTMLElement[];
    expect(cards.map((card) => card.dataset.question)).toEqual(["a", "b"]);
    expect(cards[0]?.textContent).toContain("Alpha");
    expect(cards[0]?.textContent).toContain("Summary of a");
  });

  test("a page's answer is held for a moment when it arrives: Send waits", () => {
    source = "page";
    draw(["a"]);
    tab().click();
    expect(part("send").getAttribute("aria-disabled")).toBe("true");
    source = "plain";
  });

  test("a page rewritten under a draft makes its card say so, with no other change to it", () => {
    source = "page";
    draw(["a"]);
    expect(part("rows").textContent).not.toContain("earlier version of the page");
    current = board(["a"]);
    const draft = (current.state.questions[0] as { draft: { outdated: boolean } }).draft;
    draft.outdated = true;
    drawer.render(current, ["a", "b"], "page.html");
    expect(part("rows").textContent).toContain("earlier version of the page");
    source = "plain";
  });

  test("an empty drawer says why", () => {
    draw([]);
    expect(part("rows").textContent).toContain("No answer is ready on this page yet");
  });
});

describe("Send", () => {
  test("it does nothing until the drawer is pinned, and nothing in the second after the pinning", async () => {
    draw(["a"]);
    part("send").click();
    await flush();
    expect(requests).toEqual([]);
    tab().click();
    expect(part("send").getAttribute("aria-disabled")).toBe("true");
    part("send").click();
    await flush();
    expect(requests).toEqual([]);
  });

  test("it names the drafts shown, closes the drawer and tells who moved on from where", async () => {
    draw(["a", "b"]);
    tab().click();
    advance(5_000);
    await sendWhenShown();
    expect(requests).toEqual([
      {
        type: "send",
        answers: [
          { questionId: "a", draft: 3 },
          { questionId: "b", draft: 7 },
        ],
      },
    ]);
    expect(sent).toEqual([{ from: "a", ids: ["a", "b"] }]);
    expect(drawer.drawer.open).toBe(false);
  });

  test("a second click while the session has not answered the first sends no second request", async () => {
    draw(["a"]);
    tab().click();
    advance(5_000);
    showAll();
    part("send").click();
    part("send").click();
    await flush();
    expect(requests).toHaveLength(1);
  });

  test("a card not yet shown holds Send, and a click says so", async () => {
    draw(["a"]);
    tab().click();
    advance(5_000);
    layout(false);
    expect(part("send").getAttribute("aria-disabled")).toBe("true");
    part("send").click();
    await flush();
    expect(requests).toEqual([]);
    expect(part("send-note").textContent).toBe(UNSHOWN_NOTE);
    expect(part("send-note").hidden).toBe(false);
  });

  test("a session's refusal is said, and the drawer stays", async () => {
    draw(["a"]);
    tab().click();
    advance(5_000);
    showAll();
    reply = { version: 1, type: "refused", id: 1, reason: "stale" } as unknown as Reply;
    part("send").click();
    await flush();
    expect(part("send-note").textContent).toContain("an answer changed as you clicked");
    expect(drawer.drawer.open).toBe(true);
  });

  test("a lost connection is said in its own words", async () => {
    draw(["a"]);
    tab().click();
    advance(5_000);
    showAll();
    reply = { type: "offline" } as unknown as Reply;
    part("send").click();
    await flush();
    expect(part("send-note").textContent).toContain("The connection dropped");
  });
});

/** A box for a part: the document has no layout, so the test gives the ones that decide what is in view. */
const box = (node: Element, top: number, bottom: number, left = 0, right = 600) => {
  (node as unknown as { getBoundingClientRect: () => unknown }).getBoundingClientRect = () => ({
    left,
    right,
    top,
    bottom,
    width: right - left,
    height: bottom - top,
  });
};
/** The cards are in the cards' box, whole, when `inView`, and far below it when not. */
const layout = (inView: boolean) => {
  box(part("main"), 0, 700);
  box(part("drawer-panel"), 50, 400);
  box(part("rows"), 100, 300);
  ([...part("rows").children] as HTMLElement[]).forEach((card, index) => {
    const top = inView ? 110 + index * 90 : 500 + index * 90;
    box(card, top, top + 80, 10, 200);
  });
  drawer.drawer.recheck();
};
const showAll = () => layout(true);
const sendWhenShown = async () => {
  showAll();
  part("send").click();
  await flush();
};

describe("Postpone and Decline…", () => {
  test("Postpone asks for the open questions of the page with their wording, then closes the drawer", async () => {
    draw(["a"]);
    tab().click();
    advance(5_000);
    part("postpone").click();
    await flush();
    expect(requests).toEqual([
      {
        type: "postpone",
        questions: [
          { questionId: "a", wording: 1 },
          { questionId: "b", wording: 2 },
        ],
      },
    ]);
    expect(drawer.drawer.open).toBe(false);
  });

  test("they do nothing in the second after the pinning", async () => {
    draw(["a"]);
    tab().click();
    part("postpone").click();
    part("decline").click();
    await flush();
    expect(requests).toEqual([]);
    expect(doc.querySelector('[data-shell="decline-dialog"]')).toBeNull();
  });

  test("Decline… opens the dialog for the open questions, with how many have an answer ready", async () => {
    draw(["a"]);
    tab().click();
    advance(5_000);
    part("decline").click();
    await flush();
    const dialog = doc.querySelector('[data-shell="decline-dialog"]') as HTMLDialogElement;
    expect(dialog.open).toBe(true);
    expect(part("decline-title").textContent).toBe("Decline 2 questions?");
    expect(part("decline-text").textContent).toContain("1 with an answer ready to send");
    expect(requests).toEqual([]);
    // Cancel declines nothing, tells the board and gives the focus back to Decline….
    part("decline-cancel").click();
    await flush();
    expect(requests).toEqual([]);
    expect(overlays).toBe(1);
    expect(doc.activeElement).toBe(part("decline"));
  });

  test("a refused Postpone is said and the drawer stays", async () => {
    draw(["a"]);
    tab().click();
    advance(5_000);
    reply = { version: 1, type: "refused", id: 1, reason: "outdated-question" } as unknown as Reply;
    part("postpone").click();
    await flush();
    expect(part("send-note").textContent).toContain("reworded");
    expect(drawer.drawer.open).toBe(true);
  });
});

describe("what a script can do to a drawer that is not as the user left it", () => {
  test("a click on Postpone or Decline… of a drawer that is not pinned does nothing", async () => {
    draw(["a"]);
    part("postpone").click();
    part("decline").click();
    await flush();
    expect(requests).toEqual([]);
    expect(doc.querySelector('[data-shell="decline-dialog"]')).toBeNull();
  });

  test("the standing note of cards not shown is not raised while something covers the board", () => {
    draw(["a"]);
    covered = true;
    tab().click();
    advance(5_000);
    drawer.render(current, ["a", "b"], "page.html");
    expect(part("send-note").hidden).toBe(true);
    covered = false;
    drawer.render(current, ["a", "b"], "page.html");
    expect(part("send-note").textContent).toBe(UNSHOWN_NOTE);
  });

  test("an ended board has no drawer open and no Decline dialog", async () => {
    draw(["a"]);
    tab().click();
    advance(5_000);
    part("decline").click();
    await flush();
    const dialog = doc.querySelector('[data-shell="decline-dialog"]') as HTMLDialogElement;
    expect(dialog.open).toBe(true);
    drawer.end();
    expect(dialog.open).toBe(false);
    expect(drawer.drawer.open).toBe(false);
    expect(requests).toEqual([]);
  });
});

describe("pages", () => {
  test("another page closes the drawer and the count of what was shown starts again", () => {
    draw(["a"]);
    tab().click();
    expect(drawer.drawer.open).toBe(true);
    draw(["a"], "other.html");
    expect(drawer.drawer.open).toBe(false);
  });

  test("a closed board has no drawer open", () => {
    draw(["a"]);
    tab().click();
    current = board(["a"]);
    (current.state as { closed?: unknown }).closed = { by: "agent" };
    drawer.render(current, ["a", "b"], "page.html");
    expect(drawer.drawer.open).toBe(false);
  });
});
