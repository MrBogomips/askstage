// The board in a narrow or short window (Issue #47; EXPERIENCE.md, section 1, "A narrow or short
// window"; docs/shell-seams.md, Layout rule): the chat in place of the main area under 700 px wide,
// the list as the strip under 480 px, 36 px controls under 520 px high. The header's widths are in
// look.browser.ts, and the controls in view at every size in authority-bar.browser.ts.

import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { Board, newAsk, post, sleep, startWorld, stopWorld, until, type World } from "./harness.ts";

let world: World;
beforeAll(async () => {
  world = await startWorld();
});
afterAll(async () => {
  await stopWorld(world);
});

const answer = (value: unknown) => ({
  askstage: 1,
  type: "answer",
  question: "rollout",
  value,
  summary: "Canary first",
});

const attribute = (board: Board, name: string, attributeName: string) =>
  board.part(name).evaluate((node, wanted) => node.getAttribute(wanted), attributeName);
const rootChat = (board: Board) => attribute(board, "root", "data-chat");
const focused = (board: Board) =>
  board.page.evaluate(() => document.activeElement?.getAttribute("data-shell") ?? "");

/** A board at a width, with the page of `rollout` ready when asked. */
const openAt = async (label: string, width: number, height = 720) => {
  const board = await Board.open(world, await newAsk(world, label));
  await board.page.setViewportSize({ width, height });
  return board;
};

describe("the chat in place of the main area, under 700 px wide", () => {
  test("the button shows the chat and hides the page and the list; the button or Escape brings them back", async () => {
    const board = await openAt("narrow-toggle", 600);
    expect(await board.text("chat-toggle")).toBe("Chat");
    expect(await board.shown("chat-toggle")).toBe(true);
    expect(await board.shown("chat")).toBe(false);
    expect(await board.shown("main")).toBe(true);

    await board.part("chat-toggle").click();
    expect(await rootChat(board)).toBe("open");
    expect(await attribute(board, "chat-toggle", "aria-pressed")).toBe("true");
    expect(await board.shown("chat")).toBe(true);
    expect(await board.shown("main")).toBe(false);
    expect(await board.shown("list")).toBe(false);
    expect(await board.shown("list-splitter")).toBe(false);
    expect(await board.shown("chat-splitter")).toBe(false);
    // The chat fills the window's width, and the header stays above it.
    const chat = await board.part("chat").boundingBox();
    expect(chat?.x ?? -1).toBeGreaterThanOrEqual(0);
    expect((chat?.x ?? 0) + (chat?.width ?? 0)).toBeLessThanOrEqual(600);
    expect(chat?.width ?? 0).toBeGreaterThan(300);
    for (const name of ["close", "help", "send-all", "chat-toggle"]) {
      expect(await board.shown(name)).toBe(true);
    }

    await board.part("chat-toggle").click();
    expect(await rootChat(board)).toBeNull();
    expect(await attribute(board, "chat-toggle", "aria-pressed")).toBe("false");
    expect(await board.shown("main")).toBe(true);
    expect(await board.shown("chat")).toBe(false);

    await board.part("chat-toggle").click();
    expect(await board.shown("chat")).toBe(true);
    await board.part("composer-text").focus();
    await board.page.keyboard.press("Escape");
    expect(await rootChat(board)).toBeNull();
    expect(await board.shown("main")).toBe(true);
    // The composer that had focus is gone from layout: focus goes to the button, not to nothing.
    expect(await focused(board)).toBe("chat-toggle");
    await board.close();
  });

  test("at 360x420 the chat takes the strip's place too, and its composer is in the window", async () => {
    const board = await openAt("narrow-strip-chat", 360, 420);
    await until(async () => board.shown("strip"), "the list as the strip");
    await board.part("chat-toggle").click();
    expect(await board.shown("strip")).toBe(false);
    expect(await board.shown("main")).toBe(false);
    for (const name of ["composer-text", "composer-send"]) {
      const box = await board.part(name).boundingBox();
      expect([name, box !== null && box.x >= 0 && box.y >= 0]).toEqual([name, true]);
      expect([name, (box?.x ?? 0) + (box?.width ?? 0) <= 360]).toEqual([name, true]);
      expect([name, (box?.y ?? 0) + (box?.height ?? 0) <= 420]).toEqual([name, true]);
    }
    await board.part("chat-toggle").click();
    expect(await board.shown("strip")).toBe(true);
    expect(await board.shown("main")).toBe(true);
    await board.close();
  });

  test("Escape closes the Help menu first and the chat only the next time", async () => {
    const board = await openAt("narrow-escape", 600);
    await board.part("chat-toggle").click();
    await board.part("help").click();
    expect(await board.shown("help-menu")).toBe(true);
    await board.page.keyboard.press("Escape");
    expect(await board.shown("help-menu")).toBe(false);
    expect(await rootChat(board)).toBe("open");
    await board.page.keyboard.press("Escape");
    expect(await rootChat(board)).toBeNull();
    await board.close();
  });

  test("Ask for a change opens the chat with the composer focused and bound to the question", async () => {
    const board = await openAt("narrow-ask-change", 600);
    await board.select("rollout");
    await board.readyFrame("rollout");
    await board.part("ask-change").click();
    expect(await rootChat(board)).toBe("open");
    expect(await board.shown("chat")).toBe(true);
    expect(await focused(board)).toBe("composer-text");
    expect(await board.shown("composer-target")).toBe(true);
    expect(await board.text("composer-target-text")).toBe("Change to question 3");
    await board.close();
  });

  test("a window of 700 px and more has the chat as a column and no button; widening from the chat brings the page back", async () => {
    const board = await openAt("narrow-widen", 699);
    expect(await board.shown("chat-toggle")).toBe(true);
    await board.part("chat-toggle").click();
    expect(await rootChat(board)).toBe("open");

    await board.page.setViewportSize({ width: 700, height: 720 });
    // The window's change reaches the script as an event, a frame later.
    await until(async () => (await rootChat(board)) === null, "the chat to leave the main area");
    expect(await board.shown("chat-toggle")).toBe(false);
    expect(await board.shown("chat")).toBe(true);
    expect(await board.shown("main")).toBe(true);
    expect(await board.shown("list")).toBe(true);
    // Narrowing again does not bring the chat back by itself.
    await board.page.setViewportSize({ width: 600, height: 720 });
    await until(() => board.shown("chat-toggle"), "the narrow window to reach the board");
    // The window's change reaches the script as an event, a frame later: wait past it.
    await sleep(200);
    expect(await rootChat(board)).toBeNull();
    expect(await board.shown("main")).toBe(true);
    await board.close();
  });

  test("a message that comes while the chat is out of view marks the button; opening the chat clears it", async () => {
    const ask = await newAsk(world, "narrow-unread");
    const board = await Board.open(world, ask);
    await board.page.setViewportSize({ width: 1280, height: 800 });
    await board.part("composer-text").fill("Why this order?");
    await board.part("composer-text").press("Enter");
    await until(async () => (await board.part("msg").count()) === 1, "the message in the thread");
    const chat = (await world.session.collect(ask)).events.find(
      (event: { type: string }) => event.type === "chat",
    );
    await board.page.setViewportSize({ width: 600, height: 800 });
    expect(await attribute(board, "chat-toggle", "data-unread")).toBeNull();
    const before = await board.part("chat-toggle").boundingBox();

    await world.session.update(ask.askId, [
      { action: "reply", text: "Because of the data.", to: chat.cursor },
    ]);
    await until(
      async () => (await attribute(board, "chat-toggle", "data-unread")) !== null,
      "the button to say that a message came",
    );
    // The dot takes no width: the button is where and as wide as it was.
    expect(await board.part("chat-toggle").boundingBox()).toEqual(before);
    await board.part("chat-toggle").click();
    expect(await attribute(board, "chat-toggle", "data-unread")).toBeNull();
    expect(await board.text("msg")).toContain("Why this order?");
    await board.close();
  });

  test("opening the chat shows its newest message, also one that came while it was out of view", async () => {
    const board = await openAt("narrow-newest", 600, 420);
    const atFoot = () =>
      board
        .part("thread")
        .evaluate((thread) => thread.scrollHeight - thread.scrollTop - thread.clientHeight);
    const state = board.lastState();
    const said = (count: number) =>
      Array.from({ length: count }, (_, index) => ({
        from: "agent",
        text: `Message ${index} of the agent, long enough to take a line of its own.`,
        when: "2026-12-07T10:00:00Z",
      }));
    board.tell({ ...state, thread: said(30) });
    await until(async () => (await board.part("msg").count()) === 30, "the thread");
    await board.part("chat-toggle").click();
    expect(await atFoot()).toBeLessThanOrEqual(1);
    // Out of view again, and the agent writes.
    await board.part("chat-toggle").click();
    board.tell({ ...state, thread: said(33) });
    await until(async () => (await board.part("msg").count()) === 33, "the new messages");
    await board.part("chat-toggle").click();
    expect(await atFoot()).toBeLessThanOrEqual(1);
    await board.close();
  });

  test("a note about a Send or a Close the session did not take brings the main area back: it is never said under the chat", async () => {
    const board = await openAt("narrow-note", 600);
    await board.part("chat-toggle").click();
    expect(await board.shown("main")).toBe(false);
    await board.part("composer-text").focus();
    // The shell says it in `send-note`, as after a Send the session refused.
    await board.part("send-note").evaluate((note) => {
      note.textContent = "Not sent: the connection is lost. Read the answers, then send again.";
      (note as HTMLElement).hidden = false;
    });
    await until(
      async () => (await rootChat(board)) === null,
      "the chat to give the main area back",
    );
    expect(await board.shown("send-note")).toBe(true);
    expect(await attribute(board, "chat-toggle", "aria-pressed")).toBe("false");
    // Focus was in the chat, which is gone: it is on the button, never on nothing.
    expect(await focused(board)).toBe("chat-toggle");
    await board.close();
  });

  test("the button says in words that a message came, and an ended board has no Chat button", async () => {
    const board = await openAt("narrow-words", 600);
    expect(await attribute(board, "chat-toggle", "aria-label")).toBeNull();
    const state = board.lastState();
    board.tell({
      ...state,
      thread: [{ from: "agent", text: "A word.", when: "2026-12-07T10:00:00Z" }],
    });
    await until(
      async () => (await attribute(board, "chat-toggle", "data-unread")) !== null,
      "the dot",
    );
    expect(await attribute(board, "chat-toggle", "aria-label")).toBe("Chat, new message");
    await board.part("chat-toggle").click();
    expect(await attribute(board, "chat-toggle", "aria-label")).toBeNull();
    board.tell({ version: state.version, type: "discarded", reason: "session-exit" });
    await until(
      async () => (await attribute(board, "root", "data-ended")) === "discarded",
      "the board to end",
    );
    expect(await rootChat(board)).toBeNull();
    expect(await board.shown("chat-toggle")).toBe(false);
    await board.close();
  });

  for (const size of [
    { width: 699, height: 420 },
    { width: 480, height: 420 },
    { width: 360, height: 420 },
    { width: 600, height: 720 },
  ]) {
    test(`at ${size.width}x${size.height}, the agent closes while the chat covers the main area: the notice, the countdown and its two buttons show above the chat and take a click`, async () => {
      const ask = await newAsk(world, `narrow-closing-${size.width}x${size.height}`);
      const board = await Board.open(world, ask);
      await board.page.setViewportSize(size);
      // The chat column as wide as a user may keep it: here it is as wide as the window, no wider.
      await board
        .part("chat")
        .evaluate((chat) => (chat as HTMLElement).style.setProperty("--chat-width", "480px"));
      await board.part("chat-toggle").click();
      expect(await rootChat(board)).toBe("open");
      expect(await board.shown("main")).toBe(false);

      await world.session.update(ask.askId, [{ action: "close", reason: "I have what I need." }]);
      await until(() => board.shown("closing-bar"), "the countdown, with the chat open");
      expect(await rootChat(board)).toBe("open");
      expect(await board.shown("chat")).toBe(true);
      expect(await board.shown("notice")).toBe(true);
      // Nothing else of the main area comes back with them.
      expect(await board.shown("page")).toBe(false);
      expect(await board.shown("answers")).toBe(false);
      for (const name of ["closing-countdown", "closing-keep", "closing-now"]) {
        const reached = await board.part(name).evaluate((node) => {
          const box = node.getBoundingClientRect();
          const inWindow =
            box.width > 0 &&
            box.left >= 0 &&
            box.top >= 0 &&
            box.right <= innerWidth + 0.5 &&
            box.bottom <= innerHeight + 0.5;
          const hit = document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2);
          return inWindow && (hit === node || node.contains(hit));
        });
        expect([name, reached]).toEqual([name, true]);
      }
      // The chat is as wide as the work area, which does not scroll sideways.
      const chat = await board.part("chat").boundingBox();
      expect(chat?.x).toBe(0);
      expect(chat?.width).toBe(size.width);
      expect(
        await board.part("work").evaluate((work) => work.scrollWidth - work.clientWidth),
      ).toBeLessThanOrEqual(0);
      // The chat keeps room for its thread.
      const thread = await board.part("thread").boundingBox();
      expect(thread?.height ?? 0).toBeGreaterThanOrEqual(40);
      await board.part("closing-keep").click();
      expect(await board.text("closing-countdown")).toBe("Kept on screen");
      await board.close();
    });
  }

  test("an answer a page hands over while the chat covers the page is held again when the page comes back (threat model, T-4)", async () => {
    const board = await openAt("narrow-hold", 600);
    const frame = await board.pageFrame("rollout");
    await board.part("chat-toggle").click();
    await post(frame, answer({ order: ["canary", "all"] }));
    await board.row("rollout").waitFor({ state: "attached" });
    // Past the hold counted from the painting under the chat, which nobody saw.
    await sleep(1_300);
    expect(await board.sendHeld()).toBe(false);

    await board.part("chat-toggle").click();
    expect(await board.sendHeld()).toBe(true);
    // The answer is of the page shown, so the header's Send pins the drawer and sends nothing: Send
    // there is held, from the pinning and from the answer's own hold, as under the activation screen.
    const seen = await board.page.evaluate(() => {
      const part = (name: string) => document.querySelector(`[data-shell="${name}"]`);
      (part("send-all") as HTMLButtonElement).click();
      return {
        pinned: part("answers")?.hasAttribute("data-pinned") === true,
        held: part("send")?.getAttribute("aria-disabled"),
        listed: document.querySelectorAll('[data-shell="list-dialog"] [data-shell="row"]').length,
      };
    });
    expect(seen).toEqual({ pinned: true, held: "true", listed: 0 });
    expect(board.sent("send")).toBe(0);
    // The hold is a moment, not for good.
    await until(
      async () => !(await board.sendHeld()),
      "the hold to end",
      4_000,
      () => board.drawerState(),
    );
    await board.close();
  });
});

describe("the list under 480 px wide", () => {
  test("it is the strip whatever is kept, View is not shown, and nothing kept changes", async () => {
    const board = await openAt("narrow-strip", 800);
    const list = () =>
      board.page.evaluate(() => document.documentElement.getAttribute("data-list"));
    expect(await list()).toBe("rail");
    expect(await board.shown("view")).toBe(true);

    await board.page.setViewportSize({ width: 479, height: 720 });
    await until(async () => (await list()) === "strip", "the strip");
    expect(await board.shown("view")).toBe(false);
    expect(await board.shown("strip")).toBe(true);
    expect(await board.shown("list")).toBe(false);
    await sleep(200);
    expect(board.sent("preferences")).toBe(0);

    await board.page.setViewportSize({ width: 480, height: 720 });
    await until(async () => (await list()) === "rail", "the rail");
    expect(await board.shown("view")).toBe(true);
    expect(await board.shown("strip")).toBe(false);
    expect(board.sent("preferences")).toBe(0);
    await board.close();
  });
});

describe("a window under 520 px high", () => {
  const height = async (board: Board, name: string) =>
    (await board.part(name).boundingBox())?.height ?? 0;

  test("the controls are 36 px high in place of 44", async () => {
    const board = await openAt("short-controls", 1000, 800);
    expect(await height(board, "close")).toBeCloseTo(44, 0);
    await board.page.setViewportSize({ width: 1000, height: 420 });
    // The drawer's commands are there once it is pinned.
    await board.pinDrawer();
    for (const name of [
      "close",
      "help",
      "send-all",
      "decline",
      "drawer-pin",
      "drawer-close",
      "ask-change",
    ]) {
      expect([name, await height(board, name)]).toEqual([name, 36]);
    }
    await board.close();
  });

  test("View is not shown under 480 px wide, at any height, and is shown from 480 px wide at any height", async () => {
    const board = await openAt("short-view", 480, 420);
    expect(await board.shown("view")).toBe(true);
    await board.page.setViewportSize({ width: 479, height: 420 });
    expect(await board.shown("view")).toBe(false);
    // Narrow alone, or short alone, hides nothing more: the kept choices are not taken from the user.
    await board.page.setViewportSize({ width: 479, height: 720 });
    expect(await board.shown("view")).toBe(false);
    await board.page.setViewportSize({ width: 699, height: 720 });
    expect(await board.shown("view")).toBe(true);
    await board.page.setViewportSize({ width: 1000, height: 420 });
    expect(await board.shown("view")).toBe(true);
    // The kept theme still applies where View is not shown.
    expect(
      await board.page.evaluate(() => document.documentElement.getAttribute("data-theme")),
    ).not.toBeNull();
    await board.close();
  });

  test("the page's title row is one line, with the button beside the title", async () => {
    const board = await openAt("short-page-bar", 360, 420);
    await board.select("rollout");
    await board.readyFrame("rollout");
    const bar = await board.part("page-bar").boundingBox();
    const change = await board.part("ask-change").boundingBox();
    expect(bar?.height ?? 0).toBeLessThanOrEqual(37);
    expect(change?.height).toBe(36);
    expect((change?.x ?? 0) + (change?.width ?? 0)).toBeLessThanOrEqual(
      (bar?.x ?? 0) + (bar?.width ?? 0) + 0.5,
    );
    await board.close();
  });
});
