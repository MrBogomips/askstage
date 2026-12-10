// The Markdown view in Chromium, against the real session process and the real shell (page contract,
// 3.1, claims F3, F4, F5, F8; docs/threat-model.md, T-16): a file's text shown as text and nothing it
// holds runs or loads, a link of the document that opens nothing and raises the bar, the web control
// in the bar, a link to a heading, Reload keeping the place, the view over the network, the holds
// when it closes, the layout at 360x420 and the keyboard path. The Links dialog's own tests are in
// links.browser.ts. Each test's name starts with its claim. A web address of a test names the host
// `links.test` or `evil.test`, which the browser's resolver sends to the sink: no request leaves.

import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { mkdirSync, mkdtempSync, realpathSync, rmSync, unlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Page } from "playwright";
import { Board, post, sleep, startWorld, stopWorld, until, type World } from "./harness.ts";
import { PAGES_FOLDER, type TestAsk } from "./session.ts";

const LAN_NAME = "askstage.lan";
const configHome = realpathSync(mkdtempSync(join(tmpdir(), "askstage-links-view-")));
mkdirSync(join(configHome, "askstage"), { recursive: true });
writeFileSync(
  join(configHome, "askstage", "config.json"),
  JSON.stringify({ version: "1.0", lan: { address: "127.0.0.1", name: LAN_NAME } }),
);

const FILLER = Array.from(
  { length: 40 },
  (_, index) => `Paragraph ${index + 1} of the design notes, long enough to take a line or two.`,
).join("\n\n");

const NOTES = [
  "---",
  "title: Design notes",
  "status: draft",
  "---",
  "# Design notes",
  "",
  "See [the vendor](http://links.test/vendor?x=1#top), [the end](#the-end), [nowhere](#nowhere),",
  "[a script](javascript:globalThis.__ran=1), [a mail](mailto:team@example.com) and [a file](docs/handbook.md).",
  "",
  "- [x] done item",
  "- [ ] open item",
  "",
  "| Name | Count |",
  "|:-----|------:|",
  "| a    | 1     |",
  "",
  "## Details",
  "",
  FILLER,
  "",
  "## The end",
  "",
  "Last words.",
  "",
].join("\n");

const HOSTILE = [
  "# Hostile",
  "",
  "<script>globalThis.__ran = 1</script>",
  "",
  '<img src="http://evil.test/block.png" onerror="globalThis.__ran = 1">',
  "",
  'Inline <b onclick="globalThis.__ran = 1">bold</b> and <img src="http://evil.test/inline.png">.',
  "",
  "![A chart](http://evil.test/chart.png)",
  "",
  '<iframe src="http://evil.test/frame"></iframe>',
  "",
].join("\n");

const prepare = (target: World): void => {
  const docs = join(target.session.project, "docs");
  mkdirSync(docs, { recursive: true });
  writeFileSync(join(docs, "notes.md"), NOTES);
  writeFileSync(join(docs, "hostile.md"), HOSTILE);
  writeFileSync(join(docs, "handbook.md"), "# Handbook\n");
  mkdirSync(join(target.session.project, "src"), { recursive: true });
  writeFileSync(
    join(target.session.project, "src", "retry.ts"),
    [
      "// Retries",
      "export const delays = [1, 2, 4];",
      "export function next(n: number) {",
      "  return delays[n] ?? 8;",
      "}",
      "",
    ].join("\n"),
  );
  writeFileSync(join(docs, "big.md"), `${"a".repeat(1023)}\n`.repeat(600));
  writeFileSync(join(docs, "binary.md"), Buffer.from([0x23, 0x20, 0xff, 0xfe, 0x0a]));
};

let world: World;
let lan: World;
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

// The tests below are of the view as a dialog, over the Links dialog: the window is under 700 px
// wide, where the view is not the pane (Issue #163). The pane's own test ends this file.
const DIALOG_WIDTH = 690;
const openBoard = (
  target: World,
  ask: TestAsk,
  options: Parameters<typeof Board.open>[2] = {},
): Promise<Board> =>
  Board.open(target, ask, {
    ...options,
    before: async (page) => {
      await page.setViewportSize({ width: DIALOG_WIDTH, height: 800 });
      await options.before?.(page);
    },
  });

let counter = 0;
const askOf = (target: World, label: string, links: object[] = []): Promise<TestAsk> => {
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
          { name: "Design notes", file: "docs/notes.md" },
          { name: "Hostile file", file: "docs/hostile.md" },
          { name: "Too big", file: "docs/big.md" },
          { name: "Binary", file: "docs/binary.md" },
        ],
      },
      { id: "retries", title: "Retry policy", topic: "Delivery" },
      {
        id: "rollout",
        title: "Rollout order",
        topic: "Planning",
        links: [{ name: "Design notes", file: "docs/notes.md" }],
      },
    ],
    pages: [
      { file: `${PAGES_FOLDER}/delivery.html`, questions: ["guarantee", "retries"] },
      { file: `${PAGES_FOLDER}/probe.html`, questions: ["rollout"] },
    ],
    links: [{ name: "Handbook", file: "docs/handbook.md" }, ...links],
  });
};

const dialogOf = (board: Board) => board.page.locator('[data-shell="links"]');
const viewOf = (board: Board) => board.page.locator('[data-shell="links-doc"]');
const bodyOf = (board: Board) => viewOf(board).locator(".as-doc-body");
const barOf = (board: Board) => viewOf(board).locator(".as-doc-bar");
const rowFor = (board: Board, name: string) =>
  dialogOf(board).locator(".as-link", {
    has: board.page.locator(".as-link-name bdi").filter({ hasText: name }),
  });
const readsSent = (board: Board) => board.up.filter((message) => message.type === "read");

/** Opens the Links dialog and the view on the file named `name`, and waits for its text. */
const openView = async (board: Board, name: string): Promise<void> => {
  await until(() => board.part("links-open").isVisible(), "the Links control");
  await board.part("links-open").click();
  await dialogOf(board).waitFor({ state: "visible" });
  await rowFor(board, name).first().getByRole("button", { name: "Read here" }).click();
  await viewOf(board).waitFor({ state: "visible" });
  await until(
    async () =>
      (await bodyOf(board).locator(".as-doc-trouble", { hasText: "Reading…" }).count()) === 0,
    "the text of the file",
  );
};

const ran = (board: Board) => board.page.evaluate(() => (globalThis as { __ran?: number }).__ran);

describe("F3: a file's markup is text and nothing it holds runs or loads", () => {
  test("F3: script, image, frame and handler markup and a Markdown picture show as text; nothing runs, no request leaves", async () => {
    const ask = await askOf(world, "f3");
    const policy = async () => (await fetch(ask.board)).headers.get("content-security-policy");
    const before = await policy();
    const board = await openBoard(world, ask);
    await board.select("guarantee");
    const requestedBefore = world.requested.length;
    await openView(board, "Hostile file");
    const text = (await bodyOf(board).textContent()) ?? "";
    expect(text).toContain("<script>globalThis.__ran = 1</script>");
    expect(text).toContain('<img src="http://evil.test/block.png" onerror="globalThis.__ran = 1">');
    expect(text).toContain('<b onclick="globalThis.__ran = 1">bold</b>');
    expect(text).toContain("<iframe");
    expect(text).toContain("Picture not shown: A chart (http://evil.test/chart.png)");
    expect(
      await bodyOf(board)
        .locator("img, script, iframe, object, form, style, svg, a, input")
        .count(),
    ).toBe(0);
    expect(
      await bodyOf(board).locator("[href], [src], [style], [onclick], [onerror]").count(),
    ).toBe(0);
    await sleep(500);
    expect(await ran(board)).toBeUndefined();
    expect(world.sink.seen("evil.test")).toEqual([]);
    expect(
      world.requested.slice(requestedBefore).filter((url) => url.includes("evil.test")),
    ).toEqual([]);
    // The board page's policy is what it was before a file was read.
    expect(await policy()).toBe(before);
    await board.close();
  });

  test("F3: a file that is not text, one that is too large and one that is gone are said in place of a document", async () => {
    const gone = join(world.session.project, "docs", `gone-${counter + 1}.md`);
    writeFileSync(gone, "# soon gone\n");
    const ask = await askOf(world, "f3-refused", [
      { name: "Soon gone", file: `docs/${gone.split("/").pop()}` },
    ]);
    const board = await openBoard(world, ask);
    await board.select("guarantee");
    await openView(board, "Binary");
    expect(await bodyOf(board).locator(".as-doc-trouble").textContent()).toBe(
      "This file is not UTF-8 text.",
    );
    await board.page.keyboard.press("Escape");
    await rowFor(board, "Too big").getByRole("button", { name: "Read here" }).click();
    await until(
      async () =>
        (await bodyOf(board).locator(".as-doc-trouble", { hasText: "Reading…" }).count()) === 0,
      "the refusal",
    );
    expect(await bodyOf(board).locator(".as-doc-trouble").textContent()).toBe(
      "This file is larger than the 512 KiB the view reads. Open it in its application.",
    );
    await board.page.keyboard.press("Escape");
    unlinkSync(gone);
    await rowFor(board, "Soon gone").getByRole("button", { name: "Read here" }).click();
    await until(
      async () =>
        (await bodyOf(board).locator(".as-doc-trouble", { hasText: "Reading…" }).count()) === 0,
      "the refusal",
    );
    expect(await bodyOf(board).locator(".as-doc-trouble").textContent()).toBe(
      "This file is no longer there, or is no longer a plain file of the project.",
    );
    await board.close();
  });

  test("F3: the document is formatted: front matter as code, headings, a task list with boxes, a table with its alignment", async () => {
    const board = await openBoard(world, await askOf(world, "f3-format"));
    await board.select("guarantee");
    await openView(board, "Design notes");
    const body = bodyOf(board);
    expect(await body.locator("pre").first().textContent()).toBe(
      "title: Design notes\nstatus: draft",
    );
    expect(await body.locator("h1").textContent()).toBe("Design notes");
    expect(
      await body
        .locator(".as-doc-task")
        .evaluateAll((nodes) => nodes.map((n) => n.getAttribute("data-checked"))),
    ).toEqual(["true", "false"]);
    expect(await body.locator("input").count()).toBe(0);
    const aligned = await body
      .locator("td")
      .evaluateAll((cells) => cells.map((cell) => getComputedStyle(cell).textAlign));
    expect(aligned).toEqual(["start", "end"]);
    // Read here sent one request, and it named the file's key only.
    expect(readsSent(board)).toHaveLength(1);
    expect(Object.keys(readsSent(board)[0] ?? {}).sort()).toEqual(["id", "key", "type", "version"]);
    await board.close();
  });
});

describe("F4: a link of the document opens nothing", () => {
  test("F4: a web link raises the bar with the address in full; nothing opens until the user presses the control, and that opens a tab with no opener", async () => {
    const board = await openBoard(world, await askOf(world, "f4-web"));
    await board.select("guarantee");
    await openView(board, "Design notes");
    const tabs: Page[] = [];
    world.context.on("page", (page) => tabs.push(page));
    expect(await barOf(board).isHidden()).toBe(true);
    await bodyOf(board).getByRole("button", { name: "the vendor" }).click();
    expect(await barOf(board).isVisible()).toBe(true);
    expect(await barOf(board).locator("p").textContent()).toBe(
      "This link goes to http://links.test/vendor?x=1#top",
    );
    expect(await barOf(board).locator(".as-doc-address").textContent()).toBe(
      "http://links.test/vendor?x=1#top",
    );
    // The control is held for a second after the bar rises (T-3); nothing opens meanwhile.
    await sleep(1_100);
    expect(tabs).toHaveLength(0);
    expect(world.sink.seen("links.test")).toEqual([]);
    const control = barOf(board).locator("a");
    expect(await control.getAttribute("href")).toBe("http://links.test/vendor?x=1#top");
    expect(await control.getAttribute("target")).toBe("_blank");
    expect(await control.getAttribute("rel")).toBe("noopener noreferrer");
    expect(await control.textContent()).toContain("Open in a new tab");
    const [popup] = await Promise.all([board.page.waitForEvent("popup"), control.click()]);
    await popup.waitForLoadState("domcontentloaded");
    expect(popup.url()).toBe("http://links.test/vendor?x=1#top");
    expect(await popup.evaluate(() => window.opener)).toBeNull();
    // The board and the view stay where they were.
    expect(board.page.url()).toBe(board.ask.board);
    expect(await viewOf(board).isVisible()).toBe(true);
    await popup.close();
    // Dismiss hides the bar and the focus returns to the link.
    await barOf(board).getByRole("button", { name: "Dismiss" }).click();
    expect(await barOf(board).isHidden()).toBe(true);
    expect(await board.page.evaluate(() => document.activeElement?.textContent)).toBe("the vendor");
    await board.close();
  });

  test("T-3: a double-click on a link at the last visible line opens no tab: the bar rises under the second click and its control is held for a second", async () => {
    const path = join(world.session.project, "docs", `last-line-${counter + 1}.md`);
    // The last block is one link whose words wrap over many lines, so its box is as wide as the
    // document wherever the bar's control turns out to stand.
    const wide = Array.from({ length: 80 }, () => "wide").join(" ");
    writeFileSync(path, `${FILLER}\n\n[${wide}](http://links.test/last)\n`);
    const board = await openBoard(
      world,
      await askOf(world, "t3-last-line", [
        { name: "Last line", file: `docs/${path.split("/").pop()}` },
      ]),
    );
    await board.page.setViewportSize({ width: 600, height: 560 });
    await board.select("guarantee");
    await openView(board, "Last line");
    const link = bodyOf(board).getByRole("button").last();
    // Where the bar's control stands once it has risen for this address.
    await link.scrollIntoViewIfNeeded();
    await link.click();
    const stood = await barOf(board).locator("a").boundingBox();
    expect(stood).not.toBeNull();
    await barOf(board).getByRole("button", { name: "Dismiss" }).click();
    await bodyOf(board).evaluate((node) => {
      node.scrollTop = node.scrollHeight;
    });
    const at = {
      x: (stood?.x ?? 0) + (stood?.width ?? 0) / 2,
      y: (stood?.y ?? 0) + (stood?.height ?? 0) / 2,
    };
    // Before the bar rises, the pointer is on the link; after, on the control.
    expect(
      await board.page.evaluate(
        ({ x, y }) => document.elementFromPoint(x, y)?.closest(".as-doc-body button") !== null,
        at,
      ),
    ).toBe(true);
    const tabs: Page[] = [];
    world.context.on("page", (page) => tabs.push(page));
    await board.page.mouse.dblclick(at.x, at.y);
    expect(await barOf(board).isVisible()).toBe(true);
    expect(
      await board.page.evaluate(
        ({ x, y }) => document.elementFromPoint(x, y)?.closest(".as-doc-bar a") !== null,
        at,
      ),
    ).toBe(true);
    await sleep(400);
    expect(tabs).toHaveLength(0);
    expect(world.sink.hits.filter((hit) => hit.url.startsWith("/last"))).toEqual([]);
    expect(await barOf(board).locator("a").getAttribute("aria-disabled")).toBe("true");
    // Dismiss is live at once, and after the second the control opens the tab.
    await sleep(900);
    expect(await barOf(board).locator("a").getAttribute("aria-disabled")).toBeNull();
    const [popup] = await Promise.all([
      board.page.waitForEvent("popup"),
      barOf(board).locator("a").click(),
    ]);
    await popup.close();
    await board.close();
  });

  test("F4: a javascript: link and a mail address are Not opened from here, and nothing runs", async () => {
    const board = await openBoard(world, await askOf(world, "f4-other"));
    await board.select("guarantee");
    await openView(board, "Design notes");
    const tabs: Page[] = [];
    world.context.on("page", (page) => tabs.push(page));
    const cases: [string, string][] = [
      ["a script", "javascript:globalThis.__ran=1"],
      ["a mail", "mailto:team@example.com"],
    ];
    for (const [name, target] of cases) {
      await bodyOf(board).getByRole("button", { name }).click();
      expect(await barOf(board).locator("p").textContent()).toBe(
        `Not opened from here: ${target}. AskStage opens web addresses and the project's Markdown files only.`,
      );
      expect(await barOf(board).locator("a").count()).toBe(0);
      expect(await barOf(board).getByRole("button").allTextContents()).toEqual(["Dismiss"]);
    }
    await sleep(300);
    expect(await ran(board)).toBeUndefined();
    expect(tabs).toHaveLength(0);
    expect(readsSent(board)).toHaveLength(1);
    expect(board.up.filter((message) => message.type === "open")).toEqual([]);
    await board.close();
  });

  test("F4: a link to a heading of the document scrolls to it and moves the focus there, with no bar and no request; one with no heading says so", async () => {
    const board = await openBoard(world, await askOf(world, "f4-heading"));
    await board.select("guarantee");
    await openView(board, "Design notes");
    const sent = board.up.length;
    expect(await bodyOf(board).evaluate((node) => node.scrollTop)).toBe(0);
    await bodyOf(board).getByRole("button", { name: "the end" }).click();
    await until(
      async () => (await bodyOf(board).evaluate((node) => node.scrollTop)) > 100,
      "the scroll",
    );
    expect(await board.page.evaluate(() => document.activeElement?.textContent)).toBe("The end");
    const heading = bodyOf(board).locator("h2", { hasText: "The end" });
    const inView = await heading.evaluate((node) => {
      const box = node.getBoundingClientRect();
      const frame = (node.closest(".as-doc-body") as HTMLElement).getBoundingClientRect();
      return box.top >= frame.top - 1 && box.bottom <= frame.bottom + 1;
    });
    expect(inView).toBe(true);
    expect(await barOf(board).isHidden()).toBe(true);
    expect(board.up).toHaveLength(sent);
    await bodyOf(board).evaluate((node) => node.scrollTo(0, 0));
    await bodyOf(board).getByRole("button", { name: "nowhere" }).click();
    expect(await barOf(board).locator("p").textContent()).toBe(
      "This document has no heading for #nowhere.",
    );
    expect(await barOf(board).getByRole("button").allTextContents()).toEqual(["Dismiss"]);
    await board.close();
  });
});

describe("Reload", () => {
  test("Reload reads the file again, shows what it holds now and keeps the place", async () => {
    const path = join(world.session.project, "docs", `reload-${counter + 1}.md`);
    writeFileSync(path, `# First\n\n${FILLER}\n\nend\n`);
    const ask = await askOf(world, "reload", [
      { name: "Moving file", file: `docs/${path.split("/").pop()}` },
    ]);
    const board = await openBoard(world, ask);
    await board.select("guarantee");
    await openView(board, "Moving file");
    await bodyOf(board).evaluate((node) => node.scrollTo(0, 300));
    const at = await bodyOf(board).evaluate((node) => node.scrollTop);
    expect(at).toBeGreaterThan(100);
    writeFileSync(path, `# Second\n\n${FILLER}\n\nend\n`);
    await viewOf(board).getByRole("button", { name: "Reload" }).click();
    await until(
      async () => (await bodyOf(board).locator("h1", { hasText: "Second" }).count()) === 1,
      "the new text",
    );
    expect(await bodyOf(board).evaluate((node) => node.scrollTop)).toBe(at);
    expect(readsSent(board)).toHaveLength(2);
    expect(readsSent(board)[1]?.key).toBe(readsSent(board)[0]?.key);
    await board.close();
  });
});

describe("F5 in the shell: the view over the network", () => {
  test("F5: Read here works, the view has no Open in its application, and a read still names the key only", async () => {
    const board = await openBoard(lan, await askOf(lan, "f5"));
    expect(new URL(board.page.url()).hostname).toBe(LAN_NAME);
    await board.select("guarantee");
    await openView(board, "Design notes");
    expect(await bodyOf(board).locator("h1").textContent()).toBe("Design notes");
    expect(await viewOf(board).locator('[data-action="open"]').count()).toBe(0);
    expect(await viewOf(board).getByText("Open in its application").count()).toBe(0);
    expect(await viewOf(board).locator(".as-doc-actions button").allTextContents()).toEqual([
      "Reload",
      "Close",
    ]);
    expect(board.up.filter((message) => message.type === "open")).toEqual([]);
    // The web control of the bar is there over the network too.
    await bodyOf(board).getByRole("button", { name: "the vendor" }).click();
    expect(await barOf(board).locator("a").count()).toBe(1);
    await board.close();
  });

  test("F5: on this machine the view offers Open in its application, and it asks for the link's key", async () => {
    const board = await openBoard(world, await askOf(world, "f5-local"));
    await board.select("guarantee");
    await openView(board, "Design notes");
    const key = Number(await rowFor(board, "Design notes").first().getAttribute("data-key"));
    await viewOf(board).getByRole("button", { name: "Open in its application" }).click();
    await until(
      async () =>
        ((await viewOf(board).locator(".as-doc-head .as-link-outcome").textContent()) ?? "") !== "",
      "the outcome",
    );
    expect(
      board.up.filter((message) => message.type === "open").map((message) => message.key),
    ).toEqual([key]);
    expect(await viewOf(board).locator(".as-doc-head .as-link-outcome").textContent()).toBe(
      "Asked your system to open it.",
    );
    // The stand-in opener started nothing; it kept the file it was asked for.
    expect(world.session.opened()).toEqual([join(world.session.project, "docs", "notes.md")]);
    await board.close();
  });
});

describe("F8: the holds when the view closes", () => {
  const answer = (value: unknown) => ({
    askstage: 1,
    type: "answer",
    question: "rollout",
    value,
    summary: "Keep the customer data",
  });

  for (const how of ["Escape", "its Close"] as const) {
    test(`F8: an answer a page swaps under the open view (${how} closes it) is held again at once, and the notice follows when the dialog closes`, async () => {
      const ask = await askOf(world, "f8");
      const board = await openBoard(world, ask);
      await board.page.setViewportSize({ width: 690, height: 420 });
      const frame = await board.pageFrame("rollout");
      await post(frame, answer("keep"));
      const row = board.row("rollout");
      await board.openDrawer();
      await row.waitFor();
      await row.locator("summary").click();
      await board.waitSendFree();
      await openView(board, "Design notes");
      await post(frame, answer("delete"));
      // The hold runs out while the view is open: the user cannot have seen the swap.
      await sleep(1400);
      // The second has run out, but the swapped card was not in view: Send stays held for that.
      expect(await board.sendHeld()).toBe(true);
      expect(await board.text("send-note")).not.toContain("a moment ago");
      if (how === "Escape") await board.page.keyboard.press("Escape");
      else await board.part("links-doc-close").click();
      await until(async () => !(await viewOf(board).isVisible()), "the view to close");
      // The Links dialog is back under it; the hold started again when the view closed.
      expect(await dialogOf(board).isVisible()).toBe(true);
      expect(await board.sendHeld()).toBe(true);
      await board.part("links-close").click();
      await until(async () => !(await dialogOf(board).isVisible()), "the dialog to close");
      await board.clickNow("send");
      await until(
        async () => (await board.text("send-note")).includes("a moment ago"),
        "the notice of the hold",
      );
      expect((await world.session.collect(ask)).events).toEqual([]);
      await board.close();
    });
  }

  test("F8: the view holds no control that sends, postpones, declines or closes the ask", async () => {
    const board = await openBoard(world, await askOf(world, "f8-controls"));
    await board.select("guarantee");
    await openView(board, "Design notes");
    await bodyOf(board).getByRole("button", { name: "the vendor" }).click();
    const names = await viewOf(board).locator("button:visible, a:visible").allTextContents();
    for (const name of names) {
      const words = name.trim();
      const known = [
        "Reload",
        "Open in its application",
        "Close",
        "Dismiss",
        "Open in a new tab",
        "the vendor",
        "the end",
        "nowhere",
        "a script",
        "a mail",
        "a file",
      ];
      expect(known).toContain(words);
    }
    await board.close();
  });

  test("F8: the closing screen shuts the view and the dialog under it", async () => {
    const ask = await askOf(world, "f8-closing");
    const board = await openBoard(world, ask);
    await board.select("guarantee");
    await openView(board, "Design notes");
    await world.session.update(ask.askId, [{ action: "close", reason: "done" }]);
    await board.page.waitForSelector('[data-shell="root"][data-closed-by]');
    await board.page.evaluate(() =>
      (document.querySelector('[data-shell="closing-now"]') as HTMLButtonElement).click(),
    );
    await until(
      () => board.page.locator(".as-brand[data-screen]").isVisible(),
      "the closing screen",
    );
    expect(await viewOf(board).isVisible()).toBe(false);
    expect(await dialogOf(board).isVisible()).toBe(false);
    await board.close();
  });

  test("X-4: the second click of a double click on Read here lands on the view's Open in its application and opens nothing", async () => {
    const board = await openBoard(world, await askOf(world, "x4-read"));
    await board.select("guarantee");
    await openView(board, "Design notes");
    // Where the view's control stands: the layout is the same at every opening.
    const control = viewOf(board).locator('.as-doc-head [data-action="open"]');
    const box = await control.boundingBox();
    expect(box).not.toBeNull();
    const at = {
      x: (box?.x ?? 0) + (box?.width ?? 0) / 2,
      y: (box?.y ?? 0) + (box?.height ?? 0) / 2,
    };
    await viewOf(board).getByRole("button", { name: "Close" }).click();
    await dialogOf(board).waitFor({ state: "visible" });
    // Past the hold on the rows that came back, and the focus is on Read here.
    await sleep(1_100);
    const read = rowFor(board, "Design notes").first().getByRole("button", { name: "Read here" });
    await read.focus();
    // The first click opens the view; the second, a moment later, is where the control stands now.
    await board.page.keyboard.press("Enter");
    await viewOf(board).waitFor({ state: "visible" });
    await board.page.mouse.click(at.x, at.y);
    await sleep(400);
    expect(board.up.filter((message) => message.type === "open")).toEqual([]);
    expect(await control.getAttribute("aria-disabled")).toBe("true");
    // After the second the control is live.
    await sleep(900);
    expect(await control.getAttribute("aria-disabled")).toBeNull();
    await control.click();
    await until(
      () => board.up.some((message) => message.type === "open"),
      "the open request after the hold",
    );
    await board.close();
  });

  test("X-4: the second click of a double click on the view's Close lands on a row's control and does nothing", async () => {
    const board = await openBoard(world, await askOf(world, "x4-close"));
    await board.select("guarantee");
    await openView(board, "Design notes");
    // A row's controls stand under the view, in the dialog it covers.
    const row = rowFor(board, "Handbook").first();
    const open = row.getByRole("button", { name: "Open in its application" });
    const box = await open.boundingBox();
    expect(box).not.toBeNull();
    const at = {
      x: (box?.x ?? 0) + (box?.width ?? 0) / 2,
      y: (box?.y ?? 0) + (box?.height ?? 0) / 2,
    };
    const reads = readsSent(board).length;
    await viewOf(board).getByRole("button", { name: "Close" }).click();
    await dialogOf(board).waitFor({ state: "visible" });
    await board.page.mouse.click(at.x, at.y);
    await sleep(400);
    expect(board.up.filter((message) => message.type === "open")).toEqual([]);
    expect(readsSent(board)).toHaveLength(reads);
    expect(await open.getAttribute("aria-disabled")).toBe("true");
    // After the second the row's control is live.
    await sleep(900);
    expect(await open.getAttribute("aria-disabled")).toBeNull();
    await open.click();
    await until(
      () => board.up.some((message) => message.type === "open"),
      "the open request after the hold",
    );
    await board.close();
  });
});

describe("F1: links the agent replaces under the view", () => {
  test("F1: the dialog shows its changed line when the view closes, with the new rows, held", async () => {
    const ask = await askOf(world, "f1-changed");
    const board = await openBoard(world, ask);
    await board.select("guarantee");
    await openView(board, "Design notes");
    await world.session.update(ask.askId, [
      {
        action: "links",
        questionId: "guarantee",
        links: [
          { name: "Vendor docs v2", url: "http://links.test/vendor/v2" },
          { name: "Design notes", file: "docs/notes.md" },
        ],
      },
    ]);
    await until(
      async () => (await rowFor(board, "Vendor docs v2").count()) === 1,
      "the dialog drawn again behind the view",
    );
    await viewOf(board).getByRole("button", { name: "Close" }).click();
    await dialogOf(board).waitFor({ state: "visible" });
    const notice = dialogOf(board).locator(".as-links-changed");
    expect(await notice.isVisible()).toBe(true);
    expect(await notice.textContent()).toBe("These links changed. Here are the current ones.");
    expect(await rowFor(board, "Vendor docs v2").count()).toBe(1);
    // The rows that came back are held for a second.
    const open = rowFor(board, "Design notes")
      .first()
      .getByRole("button", { name: "Open in its application" });
    expect(await open.getAttribute("aria-disabled")).toBe("true");
    // A second return with nothing changed shows no line.
    await sleep(1_100);
    await rowFor(board, "Design notes").first().getByRole("button", { name: "Read here" }).click();
    await viewOf(board).waitFor({ state: "visible" });
    await viewOf(board).getByRole("button", { name: "Close" }).click();
    await dialogOf(board).waitFor({ state: "visible" });
    expect(await notice.isVisible()).toBe(false);
    await board.close();
  });
});

describe("the layout and the keyboard", () => {
  test("the view fits a window of 360 by 420 px, scrolls in its body alone, and every control is reached with Tab", async () => {
    const board = await openBoard(world, await askOf(world, "fit"));
    await board.page.setViewportSize({ width: 360, height: 420 });
    await board.select("guarantee");
    await openView(board, "Design notes");
    const fit = await viewOf(board).evaluate((node) => {
      const box = node.getBoundingClientRect();
      const body = node.querySelector(".as-doc-body") as HTMLElement;
      return {
        inside:
          box.left >= 0 && box.top >= 0 && box.right <= innerWidth && box.bottom <= innerHeight,
        dialogScrolls: node.scrollHeight > node.clientHeight + 1,
        bodyScrolls: body.scrollHeight > body.clientHeight + 1,
        bodyHeight: body.clientHeight,
      };
    });
    expect(fit.inside).toBe(true);
    expect(fit.dialogScrolls).toBe(false);
    expect(fit.bodyScrolls).toBe(true);
    expect(fit.bodyHeight).toBeGreaterThan(120);
    const reached: string[] = [];
    for (let at = 0; at < 14; at += 1) {
      await board.page.keyboard.press("Tab");
      const found = await board.page.evaluate(() => {
        const active = document.activeElement as HTMLElement | null;
        const rect = active?.getBoundingClientRect();
        return {
          name:
            active?.getAttribute("data-action") ??
            active?.getAttribute("data-shell") ??
            active?.className ??
            "",
          inside: active?.closest('[data-shell="links-doc"]') !== null,
          visible: rect !== undefined && rect.top >= 0 && rect.bottom <= innerHeight,
        };
      });
      // After the last control the focus leaves the dialog for the browser's own.
      if (!found.inside) break;
      expect(found.visible).toBe(true);
      reached.push(found.name);
    }
    // The head's three controls, the scrolling document, then the six links of the document.
    expect(reached).toEqual([
      "reload",
      "open",
      "links-doc-close",
      "as-doc-body",
      ...Array<string>(6).fill("as-doc-link"),
    ]);
    await board.close();
  });

  test("the bar fits a window of 360 by 420 px with a long address, whole and wrapped, and the document keeps room", async () => {
    const long = `http://links.test/${"segment/".repeat(30)}end`;
    const path = join(world.session.project, "docs", `long-${counter + 1}.md`);
    writeFileSync(path, `[long](${long})\n\n${FILLER}\n`);
    const board = await openBoard(
      world,
      await askOf(world, "fit-bar", [{ name: "Long link", file: `docs/${path.split("/").pop()}` }]),
    );
    await board.page.setViewportSize({ width: 360, height: 420 });
    await board.select("guarantee");
    await openView(board, "Long link");
    await bodyOf(board).getByRole("button", { name: "long" }).click();
    expect(await barOf(board).locator(".as-doc-address").textContent()).toBe(long);
    const fit = await barOf(board).evaluate((node) => {
      const box = node.getBoundingClientRect();
      const address = node.querySelector(".as-doc-address") as HTMLElement;
      const body = (node.parentElement as HTMLElement).querySelector(".as-doc-body") as HTMLElement;
      return {
        inside: box.left >= 0 && box.right <= innerWidth && box.bottom <= innerHeight,
        wrapped: address.scrollWidth <= (address.parentElement as HTMLElement).clientWidth + 1,
        bodyHeight: body.clientHeight,
      };
    });
    expect(fit.inside).toBe(true);
    expect(fit.wrapped).toBe(true);
    expect(fit.bodyHeight).toBeGreaterThan(60);
    await board.close();
  });

  test("Escape closes the view and brings the Links dialog back with the focus on that row's Read here; a second Escape closes the dialog, the focus goes to Links", async () => {
    const board = await openBoard(world, await askOf(world, "escape"));
    await board.select("guarantee");
    await openView(board, "Design notes");
    const key = await rowFor(board, "Design notes").first().getAttribute("data-key");
    expect(await board.page.evaluate(() => document.activeElement?.className)).toContain(
      "as-doc-title",
    );
    await board.page.keyboard.press("Escape");
    await until(async () => !(await viewOf(board).isVisible()), "the view to close");
    expect(await dialogOf(board).isVisible()).toBe(true);
    expect(
      await board.page.evaluate(() => {
        const active = document.activeElement as HTMLElement | null;
        return [
          active?.getAttribute("data-action"),
          active?.closest(".as-link")?.getAttribute("data-key"),
        ];
      }),
    ).toEqual(["read", key]);
    await board.page.keyboard.press("Escape");
    await until(async () => !(await dialogOf(board).isVisible()), "the dialog to close");
    expect(
      await board.page.evaluate(() =>
        (document.activeElement as HTMLElement | null)?.getAttribute("data-shell"),
      ),
    ).toBe("links-open");
    await board.close();
  });

  test("the look: the view is on the theme's surface, the document on its ground, in the theme's text colours, light and dark", async () => {
    const board = await openBoard(world, await askOf(world, "look"));
    await board.select("guarantee");
    await openView(board, "Design notes");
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
          surface: read('[data-shell="links-doc"]', "backgroundColor") === token("--surface"),
          ground: read(".as-doc-body", "backgroundColor") === token("--ground"),
          text: read(".as-doc-body", "color") === token("--body"),
          heading: read(".as-doc-body h1", "color") === token("--text"),
          link: read(".as-doc-link", "color") === token("--text"),
          file: read(".as-doc-file", "color") === token("--muted"),
        };
      });
      expect(colours).toEqual({
        surface: true,
        ground: true,
        text: true,
        heading: true,
        link: true,
        file: true,
      });
    }
    await board.close();
  });
});

describe("the reference pane (Issue #163)", () => {
  test("a citation with lines opens the view beside the question, the cited lines marked, the chat gone to its rail; Close brings the chat back and the focus to the citation", async () => {
    counter += 1;
    const ask = await world.session.ask({
      askId: `pane-${counter}`,
      title: "Retry",
      questions: [
        {
          id: "retry",
          title: "Retry policy",
          plain: {
            text: "See [the retry loop](src/retry.ts:3-4) for the delays.",
            options: [
              { id: "a", label: "A" },
              { id: "b", label: "B" },
            ],
          },
        },
      ],
    });
    const board = await Board.open(world, ask);
    const cite = board.page.locator('[data-shell="plain-text"] .as-cite').first();
    await cite.waitFor();
    await cite.click();
    const pane = board.page.locator('[data-shell="ref"]');
    await pane.waitFor({ state: "visible" });
    await until(
      async () => (await pane.locator(".as-code").count()) > 0,
      "the source lines in the pane",
    );
    // Beside the question, not over it: the dialog is not open and the options are still reachable.
    expect(await board.page.locator("dialog[open]").count()).toBe(0);
    expect(await board.page.locator('[data-option="a"]').isVisible()).toBe(true);
    expect(await pane.locator(".as-code [data-hit]").count()).toBe(2);
    expect(await pane.locator('[data-action="open"]').count()).toBe(0);
    // The window is 1280 px wide: the chat is a rail while the reference is open.
    expect(await board.page.locator('[data-shell="root"]').getAttribute("data-chatbox")).toBe(
      "collapsed",
    );
    await pane.locator('[data-shell="links-doc-close"]').click();
    await pane.waitFor({ state: "hidden" });
    expect(await board.page.locator('[data-shell="root"]').getAttribute("data-chatbox")).toBeNull();
    expect(
      await board.page.evaluate(() => document.activeElement?.classList.contains("as-cite")),
    ).toBe(true);
    await board.close();
  });

  test("selecting another question closes the pane: the reference belongs to its question", async () => {
    counter += 1;
    const plain = (id: string, text: string) => ({
      id,
      title: `Question ${id}`,
      plain: {
        text,
        options: [
          { id: "a", label: "A" },
          { id: "b", label: "B" },
        ],
      },
    });
    const ask = await world.session.ask({
      askId: `pane-${counter}`,
      title: "Retry",
      questions: [plain("one", "See [the retry loop](src/retry.ts:3-4)."), plain("two", "Plain.")],
    });
    const board = await Board.open(world, ask);
    await board.page.locator('[data-shell="plain-text"] .as-cite').first().click();
    const pane = board.page.locator('[data-shell="ref"]');
    await pane.waitFor({ state: "visible" });
    await board.page.locator('[data-question="two"]:visible').first().click();
    await pane.waitFor({ state: "hidden" });
    await board.close();
  });
});
