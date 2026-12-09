// The notice of refused messages (Issues #103, #105, #106, #125; docs/page-contract.md, section 5.2,
// "refusals"; docs/EXPERIENCE.md, answering flow, step 3; docs/threat-model.md, T-4): it goes with its
// page as soon as the user leaves it, blames the page only for what the page sent, goes on a reload,
// and never shows on a closed board. Read from the notice and the console, as authority.browser.ts does.

import { afterAll, beforeAll, describe, expect, test } from "bun:test";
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
  "AskStage could not keep an answer of this page. The answers below are what AskStage holds.";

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
      "This page sent 1 message(s) AskStage did not take: an answer to a question that is not this page's. AskStage could not keep an answer of this page. The answers below are what AskStage holds.",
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

describe("Issue #125: on a closed board the notice of refused messages does not show", () => {
  const boxes = async (board: Board) => ({
    keep: await board.part("closing-keep").boundingBox(),
    now: await board.part("closing-now").boundingBox(),
  });

  test("at 700x520 a message the page posts after the agent's close counts, is written to the console, and moves neither Keep it on screen nor Close now", async () => {
    const { ask, board, frame } = await openProbe("n125-closed");
    await board.page.setViewportSize({ width: 700, height: 520 });
    await world.session.update(ask.askId, [{ action: "close", reason: "I have what I need." }]);
    await until(() => board.shown("closing-bar"), "the countdown");
    await sleep(400);
    const before = await boxes(board);
    expect(before.keep).not.toBeNull();
    expect(before.now).not.toBeNull();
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
    expect(await boxes(board)).toEqual(before);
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
