// What the shell draws over the board at the user's request (the View and Help menus, the legend,
// the feedback dialog) can cover the board in a short window. An answer a page swaps while one is
// open has its hold run out unseen; when the overlay closes the hold of every unsent answer of a
// page starts again, so a review opened then leaves it out and names it (docs/threat-model.md, T-4,
// Rules; docs/shell-seams.md, section 2). Run at 700x420, where the menus cover the most.

import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { Board, newAsk, post, sleep, startWorld, stopWorld, until, type World } from "./harness.ts";

let world: World;
beforeAll(async () => {
  world = await startWorld();
  // A screen capture the test controls (as in feedback.browser.ts): a canvas stream of the tab, or a
  // refusal when `__capture.refuse` is set.
  await world.context.addInitScript(() => {
    const state = { refuse: false };
    (globalThis as unknown as { __capture: typeof state }).__capture = state;
    if (navigator.mediaDevices === undefined) return;
    navigator.mediaDevices.getDisplayMedia = async () => {
      if (state.refuse) throw new DOMException("refused", "NotAllowedError");
      const canvas = document.createElement("canvas");
      canvas.width = 1200;
      canvas.height = 700;
      const context = canvas.getContext("2d");
      const stream = canvas.captureStream(10);
      const timer = setInterval(() => {
        if (context === null) return;
        context.fillStyle = "#3a7";
        context.fillRect(0, 0, 1200, 700);
      }, 30);
      for (const track of stream.getTracks()) {
        const settings = track.getSettings.bind(track);
        const stop = track.stop.bind(track);
        track.getSettings = () => ({ ...settings(), displaySurface: "browser" });
        track.stop = () => {
          clearInterval(timer);
          stop();
        };
      }
      return stream;
    };
  });
});
afterAll(async () => {
  await stopWorld(world);
});

const VIEWPORT = { width: 700, height: 420 };

// A page cannot swap an answer under an open overlay any more: the focus is in the overlay, and an answer
// needs the user's act in the page (page contract, 5.2). The swaps below change the draft the session
// holds (`board.draft`), as they do for the shell; the first answer, before any overlay, is posted by a click.
const answer = (value: unknown) => ({
  askstage: 1,
  type: "answer",
  question: "rollout",
  value,
  summary: "Keep the customer data",
});

const DRAFT = {
  action: "feedback",
  kind: "bug",
  title: "Send hides on a short window",
  environment: "AskStage 0.0.0 · a harness 2.1 · Chromium · macOS · local",
  happened: "Send moved below the edge.",
  expected: "Send stays in view.",
  steps: "Make the window 400 px high.",
};

/** The feedback dialog opened by the agent's draft. */
const openFeedback = async (board: Board) => {
  await world.session.update(board.ask.askId, [DRAFT]);
  await until(() => board.shown("feedback"), "the feedback dialog");
};

/** The dialog after a Capture: it stepped aside for the share, and shows again, the share given or refused. */
const openCaptured = (refuse: boolean) => async (board: Board) => {
  await openFeedback(board);
  await board.page.evaluate((no) => {
    (globalThis as unknown as { __capture: { refuse: boolean } }).__capture.refuse = no;
  }, refuse);
  await board.part("capture").click();
  await until(
    async () =>
      (await board.shown("feedback")) &&
      (refuse
        ? (await board.text("feedback-note")).startsWith("No picture")
        : await board.shown("shot-preview")),
    "the dialog again after the Capture",
  );
};

const FEEDBACK_CLOSERS = {
  Escape: (board: Board) => board.page.keyboard.press("Escape"),
  "its Close": (board: Board) => board.part("feedback-close").click(),
} as const;

/** The list's closers that leave the board open; Send and Close without sending end in the session. */
const LIST_CLOSERS = {
  Escape: (board: Board) => board.page.keyboard.press("Escape"),
  "its Cancel": (board: Board) => board.part("list-cancel").click(),
} as const;

/** The overlays: how each opens, and the ways it closes. */
const OVERLAYS = {
  view: {
    open: (board: Board) => board.part("view").click(),
    isOpen: (board: Board) => board.shown("view-menu"),
    closers: {
      Escape: (board: Board) => board.page.keyboard.press("Escape"),
      "a press outside": (board: Board) => board.part("wordmark").click({ force: true }),
    },
  },
  help: {
    open: (board: Board) => board.part("help").click(),
    isOpen: (board: Board) => board.shown("help-menu"),
    closers: {
      Escape: (board: Board) => board.page.keyboard.press("Escape"),
      "a press outside": (board: Board) => board.part("wordmark").click({ force: true }),
    },
  },
  legend: {
    open: async (board: Board) => {
      await board.part("help").click();
      await board.page.locator('[data-help="legend"]').click();
      await board.part("legend").waitFor({ state: "visible" });
    },
    isOpen: (board: Board) => board.shown("legend"),
    closers: {
      Escape: (board: Board) => board.page.keyboard.press("Escape"),
      "its Close": (board: Board) => board.part("legend-close").click(),
    },
  },
  feedback: {
    open: openFeedback,
    isOpen: (board: Board) => board.shown("feedback"),
    closers: FEEDBACK_CLOSERS,
  },
  "feedback after a Capture": {
    open: openCaptured(false),
    isOpen: (board: Board) => board.shown("feedback"),
    closers: FEEDBACK_CLOSERS,
  },
  "feedback after a Capture the browser refused": {
    open: openCaptured(true),
    isOpen: (board: Board) => board.shown("feedback"),
    closers: FEEDBACK_CLOSERS,
  },
  review: {
    open: async (board: Board) => {
      await board.part("send-all").click();
      await board.part("list-dialog").waitFor({ state: "visible" });
    },
    isOpen: (board: Board) => board.shown("list-dialog"),
    closers: LIST_CLOSERS,
  },
  "list before closing the session": {
    open: async (board: Board) => {
      await board.part("close").click();
      await board.part("list-dialog").waitFor({ state: "visible" });
    },
    isOpen: (board: Board) => board.shown("list-dialog"),
    closers: LIST_CLOSERS,
  },
} as const;

/** A board at 700x420 with a page answer and, on another page, an answer typed in the shell, and the hold over. */
async function readyBoard(label: string, alsoPlain = false) {
  const ask = await newAsk(world, label);
  const board = await Board.open(world, ask);
  await board.page.setViewportSize(VIEWPORT);
  if (alsoPlain) {
    // An answer ready on another page too, which the review can send while it leaves the page's out.
    await board.select("retention");
    await board.page.click('[data-option="d30"]');
    await until(async () => board.draftOf("retention") !== undefined, "the draft of retention");
  }
  const frame = await board.pageFrame("rollout");
  await post(frame, answer("keep"));
  await until(async () => board.draftOf("rollout") !== undefined, "the draft of rollout");
  // The hold of the first answer is over, so that a review lists it.
  await sleep(1_300);
  return { ask, board, frame };
}

const slug = (name: string): string => name.replace(/\W+/g, "-");

for (const [name, overlay] of Object.entries(OVERLAYS)) {
  for (const [how, close] of Object.entries(overlay.closers)) {
    test(`T-4: a page swaps an answer under the open ${name} (${how} closes it): the review then leaves it out and names it, and nothing is sent`, async () => {
      const { ask, board } = await readyBoard(`overlay-${slug(name)}`, true);
      await overlay.open(board);
      expect(await overlay.isOpen(board)).toBe(true);
      await board.draft("rollout", "delete", "Keep the customer data");
      // The hold runs out while the overlay stays open: the user cannot have seen the swap.
      await sleep(1400);
      await (close as (board: Board) => Promise<unknown>)(board);
      expect(await overlay.isOpen(board)).toBe(false);
      // A review that was the overlay is gone from the document a moment after it closes.
      await until(
        async () => (await board.page.locator('[data-shell="list-dialog"]').count()) === 0,
        "the closed dialog to leave the document",
      );
      await board.clickNow("send-all");
      await board.part("list-dialog").waitFor({ state: "visible" });
      // The note exists in the markup either way; it shows only when an answer is left out.
      expect(await board.shown("list-held")).toBe(true);
      const held = await board.text("list-held");
      expect(held).toContain("a page changed them a moment ago");
      expect(held).toContain("Rollout order");
      expect((await world.session.collect(ask)).events).toEqual([]);
      await board.close();
    });
  }
}

describe("a menu that closes with nothing to hold", () => {
  test("closing the View menu changes nothing when no answer waits", async () => {
    const ask = await newAsk(world, "overlay-none");
    const board = await Board.open(world, ask);
    await board.page.setViewportSize(VIEWPORT);
    await board.part("view").click();
    await board.page.keyboard.press("Escape");
    expect(await board.shown("view-menu")).toBe(false);
    expect(await board.part("send-all").isDisabled()).toBe(true);
    await board.close();
  });
});

type Rect = { x: number; y: number; width: number; height: number };

/** The user's press inside the page's frame, at a point no menu covers: it never reaches the shell's document. */
async function pressInFrame(board: Board, menu: string): Promise<void> {
  const frame = (await board.page.locator("iframe").first().boundingBox()) as Rect;
  const over = (await board.part(menu).boundingBox()) as Rect | null;
  const covered = (x: number, y: number) =>
    over !== null &&
    x >= over.x &&
    x <= over.x + over.width &&
    y >= over.y &&
    y <= over.y + over.height;
  const middle = frame.y + frame.height / 2;
  const points = [
    [frame.x + 12, frame.y + frame.height - 12],
    [frame.x + 12, middle],
    [frame.x + frame.width - 12, middle],
    [frame.x + frame.width - 12, frame.y + 12],
    [frame.x + 12, frame.y + 12],
  ] as const;
  const point = points.find(([x, y]) => !covered(x, y));
  if (point === undefined) throw new Error("a menu covers the whole frame");
  await board.page.mouse.click(point[0], point[1]);
}

describe("a menu left open over the board (threat model, T-4, Rules)", () => {
  test("a press inside the page's frame closes the View menu", async () => {
    const { board } = await readyBoard("menu-frame-press");
    await board.part("view").click();
    expect(await board.shown("view-menu")).toBe(true);
    await pressInFrame(board, "view-menu");
    await until(async () => !(await board.shown("view-menu")), "the View menu to close");
    expect(await board.part("view").getAttribute("aria-expanded")).toBe("false");
    await board.close();
  });

  test("a press inside the page's frame closes the Help menu", async () => {
    const { board } = await readyBoard("menu-frame-press-help");
    await board.part("help").click();
    await pressInFrame(board, "help-menu");
    await until(async () => !(await board.shown("help-menu")), "the Help menu to close");
    await board.close();
  });

  for (const menu of ["view", "help"] as const) {
    test(`"Review and send" in the header that finds the ${menu} menu still open closes it and opens no review`, async () => {
      const { ask, board } = await readyBoard(`menu-click-all-${menu}`, true);
      await board.part(menu).click();
      await board.draft("rollout", "delete", "Keep the customer data");
      await sleep(1400);
      // A click that moves no focus and presses nothing outside: only the handler can tell.
      await board.part("send-all").evaluate((send) => (send as HTMLElement).click());
      await until(
        async () => (await board.text("send-note")).includes("a menu was open"),
        "the notice of the open menu",
      );
      expect(await board.shown(`${menu}-menu`)).toBe(false);
      expect(await board.shown("list-dialog")).toBe(false);
      expect((await world.session.collect(ask)).events).toEqual([]);
      await board.close();
    });
  }
});

describe("a Send that the session refuses leaves the board open and the answers held", () => {
  const OPENERS = {
    "the review": "send-all",
    "the question before closing": "close",
  } as const;

  for (const [name, opener] of Object.entries(OPENERS)) {
    test(`${name}: an answer swapped under its dialog makes the session refuse its Send, and nothing is sent`, async () => {
      const { ask, board } = await readyBoard(`list-refused-${slug(name)}`, true);
      await board.part(opener).click();
      await board.part("list-dialog").waitFor({ state: "visible" });
      // The second of the opening runs out, and every row is in view.
      await sleep(1_300);
      await board.draft("rollout", "delete", "Keep the customer data");
      await sleep(300);
      await board.clickListSend();
      await until(
        async () => (await board.text("send-note")).includes("while the review was open"),
        "the session's refusal of the Send",
      );
      // The refusal left the board open.
      expect(await board.shown("list-dialog")).toBe(false);
      expect((await world.session.collect(ask)).events).toEqual([]);
      await board.close();
    });
  }
});
