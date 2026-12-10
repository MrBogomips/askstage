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
// The words of the mark; its whole sentence is its title and its accessible name.
const CHANGED = "changed · read again";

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
  "list of Send n answers": {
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

/** A board at 700x420 with a page answer the user has read, and the hold over. */
async function readyBoard(label: string, read: boolean, alsoPlain = false) {
  const ask = await newAsk(world, label);
  const board = await Board.open(world, ask);
  await board.page.setViewportSize(VIEWPORT);
  if (alsoPlain) {
    // An answer ready on another page too, so that the header's Send lists them.
    await board.select("retention");
    await board.page.click('[data-option="d30"]');
    await until(async () => board.draftOf("retention") !== undefined, "the draft of retention");
  }
  const frame = await board.pageFrame("rollout");
  await post(frame, answer("keep"));
  const row = board.row("rollout");
  await board.openDrawer();
  await row.waitFor();
  if (read) await row.locator("summary").click();
  await board.waitSendFree();
  return { ask, board, frame, row };
}

const slug = (name: string): string => name.replace(/\W+/g, "-");

/** The marks of the bar's row (a list that just closed may still hold its own row for a moment). */
const marksOf = async (board: Board) =>
  (await board.row("rollout").locator('[data-shell="marks"]').first().textContent()) ?? "";

for (const [name, overlay] of Object.entries(OVERLAYS)) {
  for (const [how, close] of Object.entries(overlay.closers)) {
    test(`T-4: a page swaps an answer under the open ${name} (${how} closes it): Send is held, answered with its notice, and the row carries its mark`, async () => {
      // The header's Send lists the answers only when one is ready on another page too.
      const { ask, board, frame } = await readyBoard(
        `overlay-${slug(name)}`,
        true,
        name === "list of Send n answers",
      );
      await overlay.open(board);
      expect(await overlay.isOpen(board)).toBe(true);
      await post(frame, answer("delete"));
      // The hold runs out while the overlay stays open: the user cannot have seen the swap.
      await sleep(1400);
      await (close as (board: Board) => Promise<unknown>)(board);
      expect(await overlay.isOpen(board)).toBe(false);
      await board.clickNow("send");
      await until(
        async () => (await board.text("send-note")).includes("a moment ago"),
        "the notice of the hold",
      );
      expect((await world.session.collect(ask)).events).toEqual([]);
      expect(await marksOf(board)).toContain(CHANGED);
      await board.close();
    });
  }

  test(`T-4: "Send n answers" in the header leaves out an answer changed under the ${name} and names it`, async () => {
    const { ask, board, frame } = await readyBoard(`overlay-all-${slug(name)}`, false, true);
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
    // The answer typed in the shell is listed, so the list can send it; the page's stays out.
    expect(await board.part("list-dialog").locator('[data-shell="list-send"]').isDisabled()).toBe(
      false,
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
      async () => (await row.locator('[data-mark="fresh"]').count()) === 1,
      "the bar drawn again, with the fresh mark",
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
  // The drawer's tab hangs at the frame's bottom right: the points keep to the left and the middle.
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

const focusedPart = (board: Board) =>
  board.page.evaluate(() => document.activeElement?.getAttribute("data-shell") ?? "");

/** Tab until the focus is on a part of the shell, at most `steps` presses. */
async function tabTo(board: Board, name: string, steps = 30): Promise<void> {
  for (let step = 0; step < steps; step++) {
    await board.page.keyboard.press("Tab");
    if ((await focusedPart(board)) === name) return;
  }
  throw new Error(`Tab did not reach ${name}`);
}

describe("a menu left open over the answers bar (threat model, T-4, Rules)", () => {
  test("a press inside the page's frame closes the View menu", async () => {
    const { board } = await readyBoard("menu-frame-press", false);
    await board.part("view").click();
    expect(await board.shown("view-menu")).toBe(true);
    await pressInFrame(board, "view-menu");
    await until(async () => !(await board.shown("view-menu")), "the View menu to close");
    expect(await board.part("view").getAttribute("aria-expanded")).toBe("false");
    await board.close();
  });

  test("a press inside the page's frame closes the Help menu", async () => {
    const { board } = await readyBoard("menu-frame-press-help", false);
    await board.part("help").click();
    await pressInFrame(board, "help-menu");
    await until(async () => !(await board.shown("help-menu")), "the Help menu to close");
    await board.close();
  });

  test("the page swaps the answer under the open View menu, a second passes, the user presses in the frame and Tabs to Send: Enter is held, and nothing is sent", async () => {
    const { ask, board, frame } = await readyBoard("menu-frame-tab", true);
    // Tab reaches Send once the drawer is open; pinned, it stays open under the press in the frame.
    await board.openDrawer();
    await sleep(1_100);
    await board.part("drawer-tab").click();
    await until(
      async () => (await board.part("answers").getAttribute("data-pinned")) !== null,
      "the drawer to be pinned",
    );
    await board.part("view").click();
    await post(frame, answer("delete"));
    await sleep(1400);
    expect(await board.shown("view-menu")).toBe(true);
    await pressInFrame(board, "view-menu");
    await tabTo(board, "send");
    await board.page.keyboard.press("Enter");
    await until(
      async () => (await board.text("send-note")).includes("a moment ago"),
      "the notice of the hold",
    );
    expect((await world.session.collect(ask)).events).toEqual([]);
    expect(await board.shown("view-menu")).toBe(false);
    await board.close();
  });

  test("Send focused by a script and Enter with the View menu open: the menu closes, the answer is held and nothing is sent", async () => {
    const { ask, board, frame } = await readyBoard("menu-focus-send", true);
    await board.part("view").click();
    await post(frame, answer("delete"));
    await sleep(1400);
    await board.part("send").evaluate((send) => (send as HTMLElement).focus());
    await board.page.keyboard.press("Enter");
    await until(
      async () => (await board.text("send-note")).includes("a moment ago"),
      "the notice of the hold",
    );
    expect((await world.session.collect(ask)).events).toEqual([]);
    expect(await board.shown("view-menu")).toBe(false);
    await board.close();
  });

  for (const menu of ["view", "help"] as const) {
    test(`a click on Send that finds the ${menu} menu still open closes it and sends nothing`, async () => {
      const { ask, board, frame } = await readyBoard(`menu-click-send-${menu}`, true);
      await board.part(menu).click();
      await post(frame, answer("delete"));
      await sleep(1400);
      // A click that moves no focus and presses nothing outside: only the handler can tell.
      await board.part("send").evaluate((send) => (send as HTMLElement).click());
      await until(
        async () => (await board.text("send-note")).includes("a moment ago"),
        "the notice of the hold",
      );
      expect(await board.shown(`${menu}-menu`)).toBe(false);
      expect((await world.session.collect(ask)).events).toEqual([]);
      await board.close();
    });

    test(`"Send n answers" in the header that finds the ${menu} menu still open closes it and lists nothing yet`, async () => {
      const { ask, board, frame } = await readyBoard(`menu-click-all-${menu}`, true);
      await board.part(menu).click();
      await post(frame, answer("delete"));
      await sleep(1400);
      await board.part("send-all").evaluate((send) => (send as HTMLElement).click());
      await until(
        async () => (await board.text("send-note")).includes("a moment ago"),
        "the notice of the hold",
      );
      expect(await board.shown(`${menu}-menu`)).toBe(false);
      expect(await board.shown("list-dialog")).toBe(false);
      expect((await world.session.collect(ask)).events).toEqual([]);
      await board.close();
    });
  }
});

test("a Send that finds a menu open over answers no page handed over is answered with the menu's own notice", async () => {
  const ask = await newAsk(world, "menu-plain-send");
  const board = await Board.open(world, ask);
  await board.page.setViewportSize(VIEWPORT);
  await board.select("retention");
  await board.page.click('[data-option="d30"]');
  await board.waitSendFree();
  await board.part("view").click();
  await board.part("send").evaluate((send) => (send as HTMLElement).click());
  await until(
    async () => (await board.text("send-note")).includes("a menu was open"),
    "the notice of the open menu",
  );
  expect(await board.shown("view-menu")).toBe(false);
  expect((await world.session.collect(ask)).events).toEqual([]);
  await board.close();
});

describe("a Send or a Close that the session refuses leaves the board open and the answers held", () => {
  const OPENERS = {
    "Send n answers": { open: "send-all", send: "list-send" },
    "the question before closing": { open: "close", send: "list-send" },
  } as const;

  for (const [name, opener] of Object.entries(OPENERS)) {
    test(`${name}: an answer swapped under its list makes the session refuse its Send; the bar's Send is then held`, async () => {
      const { ask, board, frame } = await readyBoard(
        `list-refused-${slug(name)}`,
        true,
        opener.open === "send-all",
      );
      await board.part(opener.open).click();
      await board.part("list-dialog").waitFor({ state: "visible" });
      await post(frame, answer("delete"));
      // The hold runs out under the list: the user cannot have seen the swap.
      await sleep(1400);
      await board.part(opener.send).click();
      await until(
        async () => (await board.text("send-note")).includes("while the list was open"),
        "the session's refusal of the list's Send",
      );
      // The refusal left the board open, and the close of the list started the holds again.
      expect(await board.shown("list-dialog")).toBe(false);
      await board.clickNow("send");
      await until(
        async () => (await board.text("send-note")).includes("a moment ago"),
        "the notice of the hold",
      );
      expect((await world.session.collect(ask)).events).toEqual([]);
      await board.close();
    });
  }
});
