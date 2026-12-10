// Claims D8 and D9 of the page contract (docs/page-contract.md, section 5.2; docs/threat-model.md, T-4
// and T-5): "Send" sends what the answers drawer shows, and a page that floods the shell stalls only its
// own Send. D11 is in authority.browser.ts.

import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import {
  Board,
  newAsk,
  post,
  probe,
  reachedOverNetwork,
  sleep,
  startWorld,
  stopWorld,
  until,
  type World,
} from "./harness.ts";

/** The largest size a token file may give each space token (DESIGN.md, section 3). */
const SPACE_TOKEN_MAX = ["6px", "12px", "18px", "24px", "30px", "36px"];
/** The least height the drawer's cards keep while Send shows: a mark and the first line. */
const ROWS_MIN_PX = 24;
/** The controls that send, postpone, decline and close, with the drawer pinned (EXPERIENCE.md, section 1). */
const CONTROLS = [
  "decline",
  "postpone",
  "send",
  "drawer-pin",
  "drawer-close",
  "close",
  "help",
  "send-all",
] as const;
/**
 * What the page keeps (#47), measured. With the bar full (12 rows, an open value, the refused
 * notice and the note of a held click) the shell's own floor for the page with its head is
 * `min(120px, 20vh)`, 84 px at 420 px high, and the frame under the head keeps 46 px. With the bar
 * empty the page keeps 189 px (213 on this machine) at 360x420 over the network, and its frame 151;
 * with the faces of CI's runner, whose header is taller, it keeps 151 px there, and 65 px with the
 * bar full: the page has no floor of its own, and is what loses room when the rest does not fit.
 * The header's second row under 1440 px wide (DESIGN.md, section 6) takes about 36 px from the tall
 * windows, so their empty-bar floors are 40 px lower than the one-row header's; from 1440 px wide
 * the header is one row again and the tall windows keep the one-row floors (240 and 190), so a
 * header that grew a row there cannot take the page's height unnoticed. The floors are under what
 * every machine measured.
 */
const PAGE_FLOORS = {
  empty: { short: { page: 140, body: 100 }, tall: { page: 200, body: 150 } },
  full: { short: { page: 56, body: 20 }, tall: { page: 100, body: 0 } },
} as const;
/** The empty bar's floors in a window 1440 px wide or more, where the header is one row. */
const ONE_ROW_FLOORS = { page: 240, body: 190 } as const;
const pageFloors = (at: "empty" | "full", width: number, height: number) =>
  at === "empty" && width >= 1440 && height > 420
    ? ONE_ROW_FLOORS
    : PAGE_FLOORS[at][height <= 420 ? "short" : "tall"];

type Box = { x: number; y: number; width: number; height: number };
const wholeInWindow = (box: Box | null, viewport: { width: number; height: number }) =>
  box !== null &&
  box.x >= 0 &&
  box.y >= 0 &&
  box.x + box.width <= viewport.width &&
  box.y + box.height <= viewport.height;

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

// The words of the mark; its whole sentence is its title and its accessible name.
const CHANGED = "changed · read again";

async function openProbe(label: string) {
  const ask = await newAsk(world, label);
  const board = await Board.open(world, ask);
  return { ask, board, frame: await board.pageFrame("rollout") };
}

/** The rollout row's marks, value view and whether the value view is open. */
async function rowOf(board: Board) {
  // The value view is in the card of a pinned drawer.
  await board.pinDrawer();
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
    const free = () => board.waitSendFree();
    const sentSoFar = async () => (await world.session.collect(ask)).events.length;

    // The drawer is pinned and its second is over. A page hands over an answer: for the next second
    // Send sends nothing, and a click says so.
    await board.pinDrawer();
    await until(
      () => board.drawerFree(),
      "the drawer's second to end",
      10_000,
      () => board.drawerState(),
    );
    await post(frame, answer("keep"));
    await row.waitFor();
    const heldAtFirst = await board.sendHeld();
    await board.clickNow("send");
    await until(
      async () => (await board.text("send-note")).includes("a moment ago"),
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
    // Another page closed the drawer: it is pinned again to read the card.
    await row.waitFor({ state: "attached" });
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
    // The drawer is pinned, and its second is over, before the page floods the shell.
    await board.pinDrawer();
    await until(
      () => board.drawerFree(),
      "the drawer's second to end",
      10_000,
      () => board.drawerState(),
    );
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
  const ids = Array.from({ length: 12 }, (_, index) => `q${index}`);
  const post1 = (question: string, value: unknown, summary = "an answer") => ({
    askstage: 1,
    type: "answer",
    question,
    value,
    summary,
  });

  // The same run in each form the look gives the board: the rail; the strip, with titles as long
  // as an agent may write them; and a project token file that sets every space to its largest.
  const tokenFile = () => join(world.session.project, ".askstage", "tokens.json");
  const widest = Object.fromEntries(
    [1, 2, 3, 4, 5, 6].map((step) => [`space-${step}`, SPACE_TOKEN_MAX[step - 1]]),
  );
  const forms = [
    { form: "rail", ids, title: (id: string) => `Question ${id}`, tokens: undefined },
    {
      form: "strip",
      ids: ids.slice(0, 6),
      title: (id: string) => `Question ${id} ${"with a long title ".repeat(10)}`,
      tokens: undefined,
    },
    {
      form: "rail with the widest spacing",
      ids,
      title: (id: string) => `Question ${id}`,
      tokens: widest,
    },
  ] as const;
  // Each size on this machine and with the root marked as reached over the network, whose notice
  // takes a row of the header (docs/shell-seams.md, Layout rule).
  const cases = forms.flatMap((each) =>
    [
      { width: 1440, height: 800 },
      { width: 1440, height: 600 },
      { width: 1280, height: 800 },
      { width: 1280, height: 600 },
      { width: 900, height: 420 },
      { width: 700, height: 420 },
      { width: 480, height: 420 },
      { width: 360, height: 420 },
    ].flatMap((viewport) =>
      (["loopback", "lan"] as const).map((network) => ({ ...each, viewport, network })),
    ),
  );
  /** The list's form at a width: under 480 px it is the strip, whatever is kept. */
  const expectedList = (form: string, width: number) =>
    form === "strip" || width < 480 ? "strip" : "rail";

  for (const { form, ids, title, tokens, viewport, network } of cases) {
    const slug = `${form.replaceAll(" ", "-")}-${viewport.width}-${viewport.height}-${network}`;
    test(`T-4: as ${form} at ${viewport.width}x${viewport.height} on ${network}, Decline, Postpone, Send and the header's controls stay put and in view while a page fills the bar, refuses messages and withdraws answers`, async () => {
      if (tokens === undefined) rmSync(tokenFile(), { force: true });
      else {
        mkdirSync(join(world.session.project, ".askstage"), { recursive: true });
        writeFileSync(tokenFile(), JSON.stringify({ tokens }));
      }
      const file = world.session.copyPage(
        `short-${slug}.html`,
        `${import.meta.dir}/pages/probe.html`,
      );
      const ask = await world.session.ask({
        askId: `t4-${slug}-1`,
        questions: ids.map((id) => ({ id, title: title(id) })),
        pages: [{ file, questions: [...ids] }],
      });
      const board = await Board.open(world, ask);
      await board.page.setViewportSize(viewport);
      if (network === "lan") await reachedOverNetwork(board.page);
      // The window's change reaches the script as an event, a frame later.
      await until(
        async () =>
          (await board.page.evaluate(() => document.documentElement.getAttribute("data-list"))) ===
          expectedList(form, viewport.width),
        `the list as the ${expectedList(form, viewport.width)}`,
      );
      const frame = await board.pageFrame("q0");
      // Decline, Postpone and Send keep their whole rectangles: the grid gives Send a width that no
      // label ("Send these 12 answers") changes.
      const boxes = async () => {
        return {
          decline: await board.part("decline").boundingBox(),
          postpone: await board.part("postpone").boundingBox(),
          send: await board.part("send").boundingBox(),
          // The header's controls: Close cannot be taken back, and "Send n answers" beside it
          // counts what a page hands over. Neither moves, whatever the count (T-4).
          close: await board.part("close").boundingBox(),
          sendAll: await board.part("send-all").boundingBox(),
          help: await board.part("help").boundingBox(),
          // The header's "Chat" button, where the window is narrow enough for it to show.
          chat: (await board.part("chat-toggle").isVisible())
            ? await board.part("chat-toggle").boundingBox()
            : null,
        };
      };
      const rows = () => board.page.locator('[data-shell="row"]').count();
      const inView = (box: Box | null) => wholeInWindow(box, viewport);
      // Every control that sends, postpones, declines or closes is wholly inside the window, and
      // the main area does not scroll, so none of them is reached by scrolling (T-4).
      const expectControlsInView = async (at: "empty" | "full") => {
        for (const name of CONTROLS) {
          expect([at, name, inView(await board.part(name).boundingBox())]).toEqual([
            at,
            name,
            true,
          ]);
        }
        expect(
          await board.part("main").evaluate((main) => main.scrollHeight - main.clientHeight),
        ).toBeLessThanOrEqual(1);
        expect(
          await board.part("work").evaluate((work) => work.scrollWidth - work.clientWidth),
        ).toBeLessThanOrEqual(0);
        // The page keeps room to show: the frame's own height, and the page with its head.
        const heights = await board.page.evaluate(() => ({
          page: document.querySelector('[data-shell="page"]')?.getBoundingClientRect().height ?? 0,
          body:
            document.querySelector('[data-shell="page-body"]')?.getBoundingClientRect().height ?? 0,
        }));
        const floors = pageFloors(at, viewport.width, viewport.height);
        expect([at, "page", heights.page >= floors.page, heights.page]).toEqual([
          at,
          "page",
          true,
          heights.page,
        ]);
        expect([at, "body", heights.body >= floors.body, heights.body]).toEqual([
          at,
          "body",
          true,
          heights.body,
        ]);
      };

      // The drawer is pinned and empty: its head, a line and the commands.
      await board.pinDrawer();
      const empty = await boxes();
      await expectControlsInView("empty");

      // The page fills the drawer, with values long enough to make rows tall, and the user opens one.
      for (const id of ids) {
        await post(
          frame,
          post1(id, { note: `the value of ${id} `.repeat(30) }, `Answer for ${id}`),
        );
      }
      await until(async () => (await rows()) === ids.length, "a row for each answer", 15_000);
      await board.row("q3").locator("summary").click();
      // A long notice of refused messages, and the note of a click during the hold.
      for (const message of [
        "text",
        { askstage: 2, type: "ready" },
        { askstage: 1, type: "send" },
        post1("q1", 1, "one\ntwo"),
        post1("nobody", 1),
      ]) {
        await post(frame, message);
      }
      await board.refusedCount(5);
      await board.page.evaluate(() => {
        // A held click is answered with a note above the drawer's head: put the drawer in that state.
        (document.querySelector('[data-shell="send"]') as HTMLButtonElement).click();
      });
      await sleep(400);
      const full = await boxes();
      await expectControlsInView("full");
      expect(full).toEqual(empty);
      // What Send sends is in view with it: the rows keep room for a mark and a value.
      const shownRows = await board.part("rows").boundingBox();
      expect(shownRows?.height ?? 0).toBeGreaterThanOrEqual(ROWS_MIN_PX);

      // The page withdraws most of its answers: the rows go, the controls do not move.
      for (const id of ids.slice(2)) await post(frame, post1(id, null));
      await until(async () => (await rows()) === 2, "two rows", 15_000);
      await sleep(300);
      expect(await boxes()).toEqual(empty);
      await board.close();
      rmSync(tokenFile(), { force: true });
    });
  }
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
