// A page's citation in Chromium, against the real session process and the real shell (page contract,
// 5.7, claim F13; docs/threat-model.md, T-16, the open point; spine AD-18): a real click inside the
// frame opens one of the page's declared links beside the question, marked "Asked by the page"; a
// cite the page's script posts with no click opens nothing, nor does one after the frame lost the
// focus; a web address and a document are shown in the Links dialog and nothing opens; a malformed
// cite tells the user and the page nothing.

import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { Page } from "playwright";
import {
  Board,
  type Message,
  shellSaid,
  sleep,
  startWorld,
  stopWorld,
  until,
  type World,
} from "./harness.ts";
import { PAGES_FOLDER } from "./session.ts";

const FIXTURES = join(import.meta.dir, "pages");
let world: World;
beforeAll(async () => {
  world = await startWorld();
  const project = world.session.project;
  mkdirSync(join(project, "docs"), { recursive: true });
  mkdirSync(join(project, "src"), { recursive: true });
  writeFileSync(
    join(project, "docs", "notes.md"),
    "# Notes\n\nOpening words.\n\n## Details\n\nThe details.\n",
  );
  writeFileSync(join(project, "docs", "other.md"), "# Other\n");
  writeFileSync(join(project, "docs", "whole.md"), "# Whole\n");
  writeFileSync(join(project, "docs", "figures.xlsx"), "not really a sheet");
  writeFileSync(
    join(project, "src", "retry.ts"),
    "// Retries\nexport const delays = [1, 2, 4];\nexport const next = (n: number) => delays[n] ?? 8;\n",
  );
  world.session.copyPage("citing.html", join(FIXTURES, "citing.html"));
  world.session.copyPage("scripted.html", join(FIXTURES, "scripted.html"));
  world.session.copyPage("refocusing.html", join(FIXTURES, "refocusing.html"));
});
afterAll(async () => {
  await stopWorld(world);
});

let count = 0;
const askOf = () => {
  count += 1;
  return world.session.ask({
    askId: `page-cite-${count}`,
    title: "A page that cites",
    links: [{ name: "Whole session", file: "docs/whole.md" }],
    questions: [
      {
        id: "cite",
        title: "Cites",
        links: [
          { name: "Retry loop", file: "src/retry.ts" },
          { name: "Notes", file: "docs/notes.md" },
          { name: "Provider API", url: "https://links.test/api" },
          { name: "Figures", file: "docs/figures.xlsx" },
        ],
      },
      {
        id: "scripted",
        title: "Cites by itself",
        links: [
          { name: "Notes", file: "docs/notes.md" },
          { name: "Provider API", url: "https://links.test/api" },
        ],
      },
      {
        id: "refocus",
        title: "Takes the focus back",
        links: [
          { name: "Retry loop", file: "src/retry.ts" },
          { name: "Notes", file: "docs/notes.md" },
        ],
      },
      {
        id: "other",
        title: "Another page",
        links: [{ name: "Secret notes", file: "docs/other.md" }],
      },
    ],
    pages: [
      { file: `${PAGES_FOLDER}/citing.html`, questions: ["cite"] },
      { file: `${PAGES_FOLDER}/scripted.html`, questions: ["scripted"] },
      { file: `${PAGES_FOLDER}/refocusing.html`, questions: ["refocus"] },
      { file: `${PAGES_FOLDER}/probe.html`, questions: ["other"] },
    ],
  });
};

const WIDE = { width: 1100, height: 800 };
const NARROW = { width: 690, height: 800 };
const open = async (size = WIDE): Promise<Board> => {
  const board = await Board.open(world, await askOf(), {
    before: (page: Page) => page.setViewportSize(size),
  });
  // Under 700 px wide the shell lays its sides out when it loads, and a citation does nothing for a
  // second after a layout move (T-16): a click before then is dropped, by design, and the test with it.
  if (size === NARROW) await sleep(1_200);
  return board;
};

const pane = (board: Board) => board.page.locator('[data-shell="ref"]');
const paneOpen = async (board: Board) =>
  (await pane(board).count()) > 0 && (await pane(board).isVisible());
const focusIsInFrame = (board: Board) =>
  board.page.evaluate(() => document.activeElement?.tagName === "IFRAME");

const states = async (frame: Awaited<ReturnType<Board["pageFrame"]>>) =>
  (await shellSaid(frame)).filter((message: Message) => message.type === "state").length;

describe("F13: a page's citation", () => {
  test("F13: a real click on a citation opens the link beside the question, marked as the page's", async () => {
    const board = await open();
    const frame = await board.pageFrame("cite");
    await frame.click("#code");
    await until(() => paneOpen(board), "the pane");
    expect(await pane(board).locator(".as-doc-title").textContent()).toBe("Retry loop");
    expect(await pane(board).locator(".as-doc-file").textContent()).toContain("src/retry.ts:2-3");
    expect(await pane(board).locator('[data-shell="asked-by-page"]').textContent()).toBe(
      "Asked by the page",
    );
    await until(
      async () => (await pane(board).locator(".as-code").textContent())?.includes("delays"),
      "the file's text",
    );
    // The page was told nothing, and the user no refusal.
    expect((await board.refused()).count).toBe(0);
    expect(board.sent("open")).toBe(0);
    await board.close();
  });

  test("F13: a heading of a Markdown file opens it at the heading, still marked", async () => {
    const board = await open();
    const frame = await board.pageFrame("cite");
    await frame.click("#notes");
    await until(() => paneOpen(board), "the pane");
    expect(await pane(board).locator(".as-doc-file").textContent()).toContain(
      "docs/notes.md#details",
    );
    expect(await pane(board).locator('[data-shell="asked-by-page"]').count()).toBe(1);
    await board.close();
  });

  test("F13: a cite the page's script posts, with no click, opens nothing, however often", async () => {
    const board = await open();
    const frame = await board.pageFrame("scripted");
    await sleep(2800);
    expect(await paneOpen(board)).toBe(false);
    expect(await board.page.locator("dialog[open]").count()).toBe(0);
    expect(board.sent("read")).toBe(0);
    expect(board.sent("open")).toBe(0);
    expect(world.consoleLines.some((line) => line.includes("cite-act"))).toBe(true);
    expect((await board.refused()).count).toBe(0);
    expect(frame.url()).toContain("/p/");
    await board.close();
  });

  test("F13: a cite posted from outside the frame's own click, by the test's script, opens nothing", async () => {
    const board = await open();
    const frame = await board.pageFrame("cite");
    // The script runs with a gesture of its own but the frame does not hold the focus.
    await frame.evaluate(() =>
      parent.postMessage({ askstage: 1, type: "cite", link: "Notes" }, "*"),
    );
    await sleep(600);
    expect(await paneOpen(board)).toBe(false);
    await board.close();
  });

  test("F13: a page that cites a link for each click gets each one, and keeps the focus while the file arrives", async () => {
    // An interactive diagram cites one declared link for each element the user clicks (Issue #253).
    const board = await open();
    const frame = await board.pageFrame("cite");
    await frame.click("#code");
    await until(() => paneOpen(board), "the pane");
    await until(
      async () => (await pane(board).locator(".as-code").textContent())?.includes("delays"),
      "the file's text",
    );
    expect(await focusIsInFrame(board)).toBe(true);
    // The pane moved the layout, and a citation waits a second after that (T-4, T-16).
    await sleep(1300);
    await frame.click("#notes");
    await until(
      async () => (await pane(board).locator(".as-doc-title").textContent()) === "Notes",
      "the second citation",
    );
    await until(
      async () => (await pane(board).textContent())?.includes("The details"),
      "the Markdown file's section",
    );
    // The heading was scrolled to, not focused: the page still holds the focus.
    expect(await focusIsInFrame(board)).toBe(true);
    await until(
      async () =>
        (await board.page.locator('[data-shell="ref-live"]').textContent()) ===
        "Asked by the page: Notes, a section",
      "the pane's words",
    );
    // A pane that is only replaced moves nothing: the next click is heard at once.
    await frame.click("#code");
    await until(
      async () => (await pane(board).locator(".as-doc-title").textContent()) === "Retry loop",
      "the third citation",
    );
    await until(
      async () =>
        (await board.page.locator('[data-shell="ref-live"]').textContent()) ===
        "Asked by the page: Retry loop, lines 2 to 3",
      "the pane's new words",
    );
    expect(await focusIsInFrame(board)).toBe(true);
    expect((await board.refused()).count).toBe(0);
    await board.close();
  });

  // X-1 of the review of Issue #253: a page that takes the focus back and keeps citing must not keep the
  // user from dismissing its reference. The user's close drops the page's cites until the activation lapses.
  for (const [name, size] of [
    ["the pane", WIDE],
    ["the dialog under 700 px", NARROW],
  ] as const) {
    test(`F13: a page that refocuses and cites every 150 ms cannot keep the user from closing ${name}`, async () => {
      const board = await open(size);
      const frame = await board.pageFrame("refocus");
      await frame.click("#go");
      const closeSelector = '[data-shell="links-doc-close"]';
      const shown = async () =>
        size === WIDE ? paneOpen(board) : (await board.page.locator("dialog[open]").count()) > 0;
      await until(shown, "the reference", 10_000, async () =>
        world.consoleLines
          .filter((line) => line.includes("cite"))
          .slice(-5)
          .join(" | "),
      );
      // The reference changes while the page keeps citing; Close is never held.
      await sleep(500);
      await board.page.locator(closeSelector).click();
      await sleep(1500);
      expect(await shown()).toBe(false);
      // The activation lapses with no act of the user, and the page's cites find no act behind them.
      await sleep(5600);
      expect(await shown()).toBe(false);
      expect(world.consoleLines.some((line) => line.includes("cite-closed"))).toBe(true);
      await board.close();
    });
  }

  test("F13: a web address and a document are shown in the Links dialog, marked, and nothing opens", async () => {
    const board = await open();
    const frame = await board.pageFrame("cite");
    const tabs = world.context.pages().length;
    await frame.click("#web");
    await board.page.locator('[data-shell="links"][open]').waitFor();
    expect(
      await board.page.locator('[data-shell="links"] [data-shell="asked-by-page"]').isVisible(),
    ).toBe(true);
    expect(
      await board.page
        .locator('[data-shell="links"] [data-kind="web"] .as-link-target')
        .textContent(),
    ).toBe("https://links.test/api");
    expect(world.context.pages().length).toBe(tabs);
    expect(board.sent("open")).toBe(0);
    expect(board.sent("read")).toBe(0);
    expect(await paneOpen(board)).toBe(false);
    await board.page.locator('[data-shell="links-close"]').click();
    // The user closed what the page opened: its cites wait for the activation to lapse (the dismiss latch).
    await sleep(5600);
    await frame.click("#sheet");
    await board.page.locator('[data-shell="links"][open]').waitFor();
    expect(board.sent("open")).toBe(0);
    expect(world.context.pages().length).toBe(tabs);
    await board.close();
  });

  test("F13: under 700 px wide the reference is the dialog, marked the same way", async () => {
    const board = await open(NARROW);
    const frame = await board.pageFrame("cite");
    await frame.click("#notes");
    await board.page.locator('[data-shell="links-doc"][open]').waitFor();
    expect(
      await board.page
        .locator('[data-shell="links-doc"] [data-shell="asked-by-page"]')
        .textContent(),
    ).toBe("Asked by the page");
    await board.close();
  });

  test("F13: a malformed cite, and a link of another question or of the ask, tell nobody anything", async () => {
    const board = await open();
    const frame = await board.pageFrame("cite");
    await sleep(500);
    const before = await states(frame);
    await frame.click("#bad");
    await frame.click("#other");
    await sleep(1800);
    expect(await paneOpen(board)).toBe(false);
    expect(await board.page.locator("dialog[open]").count()).toBe(0);
    // Neither a notice nor a `state` the page could read the outcome from.
    expect((await board.refused()).count).toBe(0);
    expect(await board.part("refused").isVisible()).toBe(false);
    expect(await states(frame)).toBe(before);
    expect(board.sent("read")).toBe(0);
    await board.close();
  });

  test("F13: an honoured citation posts the page no state: the page is told nothing", async () => {
    const board = await open();
    const frame = await board.pageFrame("cite");
    await sleep(500);
    const before = await states(frame);
    await frame.click("#code");
    await until(() => paneOpen(board), "the pane");
    await sleep(800);
    expect(await states(frame)).toBe(before);
    await board.close();
  });

  test("F13: a cite from a frame the page made inside itself is a message from another window and opens nothing", async () => {
    const board = await open();
    const frame = await board.pageFrame("cite");
    await frame.click("#nest");
    const inner = await until(() => frame.childFrames()[0], "the page's own frame");
    await inner.click("#inner");
    await sleep(900);
    expect(await paneOpen(board)).toBe(false);
    expect(await board.page.locator("dialog[open]").count()).toBe(0);
    expect(await board.foreign()).toBeGreaterThan(0);
    await board.close();
  });

  for (const how of ["Close", "Escape"] as const) {
    test(`F13: under 700 px, ${how} on the dialog the page's citation opened does not give the page the focus`, async () => {
      const board = await open(NARROW);
      const frame = await board.pageFrame("cite");
      await frame.click("#notes");
      await board.page.locator('[data-shell="links-doc"][open]').waitFor();
      if (how === "Close") await board.page.locator('[data-shell="links-doc-close"]').click();
      else await board.page.keyboard.press("Escape");
      await board.page
        .locator('[data-shell="links-doc"][open]')
        .waitFor({ state: "detached" })
        .catch(() => undefined);
      await sleep(300);
      expect(await focusIsInFrame(board)).toBe(false);
      await board.close();
    });

    test(`F13: ${how} on the Links dialog a page's citation brought up does not give the page the focus`, async () => {
      const board = await open();
      const frame = await board.pageFrame("cite");
      await frame.click("#web");
      await board.page.locator('[data-shell="links"][open]').waitFor();
      if (how === "Close") await board.page.locator('[data-shell="links-close"]').click();
      else await board.page.keyboard.press("Escape");
      await sleep(300);
      expect(await board.page.locator('[data-shell="links"][open]').count()).toBe(0);
      expect(await focusIsInFrame(board)).toBe(false);
      await board.close();
    });
  }

  test("F13: Close in the pane does not give the page the focus", async () => {
    const board = await open();
    const frame = await board.pageFrame("cite");
    await frame.click("#code");
    await until(() => paneOpen(board), "the pane");
    await board.page.locator('[data-shell="links-doc-close"]').click();
    const focusedFrame = await board.page.evaluate(
      () => document.activeElement?.tagName === "IFRAME",
    );
    expect(focusedFrame).toBe(false);
    await board.close();
  });
});
