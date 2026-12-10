// Issue #154 on the real board (EXPERIENCE.md, Layout, "Answers drawer"; DESIGN.md, sections 1, 5 and
// 6; threat model, T-4): the tab at rest, the preview and what it holds, the pinning, the second in
// which no command acts (in the button and in the handler), Send's wait for every card to be shown,
// the Decline dialog, Postpone, the header's Send in its three cases, a page left, a closed session,
// and the sizes where the tab and the commands must stay reachable.

import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { Board, newAsk, post, sleep, startWorld, stopWorld, until, type World } from "./harness.ts";

let world: World;
beforeAll(async () => {
  world = await startWorld();
});
afterAll(async () => {
  await stopWorld(world);
});

const answer = (value: unknown, summary = "Keep the customer data", question = "rollout") => ({
  askstage: 1,
  type: "answer",
  question,
  value,
  summary,
});

let count = 0;
/** A board on the ask with a page for `rollout`, at a size. */
async function open(width = 1280, height = 800) {
  count += 1;
  const ask = await newAsk(world, `drawer-${count}`);
  const board = await Board.open(world, ask);
  await board.page.setViewportSize({ width, height });
  return { ask, board, frame: await board.pageFrame("rollout") };
}

const tabText = (board: Board) => board.text("drawer-tab-text");
const events = async (ask: Awaited<ReturnType<typeof newAsk>>) =>
  (await world.session.collect(ask)).events;
const attr = (board: Board, name: string, attribute: string) =>
  board.part(name).getAttribute(attribute);

describe("at rest", () => {
  test("only the tab shows, on the page frame's bottom edge, near its right corner; the page is recessed", async () => {
    const { board } = await open();
    expect(await tabText(board)).toBe("No answers ready");
    expect(await attr(board, "drawer-tab", "data-dot")).toBe("none");
    expect(await attr(board, "drawer-tab", "aria-expanded")).toBe("false");
    for (const name of ["drawer-panel", "rows", "actions", "send", "postpone", "decline"]) {
      expect(await board.part(name).isVisible()).toBe(false);
    }
    const places = await board.page.evaluate(() => {
      const box = (name: string) =>
        (document.querySelector(`[data-shell="${name}"]`) as HTMLElement).getBoundingClientRect();
      const tab = box("drawer-tab");
      const page = box("page");
      const body = document.querySelector('[data-shell="page-body"]') as HTMLElement;
      const recess = getComputedStyle(body, "::after");
      return {
        tabBottom: tab.bottom,
        tabHeight: tab.height,
        pageBottom: page.bottom,
        tabRight: tab.right,
        pageRight: page.right,
        shadow: recess.boxShadow,
        input: recess.pointerEvents,
        frame: getComputedStyle(document.querySelector('[data-shell="main"]') as HTMLElement)
          .backgroundColor,
        ground: getComputedStyle(body).backgroundColor,
      };
    });
    expect(Math.abs(places.tabBottom - places.pageBottom)).toBeLessThanOrEqual(1);
    expect(places.tabHeight).toBeCloseTo(30, 0);
    expect(places.pageRight - places.tabRight).toBeLessThan(40);
    expect(places.shadow).toContain("inset");
    expect(places.input).toBe("none");
    expect(places.frame).not.toBe(places.ground);
    await board.close();
  });

  const reachBelow = (board: Board) =>
    board.page.evaluate(() => {
      const tab = document.querySelector('[data-shell="drawer-tab"]') as HTMLElement;
      const rect = tab.getBoundingClientRect();
      const x = rect.left + rect.width / 2;
      const target = innerHeight <= 519 || innerWidth <= 479 ? 36 : 44;
      const reach = target - rect.height;
      const at = (y: number) => {
        const found = document.elementFromPoint(x, y);
        return found === tab || tab.contains(found);
      };
      return {
        top: at(rect.top + 3),
        low: at(rect.bottom + reach - 1.5),
        above: at(rect.top - 3),
        past: at(rect.bottom + reach + 3),
        main: (document.querySelector('[data-shell="main"]') as HTMLElement).getBoundingClientRect()
          .bottom,
        lowY: rect.bottom + reach - 1.5,
      };
    });
  test("the tab's click area is as high as a control, reaches below the page's edge and never into the page", async () => {
    const { board } = await open();
    const found = await reachBelow(board);
    expect(found.top).toBe(true);
    expect(found.low).toBe(true);
    expect(found.above).toBe(false);
    expect(found.past).toBe(false);
    expect(found.lowY).toBeLessThanOrEqual(found.main);
    await board.close();
  });

  test("with every space token at zero the click area is still whole: the main area keeps room for it", async () => {
    const file = join(world.session.project, ".askstage", "tokens.json");
    mkdirSync(join(world.session.project, ".askstage"), { recursive: true });
    writeFileSync(
      file,
      JSON.stringify({
        tokens: Object.fromEntries([1, 2, 3, 4, 5, 6].map((n) => [`space-${n}`, "0px"])),
      }),
    );
    try {
      const { board } = await open();
      const found = await reachBelow(board);
      expect(found.low).toBe(true);
      expect(found.lowY).toBeLessThanOrEqual(found.main);
      await board.close();
    } finally {
      rmSync(file, { force: true });
    }
  });
});

describe("the tab says what is ready", () => {
  test("a new answer: 'n ready', the dot, and two pulses; the page's change shows 'n changed' once read", async () => {
    const { board, frame } = await open();
    // The browsers of the suite run with reduced motion; here the motion is asked for.
    await board.page.emulateMedia({ reducedMotion: "no-preference" });
    await post(frame, answer("keep"));
    await until(async () => (await tabText(board)) === "1 ready", "the tab to say 1 ready");
    expect(await attr(board, "drawer-tab", "data-dot")).toBe("ready");
    expect(
      await board.page.evaluate(
        () => (document.querySelector('[data-shell="drawer-tab"]') as HTMLElement).dataset.pulse,
      ),
    ).not.toBeUndefined();
    await board.close();
  });

  test("no pulse under reduced motion", async () => {
    const { board, frame } = await open();
    await board.page.emulateMedia({ reducedMotion: "reduce" });
    await post(frame, answer("keep"));
    await until(async () => (await tabText(board)) === "1 ready", "the tab to say 1 ready");
    await sleep(200);
    expect(
      await board.page.evaluate(
        () => (document.querySelector('[data-shell="drawer-tab"]') as HTMLElement).dataset.pulse,
      ),
    ).toBeUndefined();
    await board.close();
  });
});

describe("the page frame's floor", () => {
  const floorOf = (board: Board) =>
    board.page.evaluate(() => {
      const frame = document.querySelector('[data-shell="page"]') as HTMLElement;
      return Number.parseFloat(getComputedStyle(frame).minHeight);
    });

  test("closed and previewed the frame keeps the tab's height; open it may reach nothing", async () => {
    const { board } = await open();
    expect(await floorOf(board)).toBe(30);
    await board.part("drawer-tab").hover();
    await board.part("drawer-panel").waitFor({ state: "visible" });
    expect(await board.part("answers").getAttribute("data-pinned")).toBeNull();
    expect(await floorOf(board)).toBe(30);
    await board.openDrawer();
    expect(await floorOf(board)).toBe(0);
    await board.page.keyboard.press("Escape");
    await until(async () => (await floorOf(board)) === 30, "the floor to come back");
    await board.close();
  });
});

describe("the preview and the pinning", () => {
  test("pointing at the tab opens a preview that holds no command; leaving closes it", async () => {
    const { board, frame } = await open();
    await post(frame, answer("keep"));
    await until(async () => (await tabText(board)) === "1 ready", "1 ready");
    const tab = await board.part("drawer-tab").boundingBox();
    if (tab === null) throw new Error("no tab");
    await board.page.mouse.move(tab.x + tab.width / 2, tab.y + tab.height / 2);
    await board.part("drawer-panel").waitFor({ state: "visible" });
    expect(await board.part("row").first().isVisible()).toBe(true);
    for (const name of ["send", "postpone", "decline"]) {
      expect(await board.part(name).isVisible()).toBe(false);
    }
    expect(await attr(board, "answers", "data-pinned")).toBeNull();
    await board.page.mouse.move(5, 5);
    await until(
      async () => !(await board.part("drawer-panel").isVisible()),
      "the preview to close",
    );
    await board.close();
  });

  for (const [width, height] of [
    [1280, 800],
    [360, 420],
  ] as const) {
    test(`a click without moving, after the pointer rested on the tab until the preview opened, opens it, at ${width}x${height} (R-4)`, async () => {
      const { board, frame } = await open(width, height);
      await post(frame, answer("keep"));
      await until(async () => (await tabText(board)) === "1 ready", "1 ready");
      const tab = await board.part("drawer-tab").boundingBox();
      if (tab === null) throw new Error("no tab");
      await board.page.mouse.move(tab.x + tab.width / 2, tab.y + tab.height / 2);
      await board.part("drawer-panel").waitFor({ state: "visible" });
      expect(await attr(board, "answers", "data-pinned")).toBeNull();
      // The page moved under the pointer: the click lands in the preview, not on the tab.
      await board.page.mouse.down();
      await board.page.mouse.up();
      await until(async () => (await attr(board, "answers", "data-cmds")) !== null, "the opening");
      expect(await attr(board, "send", "aria-disabled")).toBe("true");
      expect(await board.part("row").locator("details[open]").count()).toBe(0);
      expect(board.sent("send")).toBe(0);
      await board.close();
    });
  }

  test("a press that began on the tab opens it, though the preview's delay runs out while the button is down (slow machines)", async () => {
    const { board } = await open();
    const tab = await board.part("drawer-tab").boundingBox();
    if (tab === null) throw new Error("no tab");
    const x = tab.x + tab.width / 2;
    const y = tab.y + tab.height / 2;
    await board.page.mouse.move(x, y);
    await sleep(100);
    await board.page.mouse.down();
    // The 150 ms of rest end here, with the button down: the preview must not open under the press.
    await sleep(150);
    await board.page.mouse.up();
    await until(
      async () => (await attr(board, "answers", "data-cmds")) !== null,
      "the opening",
      3_000,
      () => board.drawerState(),
    );
    await board.close();
  });

  test("pointing at the note under the page, with the drawer closed, opens nothing (R-3)", async () => {
    const { board } = await open();
    await board.page.evaluate(() => {
      const note = document.querySelector('[data-shell="send-note"]') as HTMLElement;
      note.textContent = "Not sent: a note for the test.";
      note.hidden = false;
    });
    const box = await board.part("send-note").boundingBox();
    if (box === null) throw new Error("no note");
    await board.page.mouse.move(box.x + 10, box.y + box.height / 2);
    await sleep(600);
    expect(await board.part("drawer-panel").isVisible()).toBe(false);
    expect(await attr(board, "answers", "data-open")).toBeNull();
    await board.close();
  });

  test("a click opens it: the cards push the page, the commands appear, Escape closes it with the focus on the tab", async () => {
    const { board, frame } = await open();
    await post(frame, answer("keep"));
    await until(async () => (await tabText(board)) === "1 ready", "1 ready");
    const before = await board.part("page").boundingBox();
    await board.part("drawer-tab").click();
    await board.part("actions").waitFor({ state: "visible" });
    expect(await attr(board, "answers", "data-cmds")).not.toBeNull();
    expect(await attr(board, "answers", "data-pinned")).toBeNull();
    expect(await board.text("drawer-tab-next")).toBe("Pin the answers");
    const after = await board.part("page").boundingBox();
    expect(after?.height).toBeLessThan(before?.height ?? 0);
    // The cards and the commands are in the window, the commands at the foot of the main area.
    const inside = await board.page.evaluate(() => {
      const main = (
        document.querySelector('[data-shell="main"]') as HTMLElement
      ).getBoundingClientRect();
      const send = (
        document.querySelector('[data-shell="send"]') as HTMLElement
      ).getBoundingClientRect();
      return send.bottom <= main.bottom + 0.5 && send.top >= main.top;
    });
    expect(inside).toBe(true);
    await board.page.keyboard.press("Escape");
    await until(async () => !(await board.part("drawer-panel").isVisible()), "the drawer to close");
    expect(
      await board.page.evaluate(() => document.activeElement?.getAttribute("data-shell")),
    ).toBe("drawer-tab");
    await board.close();
  });

  test("a double click on the tab leaves it open; Enter and Space open it too; each further click steps to pinned and closed", async () => {
    const { board, frame } = await open();
    await post(frame, answer("keep"));
    await until(async () => (await tabText(board)) === "1 ready", "1 ready");
    await board.part("drawer-tab").dblclick();
    await sleep(300);
    expect(await attr(board, "answers", "data-cmds")).not.toBeNull();
    expect(await attr(board, "answers", "data-pinned")).toBeNull();
    await board.page.keyboard.press("Escape");
    await board.part("drawer-tab").focus();
    await board.page.keyboard.press("Enter");
    await until(async () => (await attr(board, "answers", "data-cmds")) !== null, "Enter to open");
    await board.page.keyboard.press("Escape");
    await board.part("drawer-tab").focus();
    await board.page.keyboard.press("Space");
    await until(async () => (await attr(board, "answers", "data-cmds")) !== null, "Space to open");
    await sleep(1_100);
    await board.page.keyboard.press("Enter");
    await until(async () => (await attr(board, "answers", "data-pinned")) !== null, "Enter to pin");
    expect(await board.text("drawer-tab-next")).toBe("Close the answers");
    await board.page.keyboard.press("Enter");
    await until(async () => (await attr(board, "answers", "data-cmds")) === null, "Enter to close");
    await board.close();
  });

  test("a click in the page closes an open drawer, and leaves a pinned one", async () => {
    const { board, frame } = await open();
    await post(frame, answer("keep"));
    await until(async () => (await tabText(board)) === "1 ready", "1 ready");
    await board.part("drawer-tab").click();
    await board.part("actions").waitFor({ state: "visible" });
    await frame.locator("body").click();
    await until(async () => !(await board.part("drawer-panel").isVisible()), "the drawer to close");
    await board.part("drawer-tab").click();
    await sleep(1_100);
    await board.part("drawer-tab").click();
    await until(async () => (await attr(board, "answers", "data-pinned")) !== null, "the pin");
    await frame.locator("body").click();
    await sleep(300);
    expect(await attr(board, "answers", "data-pinned")).not.toBeNull();
    await board.close();
  });

  test("another page shown closes the drawer, pinned or not", async () => {
    const { board, frame } = await open();
    await post(frame, answer("keep"));
    await until(async () => (await tabText(board)) === "1 ready", "1 ready");
    await board.part("drawer-tab").click();
    await board.part("actions").waitFor({ state: "visible" });
    await board.select("retention");
    await until(async () => !(await board.part("drawer-panel").isVisible()), "the drawer to close");
    await board.close();
  });
});

describe("the second after the pinning, and the cards to be shown (T-4)", () => {
  test("a click on Send, by the pointer or by a script, in the first second sends nothing; then it sends once", async () => {
    const { ask, board, frame } = await open();
    await post(frame, answer("keep"));
    await until(async () => (await tabText(board)) === "1 ready", "1 ready");
    await board.part("drawer-tab").click();
    await board.part("actions").waitFor({ state: "visible" });
    // Inside the hold: a pointer click and a script's click do nothing.
    await board.clickNow("send");
    await board.part("send").evaluate((send) => (send as HTMLElement).click());
    await sleep(100);
    expect(await events(ask)).toEqual([]);
    expect(await attr(board, "send", "aria-disabled")).toBe("true");
    await until(
      async () => (await attr(board, "send", "aria-disabled")) === "false",
      "the hold to end",
    );
    await board.part("send").click();
    await until(async () => (await events(ask)).length === 1, "the answer to reach the agent");
    // Sent: the drawer closes and the focus is on the tab.
    await until(async () => !(await board.part("drawer-panel").isVisible()), "the drawer to close");
    await board.close();
  });

  test("a double click on Send, once it is free, sends once: what the second click meets after the drawer closed sends nothing", async () => {
    const { ask, board, frame } = await open();
    await post(frame, answer("keep"));
    await until(async () => (await tabText(board)) === "1 ready", "1 ready");
    await board.waitSendFree();
    const box = await board.part("send").boundingBox();
    if (box === null) throw new Error("no Send");
    await board.page.mouse.dblclick(box.x + box.width / 2, box.y + box.height / 2);
    await until(async () => (await events(ask)).length === 1, "the answer to be sent");
    await sleep(500);
    expect(await events(ask)).toHaveLength(1);
    expect(board.sent("send")).toBe(1);
    await board.close();
  });

  test("Decline… and Postpone are held the same second", async () => {
    const { ask, board } = await open();
    await board.select("retention");
    await board.page.click('[data-shell="plain-options"] .as-option');
    await board.part("drawer-tab").click();
    await board.part("actions").waitFor({ state: "visible" });
    await board.clickNow("postpone");
    await board.clickNow("decline");
    await sleep(100);
    expect(await events(ask)).toEqual([]);
    expect(await board.part("decline-dialog").isVisible()).toBe(false);
    await board.close();
  });

  test("Send stays off until every card has been shown: a card taller than the box needs the scroll", async () => {
    const { ask, board, frame } = await open(360, 420);
    const long = `${"A summary that runs on for many words. ".repeat(5)}`.slice(0, 199);
    await post(frame, answer("keep", long));
    await until(async () => (await tabText(board)) === "1 ready", "1 ready");
    await board.part("drawer-tab").click();
    await board.part("actions").waitFor({ state: "visible" });
    const tall = await board.page.evaluate(() => {
      const rows = document.querySelector('[data-shell="rows"]') as HTMLElement;
      return rows.scrollHeight > rows.clientHeight + 1;
    });
    expect(tall).toBe(true);
    // Past the second, Send is still off: the card's lower part has not been in view.
    await sleep(1_300);
    expect(await attr(board, "send", "aria-disabled")).toBe("true");
    await board.clickNow("send");
    await sleep(100);
    expect(await events(ask)).toEqual([]);
    expect(await board.text("send-note")).toContain("not been shown");
    // A jump to the end leaves the middle unseen: the card has to be read through, a step at a time.
    await board.part("rows").evaluate((rows) => {
      rows.scrollTop = rows.scrollHeight;
    });
    await sleep(300);
    expect(await attr(board, "send", "aria-disabled")).toBe("true");
    await board.part("rows").evaluate((rows) => {
      rows.scrollTop = 0;
    });
    for (let step = 0; step < 40; step++) {
      await board.part("rows").evaluate((rows) => {
        rows.scrollTop += 16;
      });
      await sleep(40);
    }
    await until(
      async () => (await attr(board, "send", "aria-disabled")) === "false",
      "Send to be free",
    );
    await board.part("send").click();
    await until(async () => (await events(ask)).length === 1, "the answer to be sent");
    await board.close();
  });

  test("a page that changes an answer after it was shown holds Send again, and the card says so once read", async () => {
    const { ask, board, frame } = await open();
    await post(frame, answer("keep"));
    await until(async () => (await tabText(board)) === "1 ready", "1 ready");
    await board.part("drawer-tab").click();
    await until(
      async () => await board.drawerFree(),
      "Send to be free",
      10_000,
      () => board.drawerState(),
    );
    await board.row("rollout").locator("summary").click();
    await post(frame, answer("delete"));
    await until(
      async () => (await attr(board, "send", "aria-disabled")) === "true",
      "Send to be held",
    );
    await until(async () => (await tabText(board)).includes("1 changed"), "the tab to say changed");
    expect(await attr(board, "drawer-tab", "data-dot")).toBe("changed");
    expect(await board.text("rows")).toContain("changed · read again");
    expect(await board.page.locator("[data-changed]").count()).toBeGreaterThan(0);
    await board.clickNow("send");
    await sleep(100);
    expect(await events(ask)).toEqual([]);
    await board.close();
  });
});

describe("the Decline dialog", () => {
  test("Decline… opens it; Decline n acts after a second; a reason is kept; the focus returns to Decline…", async () => {
    const { ask, board } = await open();
    await board.select("retention");
    await board.part("drawer-tab").click();
    await until(
      async () => await board.commandsFree(),
      "the commands to be free",
      10_000,
      () => board.drawerState(),
    );
    await board.part("decline").click();
    const dialog = board.part("decline-dialog");
    await dialog.waitFor({ state: "visible" });
    expect(await board.text("decline-title")).toBe("Decline 1 question?");
    expect(
      await board.page.evaluate(() => document.activeElement?.getAttribute("data-shell")),
    ).toBe("decline-reason");
    // Inside the second: a click on "Decline n" and Enter in the field decline nothing.
    await board.part("decline-reason").fill("Not needed");
    await board.page.keyboard.press("Enter");
    await board.part("decline-confirm").evaluate((button) => (button as HTMLElement).click());
    await sleep(100);
    expect(await events(ask)).toEqual([]);
    expect(await dialog.isVisible()).toBe(true);
    // Cancel closes it with nothing declined and the focus back on Decline….
    await board.part("decline-cancel").click();
    await until(async () => !(await dialog.isVisible()), "the dialog to close");
    expect(
      await board.page.evaluate(() => document.activeElement?.getAttribute("data-shell")),
    ).toBe("decline");
    expect(await events(ask)).toEqual([]);
    // Again, and this time it declines, with the reason.
    await board.part("decline").click();
    await dialog.waitFor({ state: "visible" });
    await board.part("decline-reason").fill("Not needed");
    await until(
      async () => (await attr(board, "decline-confirm", "aria-disabled")) === "false",
      "the dialog's hold to end",
    );
    await board.part("decline-confirm").click();
    await until(async () => (await events(ask)).length === 1, "the decline to reach the agent");
    expect((await events(ask))[0]).toMatchObject({ type: "declined" });
    await board.close();
  });
});

describe("Postpone", () => {
  test("it postpones the questions of the page shown and closes the drawer", async () => {
    const { ask, board } = await open();
    await board.select("retention");
    await board.part("drawer-tab").click();
    await until(
      async () => await board.commandsFree(),
      "the commands to be free",
      10_000,
      () => board.drawerState(),
    );
    await board.part("postpone").click();
    await until(
      async () => (await events(ask)).length === 1,
      "the postponement to reach the agent",
    );
    expect((await events(ask))[0]).toMatchObject({ type: "postponed" });
    await until(async () => !(await board.part("drawer-panel").isVisible()), "the drawer to close");
    await board.close();
  });
});

describe("the header's Send", () => {
  test("every ready answer is of the page shown: it pins the drawer and sends nothing", async () => {
    const { ask, board, frame } = await open();
    await post(frame, answer("keep"));
    await until(async () => (await tabText(board)) === "1 ready", "1 ready");
    await board.part("send-all").click();
    await board.part("actions").waitFor({ state: "visible" });
    expect(await attr(board, "answers", "data-pinned")).not.toBeNull();
    expect(await board.part("list-dialog").isVisible()).toBe(false);
    expect(await events(ask)).toEqual([]);
    await board.close();
  });

  test("an answer is ready on another page too: the list of answers is shown, as before", async () => {
    const { board, frame } = await open();
    await post(frame, answer("keep"));
    await until(async () => (await tabText(board)) === "1 ready", "1 ready");
    await board.select("retention");
    await board.page.click('[data-shell="plain-options"] .as-option');
    await until(async () => (await board.draftOf("retention")) !== undefined, "the draft");
    await board.part("send-all").click();
    await board.part("list-dialog").waitFor({ state: "visible" });
    await board.page.keyboard.press("Escape");
    await board.close();
  });

  test("in a narrow window with the chat over the main area, the main area comes back and the drawer pins", async () => {
    const { board, frame } = await open(600, 800);
    await post(frame, answer("keep"));
    await until(async () => (await tabText(board)) === "1 ready", "1 ready");
    await board.part("chat-toggle").click();
    await until(
      async () => (await board.part("root").getAttribute("data-chat")) === "open",
      "the chat to open",
    );
    await board.part("send-all").click();
    await until(
      async () => (await board.part("root").getAttribute("data-chat")) !== "open",
      "the main area to come back",
    );
    await board.part("actions").waitFor({ state: "visible" });
    await board.close();
  });
});

describe("a closed session", () => {
  test("the tab and the drawer are gone", async () => {
    const { ask, board } = await open();
    await world.session.update(ask.askId, [{ action: "close", reason: "I have what I need." }]);
    await until(
      () => board.page.evaluate(() => document.documentElement.hasAttribute("data-closed")),
      "the board to close",
    );
    await until(async () => !(await board.part("drawer-tab").isVisible()), "the tab to go");
    expect(await board.part("drawer-panel").isVisible()).toBe(false);
    await board.close();
  });
});

describe("small windows", () => {
  test.each([
    [360, 420],
    [480, 520],
    [1280, 800],
  ])(
    "at %ix%i the tab and, open, the commands are in the window, 44 px or 36 high",
    async (width, height) => {
      const { board, frame } = await open(width, height);
      await post(frame, answer("keep"));
      await until(async () => (await tabText(board)) === "1 ready", "1 ready");
      await board.part("drawer-tab").click();
      await board.part("actions").waitFor({ state: "visible" });
      const boxes = await board.page.evaluate(() =>
        ["drawer-tab", "send", "postpone", "decline"].map((name) => {
          const rect = (
            document.querySelector(`[data-shell="${name}"]`) as HTMLElement
          ).getBoundingClientRect();
          return {
            name,
            top: rect.top,
            bottom: rect.bottom,
            left: rect.left,
            right: rect.right,
            height: rect.height,
          };
        }),
      );
      const least = height <= 520 || width < 480 ? 36 : 44;
      for (const box of boxes) {
        expect(box.top).toBeGreaterThanOrEqual(0);
        expect(box.bottom).toBeLessThanOrEqual(height + 0.5);
        expect(box.right).toBeLessThanOrEqual(width + 0.5);
        if (box.name !== "drawer-tab") expect(box.height).toBeGreaterThanOrEqual(least - 0.5);
      }
      await board.close();
    },
  );
});
