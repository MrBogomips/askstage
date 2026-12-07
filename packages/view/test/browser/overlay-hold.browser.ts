// What the shell draws over the board at the user's request (the View and Help menus, the legend,
// the feedback dialog) can cover the answers bar and "Send" in a short window. An answer a page
// swaps while one is open has its hold run out unseen; when the overlay closes the hold of every
// unsent answer of a page starts again (docs/threat-model.md, T-4, Rules; docs/shell-seams.md,
// section 2). Run at 700x420, where the menus cover the most.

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
const CHANGED = "changed since you read the value";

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
} as const;

/** A board at 700x420 with a page answer the user has read, and the hold over. */
async function readyBoard(label: string, read: boolean) {
  const ask = await newAsk(world, label);
  const board = await Board.open(world, ask);
  await board.page.setViewportSize(VIEWPORT);
  const frame = await board.pageFrame("rollout");
  await post(frame, answer("keep"));
  const row = board.row("rollout");
  await row.waitFor();
  if (read) await row.locator("summary").click();
  await until(async () => !(await board.sendHeld()), "Send to be free");
  return { ask, board, frame, row };
}

const slug = (name: string): string => name.replace(/\W+/g, "-");

const marksOf = async (board: Board) =>
  (await board.row("rollout").locator('[data-shell="marks"]').textContent()) ?? "";

for (const [name, overlay] of Object.entries(OVERLAYS)) {
  for (const [how, close] of Object.entries(overlay.closers)) {
    test(`T-4: a page swaps an answer under the open ${name} (${how} closes it): Send is held, answered with its notice, and the row carries its mark`, async () => {
      const { ask, board, frame } = await readyBoard(`overlay-${slug(name)}`, true);
      await overlay.open(board);
      expect(await overlay.isOpen(board)).toBe(true);
      await post(frame, answer("delete"));
      // The hold runs out while the overlay stays open: the user cannot have seen the swap.
      await sleep(1400);
      await (close as (board: Board) => Promise<unknown>)(board);
      expect(await overlay.isOpen(board)).toBe(false);
      await board.clickNow("send");
      await until(
        async () => (await board.text("send-note")).includes("Not sent"),
        "the notice of the hold",
      );
      expect((await world.session.collect(ask)).events).toEqual([]);
      expect(await marksOf(board)).toContain(CHANGED);
      await board.close();
    });
  }

  test(`T-4: "Send n answers" in the header leaves out an answer changed under the ${name} and names it`, async () => {
    const { ask, board, frame } = await readyBoard(`overlay-all-${slug(name)}`, false);
    await overlay.open(board);
    await post(frame, answer("delete"));
    await sleep(1400);
    await board.page.keyboard.press("Escape");
    expect(await overlay.isOpen(board)).toBe(false);
    await board.clickNow("send-all");
    await board.part("list-dialog").waitFor({ state: "visible" });
    // The note exists in the markup either way; it shows only when an answer is left out.
    expect(await board.shown("list-held")).toBe(true);
    const held = await board.text("list-held");
    expect(held).toContain("a page changed them a moment ago");
    expect(held).toContain("Rollout order");
    expect(await board.part("list-dialog").locator('[data-shell="list-send"]').isDisabled()).toBe(
      true,
    );
    expect((await world.session.collect(ask)).events).toEqual([]);
    await board.close();
  });
}

test("T-4: an answer that changed under the View menu carries its fresh mark when the menu closes, as long as it would have", async () => {
  const { board, frame, row } = await readyBoard("overlay-fresh", false);
  await board.part("view").click();
  await post(frame, answer("delete"));
  // The fresh mark outlasts the hold (5 s): it runs out under the menu too.
  await sleep(5500);
  expect(await row.locator('[data-mark="fresh"]').count()).toBe(0);
  await board.page.keyboard.press("Escape");
  await until(
    async () => (await row.locator('[data-mark="fresh"]').count()) === 1,
    "the fresh mark after the menu closed",
  );
  expect(await board.sendHeld()).toBe(true);
  await board.close();
});

describe("a press that closes a menu is still a click", () => {
  test("a press on a row's value while the View menu is open closes the menu and opens the value in one click", async () => {
    const { board, row } = await readyBoard("overlay-click", false);
    await board.page.setViewportSize({ width: 1280, height: 800 });
    await board.part("view").click();
    await row.locator("summary").click();
    expect(await board.shown("view-menu")).toBe(false);
    await until(
      () =>
        row.locator('[data-shell="value"]').evaluate((node) => (node as HTMLDetailsElement).open),
      "the value to open",
    );
    // The bar was drawn again once the press was over, and the hold shows.
    await until(
      async () =>
        (await row.locator('[data-mark="fresh"]').count()) === 1 || (await board.sendHeld()),
      "the bar drawn again",
    );
    await board.close();
  });
});

describe("a menu that closes with nothing to hold", () => {
  test("closing the View menu changes nothing when no answer waits", async () => {
    const ask = await newAsk(world, "overlay-none");
    const board = await Board.open(world, ask);
    await board.page.setViewportSize(VIEWPORT);
    await board.part("view").click();
    await board.page.keyboard.press("Escape");
    expect(await board.shown("view-menu")).toBe(false);
    expect(await board.part("send").isDisabled()).toBe(true);
    await board.close();
  });
});
