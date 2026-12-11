// A page's answer needs the user's act, in Chromium, against the real session process and the real
// shell (page contract, 4.6 and 5.2, claim D12; docs/threat-model.md, T-4 and T-16; spine AD-3): an
// answer is taken on a real click in the frame and refused when no act of the user stands behind it
// (`no-user-act`), the focus is not in the frame, or the act has already given an answer to the same
// question (`repeated-answer`).

import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { join } from "node:path";
import type { Frame } from "playwright";
import { Board, sleep, startWorld, stopWorld, until, type World } from "./harness.ts";
import { PAGES_FOLDER } from "./session.ts";

const FIXTURES = join(import.meta.dir, "pages");
let world: World;
beforeAll(async () => {
  world = await startWorld();
  world.session.copyPage("confirming.html", join(FIXTURES, "confirming.html"));
  world.session.copyPage("timing.html", join(FIXTURES, "timing.html"));
});
afterAll(async () => {
  await stopWorld(world);
});

let count = 0;
const open = async (): Promise<Board> => {
  count += 1;
  const ask = await world.session.ask({
    askId: `answer-act-${count}`,
    title: "A page that confirms",
    questions: [
      { id: "first", title: "First" },
      { id: "second", title: "Second" },
      { id: "timed", title: "Answered by a timer" },
    ],
    pages: [
      { file: `${PAGES_FOLDER}/confirming.html`, questions: ["first", "second"] },
      { file: `${PAGES_FOLDER}/timing.html`, questions: ["timed"] },
    ],
  });
  return Board.open(world, ask);
};

/** The browser's activation has lapsed, and the shell's latch has had time to see it. */
const lapsed = async (board: Board): Promise<void> => {
  await board.page.waitForFunction(() => navigator.userActivation.isActive === false, null, {
    timeout: 15_000,
  });
  await sleep(350);
};

const heldValue = (board: Board, question: string) => board.draftOf(question)?.value;

describe("D12: a page's answer is taken only on the user's act", () => {
  test("D12: a real click on the page's confirm control gives an answer, and nobody is refused", async () => {
    const board = await open();
    const frame = await board.pageFrame("first");
    await frame.click("#confirm-first");
    await until(() => heldValue(board, "first"), "the answer to be held");
    expect(heldValue(board, "first")).toBe("a");
    expect((await board.refused()).count).toBe(0);
    await board.close();
  });

  test("D12: the page's own timer hands over answers with no click, and none is taken", async () => {
    const board = await open();
    await board.pageFrame("timed");
    const reasons = await board.refusedCount(3);
    expect(reasons).toContain("no-user-act");
    expect(board.draftOf("timed")).toBeUndefined();
    expect(board.sent("draft")).toBe(0);
    expect(world.consoleLines.some((line) => line.includes("no-user-act"))).toBe(true);
    await board.close();
  });

  test("D12: a script's answer with a gesture of its own but the focus outside the frame is refused", async () => {
    const board = await open();
    const frame = await board.pageFrame("first");
    // A real click in the frame, then a real click elsewhere in the shell: the activation lives, the focus left.
    await frame.click("#confirm-second");
    await until(() => heldValue(board, "second"), "the answer to be held");
    await lapsed(board);
    await frame.click("body", { position: { x: 4, y: 4 } });
    await board.page.locator('[data-shell="header"]').click({ position: { x: 2, y: 2 } });
    const sent = board.sent("draft");
    await frame.evaluate(() =>
      parent.postMessage(
        { askstage: 1, type: "answer", question: "first", value: "z", summary: "z" },
        "*",
      ),
    );
    await board.refusedCount(1);
    await sleep(500);
    expect((await board.refused()).reasons).toContain("no-user-act");
    expect(board.sent("draft")).toBe(sent);
    expect(board.draftOf("first")).toBeUndefined();
    await board.close();
  });

  test("D12: one act gives one answer to each question: two questions are taken from one click, the same question twice is not; a new act gives the next", async () => {
    const board = await open();
    const frame: Frame = await board.pageFrame("first");
    await frame.click("#confirm-all");
    await until(
      () => heldValue(board, "first") && heldValue(board, "second"),
      "both answers to be held",
    );
    await board.refusedCount(1);
    await sleep(400);
    expect(heldValue(board, "first")).toBe("one");
    expect(heldValue(board, "second")).toBe("three");
    expect((await board.refused()).reasons).toEqual(["repeated-answer"]);
    // The activation lapses with no act, the shell sees it, and a click is a new act.
    await lapsed(board);
    await frame.click("#confirm-second");
    await until(() => heldValue(board, "second") === "b", "the second answer to be replaced");
    expect(heldValue(board, "first")).toBe("one");
    await board.close();
  });

  test("D12: a withdrawal the page's own timer posts long after the user's act is refused, and the answer stays", async () => {
    const board = await open();
    const frame = await board.pageFrame("first");
    await frame.click("#confirm-then-clear");
    await until(() => heldValue(board, "first"), "the answer to be held");
    // No call into the board while the page's timer runs: one would raise the activation again.
    await sleep(7500);
    await board.refusedCount(1);
    expect(heldValue(board, "first")).toBe("kept");
    expect((await board.refused()).reasons).toEqual(["no-user-act"]);
    expect(board.sent("draft")).toBe(1);
    await board.close();
  });

  test("D12: the activation ends the act, not the focus: a page the user clicked once and that keeps answering gets one answer", async () => {
    const board = await open();
    const frame = await board.pageFrame("timed");
    // A real click in the frame: the activation is live and the frame holds the focus, and the page's
    // timer is answering every 300 ms. From here the test reads Node-side state only: any call into
    // the board or the frame would raise the activation again and hide a gate that checks the focus alone.
    await frame.locator("body").click({ position: { x: 4, y: 4 } });
    await until(() => board.sent("draft") >= 1, "the answer the click allows");
    const taken = board.sent("draft");
    // The browser's activation lapses after about five seconds; the focus stays in the frame.
    await sleep(7500);
    expect(board.sent("draft")).toBe(taken);
    expect(board.draftOf("timed")).toBeDefined();
    await board.close();
  });
});
