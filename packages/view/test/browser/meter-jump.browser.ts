// Issue #91 on the real board (EXPERIENCE.md, section 1, "Progress" and "View"; DESIGN.md, "Menus
// and chosen values" and "Targets"; FR-9, FR-25): a click on a segment of the header's meter selects
// its question, and "Next question after Send", off by default and kept, moves the selection to the
// next question still to answer once a Send has left the question shown no longer open.

import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { Board, post, startWorld, stopWorld, until, type World } from "./harness.ts";
import { PAGES_FOLDER } from "./session.ts";

let world: World;
beforeAll(async () => {
  world = await startWorld();
});
afterAll(async () => {
  await stopWorld(world);
});

/** The preferences are kept by the session process, so a test starts from the defaults. */
const defaults = (board: Board) =>
  board.request({
    type: "preferences",
    set: { theme: "Neutral", mode: "system", list: "auto", animation: "on", advance: "off" },
  });

const plain = (id: string, topic?: string) => ({
  id,
  title: `Question ${id}`,
  ...(topic === undefined ? {} : { topic }),
  plain: { text: "Which?", options: [{ id: "a", label: "Yes", recommended: true }], free: true },
});

let count = 0;
const open = async (ids: readonly string[], topics: readonly (string | undefined)[] = []) => {
  count += 1;
  const ask = await world.session.ask({
    askId: `meter-${count}`,
    title: "Meter",
    questions: ids.map((id, index) => plain(id, topics[index])),
    pages: [],
  });
  const board = await Board.open(world, ask);
  await defaults(board);
  await board.page.setViewportSize({ width: 1280, height: 800 });
  return board;
};

const current = (board: Board): Promise<string | null> =>
  board.page.evaluate(
    () =>
      document
        .querySelector('[data-shell="question"][aria-current="true"]')
        ?.getAttribute("data-question") ?? null,
  );

const segment = (board: Board, id: string) =>
  board.page.locator(`[data-shell="progress-meter"] i[data-question="${id}"]`);

/** The user answers a plain question with its one option and sends it from the answers drawer. */
const answerAndSend = async (board: Board, id: string) => {
  await board.select(id);
  await board.page.click('[data-shell="plain-options"] .as-option');
  await until(async () => board.draftOf(id) !== undefined, `the draft of ${id}`);
  await board.clickSend();
  await until(
    async () =>
      board.lastState().questions.find((q: { id: string }) => q.id === id)?.status === "answered",
    `${id} to be sent`,
  );
};

const turnOn = async (board: Board) => {
  await board.part("view").click();
  expect(await board.part("advance").getAttribute("aria-checked")).toBe("false");
  await board.part("advance").click();
  await until(
    async () => (await board.part("advance").getAttribute("aria-checked")) === "true",
    "the switch to show on",
  );
  expect(board.up.filter((m) => m.type === "preferences").at(-1)?.set).toEqual({ advance: "on" });
  await board.page.keyboard.press("Escape");
};

describe("a segment of the meter", () => {
  test("selects its question, as the list does, in the list's order", async () => {
    const board = await open(["a", "b", "c", "d"], ["X", "Y", "X", "Y"]);
    expect(await current(board)).toBe("a");
    // The list, and the meter, run a, c, b, d.
    const ids = await board.page.evaluate(() =>
      [...document.querySelectorAll('[data-shell="progress-meter"] i')].map((i) =>
        i.getAttribute("data-question"),
      ),
    );
    expect(ids).toEqual(["a", "c", "b", "d"]);
    await segment(board, "c").click();
    expect(await current(board)).toBe("c");
    await segment(board, "d").click();
    expect(await current(board)).toBe("d");
    await board.close();
  });

  test("is a pointer's shortcut: no stop of the Tab key, a click area of 24 px or more", async () => {
    const board = await open(["a", "b", "c"]);
    const stops = await board.page.evaluate(() => {
      const meter = document.querySelector('[data-shell="progress-meter"]');
      return [...(meter?.querySelectorAll("*") ?? [])].filter(
        (node) => (node as HTMLElement).tabIndex >= 0,
      ).length;
    });
    expect(stops).toBe(0);
    // Tab from the title through the header never rests on a segment.
    await board.page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
    for (let step = 0; step < 6; step += 1) {
      await board.page.keyboard.press("Tab");
      expect(
        await board.page.evaluate(
          () => document.activeElement?.closest('[data-shell="progress-meter"]') !== null,
        ),
      ).toBe(false);
    }
    const box = await segment(board, "b").boundingBox();
    if (box === null) throw new Error("no segment");
    const x = box.x + box.width / 2;
    const y = box.y + box.height / 2;
    // 11 px above and below the middle of a 10 px segment is inside a 24 px row; both reach it.
    for (const dy of [-11, 11]) {
      const hit = await board.page.evaluate(
        ([px, py]) =>
          document.elementFromPoint(px as number, py as number)?.getAttribute("data-question"),
        [x, y + dy],
      );
      expect(hit).toBe("b");
    }
    await board.page.mouse.click(x, y - 10);
    expect(await current(board)).toBe("b");
    // The segment's cursor says it is a click target.
    expect(await segment(board, "b").evaluate((node) => getComputedStyle(node).cursor)).toBe(
      "pointer",
    );
    await board.close();
  });

  test("has a click area 24 px high in every layout that shows the meter", async () => {
    const board = await open(["a", "b", "c"]);
    // The meter is not shown under 480 px, nor from 900 to 1440 px wide in a window under 520 px high.
    for (const [width, height] of [
      [1920, 1080],
      [1280, 800],
      [1000, 700],
      [800, 600],
      [700, 520],
      [600, 600],
      [480, 520],
    ] as const) {
      await board.page.setViewportSize({ width, height });
      const box = await segment(board, "b").boundingBox();
      if (box === null) throw new Error(`no segment at ${width}x${height}`);
      const x = box.x + box.width / 2;
      const y = box.y + box.height / 2;
      const hits = await board.page.evaluate(
        ([px, py]) =>
          [-11, 0, 11].map(
            (dy) =>
              document
                .elementFromPoint(px as number, (py as number) + dy)
                ?.getAttribute("data-question") ?? null,
          ),
        [x, y],
      );
      expect({ size: `${width}x${height}`, hits }).toEqual({
        size: `${width}x${height}`,
        hits: ["b", "b", "b"],
      });
    }
    await board.close();
  });

  test("past 16 questions the one bar selects nothing", async () => {
    const ids = Array.from({ length: 17 }, (_, index) => `q${index + 1}`);
    const board = await open(ids);
    const meter = board.part("progress-meter");
    expect(await meter.getAttribute("data-dense")).toBe("");
    expect(await board.page.locator('[data-shell="progress-meter"] i[data-question]').count()).toBe(
      0,
    );
    const box = await meter.boundingBox();
    if (box === null) throw new Error("no meter");
    for (const fraction of [0.1, 0.5, 0.9]) {
      await board.page.mouse.click(box.x + box.width * fraction, box.y + box.height / 2);
      expect(await current(board)).toBe("q1");
    }
    expect(
      await board.page
        .locator('[data-shell="progress-meter"] i')
        .first()
        .evaluate((node) => getComputedStyle(node).cursor),
    ).not.toBe("pointer");
    await board.close();
  });

  test("the Help legend's marks are no click targets", async () => {
    const board = await open(["a", "b"]);
    await board.part("help").click();
    expect(await board.page.locator(".as-legend-mark i[data-question]").count()).toBe(0);
    await board.close();
  });
});

describe("Next question after Send", () => {
  test("is in the View menu, a checkbox, off until the user turns it on", async () => {
    const board = await open(["a", "b"]);
    await board.part("view").click();
    const item = board.part("advance");
    expect(await item.getAttribute("role")).toBe("menuitemcheckbox");
    expect((await item.textContent())?.trim()).toBe("Next question after Send");
    expect(await item.getAttribute("aria-checked")).toBe("false");
    await board.close();
  });

  test("off: a Send leaves the selection where it was", async () => {
    const board = await open(["a", "b", "c"]);
    await answerAndSend(board, "a");
    await board.page.waitForTimeout(300);
    expect(await current(board)).toBe("a");
    await board.close();
  });

  test("on: a Send moves the selection to the next question still to answer", async () => {
    const board = await open(["a", "b", "c"]);
    await turnOn(board);
    await answerAndSend(board, "a");
    await until(async () => (await current(board)) === "b", "the selection to move to b");
    await board.close();
  });

  test("on: the move is announced once, politely, in the live region; a user's own selection is not announced", async () => {
    const board = await open(["a", "b", "c"]);
    const moved = board.part("moved");
    expect(await moved.getAttribute("aria-live")).toBe("polite");
    await turnOn(board);
    await answerAndSend(board, "a");
    await until(async () => (await current(board)) === "b", "the selection to move to b");
    await until(
      async () => /^Question 2 · \S/.test((await moved.textContent()) ?? ""),
      "the move to be announced",
    );
    // The agent's title is isolated for direction (threat model, T-10).
    expect(await moved.locator("bdi").textContent()).toBe("Question b");
    // A click in the list is the user's own move: nothing is announced for it.
    await board.select("c");
    expect((await moved.textContent()) ?? "").toBe("");
    await board.close();
  });

  test("on: the line goes when the agent deletes the question it names, and stays when the tab comes back into view", async () => {
    const board = await open(["a", "b", "c"]);
    const moved = board.part("moved");
    await turnOn(board);
    await answerAndSend(board, "a");
    await until(
      async () => /^Question 2 · /.test((await moved.textContent()) ?? ""),
      "the move to be announced",
    );
    await board.page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
    await board.page.waitForTimeout(200);
    expect(await moved.textContent()).toBe("Question 2 · Question b");
    await world.session.update(`meter-${count}`, [{ action: "delete", questionId: "b" }]);
    await until(
      async () => (await board.page.locator('[data-question="b"]').count()) === 0,
      "b to go",
    );
    expect((await moved.textContent()) ?? "").toBe("");
    await board.close();
  });

  test("on: the line goes when the agent retitles the question it names", async () => {
    const board = await open(["a", "b", "c"]);
    const moved = board.part("moved");
    await turnOn(board);
    await answerAndSend(board, "a");
    await until(
      async () => /^Question 2 · /.test((await moved.textContent()) ?? ""),
      "the move to be announced",
    );
    await world.session.update(`meter-${count}`, [
      { action: "change", questionId: "b", title: "Question b, reworded" },
    ]);
    await until(
      async () =>
        (
          (await board.page.locator('[data-shell="question"][data-question="b"]').textContent()) ??
          ""
        ).includes("reworded"),
      "the new title in the list",
    );
    expect((await moved.textContent()) ?? "").toBe("");
    await board.close();
  });

  test("on: in a window under 700 px with the chat open, a Send from the header's list is announced where a reader can find it", async () => {
    const board = await open(["a", "b", "c"]);
    await turnOn(board);
    await board.select("a");
    await board.page.click('[data-shell="plain-options"] .as-option');
    await until(async () => board.draftOf("a") !== undefined, "the draft of a");
    // An answer ready on another page too, so that the header's Send lists them (one of the shown
    // page's alone would pin the drawer).
    await board.select("b");
    await board.page.click('[data-shell="plain-options"] .as-option');
    await until(async () => board.draftOf("b") !== undefined, "the draft of b");
    await board.select("a");
    await board.page.setViewportSize({ width: 600, height: 800 });
    await board.part("chat-toggle").click();
    expect(await board.part("root").getAttribute("data-chat")).toBe("open");
    await board.part("send-all").click();
    await board.part("list-send").click();
    await until(
      async () => /^Question 3 · /.test((await board.part("moved").textContent()) ?? ""),
      "the move to be announced",
    );
    expect(
      await board.part("moved").evaluate((node) => node.getClientRects().length),
    ).toBeGreaterThan(0);
    await board.close();
  });

  test("on: a question ready to send is skipped, and the list wraps to the first", async () => {
    const board = await open(["a", "b", "c", "d"]);
    await turnOn(board);
    // b has a draft that is not sent: sending c goes past it, to d.
    await board.select("b");
    await board.page.click('[data-shell="plain-options"] .as-option');
    await until(async () => board.draftOf("b") !== undefined, "the draft of b");
    await answerAndSend(board, "c");
    await until(async () => (await current(board)) === "d", "the selection to move to d");
    // Sending d wraps past the end to a, which is open.
    await answerAndSend(board, "d");
    await until(async () => (await current(board)) === "a", "the selection to wrap to a");
    // Sending a leaves b, which is ready to send: nothing is left to answer, and a stays.
    await answerAndSend(board, "a");
    await board.page.waitForTimeout(300);
    expect(await current(board)).toBe("a");
    await board.close();
  });

  test("on: the selection stays when no question is left to answer", async () => {
    const board = await open(["a", "b"]);
    await turnOn(board);
    await answerAndSend(board, "a");
    await until(async () => (await current(board)) === "b", "the selection to move to b");
    await answerAndSend(board, "b");
    await board.page.waitForTimeout(300);
    expect(await current(board)).toBe("b");
    await board.close();
  });

  test("on: a Send from the header's list moves the selection too", async () => {
    const board = await open(["a", "b", "c"]);
    await turnOn(board);
    await board.select("a");
    await board.page.click('[data-shell="plain-options"] .as-option');
    await until(async () => board.draftOf("a") !== undefined, "the draft of a");
    // An answer ready on another page too, so that the header's Send lists them.
    await board.select("b");
    await board.page.click('[data-shell="plain-options"] .as-option');
    await until(async () => board.draftOf("b") !== undefined, "the draft of b");
    await board.select("a");
    await board.part("send-all").click();
    await board.part("list-send").click();
    await until(async () => (await current(board)) === "c", "the selection to move to c");
    await board.close();
  });

  test("on: Send and close keeps the question just sent selected", async () => {
    const board = await open(["a", "b", "c"]);
    await turnOn(board);
    await board.select("a");
    await board.page.click('[data-shell="plain-options"] .as-option');
    await until(async () => board.draftOf("a") !== undefined, "the draft of a");
    await board.part("close").click();
    await board.page.locator('[data-shell="list-send"]').click();
    await until(async () => (await board.lastState()).closed !== undefined, "the session closed");
    await board.page.waitForTimeout(300);
    expect(await current(board)).toBe("a");
    await board.close();
  });

  test("is kept: a reload finds the switch on, and a Send still moves", async () => {
    const board = await open(["a", "b", "c"]);
    await turnOn(board);
    await board.page.reload();
    await board.page.waitForSelector('[data-shell="question"]');
    await board.part("view").click();
    await until(
      async () => (await board.part("advance").getAttribute("aria-checked")) === "true",
      "the switch to be on after the reload",
    );
    await board.page.keyboard.press("Escape");
    await answerAndSend(board, "a");
    await until(async () => (await current(board)) === "b", "the selection to move to b");
    await board.close();
  });

  test("turned off again, it is kept off", async () => {
    const board = await open(["a", "b"]);
    await turnOn(board);
    await board.part("view").click();
    await board.part("advance").click();
    await until(
      async () => (await board.part("advance").getAttribute("aria-checked")) === "false",
      "the switch to show off",
    );
    expect(board.up.filter((m) => m.type === "preferences").at(-1)?.set).toEqual({
      advance: "off",
    });
    await board.close();
  });

  test("on: the page the selection moves to holds Send, and a double-click sends none of its answers (T-4)", async () => {
    count += 1;
    const ask = await world.session.ask({
      askId: `meter-${count}`,
      title: "Meter",
      questions: [plain("z"), { id: "p1", title: "Page one" }, { id: "p2", title: "Page two" }],
      pages: [{ file: `${PAGES_FOLDER}/probe.html`, questions: ["p1", "p2"] }],
    });
    const board = await Board.open(world, ask);
    await defaults(board);
    await board.page.setViewportSize({ width: 1280, height: 800 });
    await turnOn(board);
    // The page hands over an answer to p2 while it is shown, and the user goes back to z.
    const frame = await board.pageFrame("p1");
    await post(frame, {
      askstage: 1,
      type: "answer",
      question: "p2",
      value: "early",
      summary: "Handed over early",
    });
    await until(async () => board.draftOf("p2") !== undefined, "the draft of p2");
    await board.select("z");
    await board.page.click('[data-shell="plain-options"] .as-option');
    await until(async () => board.draftOf("z") !== undefined, "the draft of z");
    // The user pins the drawer and, past the second, Send is free: the user double-clicks it.
    await board.openDrawer();
    await board.waitSendFree();
    const box = await board.part("send").boundingBox();
    if (box === null) throw new Error("no Send");
    const [x, y] = [box.x + box.width / 2, box.y + box.height / 2];
    await board.page.mouse.dblclick(x, y);
    await until(async () => (await current(board)) === "p1", "the selection to move to the page");
    // The bar now shows p2, new to it: Send is held, and every click over the next 600 ms is too.
    expect(await board.sendHeld()).toBe(true);
    expect(await board.part("send").getAttribute("aria-disabled")).toBe("true");
    for (let step = 0; step < 6; step += 1) {
      await board.page.mouse.click(x, y);
      await board.page.waitForTimeout(100);
    }
    const named = board.up
      .filter((m) => m.type === "send")
      .flatMap((m) => m.answers.map((a: { questionId: string }) => a.questionId));
    expect(named).toContain("z");
    expect(named).not.toContain("p1");
    expect(named).not.toContain("p2");
    const p2 = board.lastState().questions.find((q: { id: string }) => q.id === "p2");
    expect(p2?.status).not.toBe("answered");
    await board.close();
  });

  test("on: a click on another question between a Send and its state is the user's: the board does not move it", async () => {
    const board = await open(["a", "b", "c", "d"]);
    await turnOn(board);
    await board.select("a");
    await board.page.click('[data-shell="plain-options"] .as-option');
    await until(async () => board.draftOf("a") !== undefined, "the draft of a");
    // The Send goes and is done; the state that holds its outcome is held back meanwhile.
    board.hold("state");
    await board.clickSend();
    await until(async () => board.sent("send") === 1, "the Send to leave");
    await until(
      async () => board.down.some((m) => m.type === "done" && m.id === board.up.at(-1)?.id),
      "the Send to be done",
    );
    await segment(board, "c").click();
    expect(await current(board)).toBe("c");
    board.release();
    await until(
      async () =>
        board.lastState().questions.find((q: { id: string }) => q.id === "a")?.status ===
        "answered",
      "a to be sent",
    );
    await board.page.waitForTimeout(400);
    expect(await current(board)).toBe("c");
    await board.close();
  });

  test("on: a click on an already sent question right after a Send, before it is done, is the user's", async () => {
    const board = await open(["a", "b", "c", "d"]);
    // b is sent while the switch is off, then the switch goes on.
    await answerAndSend(board, "b");
    await turnOn(board);
    await board.select("a");
    await board.page.click('[data-shell="plain-options"] .as-option');
    await until(async () => board.draftOf("a") !== undefined, "the draft of a");
    // The Send's reply and the state are held: the user clicks b before either arrives.
    board.hold("done");
    board.hold("state");
    await board.clickSend();
    await until(async () => board.sent("send") === 2, "the Send to leave");
    await segment(board, "b").click();
    expect(await current(board)).toBe("b");
    board.release();
    await until(
      async () =>
        board.lastState().questions.find((q: { id: string }) => q.id === "a")?.status ===
        "answered",
      "a to be sent",
    );
    await board.page.waitForTimeout(400);
    expect(await current(board)).toBe("b");
    await board.close();
  });

  test("on: a header Send of other questions, while a sent question is on screen, moves nothing", async () => {
    const board = await open(["a", "b", "c", "d"]);
    await answerAndSend(board, "a");
    await turnOn(board);
    // c has an answer ready; the user goes back to review a, which is sent.
    await board.select("c");
    await board.page.click('[data-shell="plain-options"] .as-option');
    await until(async () => board.draftOf("c") !== undefined, "the draft of c");
    await board.select("a");
    await board.part("send-all").click();
    await board.part("list-send").click();
    await until(
      async () =>
        board.lastState().questions.find((q: { id: string }) => q.id === "c")?.status ===
        "answered",
      "c to be sent",
    );
    await board.page.waitForTimeout(400);
    expect(await current(board)).toBe("a");
    await board.close();
  });

  test("a click on a segment of a closed session sends nothing", async () => {
    const board = await open(["a", "b", "c"]);
    await turnOn(board);
    await board.request({ type: "close" });
    await until(async () => board.lastState().closed !== undefined, "the session closed");
    const before = board.up.length;
    // The closed board's header is inert: a pointer's click reaches nothing, so it is a real click
    // at the segment's place, not a locator's, which waits for an element that cannot be clicked.
    const box = await segment(board, "b").boundingBox();
    if (box === null) throw new Error("no segment");
    await board.page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
    await board.page.waitForTimeout(300);
    const after = board.up.slice(before).filter((m) => m.type === "send" || m.type === "close");
    expect(after).toEqual([]);
    expect(await current(board)).toBe("a");
    expect(await board.violations()).toEqual([]);
    await board.close();
  });
});

describe("a segment of the meter, with a page", () => {
  test("a click to a page holds that page's Send, whatever the page handed over earlier (T-4)", async () => {
    count += 1;
    const ask = await world.session.ask({
      askId: `meter-${count}`,
      title: "Meter",
      questions: [plain("z"), { id: "p1", title: "Page one" }, { id: "p2", title: "Page two" }],
      pages: [{ file: `${PAGES_FOLDER}/probe.html`, questions: ["p1", "p2"] }],
    });
    const board = await Board.open(world, ask);
    await defaults(board);
    await board.page.setViewportSize({ width: 1280, height: 800 });
    const frame = await board.pageFrame("p1");
    await post(frame, {
      askstage: 1,
      type: "answer",
      question: "p2",
      value: "early",
      summary: "Handed over early",
    });
    await until(async () => board.draftOf("p2") !== undefined, "the draft of p2");
    await board.select("z");
    await until(async () => (await current(board)) === "z", "z to be shown");
    await segment(board, "p1").click();
    expect(await current(board)).toBe("p1");
    // The bar now shows p2's answer, new to it: Send is held, and a click over the hold sends nothing.
    expect(await board.sendHeld()).toBe(true);
    const before = board.sent("send");
    // The drawer closed with the page left: a click on Send pins it first, and a click inside the
    // second after the pinning is silent.
    for (let step = 0; step < 4; step += 1) {
      await board.clickNow("send");
      await board.page.waitForTimeout(100);
    }
    expect(board.sent("send")).toBe(before);
    await board.close();
  });
});

describe("the rail follows the selection", () => {
  const many = Array.from({ length: 16 }, (_, index) => `q${index + 1}`);

  /** Where the selected rail item stands against the rail's own box, and what else has scrolled. */
  const where = (board: Board) =>
    board.page.evaluate(() => {
      const rail = document.querySelector('[data-shell="list"]') as HTMLElement;
      const item = rail.querySelector('[aria-current="true"]') as HTMLElement;
      const box = rail.getBoundingClientRect();
      const at = item.getBoundingClientRect();
      const moved: string[] = [];
      for (let node = rail.parentElement; node !== null; node = node.parentElement) {
        if (node.scrollTop !== 0 || node.scrollLeft !== 0) moved.push(node.tagName);
      }
      return {
        inside: at.top >= box.top && at.bottom <= box.bottom,
        scrollable: rail.scrollHeight > rail.clientHeight,
        moved,
        pageY: window.scrollY,
      };
    });

  test("a click on a segment brings the selected item into the rail's own box, and moves nothing else", async () => {
    const board = await open(many);
    await board.page.setViewportSize({ width: 1280, height: 600 });
    await board.page.evaluate(() => {
      document.querySelector('[data-shell="list"]')?.scrollTo({ top: 0, behavior: "instant" });
    });
    expect((await where(board)).scrollable).toBe(true);
    await segment(board, "q16").click();
    // At once: no smooth scroll to wait for.
    const last = await where(board);
    expect(last).toMatchObject({ inside: true, moved: [], pageY: 0 });
    await segment(board, "q1").click();
    expect(await where(board)).toMatchObject({ inside: true, moved: [], pageY: 0 });
    await board.close();
  });

  test("the user's own click in the rail does not scroll the rail", async () => {
    const board = await open(many);
    await board.page.setViewportSize({ width: 1280, height: 600 });
    const scrollTop = () =>
      board.page.evaluate(
        () => (document.querySelector('[data-shell="list"]') as HTMLElement).scrollTop,
      );
    await board.page.evaluate(() => {
      document.querySelector('[data-shell="list"]')?.scrollTo({ top: 0, behavior: "instant" });
    });
    // The lowest item the rail shows at least in part: a click on it must not move the list.
    const id = await board.page.evaluate(() => {
      const rail = document.querySelector('[data-shell="list"]') as HTMLElement;
      const box = rail.getBoundingClientRect();
      const items = [...rail.querySelectorAll<HTMLElement>('[data-shell="question"]')];
      const seen = items.filter((item) => item.getBoundingClientRect().top < box.bottom - 4);
      return seen[seen.length - 1]?.getAttribute("data-question") ?? null;
    });
    expect(id).not.toBeNull();
    const before = await scrollTop();
    await board.page
      .locator(`[data-shell="list"] [data-shell="question"][data-question="${id}"]`)
      .click({ position: { x: 10, y: 2 } });
    await until(async () => (await current(board)) === id, "the selection");
    expect(await scrollTop()).toBe(before);
    await board.close();
  });

  test("an automatic move wraps to the first question and shows it", async () => {
    const board = await open(many);
    await board.page.setViewportSize({ width: 1280, height: 600 });
    await turnOn(board);
    await segment(board, "q16").click();
    await board.page.click('[data-shell="plain-options"] .as-option');
    await until(async () => board.draftOf("q16") !== undefined, "the draft of q16");
    // The user has scrolled the rail to its foot: q1 is out of its box until the move shows it.
    await board.page.evaluate(() => {
      const rail = document.querySelector('[data-shell="list"]') as HTMLElement;
      rail.scrollTo({ top: rail.scrollHeight, behavior: "instant" });
    });
    await board.clickSend();
    await until(async () => (await current(board)) === "q1", "the selection to wrap to q1");
    expect(await where(board)).toMatchObject({ inside: true, moved: [], pageY: 0 });
    await board.close();
  });
});
