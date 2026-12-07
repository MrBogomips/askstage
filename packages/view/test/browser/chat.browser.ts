// Stream S5 (Issue #22): the chat column, the status chip and the change request, against the real
// session process. Claims D11 (the chat half: a message the session refuses stays in the box with a
// notice) and D9 (the chat leg: a page that floods the shell stalls only its own Send).

import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { join } from "node:path";
import {
  Board,
  newAsk,
  probe,
  sleep,
  startWorld,
  stopWorld,
  until,
  type World,
} from "./harness.ts";

let world: World;
beforeAll(async () => {
  world = await startWorld();
});
afterAll(async () => {
  await stopWorld(world);
});

const messages = (board: Board) => board.part("msg");
const typeInto = async (board: Board, text: string) => {
  await board.part("composer-text").fill(text);
  await board.part("composer-text").press("Enter");
};

describe("the chat", () => {
  test("a message reaches the agent, the reply shows as the agent's, and the box clears", async () => {
    const ask = await newAsk(world, "chat");
    const board = await Board.open(world, ask);
    await typeInto(board, "  Why this order?  ");
    await until(async () => (await messages(board).count()) === 1, "the message in the thread");
    expect(await board.text("msg-author")).toBe("You");
    expect(await board.text("msg")).toContain("Why this order?");
    expect(await board.part("composer-text").inputValue()).toBe("");
    const events = (await world.session.collect(ask)).events;
    const chat = events.find((event: { type: string }) => event.type === "chat");
    expect(chat).toMatchObject({ text: "Why this order?" });
    expect(chat.questionId).toBeUndefined();

    await world.session.update(ask.askId, [
      { action: "reply", text: "Because of the data.", to: chat.cursor },
    ]);
    await until(async () => (await messages(board).count()) === 2, "the reply in the thread");
    const reply = messages(board).nth(1);
    expect(await reply.getAttribute("data-from")).toBe("agent");
    expect(await reply.locator('[data-shell="msg-author"]').textContent()).toBe("Agent");
    expect(await reply.locator("bdi").textContent()).toBe("Because of the data.");
    await board.close();
  });

  test("a message says it is not read by the agent until a collect returns it (#54)", async () => {
    const ask = await newAsk(world, "chat-unread");
    const board = await Board.open(world, ask);
    await typeInto(board, "Is the second option cheaper?");
    await until(async () => (await messages(board).count()) === 1, "the message in the thread");
    const unread = messages(board).first().locator('[data-shell="msg-unread"]');
    await until(async () => await unread.isVisible(), "the not-read mark");
    expect(await unread.textContent()).toBe("Not read by the agent yet");
    await world.session.collect(ask);
    await until(async () => !(await unread.isVisible()), "the mark gone once the agent read it");
    await world.session.update(ask.askId, [{ action: "reply", text: "Yes." }]);
    await until(async () => (await messages(board).count()) === 2, "the reply in the thread");
    expect(await messages(board).nth(1).locator('[data-shell="msg-unread"]').count()).toBe(0);
    await board.close();
  });

  test("Shift+Enter is a new line, a blank box sends nothing, and the button waits for the reply", async () => {
    const ask = await newAsk(world, "chat-keys");
    const board = await Board.open(world, ask);
    const box = board.part("composer-text");
    await box.fill("one");
    await box.press("Shift+Enter");
    await box.pressSequentially("two");
    expect(await box.inputValue()).toBe("one\ntwo");
    expect(board.sent("chat")).toBe(0);
    expect(await box.getAttribute("maxlength")).toBe("2000");

    await box.fill("  \n ");
    await box.press("Enter");
    await board.part("composer-send").click();
    await sleep(200);
    expect(board.sent("chat")).toBe(0);

    await box.fill("one\ntwo");
    board.hold("done");
    await box.press("Enter");
    await until(() => board.sent("chat") === 1, "the request");
    expect(await board.part("composer-send").isDisabled()).toBe(true);
    await box.press("Enter");
    await sleep(100);
    expect(board.sent("chat")).toBe(1);
    board.release();
    await until(async () => !(await board.part("composer-send").isDisabled()), "Send to be free");
    expect(await box.inputValue()).toBe("");
    expect(await board.text("msg")).toContain("one\ntwo");
    await board.close();
  });

  test("D11: a message the session refuses stays in the box with a notice", async () => {
    const ask = await newAsk(world, "d11-chat");
    const board = await Board.open(world, ask);
    // The shell does not hear of the closing yet: the composer is still there when the user sends.
    board.hold("state");
    board.hold("closed");
    await world.session.update(ask.askId, [{ action: "close", reason: "Enough." }]);
    await typeInto(board, "Is anyone there?");
    await until(async () => await board.shown("composer-note"), "the notice");
    expect(await board.text("composer-note")).toContain("Not sent");
    expect(await board.text("composer-note")).toContain("the session is closed");
    expect(await board.part("composer-text").inputValue()).toBe("Is anyone there?");
    expect(await messages(board).count()).toBe(0);
    expect(await board.part("composer-send").isDisabled()).toBe(false);
    // Once the shell hears of the closing, the composer goes.
    board.release();
    await until(async () => (await board.part("composer").count()) === 0, "the composer to go");
    await board.close();
  });

  test("D9: a page that floods the shell stalls only its own Send: the chat stays usable", async () => {
    const ask = await newAsk(world, "d9-chat");
    const board = await Board.open(world, ask);
    const frame = await board.pageFrame("rollout");
    const flooding = probe(frame, "floodFor", 1500);
    await sleep(500);
    expect(await board.sendHeld()).toBe(true);
    await board.part("composer-text").click();
    await board.part("composer-text").pressSequentially("still here", { delay: 20 });
    await board.part("composer-send").click();
    await until(async () => (await messages(board).count()) === 1, "the message while flooded");
    expect(await board.text("msg")).toContain("still here");
    expect(await board.part("composer-send").isDisabled()).toBe(false);
    expect(await flooding).toBeGreaterThan(100);
    const events = (await world.session.collect(ask)).events;
    expect(
      events.some(
        (event: { type: string; text?: string }) =>
          event.type === "chat" && event.text === "still here",
      ),
    ).toBe(true);
    await board.close();
  });
});

describe("the change request", () => {
  test("Ask for a change binds the composer, marks the question, and a rewrite clears the mark", async () => {
    const source = await Bun.file(join(import.meta.dir, "pages", "probe.html")).text();
    const file = world.session.writePage("change.html", source);
    const ask = await world.session.ask({
      askId: "change-1",
      questions: [
        {
          id: "first",
          title: "First",
          plain: { text: "Which?", options: [{ id: "a", label: "A" }] },
        },
        { id: "second", title: "Second" },
      ],
      pages: [{ file, questions: ["second"] }],
    });
    const board = await Board.open(world, ask);
    await board.pageFrame("second");
    const mark = board.page.locator(
      '[data-shell="question"][data-question="second"] [data-shell="question-change"]',
    );
    expect(await mark.count()).toBe(0);

    await board.part("ask-change").click();
    expect(await board.text("composer-target")).toContain("Change to question 2");
    expect(
      await board.page.evaluate(() => document.activeElement?.getAttribute("data-shell")),
    ).toBe("composer-text");
    await board.part("composer-clear").click();
    expect(await board.shown("composer-target")).toBe(false);
    await board.part("ask-change").click();

    await typeInto(board, "Make the buttons bigger");
    await until(async () => (await mark.count()) === 1, "the mark on the question");
    expect(await mark.textContent()).toBe("Change asked · rewriting");
    expect(await board.text("msg-author")).toBe("You · change asked on question 2");
    expect(await messages(board).getAttribute("data-change")).not.toBeNull();
    expect(await messages(board).getAttribute("data-question")).toBe("second");
    expect(await board.shown("composer-target")).toBe(false);
    const sent = (await world.session.collect(ask)).events.find(
      (event: { type: string }) => event.type === "chat",
    );
    expect(sent).toMatchObject({
      questionId: "second",
      change: true,
      text: "Make the buttons bigger",
    });

    // The agent's reply alone does not clear it; the rewritten page does.
    await world.session.update(ask.askId, [
      { action: "reply", text: "Doing it now.", to: sent.cursor },
    ]);
    await until(async () => (await messages(board).count()) === 2, "the reply");
    expect(await mark.count()).toBe(1);
    world.session.writePage("change.html", source.replace("<title>", "<title>rewritten "));
    await world.session.update(ask.askId, [{ action: "page", file, questions: ["second"] }]);
    await until(async () => (await board.text("page-head")).includes("revision 2"), "revision 2");
    await until(async () => (await mark.count()) === 0, "the mark to clear");
    await board.close();
  });
});

describe("the status chip", () => {
  test("it follows the agent's state and activity, and says closed after the agent closes", async () => {
    const ask = await newAsk(world, "chip");
    const board = await Board.open(world, ask);
    const chip = board.part("status");
    await until(
      async () => (await board.text("status-text")) === "Agent working",
      "the chip to say working",
    );
    expect(await chip.getAttribute("data-agent")).toBe("working");

    await world.session.update(ask.askId, [
      { action: "activity", text: "rewriting the page of question 4" },
    ]);
    await until(
      async () =>
        (await board.text("status-text")) === "Agent working: rewriting the page of question 4",
      "the activity",
    );
    expect(await chip.locator("bdi").textContent()).toBe("rewriting the page of question 4");

    // A waiting collect is the agent waiting for the user.
    const waiting = world.session.call("collect", {
      asks: [{ askId: ask.askId, after: ask.cursor }],
      wait: { askId: ask.askId, questionId: "guarantee" },
    });
    await until(
      async () => (await board.text("status-text")) === "Agent waiting for you",
      "waiting",
    );
    expect(await chip.getAttribute("data-agent")).toBe("idle");

    await world.session.update(ask.askId, [{ action: "close", reason: "All done here." }]);
    await until(
      async () => (await board.text("status-text")) === "Agent closed the session",
      "closed",
    );
    expect(await chip.getAttribute("data-agent")).toBe("closed");
    const closing = board.page.locator('[data-shell="msg"][data-closing]');
    expect(await closing.count()).toBe(1);
    expect(await closing.locator('[data-shell="msg-author"]').textContent()).toBe(
      "Agent · closed the session",
    );
    expect(await closing.locator("bdi").textContent()).toBe("All done here.");
    expect(await board.part("composer").count()).toBe(0);
    expect(await board.shown("ask-change")).toBe(false);
    await waiting;
    await board.close();
  });

  test("a long activity line is clipped in its slot: the header's other parts do not move", async () => {
    const ask = await newAsk(world, "chip-width");
    const board = await Board.open(world, ask);
    await until(
      async () => (await board.text("status-text")) === "Agent working",
      "the chip to say working",
    );
    const boxes = async () => ({
      header: await board.part("header").boundingBox(),
      close: await board.part("close").boundingBox(),
    });
    const before = await boxes();
    const long = "rewriting the page ".repeat(6).slice(0, 120);
    await world.session.update(ask.askId, [{ action: "activity", text: long }]);
    await until(
      async () => (await board.text("status-text")) === `Agent working: ${long}`,
      "the long activity",
    );
    expect(await boxes()).toEqual(before);
    await board.close();
  });
});
