// The links in the shell, in Chromium against the real session process and the real shell (page
// contract, 3.1, claims F4, F5, F7 and F8; docs/threat-model.md, T-16): the control in the page's
// head, the Links dialog and its rows, the control that opens a web address, "Open in its
// application", the board reached over the network, links the agent replaces under the open dialog,
// the holds when the dialog closes, and the layout. The Markdown view (claim F3) has its own file.
// Each test's name starts with its claim. A web address of a test names the host `links.test`, which
// the browser's resolver sends to the sink: no request leaves the machine.

import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Page } from "playwright";
import { Board, post, sleep, startWorld, stopWorld, until, type World } from "./harness.ts";
import { PAGES_FOLDER, type TestAsk } from "./session.ts";

const LAN_NAME = "askstage.lan";
const configHome = realpathSync(mkdtempSync(join(tmpdir(), "askstage-links-")));
mkdirSync(join(configHome, "askstage"), { recursive: true });
writeFileSync(
  join(configHome, "askstage", "config.json"),
  JSON.stringify({ version: "1.0", lan: { address: "127.0.0.1", name: LAN_NAME } }),
);

let world: World;
let lan: World;

const prepare = (target: World): void => {
  const docs = join(target.session.project, "docs");
  mkdirSync(docs, { recursive: true });
  writeFileSync(join(docs, "notes.md"), "# Design notes\n\nPlain text.\n");
  writeFileSync(join(docs, "handbook.md"), "# Handbook\n");
  writeFileSync(join(docs, "report.pdf"), "%PDF-1.4\n");
};

beforeAll(async () => {
  world = await startWorld();
  lan = await startWorld({ configHome, mapped: [LAN_NAME] });
  prepare(world);
  prepare(lan);
});
afterAll(async () => {
  await stopWorld(world);
  await stopWorld(lan);
  rmSync(configHome, { recursive: true, force: true });
});

const VENDOR = "http://links.test/vendor?x=1#top";
let counter = 0;

/**
 * An ask whose links are on a question of the delivery page (two links), on the probe page's question
 * (one, a host the browser reads as another), on the plain question (one) and on the ask (one).
 */
const askOf = (
  target: World,
  label: string,
  extra: Record<string, unknown> = {},
): Promise<TestAsk> => {
  counter += 1;
  return target.session.ask({
    askId: `${label}-${counter}`,
    title: "Notification service · requirements review",
    questions: [
      {
        id: "guarantee",
        title: "Delivery guarantee",
        topic: "Delivery",
        links: [
          { name: "Vendor docs", url: VENDOR },
          { name: "Design notes", file: "docs/notes.md" },
        ],
      },
      { id: "retries", title: "Retry policy", topic: "Delivery" },
      {
        id: "rollout",
        title: "Rollout order",
        topic: "Planning",
        links: [{ name: "Host trick", url: "http://0x7f.1/x" }],
      },
      {
        id: "retention",
        title: "Retention of payloads",
        topic: "Data",
        plain: {
          text: "How long are payloads kept?",
          options: [
            { id: "d7", label: "7 days" },
            { id: "d30", label: "30 days", recommended: true },
          ],
          free: true,
        },
        links: [{ name: "Retention report", file: "docs/report.pdf" }],
      },
    ],
    pages: [
      { file: `${PAGES_FOLDER}/delivery.html`, questions: ["guarantee", "retries"] },
      { file: `${PAGES_FOLDER}/probe.html`, questions: ["rollout"] },
    ],
    links: [{ name: "Handbook", file: "docs/handbook.md" }],
    ...extra,
  });
};

const dialogOf = (board: Board) => board.page.locator('[data-shell="links"]');
const rowsOf = (board: Board) => dialogOf(board).locator(".as-link");
const rowFor = (board: Board, name: string) =>
  dialogOf(board).locator(".as-link", {
    has: board.page.locator(".as-link-name bdi").filter({ hasText: name }),
  });

const openLinks = async (board: Board) => {
  await board.part("links-open").click();
  await dialogOf(board).waitFor({ state: "visible" });
};

const keysIn = (board: Board): Promise<number[]> =>
  rowsOf(board).evaluateAll((rows) => rows.map((row) => Number(row.getAttribute("data-key"))));

const opensSent = (board: Board): number[] =>
  board.up.filter((message) => message.type === "open").map((message) => message.key);

const clientSized = async (board: Board, width: number, height: number) => {
  await board.page.setViewportSize({ width, height });
  await sleep(150);
};

describe("the control in the page's head", () => {
  test("F4: shows the number of links the dialog will list, for a page and for a plain question", async () => {
    const board = await Board.open(world, await askOf(world, "head-count"));
    await board.select("guarantee");
    const control = board.part("links-open");
    await until(() => control.isVisible(), "the Links control");
    expect(await control.locator(".as-links-word").textContent()).toBe("Links");
    expect(await control.locator(".as-links-count").textContent()).toBe("3");
    expect(await control.getAttribute("aria-label")).toBe("Links 3");
    await board.select("rollout");
    await until(async () => (await control.getAttribute("aria-label")) === "Links 2", "Links 2");
    await board.select("retention");
    await until(
      async () => (await board.text("page-head")).includes("Plain question"),
      "the plain head",
    );
    expect(await control.getAttribute("aria-label")).toBe("Links 2");
    await board.close();
  });

  test("F4: with links on the ask alone, the control counts the ask's own for any question", async () => {
    const ask = await world.session.ask({
      askId: `head-ask-only-${++counter}`,
      title: "t",
      questions: [{ id: "q1", title: "Q one" }],
      pages: [{ file: `${PAGES_FOLDER}/delivery.html`, questions: ["q1"] }],
      links: [{ name: "Handbook", file: "docs/handbook.md" }],
    });
    const board = await Board.open(world, ask);
    await until(() => board.part("links-open").isVisible(), "the Links control");
    expect(await board.part("links-open").getAttribute("aria-label")).toBe("Links 1");
    await openLinks(board);
    expect(await dialogOf(board).locator("h3").allTextContents()).toEqual([
      "For the whole session",
    ]);
    await board.close();
  });

  test("F4: an ask with no links has no control", async () => {
    const ask = await world.session.ask({
      askId: `head-none-${++counter}`,
      title: "t",
      questions: [{ id: "q1", title: "Q one" }],
      pages: [{ file: `${PAGES_FOLDER}/delivery.html`, questions: ["q1"] }],
    });
    const board = await Board.open(world, ask);
    await board.pageFrame("q1");
    expect(await board.shown("links-open")).toBe(false);
    await board.close();
  });

  test("F4: a closed session still shows the control, and its links can be read", async () => {
    const ask = await askOf(world, "head-closed");
    const board = await Board.open(world, ask);
    await world.session.update(ask.askId, [{ action: "close", reason: "done" }]);
    await board.page.waitForSelector('[data-shell="root"][data-closed-by]');
    await until(
      () => board.part("links-open").isVisible(),
      "the Links control on a closed session",
    );
    await openLinks(board);
    expect(await rowsOf(board).count()).toBe(3);
    await board.close();
  });

  test("F4: an ended board has none", async () => {
    const ask = await askOf(world, "head-ended");
    const first = await Board.open(world, ask);
    await until(() => first.part("links-open").isVisible(), "the Links control");
    // The board opens in another tab: this one ends.
    const second = await Board.open(world, ask);
    await until(
      async () =>
        (await first.page.locator('[data-shell="root"]').getAttribute("data-ended")) === "moved",
      "the first board to end",
    );
    expect(await first.shown("links-open")).toBe(false);
    await first.close();
    await second.close();
  });
});

describe("the dialog", () => {
  test("F4: nothing opens when links arrive or are pointed at: no tab, no request of the board, no hit on the sink", async () => {
    const board = await Board.open(world, await askOf(world, "nothing-opens"));
    const tabs: Page[] = [];
    world.context.on("page", (page) => tabs.push(page));
    await board.select("guarantee");
    await board.part("links-open").hover();
    await openLinks(board);
    for (const row of await rowsOf(board).all()) await row.hover();
    await sleep(400);
    expect(tabs.length).toBe(0);
    expect(board.up.filter((m) => m.type === "open" || m.type === "read")).toEqual([]);
    expect(world.sink.seen("links.test")).toEqual([]);
    await board.close();
  });

  test("F4: a row shows the name, the kind and the whole target before the control, grouped by question and the ask", async () => {
    const board = await Board.open(world, await askOf(world, "rows"));
    await board.select("guarantee");
    await until(() => board.part("links-open").isVisible(), "the control");
    await openLinks(board);
    expect(await dialogOf(board).locator("h2").textContent()).toBe("Links");
    expect(await dialogOf(board).locator("h3").allTextContents()).toEqual([
      "For question 1",
      "For the whole session",
    ]);
    const vendor = rowFor(board, "Vendor docs");
    expect(await vendor.locator(".as-link-kind").textContent()).toBe("Web page");
    expect(await vendor.locator(".as-link-target").textContent()).toBe(VENDOR);
    const notes = rowFor(board, "Design notes");
    expect(await notes.locator(".as-link-kind").textContent()).toBe("Markdown file");
    expect(await notes.locator(".as-link-target").textContent()).toBe("docs/notes.md");
    expect(await notes.locator(".as-link-actions button").allTextContents()).toEqual([
      "Read here",
      "Open in its application",
    ]);
    // The target is above the control that opens it.
    const target = (await vendor.locator(".as-link-target").boundingBox())?.y ?? 0;
    const control = (await vendor.locator(".as-link-actions > *").boundingBox())?.y ?? 0;
    expect(target).toBeLessThan(control);
    await board.close();
  });

  test("F4: the whole target is shown, wrapped and never cut, at the narrowest window", async () => {
    const long = `http://links.test/${"segment/".repeat(40)}end?query=${"a".repeat(80)}#fragment`;
    const ask = await askOf(world, "long-target", {
      links: [{ name: "A very long address", url: long }],
    });
    const board = await Board.open(world, ask);
    await clientSized(board, 360, 420);
    await openLinks(board);
    const target = rowFor(board, "A very long address").locator(".as-link-target");
    expect(await target.textContent()).toBe(long);
    const fit = await target.evaluate((node) => ({
      scroll: node.scrollWidth,
      client: node.clientWidth,
    }));
    expect(fit.scroll).toBeLessThanOrEqual(fit.client);
    await board.close();
  });

  test("F4: the web control is an a with the address as written, a new tab and no opener; pressing it opens a tab at that address with no opener and no referrer", async () => {
    const board = await Board.open(world, await askOf(world, "web-control"));
    await board.select("guarantee");
    await until(() => board.part("links-open").isVisible(), "the control");
    await openLinks(board);
    const link = rowFor(board, "Vendor docs").locator("a");
    expect(await link.count()).toBe(1);
    expect(await link.getAttribute("href")).toBe(VENDOR);
    expect(await link.getAttribute("target")).toBe("_blank");
    expect(await link.getAttribute("rel")).toBe("noopener noreferrer");
    expect(await link.getAttribute("referrerpolicy")).toBe("no-referrer");
    const [popup] = await Promise.all([board.page.waitForEvent("popup"), link.click()]);
    await popup.waitForLoadState("domcontentloaded");
    expect(popup.url()).toBe(VENDOR);
    expect(await popup.evaluate(() => window.opener)).toBeNull();
    const hit = await until(
      () =>
        world.sink.hits.find((h) => h.host.startsWith("links.test") && h.url.startsWith("/vendor")),
      "the sink to see the opened tab",
    );
    expect(hit.headers.referer).toBeUndefined();
    // The board stays where it was.
    expect(board.page.url()).toBe(board.ask.board);
    expect(await dialogOf(board).isVisible()).toBe(true);
    await popup.close();
    await board.close();
  });

  test("F4: an address the browser reads as another host has no control, and the row says so", async () => {
    const board = await Board.open(world, await askOf(world, "host-trick"));
    await board.select("rollout");
    await until(
      async () => (await board.part("links-open").getAttribute("aria-label")) === "Links 2",
      "Links 2",
    );
    await openLinks(board);
    const row = rowFor(board, "Host trick");
    expect(await row.locator("a").count()).toBe(0);
    expect(await row.locator(".as-link-target").textContent()).toBe("http://0x7f.1/x");
    expect(await row.locator(".as-link-outcome").textContent()).toBe(
      "Not opened from here: your browser reads this address as another host.",
    );
    expect(await row.locator(".as-link-outcome").getAttribute("data-outcome")).toBe("refused");
    await board.close();
  });

  test("F4: Open in its application asks the session with the link's number; the outcome is said under the row", async () => {
    const board = await Board.open(world, await askOf(world, "open-app"));
    await board.select("guarantee");
    await until(() => board.part("links-open").isVisible(), "the control");
    await openLinks(board);
    const keys = await keysIn(board);
    const notes = rowFor(board, "Design notes");
    const key = Number(await notes.getAttribute("data-key"));
    expect(keys).toContain(key);
    await notes.getByRole("button", { name: "Open in its application" }).click();
    await until(
      async () => (await notes.locator(".as-link-outcome").textContent()) !== "",
      "the outcome of the open",
    );
    expect(opensSent(board)).toEqual([key]);
    // The session's document opener is a stand-in that starts nothing and answers as the system's
    // would; it kept the file it was asked for.
    expect(world.session.opened()).toEqual([join(world.session.project, "docs", "notes.md")]);
    expect(await notes.locator(".as-link-outcome").textContent()).toBe(
      "Asked your system to open it.",
    );
    expect(await notes.locator(".as-link-outcome").getAttribute("data-outcome")).toBe("asked");
    // No path and no address went with the request.
    expect(Object.keys(board.up.findLast((m) => m.type === "open") ?? {}).sort()).toEqual([
      "id",
      "key",
      "type",
      "version",
    ]);
    await board.close();
  });

  test("F4: a name and a target with markup show as text, and the dialog makes no image, script or frame", async () => {
    const hostile =
      '<img src="http://evil.test/x" onerror="globalThis.__ran=1"><script>globalThis.__ran=1</script>';
    const ask = await askOf(world, "markup-name", {
      links: [{ name: hostile, url: "http://links.test/hostile" }],
    });
    const board = await Board.open(world, ask);
    await until(() => board.part("links-open").isVisible(), "the control");
    await openLinks(board);
    expect(await rowFor(board, hostile).count()).toBe(1);
    expect(await dialogOf(board).locator("img, script, iframe, object, form, style").count()).toBe(
      0,
    );
    expect(
      await board.page.evaluate(() => (globalThis as { __ran?: number }).__ran),
    ).toBeUndefined();
    expect(world.sink.seen("evil.test")).toEqual([]);
    await board.close();
  });
});

describe("F5 in the shell: a board reached over the network", () => {
  test("F5: no Open in its application is made, the note says why once, and the web control and Read here stay", async () => {
    const ask = await askOf(lan, "lan-dialog");
    const board = await Board.open(lan, ask);
    expect(new URL(board.page.url()).hostname).toBe(LAN_NAME);
    expect(await board.page.locator('[data-shell="root"]').getAttribute("data-network")).toBe(
      "lan",
    );
    await board.select("guarantee");
    await until(() => board.part("links-open").isVisible(), "the control");
    await openLinks(board);
    expect(await dialogOf(board).getByText("Open in its application").count()).toBe(0);
    expect(await dialogOf(board).locator('[data-action="open"]').count()).toBe(0);
    const note = dialogOf(board).locator(".as-links-note");
    expect(await note.count()).toBe(1);
    expect(await note.textContent()).toBe(
      "Files open in an application only on the machine that runs the session. This board is reached over the network.",
    );
    expect(await rowFor(board, "Vendor docs").locator("a").count()).toBe(1);
    expect(
      await rowFor(board, "Design notes").getByRole("button", { name: "Read here" }).count(),
    ).toBe(1);
    // The note is above the links.
    const noteTop = (await note.boundingBox())?.y ?? 0;
    const firstRow = (await rowsOf(board).first().boundingBox())?.y ?? 0;
    expect(noteTop).toBeLessThan(firstRow);
    await board.close();
  });

  test("F5: the session refuses an open that came over the network, and the shell never sends one", async () => {
    const ask = await askOf(lan, "lan-refuse");
    const board = await Board.open(lan, ask);
    await board.select("guarantee");
    await until(() => board.part("links-open").isVisible(), "the control");
    await openLinks(board);
    expect(opensSent(board)).toEqual([]);
    const key = Number(await rowFor(board, "Design notes").getAttribute("data-key"));
    const reply = await board.request({ type: "open", key });
    expect(reply).toMatchObject({ type: "refused", reason: "not-local" });
    await board.close();
  });

  test("F5: on this machine there is no note", async () => {
    const board = await Board.open(world, await askOf(world, "local-dialog"));
    await board.select("guarantee");
    await until(() => board.part("links-open").isVisible(), "the control");
    await openLinks(board);
    expect(await dialogOf(board).locator(".as-links-note").count()).toBe(0);
    await board.close();
  });
});

describe("F7: links the agent replaces", () => {
  const REPLACED = [
    { name: "Vendor docs v2", url: "http://links.test/vendor/v2" },
    { name: "Design notes", file: "docs/notes.md" },
  ];

  test("F7: an open dialog is drawn again with the notice, and an old number is never sent after it", async () => {
    const ask = await askOf(world, "replace");
    const board = await Board.open(world, ask);
    await board.select("guarantee");
    await until(() => board.part("links-open").isVisible(), "the control");
    await openLinks(board);
    const before = await keysIn(board);
    await world.session.update(ask.askId, [
      { action: "links", questionId: "guarantee", links: REPLACED },
    ]);
    await until(
      async () => (await rowFor(board, "Vendor docs v2").count()) === 1,
      "the dialog to be drawn again",
    );
    const notice = dialogOf(board).locator(".as-links-changed");
    expect(await notice.isVisible()).toBe(true);
    expect(await notice.textContent()).toBe("These links changed. Here are the current ones.");
    const after = await keysIn(board);
    for (const key of after.slice(0, 2)) expect(before).not.toContain(key);
    // The new rows are held for a second after the agent's update (T-2).
    await sleep(1_100);
    await rowFor(board, "Design notes")
      .getByRole("button", { name: "Open in its application" })
      .click();
    await until(() => opensSent(board).length === 1, "the open request");
    expect(after).toContain(opensSent(board)[0] as number);
    for (const key of before.slice(0, 2)) expect(opensSent(board)).not.toContain(key);
    await board.close();
  });

  test("T-2: after the agent replaces the links, a click aimed at the old row opens nothing and sends no request; a second later the new rows work", async () => {
    const ask = await askOf(world, "replace-click");
    const board = await Board.open(world, ask);
    await board.select("guarantee");
    await until(() => board.part("links-open").isVisible(), "the control");
    await openLinks(board);
    const old = await rowFor(board, "Design notes")
      .getByRole("button", { name: "Open in its application" })
      .boundingBox();
    expect(old).not.toBeNull();
    const tabs: Page[] = [];
    world.context.on("page", (page) => tabs.push(page));
    await world.session.update(ask.askId, [
      { action: "links", questionId: "guarantee", links: REPLACED },
    ]);
    await until(
      async () => (await rowFor(board, "Vendor docs v2").count()) === 1,
      "the dialog to be drawn again",
    );
    // At once, by the pointer alone (a forced click skips the wait for an enabled control): where the old control was, then each new control.
    await board.page.mouse.click(
      (old?.x ?? 0) + (old?.width ?? 0) / 2,
      (old?.y ?? 0) + (old?.height ?? 0) / 2,
    );
    await rowFor(board, "Design notes")
      .getByRole("button", { name: "Open in its application" })
      .click({ force: true });
    await rowFor(board, "Design notes")
      .getByRole("button", { name: "Read here" })
      .click({ force: true });
    await rowFor(board, "Vendor docs v2").locator("a").click({ force: true });
    expect(
      await rowFor(board, "Design notes")
        .getByRole("button", { name: "Open in its application" })
        .getAttribute("aria-disabled"),
    ).toBe("true");
    await sleep(300);
    expect(opensSent(board)).toEqual([]);
    expect(tabs).toHaveLength(0);
    expect(await board.page.locator('[data-shell="links-doc"]').isVisible()).toBe(false);
    await sleep(900);
    expect(
      await rowFor(board, "Design notes")
        .getByRole("button", { name: "Open in its application" })
        .getAttribute("aria-disabled"),
    ).toBeNull();
    await rowFor(board, "Design notes")
      .getByRole("button", { name: "Open in its application" })
      .click();
    await until(() => opensSent(board).length === 1, "the open request after the hold");
    await board.close();
  });

  test("F2: the second click of a double click on Links lands on a row's control as the dialog opens, and does nothing; a second later it works", async () => {
    const board = await Board.open(world, await askOf(world, "open-held"));
    await board.select("guarantee");
    await until(() => board.part("links-open").isVisible(), "the control");
    await openLinks(board);
    // Where a row's control stands: the layout is the same at every opening.
    const control = rowFor(board, "Design notes").getByRole("button", {
      name: "Open in its application",
    });
    const box = await control.boundingBox();
    expect(box).not.toBeNull();
    const at = {
      x: (box?.x ?? 0) + (box?.width ?? 0) / 2,
      y: (box?.y ?? 0) + (box?.height ?? 0) / 2,
    };
    await dialogOf(board).getByRole("button", { name: "Close" }).click();
    await dialogOf(board).waitFor({ state: "hidden" });
    const tabs: Page[] = [];
    world.context.on("page", (page) => tabs.push(page));
    // The first click opens the dialog; the second, a moment later, is where the control stands now.
    await board.part("links-open").focus();
    await board.page.keyboard.press("Enter");
    await dialogOf(board).waitFor({ state: "visible" });
    await board.page.mouse.click(at.x, at.y);
    await sleep(300);
    expect(opensSent(board)).toEqual([]);
    expect(tabs).toHaveLength(0);
    expect(await control.getAttribute("aria-disabled")).toBe("true");
    // A second after the opening the control is live.
    await sleep(900);
    expect(await control.getAttribute("aria-disabled")).toBeNull();
    await control.click();
    await until(() => opensSent(board).length === 1, "the open request after the hold");
    await board.close();
  });

  test("F7: a press on a row the agent just replaced is refused, the dialog says so, and the new rows take over", async () => {
    const ask = await askOf(world, "replace-held");
    const board = await Board.open(world, ask);
    await board.select("guarantee");
    await until(() => board.part("links-open").isVisible(), "the control");
    await openLinks(board);
    const oldKey = Number(await rowFor(board, "Design notes").getAttribute("data-key"));
    // The new board reaches the shell late: the old rows are still on screen.
    board.hold("board");
    await world.session.update(ask.askId, [
      { action: "links", questionId: "guarantee", links: REPLACED },
    ]);
    await until(
      () => board.down.some((m) => m.type === "board" && JSON.stringify(m).includes("v2")),
      "the held board",
    );
    await rowFor(board, "Design notes")
      .getByRole("button", { name: "Open in its application" })
      .click();
    await until(
      async () => await dialogOf(board).locator(".as-links-changed").isVisible(),
      "the notice after the refusal",
    );
    expect(opensSent(board)).toEqual([oldKey]);
    board.release();
    await until(async () => (await rowFor(board, "Vendor docs v2").count()) === 1, "the new rows");
    const newKey = Number(await rowFor(board, "Design notes").getAttribute("data-key"));
    expect(newKey).not.toBe(oldKey);
    await sleep(1_100);
    await rowFor(board, "Design notes")
      .getByRole("button", { name: "Open in its application" })
      .click();
    await until(() => opensSent(board).length === 2, "the second open request");
    expect(opensSent(board)).toEqual([oldKey, newKey]);
    await board.close();
  });

  test("F7: links that become none close the dialog and take the control away", async () => {
    const ask = await world.session.ask({
      askId: `replace-none-${++counter}`,
      title: "t",
      questions: [
        { id: "q1", title: "Q one", links: [{ name: "Handbook", file: "docs/handbook.md" }] },
      ],
      pages: [{ file: `${PAGES_FOLDER}/delivery.html`, questions: ["q1"] }],
    });
    const board = await Board.open(world, ask);
    await until(() => board.part("links-open").isVisible(), "the control");
    await openLinks(board);
    await world.session.update(ask.askId, [{ action: "links", questionId: "q1", links: [] }]);
    await until(async () => !(await dialogOf(board).isVisible()), "the dialog to close");
    expect(await board.shown("links-open")).toBe(false);
    await board.close();
  });
});

describe("F8: the holds when the dialog closes", () => {
  const answer = (value: unknown) => ({
    askstage: 1,
    type: "answer",
    question: "rollout",
    value,
    summary: "Keep the customer data",
  });

  const CLOSERS = {
    Escape: (board: Board) => board.page.keyboard.press("Escape"),
    "its Close": (board: Board) => board.part("links-close").click(),
  } as const;

  for (const [how, close] of Object.entries(CLOSERS)) {
    test(`F8: a page swaps an answer under the open Links dialog (${how} closes it): the review then leaves it out and names it, and nothing is sent`, async () => {
      const ask = await askOf(world, "hold");
      const board = await Board.open(world, ask);
      await board.page.setViewportSize({ width: 700, height: 420 });
      const frame = await board.pageFrame("rollout");
      await post(frame, answer("keep"));
      await until(async () => board.draftOf("rollout") !== undefined, "the draft");
      await sleep(1_300);
      await openLinks(board);
      // A page cannot hand this over now: a dialog holds the focus, and an answer needs the user's act in the page
      // (page contract, 5.2). The swap is the draft the session holds changing, as it does for the shell.
      await board.draft("rollout", "delete", "Keep the customer data");
      // The hold runs out while the dialog stays open: the user cannot have seen the swap.
      await sleep(1400);
      await close(board);
      await until(async () => !(await dialogOf(board).isVisible()), "the dialog to close");
      await board.clickNow("send-all");
      await board.part("list-dialog").waitFor({ state: "visible" });
      expect(await board.text("list-held")).toContain("a page changed them a moment ago");
      expect((await world.session.collect(ask)).events).toEqual([]);
      await board.close();
    });
  }

  test("F8: the dialog holds no control that sends, postpones, declines or closes", async () => {
    const board = await Board.open(world, await askOf(world, "no-send"));
    await board.select("guarantee");
    await until(() => board.part("links-open").isVisible(), "the control");
    await openLinks(board);
    const names = await dialogOf(board).locator("button, a").allTextContents();
    for (const name of names) {
      expect(name.trim()).toMatch(/^(Read here|Open in its application|Open in a new tab|Close)/);
    }
    await board.close();
  });
});

describe("a plain question's citations (Issue #162)", () => {
  const filler = Array.from({ length: 40 }, (_, at) => `Paragraph ${at} of a long brief.`).join(
    "\n\n",
  );

  const richAsk = (label: string): Promise<TestAsk> => {
    counter += 1;
    return world.session.ask({
      askId: `${label}-${counter}`,
      title: "Decision",
      questions: [
        {
          id: "decision",
          title: "Decision",
          plain: {
            text: `## Why\n\nSee [the vendor](${VENDOR}), [the report](docs/report.pdf) and [the notes](docs/notes.md#design-notes). <b>not markup</b>\n\n${filler}`,
            options: [
              { id: "a", label: "A", description: "Per [the handbook](docs/handbook.md)." },
              { id: "b", label: "B" },
            ],
          },
        },
      ],
    });
  };

  test("F4: the text is drawn as Markdown with one citation of each kind; a long text scrolls in its own box and the options stay in view; one click opens each kind and the line under the head says what", async () => {
    const board = await Board.open(world, await richAsk("rich"));
    const text = board.part("plain-text");
    await text.locator(".as-cite").first().waitFor();
    expect(await text.locator("h2").textContent()).toBe("Why");
    expect(await text.locator(".as-cite").count()).toBe(3);
    // Markup written in the text is text.
    expect(await text.locator("b").count()).toBe(0);
    expect(await text.textContent()).toContain("<b>not markup</b>");
    // The handbook's citation stands under its option, outside the button.
    const option = board.page.locator('.as-option-wrap:has([data-option="a"])');
    expect(await option.locator(".as-option .as-cite").count()).toBe(0);
    expect(await option.locator('[data-shell="option-refs"] .as-cite').count()).toBe(1);
    // The brief scrolls; the options and the free answer are in view whatever its length.
    const geometry = await board.page.evaluate(() => {
      const brief = document.querySelector('[data-shell="plain-brief"]') as HTMLElement;
      const foot = document.querySelector('[data-shell="plain-foot"]') as HTMLElement;
      const frame = (
        document.querySelector('[data-shell="page-body"]') as HTMLElement
      ).getBoundingClientRect();
      const rect = foot.getBoundingClientRect();
      return {
        long: (document.querySelector('[data-shell="plain"]') as HTMLElement).hasAttribute(
          "data-long",
        ),
        scrolls: brief.scrollHeight > brief.clientHeight,
        footIn: rect.top >= frame.top && rect.bottom <= frame.bottom + 1,
        share: rect.height / frame.height,
      };
    });
    expect(geometry.long).toBe(true);
    expect(geometry.scrolls).toBe(true);
    expect(geometry.footIn).toBe(true);
    expect(geometry.share).toBeLessThanOrEqual(0.59);
    // Nothing opens in the first second.
    await sleep(1100);
    const topBefore = await board
      .part("plain-brief")
      .evaluate((box) => box.getBoundingClientRect().top);
    const web = text.locator("a.as-cite");
    // Since Issue #196 the kind and the whole target are in the accessible name, and the tooltip
    // replaces the title.
    expect(await web.getAttribute("title")).toBeNull();
    expect(await web.getAttribute("aria-label")).toStartWith(`Web page, ${VENDOR}`);
    expect(await web.getAttribute("href")).toBe(VENDOR);
    const [popup] = await Promise.all([board.page.waitForEvent("popup"), web.click()]);
    await popup.waitForLoadState("domcontentloaded");
    expect(popup.url()).toBe(VENDOR);
    expect(await popup.evaluate(() => window.opener)).toBeNull();
    await popup.close();
    expect(await board.part("opened").textContent()).toBe(`Opened in a new tab: ${VENDOR}`);
    // The line had its room already: the question did not move.
    expect(await board.part("plain-brief").evaluate((box) => box.getBoundingClientRect().top)).toBe(
      topBefore,
    );
    await text.getByRole("button", { name: /the report/ }).click();
    await until(
      async () =>
        (await board.part("opened").textContent())?.startsWith("Asked your system") ?? false,
      "the line for the document",
    );
    expect(await board.part("opened").textContent()).toBe(
      "Asked your system to open docs/report.pdf.",
    );
    expect(opensSent(board)).toHaveLength(1);
    expect(world.session.opened()).toContain(join(world.session.project, "docs", "report.pdf"));
    await text.getByRole("button", { name: /the notes/ }).click();
    // From 700 px wide the view is the pane beside the question, under it a dialog.
    const view = board.page
      .locator('[data-shell="links-doc"], [data-shell="ref"]')
      .and(board.page.locator(":visible"));
    await view.waitFor({ state: "visible" });
    await until(
      async () =>
        ((await view.locator(".as-doc-body").textContent()) ?? "").includes("Plain text."),
      "the document",
    );
    expect(await view.locator(".as-doc-title").textContent()).toBe("the notes");
    // The options still answer: the foot is the form's.
    await view.locator('[data-shell="links-doc-close"]').click();
    await board.page.locator('[data-option="b"]').click();
    await board.close();
  });

  test("a short text with many options is drawn as ever: the form scrolls, nothing is pinned", async () => {
    counter += 1;
    const board = await Board.open(
      world,
      await world.session.ask({
        askId: `short-${counter}`,
        title: "Decision",
        questions: [
          {
            id: "pick",
            title: "Pick",
            plain: {
              text: "Which one?",
              options: Array.from({ length: 12 }, (_, at) => ({
                id: `o${at}`,
                label: `Option ${at}`,
                description: "A line of words that says what the option does.",
              })),
            },
          },
        ],
      }),
    );
    await board.part("plain-text").waitFor();
    await sleep(300);
    const form = await board.page.evaluate(() => {
      const box = document.querySelector('[data-shell="plain"]') as HTMLElement;
      const brief = document.querySelector('[data-shell="plain-brief"]') as HTMLElement;
      const list = document.querySelector('[data-shell="plain-options"]') as HTMLElement;
      return {
        long: box.hasAttribute("data-long"),
        // The options start right under the text, not at the foot of a clamped box.
        gap: list.getBoundingClientRect().top - brief.getBoundingClientRect().bottom,
      };
    });
    expect(form.long).toBe(false);
    expect(form.gap).toBeLessThan(40);
    await board.close();
  });

  test("T-16: the first click, in the first second after the question is drawn, opens nothing", async () => {
    const board = await Board.open(world, await richAsk("rich-hold"));
    const report = board.part("plain-text").getByRole("button", { name: /the report/ });
    await report.waitFor();
    // Forced: the held control reads as disabled, and the click is the user's, aimed at what was there.
    await report.click({ force: true });
    await sleep(200);
    expect(opensSent(board)).toEqual([]);
    expect(await board.part("opened").isVisible()).toBe(false);
    await board.close();
  });
});

describe("the closing screen", () => {
  test("an open Links dialog is shut when the closing screen comes over the board", async () => {
    const ask = await askOf(world, "closing");
    const board = await Board.open(world, ask);
    await board.select("guarantee");
    await until(() => board.part("links-open").isVisible(), "the control");
    await openLinks(board);
    await world.session.update(ask.askId, [{ action: "close", reason: "done" }]);
    await board.page.waitForSelector('[data-shell="root"][data-closed-by]');
    // The root is inert under the modal: the countdown's button is pressed as the user's click would.
    await board.page.evaluate(() =>
      (document.querySelector('[data-shell="closing-now"]') as HTMLButtonElement).click(),
    );
    await until(
      () => board.page.locator(".as-brand[data-screen]").isVisible(),
      "the closing screen",
    );
    expect(await dialogOf(board).isVisible()).toBe(false);
    await board.close();
  });
});

describe("the layout and the keyboard", () => {
  test("the page's bar keeps Links in it, at 360, 480, 700 and 1440 px wide: always one row, and Postpone, Decline… and Links are visible and take the click at each", async () => {
    const ask = await askOf(world, "layout");
    const board = await Board.open(world, ask);
    await board.select("guarantee");
    await until(() => board.part("links-open").isVisible(), "the control");
    for (const width of [360, 480, 700, 1440]) {
      await clientSized(board, width, 700);
      const boxes = await board.page.evaluate(() => {
        const box = (name: string) => {
          const rect = document.querySelector(`[data-shell="${name}"]`)?.getBoundingClientRect();
          return rect === undefined
            ? null
            : { top: rect.top, bottom: rect.bottom, left: rect.left, right: rect.right };
        };
        return {
          bar: box("page-bar"),
          head: box("page-head"),
          links: box("links-open"),
        };
      });
      const { bar, head, links } = boxes;
      if (bar === null || head === null || links === null) {
        throw new Error(`a part of the bar is missing at ${width}`);
      }
      // The head line is one row at every width, as tall as a button, and no part leaves the bar.
      expect(Math.abs(head.top - bar.top)).toBeLessThan(14);
      expect(links.right).toBeLessThanOrEqual(bar.right + 1);
      expect(bar.bottom - bar.top).toBeLessThan(54);
      expect(head.right).toBeLessThanOrEqual(links.left + 1);
      // The three controls are on the row, in view and the topmost thing at their centres.
      const hit = await board.page.evaluate(() =>
        ["postpone", "decline", "links-open"].map((name) => {
          const button = document.querySelector(`[data-shell="${name}"]`) as HTMLElement;
          const rect = button.getBoundingClientRect();
          const at = document.elementFromPoint(
            rect.left + rect.width / 2,
            rect.top + rect.height / 2,
          );
          return [name, rect.width > 0 && at !== null && button.contains(at)];
        }),
      );
      expect(hit).toEqual([
        ["postpone", true],
        ["decline", true],
        ["links-open", true],
      ]);
      // Links keeps its number at every width.
      expect(await board.part("links-open").getAttribute("aria-label")).toBe("Links 3");
      expect(await board.part("links-open").locator(".as-links-count").isVisible()).toBe(true);
    }
    await board.close();
  });

  test("the head's words give way in order: Links keeps its word until the last rung, then its number and icon stay", async () => {
    const board = await Board.open(world, await askOf(world, "ladder"));
    await board.select("guarantee");
    await until(() => board.part("links-open").isVisible(), "the control");
    const word = board.part("links-open").locator(".as-links-word");
    await clientSized(board, 1440, 700);
    expect(await word.isVisible()).toBe(true);
    await clientSized(board, 360, 700);
    expect(await word.isVisible()).toBe(false);
    expect(await board.part("links-open").locator(".as-links-count").isVisible()).toBe(true);
    expect(await board.part("links-open").locator("svg").isVisible()).toBe(true);
    await board.close();
  });

  test("a closed session's page head, with Read-only, keeps Links in its bar and shows every part", async () => {
    const ask = await askOf(world, "layout-closed-page");
    const board = await Board.open(world, ask);
    await board.select("guarantee");
    await until(() => board.part("links-open").isVisible(), "the control");
    await world.session.update(ask.askId, [{ action: "close", reason: "done" }]);
    await board.page.waitForSelector('[data-shell="root"][data-closed-by]');
    await until(
      () => board.page.locator(".as-frame-readonly").isVisible(),
      "Read-only in the head",
    );
    for (const width of [360, 480, 700, 1440]) {
      await clientSized(board, width, 700);
      const found = await board.page.evaluate(() => {
        const rect = (selector: string) =>
          document.querySelector(selector)?.getBoundingClientRect() ?? null;
        const bar = rect('[data-shell="page-bar"]');
        const links = rect('[data-shell="links-open"]');
        const readonly = rect(".as-frame-readonly");
        const sandbox = rect(".as-frame-sandbox");
        return {
          oneRow: bar !== null && bar.height < 110,
          linksInBar:
            bar !== null &&
            links !== null &&
            links.right <= bar.right + 1 &&
            links.top >= bar.top - 1,
          readOnlyShown: readonly !== null && readonly.width > 0,
          sandboxShown: sandbox !== null && sandbox.width > 0,
        };
      });
      expect(found).toEqual({
        oneRow: true,
        linksInBar: true,
        readOnlyShown: true,
        sandboxShown: true,
      });
    }
    await board.close();
  });

  test("a plain question's head and a closed session's head keep Links in their bar", async () => {
    const ask = await askOf(world, "layout-plain");
    const board = await Board.open(world, ask);
    await board.select("retention");
    await until(
      async () => (await board.text("page-head")).includes("Plain question"),
      "the plain head",
    );
    await world.session.update(ask.askId, [{ action: "close", reason: "done" }]);
    await board.page.waitForSelector('[data-shell="root"][data-closed-by]');
    for (const width of [360, 700, 1440]) {
      await clientSized(board, width, 700);
      const sameRow = await board.page.evaluate(() => {
        const top = (name: string) =>
          document.querySelector(`[data-shell="${name}"]`)?.getBoundingClientRect().top ?? -1;
        const bar = document.querySelector('[data-shell="page-bar"]')?.getBoundingClientRect();
        return {
          height: (bar?.height ?? 0) < 110,
          // On the head's row, at every width.
          line: Math.abs(top("links-open") - top("page-head")) < 14,
          shown: top("links-open") > 0,
        };
      });
      expect(sameRow).toEqual({ height: true, line: true, shown: true });
    }
    await board.close();
  });

  test("the dialog fits a window of 360 by 420 px, and every control is reached with Tab, the last one in view", async () => {
    const board = await Board.open(world, await askOf(world, "fit"));
    await clientSized(board, 360, 420);
    await board.select("guarantee");
    await until(() => board.part("links-open").isVisible(), "the control");
    await openLinks(board);
    const box = await dialogOf(board).boundingBox();
    expect(box?.x).toBeGreaterThanOrEqual(0);
    expect(box?.y).toBeGreaterThanOrEqual(0);
    expect((box?.x ?? 0) + (box?.width ?? 0)).toBeLessThanOrEqual(360);
    expect((box?.y ?? 0) + (box?.height ?? 0)).toBeLessThanOrEqual(420);
    const reached: string[] = [];
    for (let at = 0; at < 10; at += 1) {
      await board.page.keyboard.press("Tab");
      const found = await board.page.evaluate(() => {
        const active = document.activeElement as HTMLElement | null;
        const rect = active?.getBoundingClientRect();
        return {
          name: active?.textContent?.trim().replace(/\s+/g, " ") ?? "",
          inside: active?.closest('[data-shell="links"]') !== null,
          visible: rect !== undefined && rect.top >= 0 && rect.bottom <= innerHeight,
        };
      });
      expect(found.inside).toBe(true);
      expect(found.visible).toBe(true);
      reached.push(found.name);
      if (found.name === "Close") break;
    }
    expect(reached).toEqual([
      "Open in a new tab",
      "Read here",
      "Open in its application",
      "Read here",
      "Open in its application",
      "Close",
    ]);
    await board.close();
  });

  test("Escape closes the dialog and the focus goes back to Links; the title has the focus when it opens", async () => {
    const board = await Board.open(world, await askOf(world, "escape"));
    await board.select("guarantee");
    await until(() => board.part("links-open").isVisible(), "the control");
    await board.part("links-open").focus();
    await board.page.keyboard.press("Enter");
    await dialogOf(board).waitFor({ state: "visible" });
    expect(await board.page.evaluate(() => document.activeElement?.textContent)).toBe("Links");
    await board.page.keyboard.press("Escape");
    await until(async () => !(await dialogOf(board).isVisible()), "the dialog to close");
    expect(
      await board.page.evaluate(() =>
        (document.activeElement as HTMLElement | null)?.getAttribute("data-shell"),
      ),
    ).toBe("links-open");
    await board.close();
  });

  test("the look: the dialog is on the theme's surface and its text is in the theme's colours, in light and dark", async () => {
    const board = await Board.open(world, await askOf(world, "look"));
    await board.select("guarantee");
    await until(() => board.part("links-open").isVisible(), "the control");
    await openLinks(board);
    for (const mode of ["dark", "light"] as const) {
      await board.page.evaluate((m) => document.documentElement.setAttribute("data-mode", m), mode);
      const colours = await board.page.evaluate(() => {
        const read = (selector: string, property: "color" | "backgroundColor") =>
          getComputedStyle(document.querySelector(selector) as Element)[property];
        const token = (name: string) => {
          const probe = document.createElement("i");
          probe.style.color = `var(${name})`;
          document.body.append(probe);
          const value = getComputedStyle(probe).color;
          probe.remove();
          return value;
        };
        return {
          surface: read('[data-shell="links"]', "backgroundColor") === token("--surface"),
          name: read(".as-link-name", "color") === token("--text"),
          target: read(".as-link-target", "color") === token("--body"),
          kind: read(".as-link-kind", "color") === token("--muted"),
        };
      });
      expect(colours).toEqual({ surface: true, name: true, target: true, kind: true });
    }
    await board.close();
  });
});
