// Issue #27, board protocol 1.2: Postpone and Decline name the wording of each question they apply
// to. A click that races the agent's rewording is refused as outdated, the user is told, and the new
// wording is shown: a decline is final, so it never lands on a wording the user did not see.

import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { Board, startWorld, stopWorld, until, type World } from "./harness.ts";

let world: World;
beforeAll(async () => {
  world = await startWorld();
});
afterAll(async () => {
  await stopWorld(world);
});

const plainOf = (text: string) => ({
  text,
  options: [
    { id: "a", label: "A" },
    { id: "b", label: "B" },
  ],
});

async function openPlain(label: string) {
  const ask = await world.session.ask({
    askId: label,
    questions: [{ id: "regions", title: "Regions", plain: plainOf("Which regions?") }],
  });
  const board = await Board.open(world, ask);
  await board.select("regions");
  await board.page.waitForSelector('[data-option="a"]');
  return { ask, board };
}

/** The agent rewords the question, and the board document that says so is held back from the shell. */
async function rewordHeldBack(ask: { askId: string }, board: Board) {
  board.hold("board");
  await world.session.update(ask.askId, [
    { action: "change", questionId: "regions", plain: plainOf("Which regions now?") },
  ]);
  await until(
    () =>
      board.down.some(
        (message) => message.type === "board" && message.document.questions[0].wording === 2,
      ),
    "the reworded board",
  );
}

const statusOf = (board: Board) =>
  board.lastState().questions.find((question: { id: string }) => question.id === "regions")?.status;

/** Postpone, or Decline… with its dialog confirmed once the dialog's second is over. */
const settleClick = async (board: Board, button: "decline" | "postpone"): Promise<void> => {
  await board.command(button);
  if (button === "postpone") return;
  await board.part("decline-confirm").waitFor({ state: "visible" });
  await until(
    async () => (await board.part("decline-confirm").getAttribute("aria-disabled")) !== "true",
    "Decline n to be free",
  );
  await board.part("decline-confirm").click();
};

describe.each([
  ["decline", "declining"],
  ["postpone", "postponing"],
] as const)("%s names the wording the user saw", (button, doing) => {
  test(`a ${button} that races a rewording is refused, said, and the new wording is shown`, async () => {
    const { ask, board } = await openPlain(`settle-${button}`);
    await rewordHeldBack(ask, board);
    // The form still shows the earlier wording.
    expect(await board.text("plain-text")).toBe("Which regions?");
    await settleClick(board, button);
    await until(async () => board.shown("send-note"), "the notice of a refused click");
    const note = await board.text("send-note");
    expect(note).toContain("reworded");
    expect(note).toContain(doing);
    expect(statusOf(board)).toBe("open");
    expect((await world.session.collect(ask)).events).toEqual([]);
    const request = board.up.findLast((message) => message.type === button);
    expect(request?.questions).toEqual([{ questionId: "regions", wording: 1 }]);
    board.release();
    await board.page.waitForFunction(
      () =>
        document.querySelector('[data-shell="plain-text"]')?.textContent === "Which regions now?",
    );
    // The new wording is open, and one more click settles it.
    await settleClick(board, button);
    await until(() => statusOf(board) !== "open", `the question to be ${button}d`);
    await board.close();
  });
});
