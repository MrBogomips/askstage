// The notice of refused messages (Issues #103, #105, #106, #125; docs/page-contract.md, section 5.2,
// "refusals"; docs/EXPERIENCE.md, answering flow, step 3; docs/threat-model.md, T-4): it goes with its
// page as soon as the user leaves it, blames the page only for what the page sent, goes on a reload,
// and never shows on a closed board. Read from the notice and the console, as authority.browser.ts does.

import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { join } from "node:path";
import { BOARD_PROTOCOL_VERSION } from "@askstage/contract";
import {
  Board,
  newAsk,
  post,
  shellSaid,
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

const answer = (message: Record<string, unknown> = {}) => ({
  askstage: 1,
  type: "answer",
  question: "rollout",
  value: 1,
  summary: "an answer",
  ...message,
});

const UNKEPT =
  "AskStage could not keep an answer of this page. What AskStage holds is in the question list and in Review and send.";

async function openProbe(label: string) {
  const ask = await newAsk(world, label);
  const board = await Board.open(world, ask);
  return { ask, board, frame: await board.pageFrame("rollout") };
}

/** The notice is neither shown nor holding a count. */
async function expectNoNotice(board: Board): Promise<void> {
  expect(await board.shown("refused")).toBe(false);
  expect(await board.text("refused")).toBe("");
  expect(await board.refused()).toEqual({ count: 0, reasons: [] });
}

/** A page's answer on its way: the reply is held, and the request is the shell's last draft. */
async function answerOnItsWay(board: Board, frame: Awaited<ReturnType<typeof openProbe>>["frame"]) {
  board.hold("done");
  await post(frame, answer());
  await until(() => board.sent("draft") >= 1, "the draft to be sent");
  return board.lastRequestId("draft");
}

describe("Issue #103: the notice goes as soon as the user selects a question of another page", () => {
  const refuseOnce = async (
    board: Board,
    frame: Awaited<ReturnType<typeof openProbe>>["frame"],
  ) => {
    await post(frame, answer({ question: "guarantee" }));
    await until(() => board.shown("refused"), "the notice");
  };

  test("a slow ticket: the notice and the frame of the page left are gone at once, and the page that loads later starts at nothing", async () => {
    const { board, frame } = await openProbe("n103-slow");
    await refuseOnce(board, frame);
    board.hold("issued");
    await board.select("guarantee");
    await until(async () => !(await board.shown("refused")), "the notice to go");
    expect(await board.refused()).toEqual({ count: 0, reasons: [] });
    expect(board.frames()).toEqual([]);
    // The head names the page selected, not the one left, and no revision before one is issued.
    expect(await board.text("page-head")).toContain("delivery.html");
    expect(await board.text("page-head")).not.toContain("probe.html");
    expect(await board.text("page-head")).not.toContain("revision");
    board.release();
    await board.readyFrame("guarantee");
    expect(await board.text("page-head")).toContain("revision");
    await expectNoNotice(board);
    await board.close();
  });

  test("a refused ticket: the notice is gone, the page's trouble is said, and nothing of the page left stays", async () => {
    const { board, frame } = await openProbe("n103-refused");
    await refuseOnce(board, frame);
    board.hold("issued");
    await board.select("guarantee");
    await until(() => board.sent("ticket") >= 2, "the ticket request");
    board.tell({
      version: BOARD_PROTOCOL_VERSION,
      id: board.lastRequestId("ticket"),
      type: "refused",
      reason: "unknown-page",
    });
    await until(
      async () => (await board.text("page-trouble")).startsWith("The page could not be loaded"),
      "the page's trouble",
    );
    await expectNoNotice(board);
    expect(board.frames()).toEqual([]);
    // "The page could not be loaded" is about the page selected: its file is in the head.
    expect(await board.text("page-head")).toContain("delivery.html");
    expect(await board.text("page-head")).not.toContain("probe.html");
    await board.close();
  });

  test("back to the first page while the second's ticket is slow: a fresh frame of the first, and the second's late ticket is dropped", async () => {
    const { board, frame } = await openProbe("n103-back");
    await refuseOnce(board, frame);
    board.hold("issued");
    await board.select("guarantee");
    await until(async () => !(await board.shown("refused")), "the notice to go");
    await board.select("rollout");
    board.release();
    const again = await board.readyFrame("rollout");
    expect(again).not.toBe(frame);
    await sleep(300);
    expect(board.frames().length).toBe(1);
    await expectNoNotice(board);
    await board.close();
  });

  test("an answer of the page left, refused after the user selected another page that is still loading, goes to the console only", async () => {
    const { ask, board, frame } = await openProbe("n103-late");
    const before = world.consoleLines.length;
    await post(frame, answer({ summary: "the first" }));
    await until(() => board.draftOf("rollout"), "the draft");
    board.hold("board");
    await board.clickSend();
    await until(
      async () => (await world.session.collect(ask)).events.length > 0,
      "the answer to reach the agent",
    );
    board.hold("refused");
    await post(frame, answer({ value: 2, summary: "after it was sent" }));
    await until(() => board.down.some((message) => message.type === "board"), "the board's news");
    board.hold("issued");
    await board.select("guarantee");
    await until(() => board.sent("ticket") >= 2, "the ticket request");
    board.release();
    await until(
      () =>
        world.consoleLines.slice(before).some((line) => /AskStage refused .* locked x1/.test(line)),
      "the console line",
      15_000,
    );
    await board.readyFrame("guarantee");
    await sleep(500);
    await expectNoNotice(board);
    await board.close();
  });
});

describe("Issue #105: a loss that is not the page's is not blamed on it", () => {
  test("a connection that drops while an answer is on its way is told by 'Connection lost' only", async () => {
    const { board, frame } = await openProbe("n105-offline");
    const before = world.consoleLines.length;
    await answerOnItsWay(board, frame);
    await board.drop();
    await until(
      async () => (await board.text("connection")).startsWith("Connection lost"),
      "the connection line",
    );
    await sleep(500);
    await expectNoNotice(board);
    expect(
      world.consoleLines.slice(before).some((line) => line.endsWith("in all: offline x1")),
    ).toBe(true);
    await board.close();
  });

  test("a reply AskStage does not know says the notice's own words, counts nothing as the page's, and names the reason in the console", async () => {
    const { board, frame } = await openProbe("n105-unexpected");
    const before = world.consoleLines.length;
    const id = await answerOnItsWay(board, frame);
    board.tell({ version: BOARD_PROTOCOL_VERSION, id, type: "issued", path: "/p/x", rev: 1 });
    await until(() => board.shown("refused"), "the notice");
    expect(await board.text("refused")).toBe(UNKEPT);
    expect(await board.refused()).toEqual({ count: 0, reasons: [] });
    await until(
      async () =>
        world.consoleLines.slice(before).some((line) => line.endsWith("in all: unexpected x1")),
      "the console line",
    );
    await board.close();
  });

  test("a session refusal outside the contract's table says the same, and the notice's reasons stay the table's", async () => {
    const { board, frame } = await openProbe("n105-session");
    const before = world.consoleLines.length;
    // A page's own refusal first: both sentences, and `data-reasons` carries the page's alone.
    await post(frame, answer({ question: "guarantee" }));
    await board.refusedCount(1);
    const id = await answerOnItsWay(board, frame);
    board.tell({
      version: BOARD_PROTOCOL_VERSION,
      id,
      type: "refused",
      reason: "unknown-question",
    });
    await until(
      async () => (await board.text("refused")).includes("could not keep an answer"),
      "the notice's own words",
    );
    expect(await board.text("refused")).toBe(
      "This page sent 1 message(s) AskStage did not take: an answer to a question that is not this page's. AskStage could not keep an answer of this page. What AskStage holds is in the question list and in Review and send.",
    );
    expect(await board.refused()).toEqual({ count: 1, reasons: ["not-covered"] });
    await until(
      async () =>
        world.consoleLines.slice(before).some((line) => line.includes("unknown-question x1")),
      "the console line with the session's reason",
    );
    await board.close();
  });
});

describe("Issue #106: the notice goes on a reload, and a refusal that is not the shown page's posts no state", () => {
  test("an agent's update to a new revision loads the page again, and the notice of the old one goes", async () => {
    const source = await Bun.file(join(import.meta.dir, "pages", "delivery.html")).text();
    const file = world.session.writePage("n106-rewrite.html", source);
    const ask = await world.session.ask({
      askId: "n106-rewrite-1",
      questions: [
        { id: "guarantee", title: "Delivery guarantee" },
        { id: "retries", title: "Retry policy" },
      ],
      pages: [{ file, questions: ["guarantee", "retries"] }],
    });
    const board = await Board.open(world, ask);
    const first = await board.pageFrame("guarantee");
    // The delivery page has no probe: its frame posts as the page would.
    await first.evaluate((message) => parent.postMessage(message, "*"), answer());
    await until(() => board.shown("refused"), "the notice");
    expect(await board.refused()).toEqual({ count: 1, reasons: ["not-covered"] });

    world.session.writePage("n106-rewrite.html", source.replace("Revision A", "Revision B"));
    await world.session.update(ask.askId, [
      { action: "page", file, questions: ["guarantee", "retries"] },
    ]);
    await until(
      async () => (await board.text("page-head")).includes("revision 2"),
      "revision 2 to be shown",
    );
    await until(async () => {
      const frame = board.frames()[0];
      if (frame === undefined || frame === first) return undefined;
      return (await shellSaid(frame).catch(() => [])).some((message) => message.type === "state");
    }, "the new frame to be ready");
    await expectNoNotice(board);
    await board.close();
  });

  test("'Load the page again' after a frame navigated clears the notice of the frame it replaces", async () => {
    const { board, frame } = await openProbe("n106-again");
    await post(frame, answer({ question: "guarantee" }));
    await until(() => board.shown("refused"), "the notice");
    await frame.evaluate(() => location.reload()).catch(() => "navigated away");
    await until(() => board.shown("page-trouble"), "the shell to report the navigation");
    await board.part("reload").click();
    await board.readyFrame("rollout");
    await expectNoNotice(board);
    await board.close();
  });

  test("a refusal that is not of the page shown posts no state to the page now shown", async () => {
    const { ask, board, frame } = await openProbe("n106-nostate");
    const before = world.consoleLines.length;
    await post(frame, answer({ summary: "the first" }));
    await until(() => board.draftOf("rollout"), "the draft");
    // The news of the Send's outcome is held back: the shell does not know the question is answered.
    board.hold("board");
    // The answer the page posts next waits for the user's act and the activation to lapse first: the news
    // that the question is answered stays held meanwhile, so the shell is not yet told of it.
    board.hold("state");
    board.hold("done");
    await board.clickSend();
    await until(
      async () => (await world.session.collect(ask)).events.length > 0,
      "the answer to reach the agent",
    );
    // The page still posts for a question the session holds as answered: the shell, not yet told by
    // the held news, passes it on, and the session's refusal is held back.
    board.hold("refused");
    await post(frame, answer({ value: 2, summary: "after it was sent" }));
    await until(
      () => board.down.some((message) => message.type === "refused"),
      "the session's refusal",
    );
    board.release("board");
    board.release("state");
    board.release("done");
    const other = await board.pageFrame("guarantee");
    const states = async () =>
      (await shellSaid(other)).filter((message) => message.type === "state").length;
    const known = await states();
    board.release("refused");
    await until(
      () =>
        world.consoleLines.slice(before).some((line) => /AskStage refused .* locked x1/.test(line)),
      "the console line",
      15_000,
    );
    // Longer than the gap the shell waits to say `state` after a burst of refusals.
    await sleep(700);
    expect(await states()).toBe(known);
    await expectNoNotice(board);
    await board.close();
  });
});

describe("Issue #125: on a closed board the notice of refused messages does not show", () => {
  test("a message the page posts after the agent's close is counted and written to the console, and the notice does not show", async () => {
    const { ask, board, frame } = await openProbe("n125-closed");
    await world.session.update(ask.askId, [{ action: "close", reason: "I have what I need." }]);
    await until(() => board.shown("closing-bar"), "the countdown");
    const lines = world.consoleLines.length;

    await frame.evaluate(() => parent.postMessage("junk", "*"));
    await board.refusedCount(1);
    await sleep(400);

    // Counted as D6 reads it, told to the console, and not shown.
    expect((await board.refused()).reasons).toEqual(["not-a-message"]);
    expect(await board.shown("refused")).toBe(false);
    expect(await board.text("refused")).toBe("");
    expect(world.consoleLines.slice(lines).some((line) => line.includes("not-a-message x1"))).toBe(
      true,
    );
    await board.close();
  });

  test("a notice already on screen when the agent closes goes, and keeps its counts", async () => {
    const { ask, board, frame } = await openProbe("n125-open");
    await post(frame, answer({ question: "guarantee" }));
    await until(() => board.shown("refused"), "the notice");
    await world.session.update(ask.askId, [{ action: "close", reason: "I have what I need." }]);
    await until(() => board.shown("closing-bar"), "the countdown");
    expect(await board.shown("refused")).toBe(false);
    expect((await board.refused()).count).toBe(1);
    await board.close();
  });
});
