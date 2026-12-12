// Claims D8 and D9 of the page contract (docs/page-contract.md, section 5.2; docs/threat-model.md, T-4
// and T-5): "Send" sends what the review shows, and a page that floods the shell stalls only its
// own Send. D11 is in authority.browser.ts.

import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import {
  Board,
  newAsk,
  postBare,
  probe,
  reachedOverNetwork,
  sleep,
  startWorld,
  stopWorld,
  until,
  userAct,
  type World,
} from "./harness.ts";

let world: World;
beforeAll(async () => {
  world = await startWorld();
});
afterAll(async () => {
  await stopWorld(world);
});

// The words of the mark; its whole sentence is its title and its accessible name.
const CHANGED = "changed · read again";

async function openProbe(label: string) {
  const ask = await newAsk(world, label);
  const board = await Board.open(world, ask);
  return { ask, board, frame: await board.pageFrame("rollout") };
}

/** The rollout row's marks and value as the review shows them; the review is closed again after. */
// The row's marks as text: the origin's word and the "changed" tag, which sits after the title.
const marksOf = async (row: ReturnType<Board["row"]>) =>
  (await row.locator('[data-shell="origin"], [data-shell="mark"]').allTextContents()).join(" ");

async function rowOf(board: Board) {
  await board.openReview();
  const row = board.row("rollout");
  const read = {
    open: await row
      .locator('[data-shell="value"]')
      .evaluate((node) => (node as HTMLDetailsElement).open),
    marks: await marksOf(row),
    value: (await row.locator('[data-shell="value-text"]').textContent()) ?? "",
  };
  await board.part("list-cancel").click();
  await board.page.locator('[data-shell="list-dialog"]').waitFor({ state: "detached" });
  return read;
}

describe("D8: Send sends what the review shows", () => {
  test("D8: a page cannot swap an answer under the click: the second of the opening, the answer left out, the marks and a stale Send", async () => {
    // The page's answers are the session's drafts changing under the shell: this claim is the shell's hold, marks
    // and stale Send, which do not depend on how the answer came. That a page's answer needs the user's act is
    // D12; the review is a modal dialog, under which the page's frame takes no input, so a page's answer could not be made in it either.
    const SUMMARY = "Keep the customer data";
    const { ask, board } = await openProbe("d8");
    const sentSoFar = async () => (await world.session.collect(ask)).events.length;
    const draftNumber = () => board.draftOf("rollout")?.number;

    // A page hands over an answer: for the next second it is left out of a review and named, and
    // the review has nothing to send.
    await board.draft("rollout", "keep", SUMMARY);
    await until(async () => draftNumber() !== undefined, "the draft");
    await board.openReview({ leftOut: true });
    const held = await board.part("list-held").textContent();
    expect(held).toContain("a page changed them a moment ago");
    expect(await board.part("list-send").isDisabled()).toBe(true);
    await board.part("list-cancel").click();
    await board.page.locator('[data-shell="list-dialog"]').waitFor({ state: "detached" });
    expect(await sentSoFar()).toBe(0);

    // The user opens the review, reads the value, and the page swaps it under the same summary
    // while the review is open: the click names the answer the user was shown, and the session
    // refuses it as stale.
    await board.openReview();
    const row = board.row("rollout");
    await row.locator("summary").click();
    expect(await row.locator('[data-shell="value-text"]').textContent()).toContain("keep");
    const first = draftNumber();
    await board.draft("rollout", "delete", SUMMARY);
    await until(async () => draftNumber() !== first, "the swapped draft");
    await board.waitSendFree();
    await board.part("list-send").click();
    await until(
      async () => (await board.text("send-note")).includes("an answer changed while the review"),
      "the notice of the stale Send",
    );
    expect(await sentSoFar()).toBe(0);
    // A Send that names the answer the user was shown first is refused whole: it changed since.
    const stale = await board.request({
      type: "send",
      answers: [{ questionId: "rollout", draft: first }],
    });
    expect(stale).toMatchObject({ type: "refused", reason: "stale" });

    // The mark lasts until the user looks again, not until the hold ends.
    await sleep(1200);
    const afterSwap = await rowOf(board);
    expect(afterSwap.marks).toContain(CHANGED);
    expect(afterSwap.open).toBe(false);

    // The page withdraws its answer and hands over another: the record outlives the row.
    await board.draft("rollout", null);
    await until(async () => draftNumber() === undefined, "the withdrawal");
    await sleep(300);
    await board.draft("rollout", "wipe", SUMMARY);
    await until(async () => board.draftOf("rollout")?.value === "wipe", "the new answer");
    await sleep(1200);
    expect((await rowOf(board)).marks).toContain(CHANGED);
    // The user goes to another page and comes back.
    await board.pageFrame("guarantee");
    await board.pageFrame("rollout");
    await sleep(1200);
    expect((await rowOf(board)).marks).toContain(CHANGED);
    expect(await sentSoFar()).toBe(0);

    // The user reads the new value; the review does not change while it is open, so the mark goes
    // the next time it opens, and the click sends the value that review shows.
    await board.openReview();
    await board.row("rollout").locator("summary").click();
    expect(await board.row("rollout").locator('[data-shell="value-text"]').textContent()).toContain(
      "wipe",
    );
    await board.part("list-cancel").click();
    await board.page.locator('[data-shell="list-dialog"]').waitFor({ state: "detached" });
    await board.openReview();
    expect(await marksOf(board.row("rollout"))).not.toContain(CHANGED);
    await board.waitSendFree();
    await board.part("list-send").click();
    await until(
      () =>
        board.lastState().questions.find((q: { id: string }) => q.id === "rollout")?.status ===
        "answered",
      "the question answered",
    );
    const sent = (await world.session.collect(ask)).events;
    expect(sent).toHaveLength(1);
    expect(sent[0].value).toBe("wipe");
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
    // The state that carries the draft follows the reply.
    const number = await until(
      () => board.draftOf("retention")?.number,
      "the draft in the board's state",
    );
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
  // The shell takes one answer for each question for each act of the user (page contract, 5.2): a flood
  // from one click is one answer to each question taken and the rest refused, at one refusal each.
  test("D9: 200 answers in one go from one click: the first is taken, one request is made, the rest are refused", async () => {
    const { board, frame } = await openProbe("d9");
    await userAct(frame);
    await probe(frame, "flood", 200);
    await board.refusedCount(199);
    await sleep(600);
    expect(board.sent("draft")).toBeLessThanOrEqual(3);
    expect(board.draftOf("rollout")?.value).toBe(0);
    expect((await board.refused()).reasons).toEqual(["repeated-answer"]);
    await board.close();
  });

  test("D9: a flood stalls only the page's own Send: Postpone stays usable, and the review leaves the flooding answer out", async () => {
    const { ask, board, frame } = await openProbe("d9-controls");
    const before = board.sent("draft");
    // A flood from a page has no act of the user behind it, and the shell refuses every message of it
    // (D12): the answer the session holds changes by its own request, while the flood runs.
    const flooding = probe(frame, "floodFor", 1500);
    await sleep(700);
    // The answer the session holds changes as the flood runs: the review names it as left out and has
    // nothing to send.
    await board.draft("rollout", "held", "Keep the customer data");
    await board.openReview({ leftOut: true });
    expect(await board.part("list-held").isVisible()).toBe(true);
    expect(await board.part("list-send").isDisabled()).toBe(true);
    await board.part("list-cancel").click();
    await board.page.locator('[data-shell="list-dialog"]').waitFor({ state: "detached" });
    const during = await board.page.evaluate(() =>
      Object.fromEntries(
        ["postpone", "decline", "close"].map((name) => [
          name,
          (document.querySelector(`[data-shell="${name}"]`) as HTMLButtonElement).disabled,
        ]),
      ),
    );
    await board.command("postpone");
    const posted: number = await flooding;
    await sleep(400);
    const trickle = board.sent("draft") - before;
    expect(posted).toBeGreaterThan(100);
    expect(trickle).toBeLessThanOrEqual(15);
    expect(during).toEqual({ postpone: false, decline: false, close: false });
    // The click on Postpone reached the session although the page was flooding.
    const events = (await world.session.collect(ask)).events;
    expect(events.map((event: { type: string }) => event.type)).toEqual(["postponed"]);
    await board.close();
  });

  test("D9: a page that covers 20 questions and posts 1,000 answers from one click makes a few requests at a time, and each question holds its first answer", async () => {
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
    await userAct(frame);
    await probe(frame, "floodMany", ids, 50);
    await board.refusedCount(980);
    await sleep(1200);
    expect(board.sent("draft") - before).toBeLessThanOrEqual(10);
    const values = () =>
      board
        .lastState()
        .questions.filter((question: { draft?: unknown }) => question.draft)
        .map((question: { draft: { value: unknown } }) => question.draft.value);
    // One click gives each question its first answer (the page's own to every one of them): the rest
    // of the 1,000 are refused, and the answers reach the session at the trickle's pace.
    await until(
      () => values().length === 20 && values().every((value: unknown) => value === 0),
      "the first answer of every question",
      8000,
    );
    await board.close();
  });
});

describe("T-4: the controls stay where the user aimed", () => {
  const post1 = (question: string, value: unknown, summary = "an answer") => ({
    askstage: 1,
    type: "answer",
    question,
    value,
    summary,
  });
  // The controls that send, postpone, decline and close, with the review closed (EXPERIENCE.md, section 1).
  const CONTROLS = ["postpone", "decline", "close", "help", "send-all"] as const;
  const boxOf = async (board: Board) =>
    Object.fromEntries(
      await Promise.all(
        CONTROLS.map(async (name) => [name, await board.part(name).boundingBox()] as const),
      ),
    );

  test("T-4: at 360x420, over the network, the header's controls and the head line's commands are in view and do not move while a page fills the board, refuses messages and withdraws answers", async () => {
    const ids = Array.from({ length: 12 }, (_, index) => `q${index}`);
    const file = world.session.copyPage("short-t4.html", `${import.meta.dir}/pages/probe.html`);
    const ask = await world.session.ask({
      askId: "t4-small-1",
      questions: ids.map((id) => ({ id, title: `Question ${id}` })),
      pages: [{ file, questions: [...ids] }],
    });
    const board = await Board.open(world, ask);
    const viewport = { width: 360, height: 420 };
    await board.page.setViewportSize(viewport);
    await reachedOverNetwork(board.page);
    const frame = await board.pageFrame("q0");
    const inWindow = (box: { x: number; y: number; width: number; height: number } | null) =>
      box !== null &&
      box.x >= 0 &&
      box.y >= 0 &&
      box.x + box.width <= viewport.width &&
      box.y + box.height <= viewport.height;
    const empty = await boxOf(board);
    for (const name of CONTROLS)
      expect([name, inWindow(empty[name] ?? null)]).toEqual([name, true]);

    // The page fills the board, and refuses messages: a long notice appears above the page, and the
    // head line's commands are the page frame's own: the frame gives way, they do not move out.
    for (const id of ids) await board.draft(id, { note: "value ".repeat(60) }, `Answer ${id}`);
    for (const message of ["text", { askstage: 2, type: "ready" }, post1("nobody", 1)]) {
      await postBare(frame, message);
    }
    await board.refusedCount(3);
    await sleep(400);
    const full = await boxOf(board);
    for (const name of CONTROLS) expect([name, inWindow(full[name] ?? null)]).toEqual([name, true]);
    // The header's controls do not move with the page; the commands, which sit in the frame, stay in
    // the window.
    expect(full.close).toEqual(empty.close);
    expect(full["send-all"]).toEqual(empty["send-all"]);
    expect(
      await board.part("main").evaluate((main) => main.scrollHeight - main.clientHeight),
    ).toBeLessThanOrEqual(1);

    // The review opens, and its Send is in the window at the same size.
    await board.openReview({ leftOut: true });
    expect(inWindow(await board.part("list-send").boundingBox())).toBe(true);
    expect(inWindow(await board.part("list-cancel").boundingBox())).toBe(true);
    await board.close();
  });
});

describe("T-5: a page that floods the shell with refused messages", () => {
  test("T-5: the notice of refusals is drawn once per burst, and its count is the whole burst's", async () => {
    const { board, frame } = await openProbe("t5");
    await board.page.evaluate(() => {
      const notice = document.querySelector('[data-shell="refused"]') as HTMLElement;
      const counted = { redraws: 0 };
      (globalThis as unknown as { redraws: typeof counted }).redraws = counted;
      new MutationObserver((records) => {
        counted.redraws += records.filter((record) => record.type === "childList").length;
      }).observe(notice, { childList: true });
    });
    const redraws = () =>
      board.page.evaluate(
        () => (globalThis as unknown as { redraws: { redraws: number } }).redraws.redraws,
      );
    await frame.evaluate(() => {
      for (let count = 0; count < 500; count++) parent.postMessage("not a message", "*");
    });
    expect(await board.refusedCount(500)).toEqual(["not-a-message"]);
    await sleep(500);
    // One burst, one redraw (a second only if the burst straddled the shell's gap).
    expect(await redraws()).toBeLessThanOrEqual(2);
    expect((await board.refused()).count).toBe(500);

    // A later burst is drawn again, once.
    const before = await redraws();
    await frame.evaluate(() => {
      for (let count = 0; count < 300; count++) parent.postMessage({ askstage: 2 }, "*");
    });
    await board.refusedCount(800);
    await sleep(500);
    expect((await redraws()) - before).toBeLessThanOrEqual(2);
    expect((await board.refused()).reasons).toEqual(["not-a-message", "wrong-version"]);
    await board.close();
  });
});
