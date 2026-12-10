// The header on the real board (Issues #74, #75 and the header of #81; EXPERIENCE.md, section 1,
// "Header", "Progress", "View" and "The agent's status"; docs/shell-seams.md, section 2): its order,
// its controls, the View menu's keys and choices, the progress drawn from the board's states, the
// status's place, and what stays of it once the session is closed or the board has ended. The header
// at every width is in header-sweep.browser.ts.

import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { BOARD_PROTOCOL_VERSION } from "@askstage/contract";
import type { Page } from "playwright";
import { Board, newAsk, startWorld, stopWorld, until, type World } from "./harness.ts";

let world: World;
beforeAll(async () => {
  world = await startWorld();
});
afterAll(async () => {
  await stopWorld(world);
});

/** The preferences are kept by the session process, so a test that needs the defaults asks for them. */
const defaults = async (board: Board) => {
  await board.request({
    type: "preferences",
    set: { theme: "Neutral", mode: "system", list: "auto", animation: "on", advance: "off" },
  });
};

const open = async (label: string, width = 1280, height = 800) => {
  const board = await Board.open(world, await newAsk(world, label));
  await defaults(board);
  await board.page.setViewportSize({ width, height });
  return board;
};

const focused = (page: Page) =>
  page.evaluate(() => {
    const active = document.activeElement;
    return active?.getAttribute("data-shell") ?? active?.getAttribute("role") ?? active?.tagName;
  });

const style = (board: Board, name: string, property: string): Promise<string> =>
  board
    .part(name)
    .first()
    .evaluate((node, name) => getComputedStyle(node).getPropertyValue(name), property);

/** What a custom property of the look computes to as a colour, as a computed style says it. */
const colourOf = (board: Board, token: string): Promise<string> =>
  board.page.evaluate((name) => {
    const probe = document.createElement("i");
    document.body.append(probe);
    probe.style.setProperty("color", `var(${name})`);
    const colour = getComputedStyle(probe).color;
    probe.remove();
    return colour;
  }, token);

describe("the header's order and controls", () => {
  test("is the wordmark, the title and the facts, Send, View, Help, a rule, Close, then the connection and the network", async () => {
    const board = await open("head-order");
    const order = await board.page.evaluate(() =>
      [...(document.querySelector('[data-shell="header"]')?.children ?? [])].map((child) =>
        child.getAttribute("data-shell"),
      ),
    );
    expect(order).toEqual([
      "header-info",
      "send-all",
      "view-host",
      "chat-toggle",
      "help-host",
      "head-rule",
      "close",
      "connection",
      "network",
    ]);
    const info = await board.page.evaluate(() =>
      [...(document.querySelector('[data-shell="header-info"]')?.children ?? [])].map((child) =>
        child.getAttribute("data-shell"),
      ),
    );
    expect(info).toEqual(["wordmark", "title", "header-facts"]);
    const xs: number[] = [];
    for (const name of ["wordmark", "send-all", "view", "help", "head-rule", "close"]) {
      xs.push((await board.part(name).boundingBox())?.x ?? -1);
    }
    expect([...xs].sort((a, b) => a - b)).toEqual(xs);
    expect(await board.shown("chat-toggle")).toBe(false);
    await board.close();
  });

  test("View, Help and Close are quiet controls with an icon and a word; Close is named Close session", async () => {
    const board = await open("head-quiet");
    for (const [name, word] of [
      ["view", "View"],
      ["help", "Help"],
      ["close", "Close session"],
    ] as const) {
      expect(await board.text(name)).toBe(word === "Close session" ? "Close sessionClose" : word);
      expect(await board.part(name).locator("svg.as-icon").count()).toBe(1);
      expect(await board.part(name).evaluate((node) => node.classList.contains("as-quiet"))).toBe(
        true,
      );
      // No border until it is pointed at.
      expect(await style(board, name, "border-top-color")).toBe("rgba(0, 0, 0, 0)");
    }
    expect(await board.part("close").getAttribute("aria-label")).toBe("Close session");
    expect(await board.part("view").getAttribute("aria-haspopup")).toBe("menu");
    expect(await board.part("view").getAttribute("aria-expanded")).toBe("false");
    expect(await board.part("view").getAttribute("aria-label")).toBe(
      "View: Neutral theme, system mode",
    );
    await board.close();
  });

  test("under 700 px wide Close reads Close, the wordmark and the icons go, and the quiet controls are words in a border", async () => {
    const board = await open("head-narrow", 699, 800);
    expect(await board.shown("wordmark")).toBe(false);
    expect(await board.shown("head-rule")).toBe(false);
    expect(await board.part("close").locator(".as-close-long").isVisible()).toBe(false);
    expect(await board.part("close").locator(".as-close-short").isVisible()).toBe(true);
    expect(await board.part("close").locator("svg").isVisible()).toBe(false);
    expect(await style(board, "help", "border-top-color")).not.toBe("rgba(0, 0, 0, 0)");
    await board.page.setViewportSize({ width: 700, height: 800 });
    expect(await board.shown("wordmark")).toBe(true);
    expect(await board.part("close").locator(".as-close-long").isVisible()).toBe(true);
    await board.close();
  });

  test("the Send control is an outline with no answer ready, and the header's one filled control with one", async () => {
    const board = await open("head-send");
    expect(await board.text("send-all")).toBe("Send answers");
    expect(await board.part("send-all").isDisabled()).toBe(true);
    expect(await board.part("send-all").locator("svg.as-icon").count()).toBe(1);
    expect(await style(board, "send-all", "background-color")).toBe("rgba(0, 0, 0, 0)");
    expect(await style(board, "send-all", "border-top-color")).toBe(
      await colourOf(board, "--line"),
    );
    expect(await style(board, "send-all", "opacity")).toBe("1");
    // The answers drawer's, where an outline would be taken for another field, is the pale fill.
    expect(await board.part("send").isDisabled()).toBe(true);
    expect(await style(board, "send", "background-color")).toBe(await colourOf(board, "--line"));
    expect(await style(board, "send", "color")).toBe(await colourOf(board, "--muted"));

    await board.select("retention");
    await board.page.click('[data-option="d30"]');
    await until(async () => (await board.text("send-all")) === "Send 1 answer", "the count");
    expect(await board.part("send-all").isDisabled()).toBe(false);
    expect(await style(board, "send-all", "background-color")).toBe(
      await colourOf(board, "--ink-1"),
    );
    await board.close();
  });
});

describe("the View menu on the keyboard (EXPERIENCE.md, section 5)", () => {
  test("Down on the button opens it on the first item, Up on the last; Escape closes it and gives the focus back", async () => {
    const board = await open("view-keys");
    await board.part("view").focus();
    await board.page.keyboard.press("ArrowDown");
    expect(await board.shown("view-menu")).toBe(true);
    expect(await board.part("view").getAttribute("aria-expanded")).toBe("true");
    expect(
      await board.page.evaluate(() => document.activeElement?.getAttribute("data-theme")),
    ).toBe("Neutral");
    await board.page.keyboard.press("Escape");
    expect(await board.shown("view-menu")).toBe(false);
    expect(await focused(board.page)).toBe("view");
    await board.page.keyboard.press("ArrowUp");
    expect(
      await board.page.evaluate(() => document.activeElement?.getAttribute("data-shell")),
    ).toBe("advance");
    await board.close();
  });

  test("Down and Up wrap, Home and End jump, and a keyboard choice stays open and the arrow keys go on from it", async () => {
    const board = await open("view-move");
    await board.part("view").focus();
    await board.page.keyboard.press("ArrowDown");
    const at = () => board.page.evaluate(() => document.activeElement?.textContent?.trim());
    await board.page.keyboard.press("ArrowDown");
    expect(await at()).toBe("Violet");
    await board.page.keyboard.press("Enter");
    // The choice applied at once, the menu stays open and the focus is where it was.
    await until(
      async () =>
        (await board.page.evaluate(() => document.documentElement.getAttribute("data-theme"))) ===
        "violet",
      "the theme",
    );
    expect(await board.shown("view-menu")).toBe(true);
    expect(await at()).toBe("Violet");
    await board.page.keyboard.press("ArrowDown");
    expect(await at()).toBe("Blue");
    await board.page.keyboard.press("End");
    expect(await at()).toBe("Next question after Send");
    await board.page.keyboard.press("ArrowDown");
    expect(await at()).toBe("Neutral");
    await board.page.keyboard.press("ArrowUp");
    expect(await at()).toBe("Next question after Send");
    await board.page.keyboard.press("Home");
    expect(await at()).toBe("Neutral");
    await board.close();
  });

  test("Tab closes the menu and moves on; a press outside closes it; opening Help closes it", async () => {
    const board = await open("view-close");
    await board.part("view").focus();
    await board.page.keyboard.press("ArrowUp");
    await board.page.keyboard.press("Tab");
    expect(await board.shown("view-menu")).toBe(false);
    expect(await focused(board.page)).toBe("help");

    await board.part("view").click();
    expect(await board.shown("view-menu")).toBe(true);
    await board.part("title").click();
    expect(await board.shown("view-menu")).toBe(false);

    await board.part("view").click();
    await board.part("help").click();
    expect(await board.shown("view-menu")).toBe(false);
    expect(await board.shown("help-menu")).toBe(true);
    await board.part("view").click();
    expect(await board.shown("help-menu")).toBe(false);
    expect(await board.shown("view-menu")).toBe(true);
    await board.close();
  });

  test("each menu opens whole inside the window, at the widths where its button shows", async () => {
    for (const [width, height, menus] of [
      [1280, 800, ["view", "help"]],
      [700, 420, ["view", "help"]],
      [480, 420, ["view", "help"]],
      [360, 420, ["help"]],
    ] as const) {
      const board = await open(`menu-inside-${width}`, width, height);
      for (const name of menus) {
        await board.part(name).click();
        const box = await board.part(`${name}-menu`).boundingBox();
        expect([width, name, box !== null && box.x >= 0 && box.x + box.width <= width]).toEqual([
          width,
          name,
          true,
        ]);
        // Under 480 px the menu hangs from the header, 8 px from the window's edge, wherever its
        // button falls with the fonts at hand.
        if (width < 480) expect(Math.round((box?.x ?? 0) + (box?.width ?? 0))).toBe(width - 8);
        await board.part(name).click();
      }
      await board.close();
    }
  });

  test("the Help menu moves with the same keys, and opens on its first item, How AskStage works", async () => {
    const board = await open("help-keys");
    const helpItem = () =>
      board.page.evaluate(() => document.activeElement?.getAttribute("data-help"));
    await board.part("help").focus();
    await board.page.keyboard.press("ArrowDown");
    expect(await helpItem()).toBe("docs");
    await board.page.keyboard.press("ArrowDown");
    expect(await helpItem()).toBe("legend");
    await board.page.keyboard.press("End");
    expect(await helpItem()).toBe("source");
    await board.page.keyboard.press("Home");
    expect(await helpItem()).toBe("docs");
    await board.page.keyboard.press("Escape");
    expect(await board.shown("help-menu")).toBe(false);
    expect(await focused(board.page)).toBe("help");
    // Tab closes the menu and lets the focus move on, out of the menu.
    await board.page.keyboard.press("ArrowDown");
    expect(await board.shown("help-menu")).toBe(true);
    await board.page.keyboard.press("Tab");
    expect(await board.shown("help-menu")).toBe(false);
    await board.close();
  });

  test("a press on a bare part of an open menu keeps the focus in it: Escape closes it and gives the focus back to its button, and a Tab leaves none open", async () => {
    for (const [button, bare] of [
      ["help", '[data-shell="help-version"]'],
      ["view", "#as-view-theme"],
    ] as const) {
      const board = await open(`bare-press-${button}`);
      for (const key of ["Escape", "Tab"]) {
        await board.part(button).click();
        expect(await board.shown(`${button}-menu`)).toBe(true);
        await board.page.locator(bare).click();
        expect(await board.shown(`${button}-menu`)).toBe(true);
        expect(await board.page.evaluate(() => document.activeElement?.tagName)).not.toBe("BODY");
        await board.page.keyboard.press(key);
        expect([button, key, await board.shown(`${button}-menu`)]).toEqual([button, key, false]);
        if (key === "Escape") expect(await focused(board.page)).toBe(button);
      }
      await board.close();
    }
  });

  test("the bare menu, which holds the focus and is no control, draws no ring", async () => {
    const board = await open("bare-box");
    await board.part("help").click();
    await board.page.locator('[data-shell="help-version"]').click();
    const menu = board.part("help-menu");
    expect(await menu.evaluate((node) => node === document.activeElement)).toBe(true);
    expect(await menu.evaluate((node) => getComputedStyle(node).outlineStyle)).toBe("none");
    await board.close();
  });
});

describe("what a choice in the View menu applies and keeps", () => {
  test("Animation off is kept and puts the root at rest, and a click turns it on again", async () => {
    const board = await open("view-animation");
    await board.part("view").click();
    expect(await board.part("animation").getAttribute("aria-checked")).toBe("true");
    await board.part("animation").click();
    await until(
      async () =>
        (await board.page.evaluate(() =>
          document.documentElement.getAttribute("data-animation"),
        )) === "off",
      "the animation to stop",
    );
    expect(await board.part("animation").getAttribute("aria-checked")).toBe("false");
    expect(board.up.filter((m) => m.type === "preferences").at(-1)?.set).toEqual({
      animation: "off",
    });
    expect(await board.shown("view-menu")).toBe(true);
    await board.part("animation").click();
    await until(
      async () =>
        (await board.page.evaluate(() =>
          document.documentElement.getAttribute("data-animation"),
        )) === null,
      "the animation to run",
    );
    await board.close();
  });

  test("each choice goes to the session as one preference, in the kept names", async () => {
    const board = await open("view-keeps");
    await board.part("view").click();
    await board.part("mode").locator('[data-mode="dark"]').click();
    await board.part("list-form").locator('[data-list="strip"]').click();
    await board.part("list-form").locator('[data-list="auto"]').click();
    await board.part("mode").locator('[data-mode="system"]').click();
    const sent = board.up.filter((m) => m.type === "preferences").map((m) => m.set);
    expect(sent.slice(-4)).toEqual([
      { mode: "dark" },
      { list: "strip" },
      { list: "auto" },
      { mode: "system" },
    ]);
    await board.close();
  });

  test("a theme's dot is the ink of the theme in the mode shown, and no style attribute is written", async () => {
    const board = await open("view-dots");
    await board.page.emulateMedia({ colorScheme: "dark" });
    await board.part("view").click();
    await board.part("mode").locator('[data-mode="dark"]').click();
    const dot = (name: string) =>
      board
        .part("theme")
        .locator(`[data-theme="${name}"] .as-swatch`)
        .evaluate((node) => {
          const probe = document.createElement("i");
          document.body.append(probe);
          probe.style.setProperty("color", "#A78BFA");
          const violet = getComputedStyle(probe).color;
          probe.remove();
          return { background: getComputedStyle(node).backgroundColor, violet };
        });
    const violet = await dot("Violet");
    expect(violet.background).toBe(violet.violet);
    await board.part("mode").locator('[data-mode="light"]').click();
    expect((await dot("Violet")).background).not.toBe(violet.violet);
    await board.part("mode").locator('[data-mode="system"]').click();
    expect(await board.violations()).toEqual([]);
    await board.close();
  });
});

describe("the progress (Issue #75)", () => {
  test("says the count, with a segment for each question, and a figure for each other state that has one", async () => {
    const board = await open("progress-states");
    const progress = board.part("progress");
    await until(async () => (await board.text("progress")).startsWith("0 of 4 sent"), "the count");
    expect(await progress.getAttribute("aria-label")).toBeNull();
    expect(await board.part("progress-text").textContent()).toBe("0 of 4 sent, 4 open");
    expect(await board.part("progress-count").textContent()).toBe("0 of 4 sent");
    expect(await board.part("progress-meter").locator("i").count()).toBe(4);
    expect(
      await board
        .part("progress-meter")
        .locator("i")
        .evaluateAll((all) => all.map((segment) => segment.getAttribute("title"))),
    ).toEqual(["Question 1 · Open", "Question 2 · Open", "Question 3 · Open", "Question 4 · Open"]);
    expect(
      await board.part("progress-meter").evaluate((node) => node.hasAttribute("data-dense")),
    ).toBe(false);
    // All three parts are hidden from a screen reader: the part's own name says the whole.
    for (const name of ["progress-count", "progress-meter", "progress-rest"]) {
      expect(await board.part(name).getAttribute("aria-hidden")).toBe("true");
    }

    await board.select("retention");
    await board.page.click('[data-option="d30"]');
    await until(
      async () =>
        (await board.part("progress-text").textContent()) === "0 of 4 sent, 1 ready, 3 open",
      "a ready answer",
    );
    expect(
      await board
        .part("progress-meter")
        .locator("i")
        .evaluateAll((all) => all.map((segment) => segment.getAttribute("data-state"))),
    ).toEqual(["open", "open", "open", "ready"]);
    expect(await board.part("progress-meter").locator("i").nth(3).getAttribute("title")).toBe(
      "Question 4 · Ready to send",
    );
    const figures = await board
      .part("progress-rest")
      .locator(".as-count")
      .evaluateAll((all) => all.map((figure) => figure.textContent));
    expect(figures).toEqual(["1ready", "3open"]);
    await board.close();
  });

  test("is whole in a second row from 900 to 1439 px wide, in words, and keeps the count at every size", async () => {
    const board = await open("progress-width", 1439, 800);
    const row = async () => (await board.part("progress").boundingBox())?.y ?? 0;
    const controls = async () => (await board.part("send-all").boundingBox())?.y ?? 0;
    expect(await row()).toBeGreaterThan((await controls()) + 20);
    expect(await board.part("progress-rest").evaluate((n) => n.scrollWidth <= n.clientWidth)).toBe(
      true,
    );
    await board.page.setViewportSize({ width: 1440, height: 800 });
    // One row from 1440 px wide: the facts stand beside the controls.
    expect(Math.abs((await row()) - (await controls()))).toBeLessThan(40);
    await board.page.setViewportSize({ width: 360, height: 420 });
    expect(await board.shown("progress-count")).toBe(true);
    expect(await board.text("progress-count")).toBe("0 of 4 sent");
    // Under 700 px the figures lose their words; under 480 the meter goes.
    await board.page.setViewportSize({ width: 699, height: 800 });
    expect(await board.part("progress-rest").locator(".as-count-word").first().isVisible()).toBe(
      false,
    );
    expect(await board.shown("progress-meter")).toBe(true);
    await board.page.setViewportSize({ width: 479, height: 800 });
    expect(await board.shown("progress-meter")).toBe(false);
    await board.close();
  });

  test("past 16 questions the meter is one bar, and the width is set through the CSSOM: the board's policy is not broken", async () => {
    const ask = await world.session.ask({
      askId: `progress-dense-${Date.now()}`,
      questions: Array.from({ length: 20 }, (_, index) => ({
        id: `d${index}`,
        title: `Dense ${index}`,
        plain: { text: "Yes or no?", free: true },
      })),
    });
    const board = await Board.open(world, ask);
    await until(
      async () => (await board.part("progress-meter").locator("i").count()) === 20,
      "20 segments",
    );
    expect(
      await board.part("progress-meter").evaluate((node) => node.hasAttribute("data-dense")),
    ).toBe(true);
    expect(
      await board
        .part("progress-meter")
        .evaluate((node) => node.style.getPropertyValue("--segments")),
    ).toBe("20");
    expect(await board.violations()).toEqual([]);
    await board.close();
  });
});

describe("the agent's status", () => {
  const where = (board: Board) =>
    board.part("status").evaluate((node) => node.parentElement?.getAttribute("data-shell"));

  test("stands at the head of the chat from 700 px wide, in the header under it, and moves when the window crosses", async () => {
    const board = await open("status-place");
    expect(await board.page.locator('[data-shell="status"]').count()).toBe(1);
    expect(await where(board)).toBe("chat-status");
    expect(
      await board.page.evaluate(() =>
        document
          .querySelector('[data-shell="chat-head"]')
          ?.nextElementSibling?.getAttribute("data-shell"),
      ),
    ).toBe("chat-status");
    expect(await board.shown("status")).toBe(true);
    await board.page.setViewportSize({ width: 699, height: 800 });
    await until(async () => (await where(board)) === "header-slot", "the status in the header");
    expect(await board.shown("status")).toBe(true);
    expect(await board.page.locator('[data-shell="status"]').count()).toBe(1);
    await board.page.setViewportSize({ width: 700, height: 800 });
    await until(async () => (await where(board)) === "chat-status", "the status in the chat");
    await board.close();
  });

  test("holds the state and the activity apart, with one dot", async () => {
    const board = await open("status-parts");
    await world.session.update(board.ask.askId, [
      { action: "activity", text: "rewriting the page of question 4" },
    ]);
    await until(
      async () =>
        (await board.text("status-text")) === "Agent working: rewriting the page of question 4",
      "the activity",
    );
    expect(await board.text("status-state")).toBe("Agent working");
    expect(await board.text("status-activity")).toBe(": rewriting the page of question 4");
    // One dot only: the shell's stand-in is not drawn under the look's.
    expect(
      await board.part("status-dot").evaluate((node) => getComputedStyle(node, "::before").content),
    ).toBe("none");
    await board.page.setViewportSize({ width: 479, height: 800 });
    await until(() => board.shown("status-state"), "the status in the header");
    expect(await board.shown("status-activity")).toBe(false);
    await board.close();
  });
});

describe("a closed session and an ended board keep less of the header (Issue #81)", () => {
  /** The parts' computed display: hidden whatever rule gives them a display. */
  const visible = (board: Board, names: readonly string[]) =>
    board.page.evaluate(
      (all) =>
        Object.fromEntries(
          all.map((name) => {
            const node = document.querySelector<HTMLElement>(`[data-shell="${name}"]`);
            return [
              name,
              node !== null &&
                getComputedStyle(node).display !== "none" &&
                node.getClientRects().length > 0,
            ];
          }),
        ),
      names,
    );

  test("once closed, Send, Close and the rule are hidden; the title, the progress, View and Help stay", async () => {
    const board = await open("closed-head");
    await world.session.update(board.ask.askId, [
      { action: "close", reason: "I have what I need." },
    ]);
    await until(() => board.shown("closing-bar"), "the countdown");
    expect(await visible(board, ["send-all", "close", "head-rule"])).toEqual({
      "send-all": false,
      close: false,
      "head-rule": false,
    });
    expect(await visible(board, ["wordmark", "title", "progress", "view", "help"])).toEqual({
      wordmark: true,
      title: true,
      progress: true,
      view: true,
      help: true,
    });
    // Nothing was answered, and the session is closed: not answered, as the word.
    expect(await board.part("progress-text").textContent()).toBe("0 of 4 sent, 4 not answered");
    await board.close();
  });

  test("a board that ended because another tab took it over keeps the wordmark, the title and Help: no View, no progress, no status, no Chat", async () => {
    const board = await open("ended-head", 600, 800);
    const other = await world.context.newPage();
    await other.goto(board.ask.board);
    await other.waitForSelector('[data-shell="question"]', { state: "attached" });
    await other.close();
    await until(
      async () => (await board.part("root").getAttribute("data-ended")) === "moved",
      "the board to end",
    );
    expect(
      await visible(board, [
        "progress",
        "header-facts",
        "status",
        "header-slot",
        "chat-status",
        "chat-toggle",
        "send-all",
        "close",
        "head-rule",
        "view",
        "view-host",
      ]),
    ).toEqual({
      progress: false,
      "header-facts": false,
      status: false,
      "header-slot": false,
      "chat-status": false,
      "chat-toggle": false,
      "send-all": false,
      close: false,
      "head-rule": false,
      view: false,
      "view-host": false,
    });
    await board.page.setViewportSize({ width: 1280, height: 800 });
    expect(await visible(board, ["wordmark", "title", "view", "help", "chat-status"])).toEqual({
      wordmark: true,
      title: true,
      view: false,
      help: true,
      "chat-status": false,
    });
    await board.close();
  });

  test("a board the session discarded shows no View either, and an open menu goes with it", async () => {
    const board = await open("ended-discarded", 1280, 800);
    await board.part("view").click();
    expect(await board.shown("view-menu")).toBe(true);
    board.tell({ version: BOARD_PROTOCOL_VERSION, type: "discarded", reason: "session-exit" });
    await until(
      async () => (await board.part("root").getAttribute("data-ended")) === "discarded",
      "the board to end",
    );
    expect(await visible(board, ["view", "view-menu", "help"])).toEqual({
      view: false,
      "view-menu": false,
      help: true,
    });
    await board.close();
  });
});
