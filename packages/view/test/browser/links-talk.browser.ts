// Talking to the agent about a file in the enlarged view, in Chromium against the real session
// process and the real shell (Issue #197; page contract 6.2 and 6.3; EXPERIENCE.md, "Links", 7): the
// formatted cited lines, the enlarged view and its keys, the chat with a reference that a selection
// narrows, a question pinned to a passage, and the round trip: the agent reads `about` in its log and
// replies to the thread, which shows in the thread's card and in the chat.

import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { Board, startWorld, stopWorld, until, type World } from "./harness.ts";

const EPIC = [
  "# Epic 4: Titles",
  "",
  "Each title records the act that grants it and moves through a fixed set of states.",
  "",
  "#### Story 4.3: Title states",
  "",
  "As an **officer**, I want each title to show its state.",
  "",
  "**Acceptance criteria**",
  "",
  "- The list filters by state.",
  "- A state change is recorded with its date and author.",
  "",
  "| State | Meaning |",
  "|---|---|",
  "| `draft` | Being written; not yet valid |",
  "| `active` | In force |",
  "| `archived` | Closed and kept for the record |",
  "",
  "An `archived` title is read-only. Only an administrator can archive a title.",
  "",
  "**Out of scope:** renewals, which story 4.7 covers.",
  "",
  "#### Story 4.4: Title history",
  "",
  "History text.",
  "",
].join("\n");

let world: World;
beforeAll(async () => {
  world = await startWorld();
  mkdirSync(join(world.session.project, "docs"), { recursive: true });
  writeFileSync(join(world.session.project, "docs", "epics.md"), EPIC);
  mkdirSync(join(world.session.project, "src"), { recursive: true });
  writeFileSync(
    join(world.session.project, "src", "retry.ts"),
    Array.from({ length: 30 }, (_, at) => `export const line${at + 1} = ${at + 1};`).join("\n"),
  );
});
afterAll(async () => {
  await stopWorld(world);
});

const SHOTS = process.env.ASKSTAGE_SHOTS;
let counter = 0;
const open = async () => {
  counter += 1;
  const ask = await world.session.ask({
    askId: `talk-${counter}`,
    title: "Title states",
    questions: [
      {
        id: "states",
        title: "Title states",
        plain: {
          text: "How many states? See [the epic](docs/epics.md:14-18) and [the loop](src/retry.ts:10-12).",
          options: [
            { id: "five", label: "Five" },
            { id: "four", label: "Four" },
          ],
        },
      },
    ],
  });
  const board = await Board.open(world, ask, {
    before: async (page) => {
      await page.setViewportSize({ width: 1400, height: 860 });
    },
  });
  return { ask, board, page: board.page };
};
const shot = async (board: Board, name: string) => {
  if (SHOTS !== undefined) await board.page.screenshot({ path: join(SHOTS, `${name}.png`) });
};

describe("Issue #197: the enlarged view and the talk about a file", () => {
  test("the cited lines are formatted, Source shows the rows, the enlarged view opens and closes on Esc with the focus back", async () => {
    const { board, page } = await open();
    await page.locator(".as-cite").first().click();
    const pane = page.locator(".as-ref");
    await until(async () => (await pane.locator("[data-hit]").count()) > 0, "the cited blocks");
    expect(
      await pane
        .locator("[data-hit]")
        .first()
        .evaluate((node) => node.tagName),
    ).toBe("TABLE");
    expect(await pane.locator(".as-doc-fold").count()).toBe(2);
    await pane.getByRole("button", { name: "Source" }).click();
    expect(await pane.locator(".as-code [data-hit]").count()).toBe(5);
    await pane.getByRole("button", { name: "Formatted" }).click();

    await pane.getByRole("button", { name: "Enlarge the view" }).click();
    const big = page.locator('[data-shell="links-doc-big"]');
    await big.waitFor({ state: "visible" });
    await shot(board, "enlarged");
    const box = await big.boundingBox();
    expect(box?.width).toBeLessThanOrEqual(1100);
    expect(box?.height).toBeLessThanOrEqual(860 * 0.88 + 1);
    await page.keyboard.press("Escape");
    await big.waitFor({ state: "hidden" });
    expect(await pane.locator("[data-hit]").count()).toBeGreaterThan(0);
    expect(
      await page.evaluate(() => document.activeElement?.getAttribute("data-action") ?? ""),
    ).toBe("enlarge");
  });

  test("a question pinned to a passage: the agent reads about with the file's path, replies to the thread, and the reply shows in the card and in the chat", async () => {
    const { ask, board, page } = await open();
    await page.locator(".as-cite").first().click();
    const pane = page.locator(".as-ref");
    await pane.getByRole("button", { name: "Enlarge the view" }).click();
    const big = page.locator('[data-shell="links-doc-big"]');
    await big.waitFor({ state: "visible" });
    expect(await big.locator('[data-talk="chip-text"]').textContent()).toBe(
      "About: docs/epics.md:14-18",
    );
    // A click on a block chooses it; the button asks about it.
    await big.locator(".as-doc-body [data-hit]").click({ position: { x: 20, y: 20 } });
    await big.getByRole("button", { name: "Ask the agent about this" }).click();
    await big.locator('[data-talk="pop-text"]').fill("Is «archived» a state or a flag?");
    await shot(board, "ask-pop");
    await big.locator('[data-talk="pop-send"]').click();
    await big.locator("[data-thread]").waitFor();
    expect(await big.locator(".as-pin").first().getAttribute("data-pin")).toBe("1");

    const events = await world.session.collect(ask);
    const chat = events.events.find((event: { type: string }) => event.type === "chat");
    expect(chat.about).toMatchObject({ file: "docs/epics.md", lines: "14-18" });
    expect(chat.about.thread).toMatch(/^t-/);
    expect(chat.about.quote).toBeUndefined();
    expect(chat.about.link).toBeUndefined();
    await world.session.update(ask.askId, [
      { action: "reply", text: "A flag, I think.", to: chat.cursor, thread: chat.about.thread },
    ]);
    await until(async () => (await big.locator(".as-tcard-msg").count()) === 2, "the reply");
    await shot(board, "thread");
    expect(await big.locator('[data-talk="messages"]').textContent()).toContain("A flag, I think.");
    await page.keyboard.press("Escape");
    await big.waitFor({ state: "hidden" });
    // The same reply is in the board's own chat.
    expect(await board.text("chat")).toContain("A flag, I think.");
  });

  test("the chat: a selection narrows the reference and goes with the message; the cross sends a plain message", async () => {
    const { ask, board, page } = await open();
    await page.locator(".as-cite").first().click();
    await page.locator(".as-ref").getByRole("button", { name: "Enlarge the view" }).click();
    const big = page.locator('[data-shell="links-doc-big"]');
    await big.waitFor({ state: "visible" });
    const paragraph = big.locator(".as-doc-body p").filter({ hasText: "An archived title" });
    await paragraph.selectText();
    await paragraph.dispatchEvent("mouseup");
    expect(await big.locator('[data-talk="chip-text"]').textContent()).toBe(
      "About: docs/epics.md:20",
    );
    await shot(board, "chat-narrowed");
    await big.locator('[data-talk="text"]').fill("Does this hold for expired?");
    await big.locator('[data-talk="send"]').click();
    await until(async () => (await board.text("thread")).includes("Does this hold"), "the message");
    const events = await world.session.collect(ask);
    const chat = events.events.find((event: { type: string }) => event.type === "chat");
    expect(chat.about).toMatchObject({ file: "docs/epics.md", lines: "20" });
    expect(chat.about.quote).toContain("archived");
    await big.locator('[data-talk="chip-clear"]').click();
    await big.locator('[data-talk="text"]').fill("Plain");
    await big.locator('[data-talk="send"]').click();
    await until(async () => (await board.text("thread")).includes("Plain"), "the plain message");
    const next = await world.session.collect(ask, events.cursor);
    expect(
      next.events.find((event: { type: string }) => event.type === "chat").about,
    ).toBeUndefined();
  });

  test("a selection over two rows of a source file carries the rows' text and none of the line numbers", async () => {
    const { ask, board, page } = await open();
    await page.locator(".as-cite").nth(1).click();
    await page.locator(".as-ref").getByRole("button", { name: "Enlarge the view" }).click();
    const big = page.locator('[data-shell="links-doc-big"]');
    await big.waitFor({ state: "visible" });
    expect(await big.locator('[data-talk="chip-text"]').textContent()).toBe(
      "About: src/retry.ts:10-12",
    );
    await page.evaluate(() => {
      const rows = document.querySelectorAll(
        '.as-doc-big .as-code [data-line="10"], .as-doc-big .as-code [data-line="11"]',
      );
      const range = document.createRange();
      range.setStartBefore(rows[0] as Node);
      range.setEndAfter(rows[1] as Node);
      const selection = getSelection();
      selection?.removeAllRanges();
      selection?.addRange(range);
    });
    await big.locator('.as-code [data-line="11"]').dispatchEvent("mouseup");
    expect(await big.locator('[data-talk="chip-text"]').textContent()).toBe(
      "About: src/retry.ts:10-11",
    );
    await big.locator('[data-talk="text"]').fill("These two?");
    await big.locator('[data-talk="send"]').click();
    await until(async () => (await board.text("thread")).includes("These two?"), "the message");
    const events = await world.session.collect(ask);
    const chat = events.events.find((event: { type: string }) => event.type === "chat");
    expect(chat.about).toMatchObject({ file: "src/retry.ts", lines: "10-11" });
    expect(chat.about.quote).toContain("export const line10 = 10;");
    expect(chat.about.quote).toContain("export const line11 = 11;");
    // The gutter's numbers are not in the file: they are not in the passage.
    expect(chat.about.quote).not.toMatch(/(^|\n)\s*1[01]\s*export/);
  });
});
