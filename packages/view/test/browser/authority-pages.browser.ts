// Claims D6, D7 and D10 of the page contract (docs/page-contract.md, sections 5.4, 5.5 and 9), and the
// shell's two duties around a page's frame (section 5.1: "the page did not start"; section 5.5: a
// frame that navigates is offered a reload), against the real session process and shell in Chromium.

import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { join } from "node:path";
import {
  activationLapsed,
  Board,
  newAsk,
  post,
  postBare,
  probe,
  shellSaid,
  sleep,
  startWorld,
  stopWorld,
  until,
  type World,
} from "./harness.ts";
import { PAGES_FOLDER } from "./session.ts";

let world: World;
beforeAll(async () => {
  world = await startWorld();
});
afterAll(async () => {
  await stopWorld(world);
});

const DELIVERY = `${PAGES_FOLDER}/delivery.html`;
const PROBE = `${PAGES_FOLDER}/probe.html`;

const answer = (value: unknown, summary = "an answer") => ({
  askstage: 1,
  type: "answer",
  question: "rollout",
  value,
  summary,
});

describe("D6: closing", () => {
  test("D6: after the agent closes, later answers of the page are ignored and unsent answers are discarded", async () => {
    const ask = await newAsk(world, "d6-agent");
    const board = await Board.open(world, ask);
    const frame = await board.pageFrame("rollout");
    await post(frame, answer(1, "unsent"));
    await until(() => board.draftOf("rollout"), "the draft");
    await world.session.update(ask.askId, [{ action: "close", reason: "I have what I need." }]);
    await board.part("notice").waitFor({ state: "visible" });
    await until(
      async () => (await shellSaid(frame)).some((message) => message.type === "closed"),
      "closed to reach the page",
    );
    const before = (await board.refused()).count;
    await postBare(frame, answer(2, "after closing"));
    await board.refusedCount(before + 1);
    expect((await board.refused()).reasons).toContain("closed");
    expect(board.sent("draft")).toBe(1);
    const collected = await world.session.collect(ask);
    expect(collected.state).toBe("closed");
    expect(collected.events).toEqual([]);
    await board.close();
  });

  test("D6: the user closes the ask from the shell: the page is told and the agent's collect says so", async () => {
    const ask = await newAsk(world, "d6-user");
    const board = await Board.open(world, ask);
    const frame = await board.pageFrame("rollout");
    await board.part("close").click();
    await board.part("notice").waitFor({ state: "visible" });
    expect(await board.text("notice")).toContain("You closed this session");
    const told = await until(
      async () => (await shellSaid(frame)).find((message) => message.type === "closed"),
      "closed to reach the page",
    );
    expect(told).toMatchObject({ askstage: 1, type: "closed", by: "user" });
    // A later answer of the page is ignored.
    const before = (await board.refused()).count;
    await postBare(frame, answer(1, "after closing"));
    await board.refusedCount(before + 1);
    expect((await board.refused()).reasons).toContain("closed");
    expect(board.sent("draft")).toBe(0);
    const { events } = await world.session.collect(ask);
    expect(events).toHaveLength(1);
    expect(events[0]).toMatchObject({ type: "closed", by: "user" });
    expect(events[0].unanswered).toHaveLength(4);
    await board.close();
  });
});

describe("D7: a rewritten page", () => {
  test("D7: a rewritten page reloads at a new revision and gets its answers back through state", async () => {
    const source = await Bun.file(join(import.meta.dir, "pages", "delivery.html")).text();
    const file = world.session.writePage("rewrite.html", source);
    const ask = await world.session.ask({
      askId: "rewrite-1",
      questions: [
        { id: "guarantee", title: "Delivery guarantee" },
        { id: "retries", title: "Retry policy" },
      ],
      pages: [{ file, questions: ["guarantee", "retries"] }],
    });
    const board = await Board.open(world, ask);
    const first = await board.pageFrame("guarantee");
    await first.click('[data-guarantee="At least once"]');
    await until(() => board.draftOf("guarantee"), "the draft of guarantee");
    // A slider's move is not an answer: the page's Confirm is, on a new act of the user.
    await first.fill("#attempts", "7");
    await activationLapsed(board.page);
    await first.click("#confirm-retries");
    await until(() => board.draftOf("retries"), "the draft of retries");

    world.session.writePage("rewrite.html", source.replace("Revision A", "Revision B"));
    await world.session.update(ask.askId, [
      { action: "page", file, questions: ["guarantee", "retries"] },
      { action: "reply", text: "Done: the page is rewritten." },
    ]);
    await until(
      async () => (await board.text("page-head")).includes("revision 2"),
      "revision 2 to be shown",
    );
    const second = await until(async () => {
      const frame = board.frames()[0];
      if (frame === undefined || frame === first) return undefined;
      const told = await shellSaid(frame).catch(() => []);
      return told.some((message) => message.type === "state") ? frame : undefined;
    }, "the new frame to be ready");
    await second.waitForFunction(
      () =>
        document.querySelector('[data-guarantee="At least once"]')?.getAttribute("aria-pressed") ===
        "true",
    );
    const restored = await second.evaluate(() => ({
      revision: document.getElementById("revision")?.textContent,
      attempts: (document.getElementById("attempts") as HTMLInputElement).value,
    }));
    expect(restored).toEqual({ revision: "Revision B", attempts: "7" });
    // The review marks both answers as made by an earlier version of the page.
    await board.openReview();
    const origins = await board.page.evaluate(() =>
      [...document.querySelectorAll('[data-shell="origin"]')].map(
        (node) => (node as HTMLElement).title,
      ),
    );
    await board.closeReview();
    expect(origins).toHaveLength(2);
    for (const text of origins) expect(text).toContain("earlier version of the page");

    await board.clickSend();
    await second.waitForFunction(() =>
      document.getElementById("q-guarantee")?.hasAttribute("data-readonly"),
    );
    const { events } = await world.session.collect(ask);
    expect(events).toHaveLength(2);
    expect(events.map((event: { summary: string }) => event.summary)).toContain(
      "Exponential from 1 s, 7 attempts",
    );
    for (const event of events) expect(event.page).toEqual({ file, rev: 1 });
    await board.close();
  });
});

describe("D10: an unsent answer does not outlive a change to its question", () => {
  const draft = (
    board: Board,
    questionId: string,
    value: unknown,
    extra: Record<string, unknown>,
  ) =>
    board.request({
      type: "draft",
      questionId,
      wording: 1,
      value,
      summary: `draft of ${questionId}`,
      ...extra,
    });
  const held = (board: Board) =>
    Object.fromEntries(
      board
        .lastState()
        .questions.filter((question: { draft?: unknown }) => question.draft)
        .map((question: { id: string; draft: unknown }) => [question.id, question.draft]),
    ) as Record<string, { outdated?: boolean }>;
  const heldIds = (board: Board) => Object.keys(held(board)).sort().join();

  test("D10: a reworded question loses its unsent answer, the plain form on screen is redrawn, and an earlier wording is refused", async () => {
    const ask = await newAsk(world, "d10-wording");
    const board = await Board.open(world, ask);
    await draft(board, "rollout", 1, { page: { file: PROBE, rev: 1 } });
    await draft(board, "guarantee", "At least once", { page: { file: DELIVERY, rev: 1 } });
    await draft(board, "retries", { attempts: 3 }, { page: { file: DELIVERY, rev: 1 } });
    await draft(board, "retention", { options: ["d7"], text: "" }, {});
    expect(heldIds(board)).toBe("guarantee,retention,retries,rollout");

    // The plain form is on screen, with no answer of its own, when the agent rewords it.
    await board.select("retention");
    await board.page.waitForSelector('[data-option="d7"]');
    const before = await board.page.textContent('[data-option="d7"]');
    await world.session.update(ask.askId, [
      { action: "change", questionId: "rollout", title: "Rollout order, by region" },
      {
        action: "change",
        questionId: "retention",
        plain: { text: "How long?", options: [{ id: "d7", label: "7 years" }] },
      },
    ]);
    await until(
      () => heldIds(board) === "guarantee,retries",
      "the reworded questions to lose their drafts",
    );
    await board.page.waitForFunction(() =>
      document.querySelector('[data-option="d7"]')?.textContent?.includes("7 years"),
    );
    expect(before).toContain("7 days");
    const earlier = await draft(board, "retention", { options: ["d7"], text: "" }, {});
    expect(earlier).toMatchObject({ type: "refused", reason: "outdated-question" });
    const current = await board.request({
      type: "draft",
      questionId: "retention",
      wording: 2,
      value: { options: ["d7"], text: "" },
      summary: "7 years",
    });
    expect(current.type).toBe("done");
    await board.close();
  });

  test("D10: moving a question to another page drops its answer; the page left is marked, and a frame of an earlier revision is refused", async () => {
    const ask = await newAsk(world, "d10-move");
    const board = await Board.open(world, ask);
    await draft(board, "guarantee", "At least once", { page: { file: DELIVERY, rev: 1 } });
    await draft(board, "retries", { attempts: 3 }, { page: { file: DELIVERY, rev: 1 } });
    await world.session.update(ask.askId, [
      { action: "page", file: DELIVERY, questions: ["retries"] },
      { action: "page", file: PROBE, questions: ["rollout", "guarantee"] },
    ]);
    await until(() => heldIds(board) === "retries", "the moved question to lose its draft");
    await until(() => held(board).retries?.outdated === true, "the earlier revision to be marked");

    const outdated = await draft(
      board,
      "retries",
      { attempts: 4 },
      { page: { file: DELIVERY, rev: 1 } },
    );
    expect(outdated).toMatchObject({ type: "refused", reason: "outdated-page" });
    const current = await draft(
      board,
      "retries",
      { attempts: 4 },
      { page: { file: DELIVERY, rev: 2 } },
    );
    expect(current.type).toBe("done");
    await until(() => held(board).retries?.outdated !== true, "the mark to go");
    await board.close();
  });

  test("D10: a page given another file's only question is gone, and an answer that names it is refused", async () => {
    const other = world.session.copyPage(
      "other.html",
      join(import.meta.dir, "pages", "probe.html"),
    );
    const ask = await newAsk(world, "d10-takeover");
    const board = await Board.open(world, ask);
    await world.session.update(ask.askId, [
      { action: "page", file: other, questions: ["rollout"] },
    ]);
    await until(
      () => board.lastDocument().pages.some((page: { file: string }) => page.file === other),
      "the other file to be a page",
    );
    expect(board.lastDocument().pages.map((page: { file: string }) => page.file)).not.toContain(
      PROBE,
    );
    const removed = await draft(board, "rollout", "from the removed page", {
      page: { file: PROBE, rev: 1 },
    });
    const right = await draft(board, "rollout", "from the new page", {
      page: { file: other, rev: 1 },
    });
    expect(removed).toMatchObject({ type: "refused", reason: "outdated-page" });
    expect(right.type).toBe("done");
    await board.close();
  });

  test("D10: once the board shows a new revision of a page, the earlier frame is no longer heard, also while the new one loads", async () => {
    const ask = await newAsk(world, "d10-frame");
    const board = await Board.open(world, ask);
    const stale = await board.pageFrame("rollout");
    // The new revision's ticket is held back, so the shell is still waiting for it.
    board.hold("issued");
    const before = (await board.refused()).count;
    await world.session.update(ask.askId, [
      { action: "page", file: PROBE, questions: ["rollout"] },
    ]);
    await until(
      () =>
        board.lastDocument().pages.find((page: { file: string }) => page.file === PROBE)?.rev === 2,
      "the board to show revision 2",
    );
    await post(stale, answer("from the replaced frame", "stale"));
    await board.refusedCount(before + 1);
    expect((await board.refused()).reasons).toContain("outdated-page");
    expect(board.draftOf("rollout")).toBeUndefined();
    board.release();
    await board.close();
  });
});

describe("the shell's duties around a page's frame", () => {
  test("the page did not start: a page that never says ready is reported after the shell's wait, with an offer to load it again", async () => {
    const file = `${PAGES_FOLDER}/silent.html`;
    const ask = await world.session.ask({
      askId: "silent-1",
      questions: [{ id: "q", title: "A page that is silent" }],
      pages: [{ file, questions: ["q"] }],
    });
    const board = await Board.open(world, ask);
    expect(await board.shown("page-trouble")).toBe(false);
    // The shell waits 10 s for `ready` (READY_TIMEOUT_MS): the wait here is the real one.
    await until(
      () => board.shown("page-trouble"),
      "the page to be reported as not started",
      20_000,
    );
    expect(await board.text("page-trouble")).toContain("The page did not start");
    expect(await board.part("reload").isVisible()).toBe(true);
    await board.close();
  }, 60_000);

  test("after a frame navigates, a reload is offered and works", async () => {
    const ask = await newAsk(world, "navigated");
    const board = await Board.open(world, ask);
    const frame = await board.pageFrame("rollout");
    // The page reloads itself: its ticket was spent, so the second load shows nothing.
    await probe(frame, "env");
    await frame.evaluate(() => location.reload()).catch(() => "navigated away");
    await until(() => board.shown("page-trouble"), "the shell to report the navigation");
    expect(await board.text("page-trouble")).toContain("reloaded or tried to go elsewhere");
    // What the dead frame posts is no longer heard.
    await sleep(200);
    await board.part("reload").click();
    const fresh = await board.readyFrame("rollout");
    expect(fresh).not.toBe(frame);
    expect(await board.shown("page-trouble")).toBe(false);
    // The new frame is the page again: it works and its answers reach the session.
    await post(fresh, answer("after the reload", "after the reload"));
    await until(() => board.draftOf("rollout"), "the draft from the reloaded page");
    expect(board.draftOf("rollout")?.value).toBe("after the reload");
    await board.close();
  });

  test("T-5: what a frame queued and the shell had not passed on is dropped when the frame navigates", async () => {
    const ids = Array.from({ length: 20 }, (_, index) => `q${index}`);
    const file = world.session.copyPage(
      "queued.html",
      join(import.meta.dir, "pages", "probe.html"),
    );
    const ask = await world.session.ask({
      askId: "queued-1",
      questions: ids.map((id) => ({ id, title: `Question ${id}` })),
      pages: [{ file, questions: ids }],
    });
    const board = await Board.open(world, ask);
    const frame = await board.pageFrame("q0");
    // Twenty answers queue behind the trickle (one every 150 ms), then the frame reloads itself.
    await frame
      .evaluate((questions) => {
        for (const question of questions)
          parent.postMessage(
            { askstage: 1, type: "answer", question, value: 1, summary: "queued" },
            "*",
          );
        location.reload();
      }, ids)
      .catch(() => "navigated away");
    await until(() => board.shown("page-trouble"), "the shell to report the navigation");
    const atNavigation = board.sent("draft");
    await sleep(1500);
    expect(board.sent("draft")).toBe(atNavigation);
    expect(atNavigation).toBeLessThan(ids.length);
    await board.close();
  });
});
