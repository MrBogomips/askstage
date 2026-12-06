// Claims D8 and D9 of the page contract (docs/page-contract.md, section 5.2; docs/threat-model.md, T-4
// and T-5): "Send" sends what the answers bar shows, and a page that floods the shell stalls only its
// own Send. D11 is in authority.browser.ts.

import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import {
  Board,
  newAsk,
  post,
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

const answer = (value: unknown, summary = "Keep the customer data") => ({
  askstage: 1,
  type: "answer",
  question: "rollout",
  value,
  summary,
});

const CHANGED = "changed since you read the value";

async function openProbe(label: string) {
  const ask = await newAsk(world, label);
  const board = await Board.open(world, ask);
  return { ask, board, frame: await board.pageFrame("rollout") };
}

/** The rollout row's marks, value view and whether the value view is open. */
async function rowOf(board: Board) {
  const row = board.row("rollout");
  return {
    open: await row
      .locator('[data-shell="value"]')
      .evaluate((node) => (node as HTMLDetailsElement).open),
    marks: (await row.locator('[data-shell="marks"]').textContent()) ?? "",
    value: (await row.locator('[data-shell="value-text"]').textContent()) ?? "",
  };
}

describe("D8: Send sends what the answers bar shows", () => {
  test("D8: a page cannot swap an answer under the click: the hold, the notice, the marks and a stale Send", async () => {
    const { ask, board, frame } = await openProbe("d8");
    const row = board.row("rollout");
    const toggleValue = () => row.locator("summary").click();
    const shows = (text: string) =>
      until(
        async () => (await row.locator('[data-shell="value-text"]').textContent())?.includes(text),
        `the value view to show ${text}`,
      );
    const free = () => until(async () => !(await board.sendHeld()), "Send to be free");
    const sentSoFar = async () => (await world.session.collect(ask)).events.length;

    // A page hands over an answer: for the next second Send sends nothing, and a click says so.
    await post(frame, answer("keep"));
    await row.waitFor();
    const heldAtFirst = await board.sendHeld();
    await board.clickNow("send");
    await until(
      async () => (await board.text("send-note")).includes("Not sent"),
      "the notice of the hold",
    );
    expect(heldAtFirst).toBe(true);
    expect(await sentSoFar()).toBe(0);

    // The user reads the value, then the page swaps it under the same summary.
    await free();
    await toggleValue();
    expect((await rowOf(board)).value).toContain("keep");
    const first = board.draftOf("rollout")?.number;
    const swapped = Date.now();
    await post(frame, answer("delete"));
    await shows("delete");
    await board.clickNow("send");
    await sleep(300);
    const afterSwap = await rowOf(board);
    expect(afterSwap.open).toBe(true);
    expect(afterSwap.marks).toContain(CHANGED);
    expect(await sentSoFar()).toBe(0);
    // A Send that names the answer the user was shown first is refused: the answer changed since.
    const stale = await board.request({
      type: "send",
      answers: [{ questionId: "rollout", draft: first }],
    });
    expect(stale).toMatchObject({ type: "refused", reason: "stale" });
    await free();
    const held = Date.now() - swapped;

    // The mark lasts until the user looks again, not until the hold ends.
    await sleep(1500);
    const afterHold = await rowOf(board);
    await toggleValue();
    const acknowledged = await rowOf(board);
    expect(afterHold.marks).toContain(CHANGED);
    expect(acknowledged.marks).not.toContain(CHANGED);
    expect(acknowledged.open).toBe(false);

    // The user read the value and closed it; the page swaps afterwards.
    await post(frame, answer("erase"));
    await until(async () => (await rowOf(board)).marks.includes(CHANGED), "the mark after a swap");
    await sleep(1500);
    const closedView = await rowOf(board);
    // The page withdraws its answer and hands over another.
    await post(frame, answer(null));
    await row.waitFor({ state: "detached" });
    await sleep(300);
    await post(frame, answer("wipe"));
    await shows("wipe");
    await sleep(1500);
    const afterWithdrawal = await rowOf(board);
    // The user goes to another page and comes back.
    await board.pageFrame("guarantee");
    await board.pageFrame("rollout");
    await row.waitFor();
    await sleep(1500);
    const afterLeaving = await rowOf(board);
    expect(closedView.marks).toContain(CHANGED);
    expect(afterWithdrawal.marks).toContain(CHANGED);
    expect(afterLeaving.marks).toContain(CHANGED);
    expect(await sentSoFar()).toBe(0);

    // The user reads the new value: the mark goes, and the click sends the value the bar showed.
    await toggleValue();
    const read = await rowOf(board);
    await free();
    await board.clickNow("send");
    await until(
      () =>
        board.lastState().questions.find((q: { id: string }) => q.id === "rollout")?.status ===
        "answered",
      "the question answered",
    );
    const sent = (await world.session.collect(ask)).events;
    expect(read.open).toBe(true);
    expect(read.value).toContain("wipe");
    expect(read.marks).not.toContain(CHANGED);
    expect(sent).toHaveLength(1);
    expect(sent[0].value).toBe("wipe");
    expect(held).toBeGreaterThanOrEqual(900);
    await board.close();
  });

  test("D8: a Send that names one question twice is refused whole", async () => {
    const ask = await newAsk(world, "d8-twice");
    const board = await Board.open(world, ask);
    const drafted = await board.request({
      type: "draft",
      questionId: "retention",
      wording: 1,
      value: { options: ["d7"], text: "" },
      summary: "7 days",
    });
    expect(drafted.type).toBe("done");
    const number = board.draftOf("retention")?.number;
    const twice = await board.request({
      type: "send",
      answers: [
        { questionId: "retention", draft: number },
        { questionId: "retention", draft: number },
      ],
    });
    expect(twice).toMatchObject({ type: "refused", reason: "repeated" });
    expect((await world.session.collect(ask)).events).toEqual([]);
    const once = await board.request({
      type: "send",
      answers: [{ questionId: "retention", draft: number }],
    });
    expect(once.type).toBe("done");
    const events = (await world.session.collect(ask)).events;
    expect(events.filter((event: { type: string }) => event.type === "answer")).toHaveLength(1);
    await board.close();
  });
});

describe("D9: a page that floods the shell", () => {
  test("D9: 200 answers in one go reach the session as a trickle and the last one is held", async () => {
    const { board, frame } = await openProbe("d9");
    await probe(frame, "flood", 200);
    await sleep(600);
    expect(board.sent("draft")).toBeLessThanOrEqual(3);
    expect(board.draftOf("rollout")?.value).toBe(199);
    await board.close();
  });

  test("D9: a flood stalls only the page's own Send: Postpone and Decline stay usable", async () => {
    const { ask, board, frame } = await openProbe("d9-controls");
    const before = board.sent("draft");
    const flooding = probe(frame, "floodFor", 1500);
    await sleep(700);
    const during = await board.page.evaluate(() =>
      Object.fromEntries(
        ["postpone", "decline", "close"].map((name) => [
          name,
          (document.querySelector(`[data-shell="${name}"]`) as HTMLButtonElement).disabled,
        ]),
      ),
    );
    const sendHeld = await board.sendHeld();
    await board.part("postpone").click();
    const posted: number = await flooding;
    await sleep(400);
    const trickle = board.sent("draft") - before;
    expect(posted).toBeGreaterThan(100);
    expect(trickle).toBeLessThanOrEqual(15);
    expect(sendHeld).toBe(true);
    expect(during).toEqual({ postpone: false, decline: false, close: false });
    // The click on Postpone reached the session although the page was flooding.
    const events = (await world.session.collect(ask)).events;
    expect(events.map((event: { type: string }) => event.type)).toEqual(["postponed"]);
    await board.close();
  });

  test("D9: a page that covers 20 questions and posts 1,000 answers makes a few requests, and each question's last answer is held", async () => {
    const ids = Array.from({ length: 20 }, (_, index) => `q${index}`);
    const file = world.session.copyPage("wide.html", `${import.meta.dir}/pages/probe.html`);
    const ask = await world.session.ask({
      askId: "d9-wide-1",
      questions: ids.map((id) => ({ id, title: `Question ${id}` })),
      pages: [{ file, questions: ids }],
    });
    const board = await Board.open(world, ask);
    const frame = await board.pageFrame("q0");
    const before = board.sent("draft");
    await probe(frame, "floodMany", ids, 50);
    await sleep(1200);
    expect(board.sent("draft") - before).toBeLessThanOrEqual(10);
    const values = () =>
      board
        .lastState()
        .questions.filter((question: { draft?: unknown }) => question.draft)
        .map((question: { draft: { value: unknown } }) => question.draft.value);
    await until(
      () => values().length === 20 && values().every((value: unknown) => value === 49),
      "the last answer of every question",
      8000,
    );
    await board.close();
  });
});

describe("T-4: the controls stay where the user aimed", () => {
  test("T-4: on a short viewport, a page withdrawing an answer does not move Decline, Postpone or Send", async () => {
    const ids = ["q0", "q1", "q2"];
    const file = world.session.copyPage("short.html", `${import.meta.dir}/pages/probe.html`);
    const ask = await world.session.ask({
      askId: "t4-short-1",
      questions: ids.map((id) => ({ id, title: `Question ${id}` })),
      pages: [{ file, questions: ids }],
    });
    const board = await Board.open(world, ask);
    await board.page.setViewportSize({ width: 900, height: 600 });
    const frame = await board.pageFrame("q0");
    for (const id of ids) {
      await post(frame, {
        askstage: 1,
        type: "answer",
        question: id,
        value: { note: `the value of ${id} `.repeat(20) },
        summary: `Answer for ${id}`,
      });
      await until(() => board.draftOf(id), `the draft of ${id}`);
    }
    await until(
      async () => (await board.page.locator('[data-shell="row"]').count()) === 3,
      "three rows",
    );
    // The user opens one value view: the bar grows.
    await board.row("q1").locator("summary").click();
    await sleep(300);
    const boxes = async () => ({
      decline: await board.part("decline").boundingBox(),
      postpone: await board.part("postpone").boundingBox(),
      send: await board.part("send").boundingBox(),
    });
    const before = await boxes();
    expect(before.decline).not.toBeNull();

    // The page withdraws one answer: the row goes, and the controls stay where they were.
    await post(frame, { askstage: 1, type: "answer", question: "q2", value: null });
    await until(() => board.draftOf("q2") === undefined, "the withdrawal to reach the session");
    await until(
      async () => (await board.page.locator('[data-shell="row"]').count()) === 2,
      "two rows",
    );
    await sleep(300);
    expect(await boxes()).toEqual(before);
    await board.close();
  });
});
