// Following what a document names, in Chromium, against the real session process and the real shell
// (page contract, 3.1, claims F3, F8, F9; docs/threat-model.md, T-16, "what a document names"): the
// pictures of the project drawn from data in the view, the links to other Markdown files read in
// place with "Back", the way that never holds a file twice, the ninth file refused, the refusals in
// words, the same over the network, and the layout and the keyboard with "Back" in the head. A web
// address of a test names the host `evil.test` or `links.test`, which the browser's resolver sends
// to the sink: no request may leave for it.

import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import {
  mkdirSync,
  mkdtempSync,
  realpathSync,
  rmSync,
  symlinkSync,
  unlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Board, post, sleep, startWorld, stopWorld, until, type World } from "./harness.ts";
import {
  APNG_3X2,
  GIF_3X2,
  GIF_ANIM_3X2,
  JPEG_3X2,
  pngOf,
  WEBP_3X2,
  WEBP_ANIM_3X2,
} from "./pictures-fixture.ts";
import { cutJpeg, cutPng } from "./pictures-undecodable.ts";
import { PAGES_FOLDER, type TestAsk } from "./session.ts";

const LAN_NAME = "askstage.lan";
const configHome = realpathSync(mkdtempSync(join(tmpdir(), "askstage-links-follow-")));
mkdirSync(join(configHome, "askstage"), { recursive: true });
writeFileSync(
  join(configHome, "askstage", "config.json"),
  JSON.stringify({ version: "1.0", lan: { address: "127.0.0.1", name: LAN_NAME } }),
);

const FILLER = Array.from(
  { length: 40 },
  (_, index) => `Paragraph ${index + 1} of the file, long enough to take a line or two.`,
).join("\n\n");

const INDEX = [
  "# Index",
  "",
  "[Plan](plan.md), its [Risks](plan.md#risks), the [Next](next.md) file, a [Chain](chain1.md),",
  "[Gone](gone.md) and [Swap](swap.md), [Plan again](plan.md#nowhere).",
  "",
  "[Up](../top.md) [Image](img/b.jpg) [Script](javascript:globalThis.__ran=1)",
  "[Outside](../../outside.md) [Web](http://links.test/x)",
  "",
  "![A wide one](img/wide.png)",
  "",
  "![A jpeg](img/b.jpg) ![A gif](img/c.gif) ![A webp](img/d.webp)",
  "",
  "![From the web](http://evil.test/p.png)",
  "",
  "![Outside](../../outside.png)",
  "",
  "![A vector](img/s.svg)",
  "",
  "![Absent](img/absent.png)",
  "",
  "![Fake](img/fake.png)",
  "",
].join("\n");

const prepare = (target: World): void => {
  const folder = join(target.session.project, "follow");
  mkdirSync(join(folder, "img"), { recursive: true });
  const write = (name: string, text: string | Uint8Array) =>
    writeFileSync(join(folder, name), text);
  write("index.md", INDEX);
  write(
    "plan.md",
    `# Plan\n\n[Index](index.md) [Itself](plan.md) [Next](next.md)\n\n${FILLER}\n\n## Risks\n\nThe risks.\n`,
  );
  write("next.md", "# Next\n\n[Plan](plan.md) [Index](index.md)\n\n![A jpeg](img/b.jpg)\n");
  write("long.md", `# Long\n\n${FILLER}\n\n${FILLER}\n\n[Plan](plan.md)\n`);
  for (let at = 1; at <= 10; at += 1) {
    write(
      `chain${at}.md`,
      at < 10 ? `# Chain ${at}\n\n[Chain ${at + 1}](chain${at + 1}.md)\n` : "# Chain 10\n",
    );
  }
  write("my plan.md", "# My plan\n");
  write(
    "forms.md",
    '# Forms\n\n[Reference link][r] and [Spaced](<my plan.md>)\n\n![With title](img/b.jpg "A caption")\n\n![Escaped picture](img/a\\_b.png)\n\n[Escaped](a\\_b.md) and [Entity](a&amp;b.md)\n\n[r]: plan.md\n',
  );
  write("gone.md", "# Gone\n");
  write("swap.md", "# Swap\n");
  write("img/wide.png", pngOf(3000, 16));
  write("img/tall.png", pngOf(200, 1200));
  write(
    "tall.md",
    `![a](img/tall.png)\n\n![b](img/tall.png)\n\n![c](img/tall.png)\n\n${FILLER}\n\n[Plan](plan.md)\n\n${FILLER}\n\n${FILLER}\n`,
  );
  write("img/moving.gif", GIF_ANIM_3X2);
  write("img/moving.png", APNG_3X2);
  write("img/moving.webp", WEBP_ANIM_3X2);
  write(
    "moving.md",
    "# Moving\n\n![A moving gif](img/moving.gif) ![An animated png](img/moving.png) ![A moving webp](img/moving.webp)\n\n![A still jpeg](img/b.jpg)\n",
  );
  // The widest and the tallest picture the bounds allow (8,192 on a side, 16 million pixels), each
  // a link to the plan, so that a press on it raises the bar.
  write("img/giant-wide.png", pngOf(8192, 1953));
  write("img/giant-tall.png", pngOf(1953, 8192));
  write(
    "giant.md",
    "# Giant\n\n[![A wide picture](img/giant-wide.png)](plan.md)\n\nBetween them.\n\n[![A tall picture](img/giant-tall.png)](plan.md)\n\nThe end.\n",
  );
  // A heading below pictures of a known height, reached by a link that names it, and two pictures
  // whose header passes while their data cannot be decoded.
  write(
    "headed.md",
    `# Headed\n\n![a](img/tall.png)\n\n![b](img/tall.png)\n\n![c](img/tall.png)\n\n## Risks\n\nThe risks.\n\n${FILLER}\n\n${FILLER}\n`,
  );
  write("toc.md", "# Toc\n\n[Risks](headed.md#risks)\n");
  write("img/cut.png", cutPng());
  write("img/cut.jpg", cutJpeg());
  write(
    "undecodable.md",
    "# Undecodable\n\n![A cut png](img/cut.png)\n\n![A cut jpeg](img/cut.jpg)\n\n![A good one](img/b.jpg)\n",
  );
  // Names outside ASCII, written in the document as plain characters and, as a Markdown editor
  // writes them, percent-encoded.
  write("città.md", "# Città\n");
  write("img/schéma.png", pngOf(5, 4));
  write(
    "names.md",
    "# Names\n\n[Plain](città.md) and [Encoded](citt%C3%A0.md)\n\n![Plain picture](img/schéma.png)\n\n![Encoded picture](img/sch%C3%A9ma.png)\n",
  );
  write("img/b.jpg", JPEG_3X2);
  write("img/c.gif", GIF_3X2);
  write("img/d.webp", WEBP_3X2);
  write("img/fake.png", "this is not a picture");
  write("img/s.svg", '<svg xmlns="http://www.w3.org/2000/svg" onload="globalThis.__ran=1"/>');
  writeFileSync(join(target.session.project, "top.md"), "# Top\n");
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

let counter = 0;
const askOf = (target: World, label: string, links: object[] = []): Promise<TestAsk> => {
  counter += 1;
  return target.session.ask({
    askId: `${label}-${counter}`,
    title: "Notification service · requirements review",
    // The links of the whole ask: a question holds ten at most.
    links: [
      { name: "Moving", file: "follow/moving.md" },
      { name: "Toc", file: "follow/toc.md" },
      { name: "Names", file: "follow/names.md" },
      { name: "Undecodable", file: "follow/undecodable.md" },
      { name: "Giant", file: "follow/giant.md" },
    ],
    questions: [
      {
        id: "guarantee",
        title: "Delivery guarantee",
        topic: "Delivery",
        links: [
          { name: "Index", file: "follow/index.md" },
          { name: "Long", file: "follow/long.md" },
          { name: "Tall", file: "follow/tall.md" },
          { name: "Forms", file: "follow/forms.md" },
          { name: "Chain", file: "follow/chain1.md" },
          ...links,
        ],
      },
      { id: "retries", title: "Retry policy", topic: "Delivery" },
      {
        id: "rollout",
        title: "Rollout order",
        topic: "Planning",
        links: [{ name: "Index", file: "follow/index.md" }],
      },
    ],
    pages: [
      { file: `${PAGES_FOLDER}/delivery.html`, questions: ["guarantee", "retries"] },
      { file: `${PAGES_FOLDER}/probe.html`, questions: ["rollout"] },
    ],
  });
};

const dialogOf = (board: Board) => board.page.locator('[data-shell="links"]');
// The tests below are of the view as a dialog over the Links dialog: the window is under 700 px wide,
// where the view is not the pane (Issue #163; the pane has its test in links-view.browser.ts).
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

const viewOf = (board: Board) => board.page.locator('[data-shell="links-doc"]');
const bodyOf = (board: Board) => viewOf(board).locator(".as-doc-body");
const barOf = (board: Board) => viewOf(board).locator(".as-doc-bar");
const headOf = (board: Board) => viewOf(board).locator(".as-doc-actions button");
const rowFor = (board: Board, name: string) =>
  dialogOf(board).locator(".as-link", {
    has: board.page.locator(".as-link-name bdi").filter({ hasText: name }),
  });
const sent = (board: Board, type: string) => board.up.filter((message) => message.type === type);

/** Waits until the view is not saying "Reading…". */
const settled = (board: Board): Promise<unknown> =>
  until(
    async () =>
      (await bodyOf(board).locator(".as-doc-trouble", { hasText: "Reading…" }).count()) === 0,
    "the document",
  );

/** Opens the Links dialog and the view on the file named `name`, and waits for its text. */
const openView = async (board: Board, name: string, select = true): Promise<void> => {
  if (select) await board.select("guarantee");
  await until(() => board.part("links-open").isVisible(), "the Links control");
  await board.part("links-open").click();
  await dialogOf(board).waitFor({ state: "visible" });
  await rowFor(board, name).first().getByRole("button", { name: "Read here" }).click();
  await viewOf(board).waitFor({ state: "visible" });
  await settled(board);
};

const linkIn = (board: Board, name: string) =>
  bodyOf(board).getByRole("button", { name, exact: true });

/** Presses the link in the document, waits out the hold on "Read here" and presses it. */
const follow = async (board: Board, name: string): Promise<void> => {
  await linkIn(board, name).click();
  const readHere = barOf(board).getByRole("button", { name: "Read here" });
  await readHere.waitFor();
  await sleep(1_100);
  await readHere.click();
};

const followAndRead = async (board: Board, name: string): Promise<void> => {
  await follow(board, name);
  await settled(board);
};

const ran = (board: Board) => board.page.evaluate(() => (globalThis as { __ran?: number }).__ran);
const title = (board: Board) => viewOf(board).locator(".as-doc-title").textContent();
const path = (board: Board) => viewOf(board).locator(".as-doc-file").textContent();

describe("F3, F9: the pictures of the project a document names", () => {
  test("F3: a picture of each type is drawn as an img with a data source, in place of its words, never wider than the document; the others keep their words and nothing leaves for the web", async () => {
    const ask = await askOf(world, "pictures");
    const policy = async () => (await fetch(ask.board)).headers.get("content-security-policy");
    const before = await policy();
    const board = await openBoard(world, ask);
    const requestedBefore = world.requested.length;
    await openView(board, "Index");
    await until(async () => (await bodyOf(board).locator("img").count()) === 4, "four pictures");
    const images = await bodyOf(board)
      .locator("img")
      .evaluateAll((nodes) =>
        nodes.map((node) => {
          const img = node as HTMLImageElement;
          const body = img.closest(".as-doc-body") as HTMLElement;
          return {
            attributes: img.getAttributeNames().sort(),
            alt: img.alt,
            class: img.className,
            start: (img.getAttribute("src") ?? "").slice(
              0,
              (img.getAttribute("src") ?? "").indexOf(",") + 5,
            ),
            complete: img.complete,
            natural: img.naturalWidth,
            shown: Math.round(img.getBoundingClientRect().width),
            room: body.clientWidth,
          };
        }),
      );
    expect(images.map((image) => image.alt)).toEqual(["A wide one", "A jpeg", "A gif", "A webp"]);
    expect(images.map((image) => image.start)).toEqual([
      "data:image/png;base64,iVBO",
      "data:image/jpeg;base64,/9j/",
      "data:image/gif;base64,R0lG",
      "data:image/webp;base64,UklG",
    ]);
    for (const image of images) {
      expect(image.attributes).toEqual(["alt", "class", "src"]);
      expect(image.class).toBe("as-doc-img");
      expect(image.complete).toBe(true);
      expect(image.natural).toBeGreaterThan(0);
      expect(image.shown).toBeLessThanOrEqual(image.room);
    }
    // The wide one is 3000 px wide by itself and is drawn within the document's width.
    expect(images[0]?.natural).toBe(3000);
    expect(images[0]?.shown).toBeLessThan(3000);
    // The pictures that are not shown keep their words.
    const words = await bodyOf(board).locator(".as-doc-picture").allTextContents();
    expect(words).toEqual([
      "Picture not shown: From the web (http://evil.test/p.png)",
      "Picture not shown: Outside (../../outside.png)",
      "Picture not shown: A vector (img/s.svg)",
      "Picture not shown: Absent (img/absent.png)",
      "Picture not shown: Fake (img/fake.png)",
    ]);
    // One request for each picture that could be of the project, in the document's order, by the
    // link's key and the target as written; none for the web, outside the project or an SVG.
    const key = Number(await rowFor(board, "Index").first().getAttribute("data-key"));
    expect(
      sent(board, "picture").map(({ key: asked, via, target }) => ({ asked, via, target })),
    ).toEqual(
      [
        "img/wide.png",
        "img/b.jpg",
        "img/c.gif",
        "img/d.webp",
        "img/absent.png",
        "img/fake.png",
      ].map((target) => ({ asked: key, via: undefined, target })),
    );
    // Nothing the document writes became a request, a handler or a script, and the board page's
    // policy is what it was.
    await sleep(500);
    expect(await ran(board)).toBeUndefined();
    expect(world.sink.seen("evil.test")).toEqual([]);
    expect(
      world.requested.slice(requestedBefore).filter((url) => url.includes("evil.test")),
    ).toEqual([]);
    expect(await bodyOf(board).locator("[href], [style], [srcset], [onerror]").count()).toBe(0);
    expect(await policy()).toBe(before);
    await board.close();
  });

  test("F3: the pictures of a followed document are asked for from its folder, with the way", async () => {
    const board = await openBoard(world, await askOf(world, "pictures-followed"));
    await openView(board, "Index");
    await until(async () => (await bodyOf(board).locator("img").count()) === 4, "four pictures");
    await followAndRead(board, "Next");
    await until(async () => (await bodyOf(board).locator("img").count()) === 1, "its picture");
    const asked = sent(board, "picture").at(-1);
    expect(asked?.via).toEqual(["next.md"]);
    expect(asked?.target).toBe("img/b.jpg");
    expect(
      (await bodyOf(board).locator("img").getAttribute("src"))?.startsWith(
        "data:image/jpeg;base64,",
      ),
    ).toBe(true);
    await board.close();
  });

  test("F9: a picture removed, swapped for text or made a symbolic link after the document was drawn keeps its words", async () => {
    const folder = join(world.session.project, "follow");
    writeFileSync(
      join(folder, "mutable.md"),
      "![gone](img/gone.png) ![text](img/text.png) ![link](img/link.png)\n",
    );
    for (const name of ["gone.png", "text.png"])
      writeFileSync(join(folder, "img", name), pngOf(2, 2));
    const ask = await askOf(world, "pictures-mutable", [
      { name: "Mutable", file: "follow/mutable.md" },
    ]);
    unlinkSync(join(folder, "img", "gone.png"));
    writeFileSync(join(folder, "img", "text.png"), "plain text now");
    symlinkSync(join(folder, "img", "b.jpg"), join(folder, "img", "link.png"));
    const board = await openBoard(world, ask);
    await openView(board, "Mutable");
    await until(async () => (await sent(board, "picture").length) === 3, "three requests");
    await sleep(300);
    expect(await bodyOf(board).locator("img").count()).toBe(0);
    expect(await bodyOf(board).locator(".as-doc-picture").count()).toBe(3);
    await board.close();
  });
});

describe("F9: a link to another Markdown file of the project", () => {
  test("shows the bar with the path, holds Read here for a second, then reads the file in place with the way", async () => {
    const board = await openBoard(world, await askOf(world, "follow"));
    await openView(board, "Index");
    const reads = sent(board, "read").length;
    await linkIn(board, "Plan").click();
    expect(await barOf(board).locator("p").textContent()).toBe(
      "This link goes to follow/plan.md, a file of your project.",
    );
    expect(await barOf(board).locator(".as-doc-address").textContent()).toBe("follow/plan.md");
    expect(await barOf(board).getByRole("button").allTextContents()).toEqual([
      "Read here",
      "Dismiss",
    ]);
    // Nothing is sent before it is pressed, and a press in the first second does nothing.
    expect(sent(board, "read")).toHaveLength(reads);
    const readHere = barOf(board).getByRole("button", { name: "Read here" });
    expect(await readHere.getAttribute("aria-disabled")).toBe("true");
    await readHere.click({ force: true });
    await sleep(200);
    expect(sent(board, "read")).toHaveLength(reads);
    await sleep(1_000);
    expect(await readHere.getAttribute("aria-disabled")).toBeNull();
    await readHere.click();
    await settled(board);
    const asked = sent(board, "read").at(-1);
    expect(sent(board, "read")).toHaveLength(reads + 1);
    expect(asked?.via).toEqual(["plan.md"]);
    expect(await title(board)).toBe("plan.md");
    expect(await path(board)).toBe("follow/plan.md");
    expect(await bodyOf(board).locator("h1").textContent()).toBe("Plan");
    expect(await headOf(board).allTextContents()).toEqual(["Back", "Reload", "Close"]);
    expect(sent(board, "open")).toEqual([]);
    expect(await barOf(board).isHidden()).toBe(true);
    await board.close();
  });

  test("Back returns to the document at the place the user left it, reads it with no via, and brings Open in its application back", async () => {
    const board = await openBoard(world, await askOf(world, "follow-back"));
    await openView(board, "Long");
    await linkIn(board, "Plan").scrollIntoViewIfNeeded();
    const left = await bodyOf(board).evaluate((node) => node.scrollTop);
    expect(left).toBeGreaterThan(300);
    await followAndRead(board, "Plan");
    expect(await bodyOf(board).evaluate((node) => node.scrollTop)).toBe(0);
    await viewOf(board).getByRole("button", { name: "Back" }).click();
    await settled(board);
    expect(await bodyOf(board).evaluate((node) => node.scrollTop)).toBe(left);
    expect(sent(board, "read").at(-1)?.via).toBeUndefined();
    expect(await title(board)).toBe("Long");
    expect(await path(board)).toBe("follow/long.md");
    expect(await headOf(board).allTextContents()).toEqual([
      "Reload",
      "Open in its application",
      "Close",
    ]);
    // Brought back, it is held for a second like the view's own at its opening.
    expect(await viewOf(board).locator('[data-action="open"]').getAttribute("aria-disabled")).toBe(
      "true",
    );
    await sleep(1_100);
    await viewOf(board).getByRole("button", { name: "Open in its application" }).click();
    await until(() => sent(board, "open").length === 1, "the open request");
    await board.close();
  });

  test("Back returns to the place left in a document with pictures above it, though they arrive after the text", async () => {
    const board = await openBoard(world, await askOf(world, "follow-tall"));
    await openView(board, "Tall");
    await until(async () => (await bodyOf(board).locator("img").count()) === 3, "three pictures");
    await sleep(300);
    const link = linkIn(board, "Plan");
    await link.scrollIntoViewIfNeeded();
    const where = () =>
      bodyOf(board).evaluate((node) => {
        const at = node.querySelector("button.as-doc-link") as HTMLElement;
        return {
          scrolled: node.scrollTop,
          link: Math.round(at.getBoundingClientRect().top - node.getBoundingClientRect().top),
        };
      });
    const left = await where();
    expect(left.scrolled).toBeGreaterThan(2_000);
    await followAndRead(board, "Plan");
    await viewOf(board).getByRole("button", { name: "Back" }).click();
    await settled(board);
    await until(async () => (await bodyOf(board).locator("img").count()) === 3, "three pictures");
    await sleep(500);
    const back = await where();
    expect(Math.abs(back.scrolled - left.scrolled)).toBeLessThanOrEqual(1);
    expect(Math.abs(back.link - left.link)).toBeLessThanOrEqual(1);
    await board.close();
  });

  test("a reference-style link, an address in angle brackets with a space and a picture with a title are followed and shown, as the file writes them", async () => {
    const board = await openBoard(world, await askOf(world, "follow-forms"));
    await openView(board, "Forms");
    await until(async () => (await bodyOf(board).locator("img").count()) === 1, "its picture");
    expect(sent(board, "picture").at(-1)?.target).toBe("img/b.jpg");
    await followAndRead(board, "Reference link");
    expect(sent(board, "read").at(-1)?.via).toEqual(["plan.md"]);
    expect(await bodyOf(board).locator("h1").textContent()).toBe("Plan");
    await viewOf(board).getByRole("button", { name: "Back" }).click();
    await settled(board);
    await followAndRead(board, "Spaced");
    expect(sent(board, "read").at(-1)?.via).toEqual(["my plan.md"]);
    expect(await bodyOf(board).locator("h1").textContent()).toBe("My plan");
    expect(await path(board)).toBe("follow/my plan.md");
    await board.close();
  });

  test("an address written with a backslash escape is not asked for, and the bar says so; a character reference is a plain target the session finds missing", async () => {
    const board = await openBoard(world, await askOf(world, "follow-escapes"));
    await openView(board, "Forms");
    await until(async () => (await bodyOf(board).locator("img").count()) === 1, "its picture");
    await sleep(300);
    // The escaped picture is never asked for, and keeps its words.
    expect(sent(board, "picture").map((message) => message.target)).toEqual(["img/b.jpg"]);
    expect(await bodyOf(board).locator(".as-doc-picture").allTextContents()).toEqual([
      "Picture not shown: Escaped picture (img/a_b.png)",
    ]);
    const reads = sent(board, "read").length;
    await linkIn(board, "Escaped").click();
    expect(await barOf(board).locator("p").textContent()).toBe(
      "Not followed: this document writes the address of follow/a_b.md in a form AskStage does not read. Write it plainly, with no backslash and no character reference.",
    );
    expect(await barOf(board).getByRole("button").allTextContents()).toEqual(["Dismiss"]);
    await barOf(board).getByRole("button", { name: "Dismiss" }).click();
    expect(sent(board, "read")).toHaveLength(reads);
    // A character reference is not decoded: the literal name is the target, which the session
    // finds missing, and says so.
    await followAndRead(board, "Entity");
    expect(sent(board, "read").at(-1)?.via).toEqual(["a&amp;b.md"]);
    expect(await bodyOf(board).textContent()).toBe(
      "This file is no longer there, or is no longer a plain file of the project.",
    );
    await board.close();
  });

  test("a heading named with the target is scrolled to and takes the focus; one that is not there says so and the file shows from its top", async () => {
    const board = await openBoard(world, await askOf(world, "follow-fragment"));
    await openView(board, "Index");
    await followAndRead(board, "Risks");
    expect(sent(board, "read").at(-1)?.via).toEqual(["plan.md"]);
    await until(
      async () => (await bodyOf(board).evaluate((node) => node.scrollTop)) > 100,
      "the scroll",
    );
    expect(await board.page.evaluate(() => document.activeElement?.textContent)).toBe("Risks");
    expect(await barOf(board).isHidden()).toBe(true);
    await viewOf(board).getByRole("button", { name: "Back" }).click();
    await settled(board);
    await followAndRead(board, "Plan again");
    expect(await bodyOf(board).evaluate((node) => node.scrollTop)).toBe(0);
    expect(await barOf(board).locator("p").textContent()).toBe(
      "This document has no heading for #nowhere.",
    );
    expect(await barOf(board).getByRole("button").allTextContents()).toEqual(["Dismiss"]);
    await board.close();
  });

  test("two files that link to each other do not grow the way: a file on it is gone back to", async () => {
    const board = await openBoard(world, await askOf(world, "follow-cycle"));
    await openView(board, "Index");
    await followAndRead(board, "Plan");
    await followAndRead(board, "Next");
    expect(sent(board, "read").at(-1)?.via).toEqual(["plan.md", "next.md"]);
    // Next links to Plan, which is on the way: the way is cut back to it.
    await followAndRead(board, "Plan");
    expect(sent(board, "read").at(-1)?.via).toEqual(["plan.md"]);
    expect(await title(board)).toBe("plan.md");
    // Plan links to itself and to the link's own file: no way grows, and the own file empties it.
    await followAndRead(board, "Itself");
    expect(sent(board, "read").at(-1)?.via).toEqual(["plan.md"]);
    await followAndRead(board, "Index");
    expect(sent(board, "read").at(-1)?.via).toBeUndefined();
    expect(await title(board)).toBe("Index");
    expect(await headOf(board).allTextContents()).toEqual([
      "Reload",
      "Open in its application",
      "Close",
    ]);
    await board.close();
  });

  test("the eighth file after the link's own is followed; the ninth is refused in words and nothing is sent for it", async () => {
    const board = await openBoard(world, await askOf(world, "follow-nine"));
    await openView(board, "Chain");
    for (let at = 2; at <= 9; at += 1) {
      await followAndRead(board, `Chain ${at}`);
      expect(sent(board, "read").at(-1)?.via).toHaveLength(at - 1);
    }
    expect(await title(board)).toBe("chain9.md");
    const reads = sent(board, "read").length;
    await linkIn(board, "Chain 10").click();
    expect(await barOf(board).locator("p").textContent()).toBe(
      "Not followed: this would be the ninth file in a row from the session's link. Go back, or open the file from a link of its own.",
    );
    expect(await barOf(board).getByRole("button").allTextContents()).toEqual(["Dismiss"]);
    await sleep(200);
    expect(sent(board, "read")).toHaveLength(reads);
    expect(await title(board)).toBe("chain9.md");
    await board.close();
  });

  test("anything else is Not opened from here: another type, a path that leaves the project, a script, a mail address; a web address has its own control", async () => {
    const board = await openBoard(world, await askOf(world, "follow-other"));
    await openView(board, "Index");
    const reads = sent(board, "read").length;
    const cases: [string, string][] = [
      ["Image", "img/b.jpg"],
      ["Script", "javascript:globalThis.__ran=1"],
      ["Outside", "../../outside.md"],
    ];
    for (const [name, target] of cases) {
      await linkIn(board, name).click();
      expect(await barOf(board).locator("p").textContent()).toBe(
        `Not opened from here: ${target}. AskStage opens web addresses and the project's Markdown files only.`,
      );
      expect(await barOf(board).getByRole("button").allTextContents()).toEqual(["Dismiss"]);
    }
    await linkIn(board, "Web").click();
    expect(await barOf(board).locator("p").textContent()).toBe(
      "This link goes to http://links.test/x",
    );
    await sleep(200);
    expect(await ran(board)).toBeUndefined();
    expect(sent(board, "read")).toHaveLength(reads);
    expect(world.sink.seen("links.test")).toEqual([]);
    await board.close();
  });
});

describe("F9: a followed read the session refuses", () => {
  const refusalOf = async (board: Board) => bodyOf(board).locator(".as-doc-trouble").textContent();

  test("a file removed, and one replaced by a symbolic link, say so in place of the document, and Back returns", async () => {
    const folder = join(world.session.project, "follow");
    writeFileSync(join(folder, "gone.md"), "# Gone\n");
    writeFileSync(join(folder, "swap.md"), "# Swap\n");
    const board = await openBoard(world, await askOf(world, "refused"));
    await openView(board, "Index");
    unlinkSync(join(folder, "gone.md"));
    await followAndRead(board, "Gone");
    expect(await refusalOf(board)).toBe(
      "This file is no longer there, or is no longer a plain file of the project.",
    );
    expect(await headOf(board).allTextContents()).toEqual(["Back", "Reload", "Close"]);
    await viewOf(board).getByRole("button", { name: "Back" }).click();
    await settled(board);
    expect(await bodyOf(board).locator("h1").textContent()).toBe("Index");
    unlinkSync(join(folder, "swap.md"));
    symlinkSync(join(folder, "plan.md"), join(folder, "swap.md"));
    await followAndRead(board, "Swap");
    expect(await refusalOf(board)).toBe(
      "This file is no longer there, or is no longer a plain file of the project.",
    );
    // Put the files back for the tests that follow.
    unlinkSync(join(folder, "swap.md"));
    writeFileSync(join(folder, "swap.md"), "# Swap\n");
    writeFileSync(join(folder, "gone.md"), "# Gone\n");
    await board.close();
  });

  test("a document that no longer links to the file, and a file that is too large or not text, are said in words", async () => {
    const folder = join(world.session.project, "follow");
    writeFileSync(join(folder, "big.md"), `${"a".repeat(1023)}\n`.repeat(600));
    writeFileSync(join(folder, "bin.md"), Buffer.from([0x23, 0x20, 0xff, 0xfe, 0x0a]));
    writeFileSync(
      join(folder, "volatile.md"),
      "[Big](big.md) [Bin](bin.md) [Vanishing](vanishing.md)\n",
    );
    writeFileSync(join(folder, "vanishing.md"), "# Vanishing\n");
    const board = await openBoard(
      world,
      await askOf(world, "refused-words", [{ name: "Volatile", file: "follow/volatile.md" }]),
    );
    await openView(board, "Volatile");
    await followAndRead(board, "Big");
    expect(await refusalOf(board)).toBe("This file is larger than the 512 KiB the view reads.");
    await viewOf(board).getByRole("button", { name: "Back" }).click();
    await settled(board);
    await followAndRead(board, "Bin");
    expect(await refusalOf(board)).toBe("This file is not UTF-8 text.");
    await viewOf(board).getByRole("button", { name: "Back" }).click();
    await settled(board);
    // The agent rewrites the file: it names nothing now.
    writeFileSync(join(folder, "volatile.md"), "[Big](big.md) [Bin](bin.md)\n");
    await followAndRead(board, "Vanishing");
    expect(await refusalOf(board)).toBe("The document no longer links to this file.");
    expect(await headOf(board).allTextContents()).toEqual(["Back", "Reload", "Close"]);
    await board.close();
  });
});

describe("F5, F9: over the network", () => {
  test("a followed file and its pictures work, and Open in its application is never offered, on the way or back at its start", async () => {
    const board = await openBoard(lan, await askOf(lan, "lan-follow"));
    expect(new URL(board.page.url()).hostname).toBe(LAN_NAME);
    await openView(board, "Index");
    await until(async () => (await bodyOf(board).locator("img").count()) === 4, "four pictures");
    expect(await headOf(board).allTextContents()).toEqual(["Reload", "Close"]);
    await followAndRead(board, "Next");
    expect(await headOf(board).allTextContents()).toEqual(["Back", "Reload", "Close"]);
    await until(async () => (await bodyOf(board).locator("img").count()) === 1, "its picture");
    expect(sent(board, "read").at(-1)?.via).toEqual(["next.md"]);
    await viewOf(board).getByRole("button", { name: "Back" }).click();
    await settled(board);
    expect(await headOf(board).allTextContents()).toEqual(["Reload", "Close"]);
    expect(await viewOf(board).locator('[data-action="open"]').count()).toBe(0);
    expect(sent(board, "open")).toEqual([]);
    await board.close();
  });
});

describe("F9: a picture that moves is not shown, and the view empties itself", () => {
  test("an animated GIF, an animated PNG and an animated WebP stay as words, and no img is made for them; the still picture beside them is drawn", async () => {
    const board = await openBoard(world, await askOf(world, "follow-moving"));
    await openView(board, "Moving");
    await until(
      async () => (await bodyOf(board).locator("img").count()) === 1,
      "its still picture",
    );
    await until(
      async () => (await bodyOf(board).locator(".as-doc-picture").count()) === 3,
      "the words of the three",
    );
    await sleep(500);
    expect(
      await bodyOf(board)
        .locator("img")
        .evaluateAll((nodes) => nodes.map((n) => (n as HTMLImageElement).alt)),
    ).toEqual(["A still jpeg"]);
    expect(await bodyOf(board).locator(".as-doc-picture").allTextContents()).toEqual([
      "Picture not shown: A moving gif (img/moving.gif)",
      "Picture not shown: An animated png (img/moving.png)",
      "Picture not shown: A moving webp (img/moving.webp)",
    ]);
    // The three were asked for, in the document's order, and the session refused each.
    expect(sent(board, "picture").map((message) => message.target)).toEqual([
      "img/moving.gif",
      "img/moving.png",
      "img/moving.webp",
      "img/b.jpg",
    ]);
    expect(
      await viewOf(board).locator('img[src*="image/gif"], img[src*="image/webp"]').count(),
    ).toBe(0);
    await board.close();
  });

  test("Close and Escape leave the dialog with no img and no document node, and reopening reads and draws again", async () => {
    const board = await openBoard(world, await askOf(world, "follow-empties"));
    await openView(board, "Index");
    await until(async () => (await bodyOf(board).locator("img").count()) === 4, "four pictures");
    const held = () =>
      viewOf(board).evaluate((node) => ({
        images: node.querySelectorAll("img").length,
        nodes: (node.querySelector(".as-doc-body") as HTMLElement).childNodes.length,
        text: (node.querySelector(".as-doc-body") as HTMLElement).textContent,
      }));
    expect((await held()).images).toBe(4);
    await viewOf(board).getByRole("button", { name: "Close" }).click();
    await until(async () => !(await viewOf(board).isVisible()), "the view to close");
    expect(await held()).toEqual({ images: 0, nodes: 0, text: "" });
    const reads = sent(board, "read").length;
    await rowFor(board, "Index").first().getByRole("button", { name: "Read here" }).click();
    await viewOf(board).waitFor({ state: "visible" });
    await settled(board);
    await until(
      async () => (await bodyOf(board).locator("img").count()) === 4,
      "four pictures again",
    );
    expect(sent(board, "read").length).toBe(reads + 1);
    await board.page.keyboard.press("Escape");
    await until(async () => !(await viewOf(board).isVisible()), "the view to close");
    expect(await held()).toEqual({ images: 0, nodes: 0, text: "" });
    await board.close();
  });
});

describe("F9: a picture of any size never covers the view's head or bar", () => {
  for (const [width, height] of [
    [360, 420],
    [690, 900],
  ] as const) {
    test(`at ${width} x ${height}: the widest and the tallest picture the bounds allow, each a link, stay under the head and the bar; a press on one raises the real bar with the path`, async () => {
      const board = await openBoard(world, await askOf(world, `follow-giant-${width}`));
      await board.page.setViewportSize({ width, height });
      await openView(board, "Giant");
      await until(
        async () => (await bodyOf(board).locator("img").count()) === 2,
        "the two pictures",
      );
      const natural = await bodyOf(board)
        .locator("img")
        .evaluateAll((nodes) =>
          nodes.map((node) => [
            (node as HTMLImageElement).naturalWidth,
            (node as HTMLImageElement).naturalHeight,
          ]),
        );
      expect(natural).toEqual([
        [8192, 1953],
        [1953, 8192],
      ]);
      for (const alt of ["A wide picture", "A tall picture"]) {
        await bodyOf(board).locator(`img[alt="${alt}"]`).scrollIntoViewIfNeeded();
        await bodyOf(board)
          .locator(`img[alt="${alt}"]`)
          .click({ position: { x: 5, y: 5 } });
        await barOf(board).waitFor({ state: "visible" });
        expect(await barOf(board).locator(".as-doc-address").textContent()).toBe("follow/plan.md");
        const findings = await viewOf(board).evaluate((node) => {
          const root = node as HTMLElement;
          const body = root.querySelector(".as-doc-body") as HTMLElement;
          const head = root.querySelector(".as-doc-head") as HTMLElement;
          const bar = root.querySelector(".as-doc-bar") as HTMLElement;
          const covered: string[] = [];
          const points = (box: DOMRect) => {
            const inset = 3;
            return [
              [box.left + box.width / 2, box.top + box.height / 2],
              [box.left + inset, box.top + inset],
              [box.right - inset, box.top + inset],
              [box.left + inset, box.bottom - inset],
              [box.right - inset, box.bottom - inset],
            ] as const;
          };
          const stops = [0, 0.25, 0.5, 0.75, 1].map((part) =>
            Math.round(part * (body.scrollHeight - body.clientHeight)),
          );
          for (const top of stops) {
            body.scrollTop = top;
            for (const [name, part] of [
              ["head", head],
              ["bar", bar],
            ] as const) {
              for (const [x, y] of points(part.getBoundingClientRect())) {
                const found = document.elementFromPoint(x, y);
                if (found === null || !part.contains(found)) {
                  covered.push(`${name} at scroll ${top}: ${found?.tagName ?? "nothing"}`);
                }
              }
            }
          }
          const headBox = head.getBoundingClientRect();
          const bodyBox = body.getBoundingClientRect();
          const barBox = bar.getBoundingClientRect();
          return {
            covered,
            headOutsideBody: !body.contains(head) && !body.contains(bar),
            bodyScrolls: getComputedStyle(body).overflowY,
            headAboveBody: headBox.bottom <= bodyBox.top + 1,
            // The part of each picture that shows is inside the body's own box.
            barInsideDialog: barBox.bottom <= innerHeight && barBox.top >= 0,
            tallest: Array.from(body.querySelectorAll("img")).map(
              (img) => img.getBoundingClientRect().height,
            ),
            scrolls: body.scrollHeight > body.clientHeight,
          };
        });
        expect(findings.covered).toEqual([]);
        expect(findings.headOutsideBody).toBe(true);
        expect(["auto", "scroll"]).toContain(findings.bodyScrolls);
        expect(findings.headAboveBody).toBe(true);
        expect(findings.barInsideDialog).toBe(true);
        expect(findings.scrolls).toBe(true);
        await barOf(board).getByRole("button", { name: "Dismiss" }).click();
      }
      await board.close();
    });
  }
});

describe("F9: the heading a link names, and a picture the browser cannot decode", () => {
  test("a heading named with the link stays where it was scrolled to while the pictures above it load, until the user scrolls", async () => {
    const board = await openBoard(world, await askOf(world, "follow-heading-held"));
    await openView(board, "Toc");
    // WebKit has no scroll anchoring: make it irrelevant here, so that Chromium moves nothing by itself.
    await bodyOf(board).evaluate((node) => {
      (node as HTMLElement).style.overflowAnchor = "none";
    });
    await follow(board, "Risks");
    await until(async () => (await title(board)) === "headed.md", "the file");
    await until(
      async () => (await bodyOf(board).locator("img").count()) === 3,
      "the three pictures",
    );
    await until(
      () =>
        bodyOf(board).evaluate((node) =>
          [...node.querySelectorAll("img")].every((img) => (img as HTMLImageElement).complete),
        ),
      "the pictures to load",
    );
    await sleep(400);
    const place = () =>
      bodyOf(board).evaluate((node) => {
        const body = node as HTMLElement;
        const heading = [...body.querySelectorAll("h2")].find((h) => h.textContent === "Risks");
        return {
          offset: Math.round(
            (heading?.getBoundingClientRect().top ?? 0) - body.getBoundingClientRect().top,
          ),
          scrollTop: body.scrollTop,
          room: body.clientHeight,
        };
      });
    const held = await place();
    // The heading is at the top of the body, give or take its own margin, not pushed below the fold.
    expect(held.offset).toBeGreaterThanOrEqual(0);
    expect(held.offset).toBeLessThan(held.room / 2);
    // Once the user scrolls, nothing takes the place back.
    await bodyOf(board).hover();
    await board.page.mouse.wheel(0, 300);
    await sleep(300);
    const scrolled = await place();
    expect(scrolled.scrollTop).toBeGreaterThan(held.scrollTop);
    await board.close();
  });

  test("a picture whose header passes and whose data cannot be decoded puts its words back; the good one beside it stays", async () => {
    const board = await openBoard(world, await askOf(world, "follow-undecodable"));
    await openView(board, "Undecodable");
    await until(
      async () => (await bodyOf(board).locator(".as-doc-picture").count()) === 2,
      "the words of the two",
    );
    await sleep(400);
    expect(await bodyOf(board).locator(".as-doc-picture").allTextContents()).toEqual([
      "Picture not shown: A cut png (img/cut.png)",
      "Picture not shown: A cut jpeg (img/cut.jpg)",
    ]);
    expect(
      await bodyOf(board)
        .locator("img")
        .evaluateAll((nodes) => nodes.map((node) => (node as HTMLImageElement).alt)),
    ).toEqual(["A good one"]);
    await board.close();
  });
});

describe("F9: names outside ASCII", () => {
  test("a file and a picture named with accents are followed and shown, written as plain characters or percent-encoded", async () => {
    const board = await openBoard(world, await askOf(world, "follow-accents"));
    await openView(board, "Names");
    await until(async () => (await bodyOf(board).locator("img").count()) === 2, "its two pictures");
    expect(sent(board, "picture").map((message) => message.target)).toEqual([
      "img/schéma.png",
      "img/sch%C3%A9ma.png",
    ]);
    for (const [name, target, shownPath] of [
      ["Plain", "città.md", "follow/città.md"],
      ["Encoded", "citt%C3%A0.md", "follow/città.md"],
    ] as const) {
      await followAndRead(board, name);
      expect(sent(board, "read").at(-1)?.via).toEqual([target]);
      expect(await bodyOf(board).locator("h1").textContent()).toBe("Città");
      expect(await path(board)).toBe(shownPath);
      await viewOf(board).getByRole("button", { name: "Back" }).click();
      await settled(board);
    }
    await board.close();
  });
});

describe("F8: what a page hands over under a followed document", () => {
  const answer = (value: unknown) => ({
    askstage: 1,
    type: "answer",
    question: "rollout",
    value,
    summary: "Keep the customer data",
  });

  test("F8: an answer a page swaps under the view, with a followed file on screen, is held again when the view closes", async () => {
    const ask = await askOf(world, "f8-follow");
    const board = await openBoard(world, ask);
    await board.page.setViewportSize({ width: 690, height: 420 });
    const frame = await board.pageFrame("rollout");
    await post(frame, answer("keep"));
    const row = board.row("rollout");
    await board.openDrawer();
    await row.waitFor();
    await row.locator("summary").click();
    await board.waitSendFree();
    await openView(board, "Index", false);
    await followAndRead(board, "Plan");
    await post(frame, answer("delete"));
    await sleep(1_400);
    // The second has run out, but the swapped card was not in view: Send stays held for that.
    expect(await board.sendHeld()).toBe(true);
    await board.page.keyboard.press("Escape");
    await until(async () => !(await viewOf(board).isVisible()), "the view to close");
    expect(await dialogOf(board).isVisible()).toBe(true);
    expect(await board.sendHeld()).toBe(true);
    // The Links dialog closes too, and the hold starts again with it: a click then is answered with
    // the hold's own notice, which the standing note of cards not shown never says.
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
});

describe("the layout and the keyboard with Back in the head", () => {
  test("the view fits a window of 360 by 420 px with Back in the head, and Tab reaches Back, the document's links and the bar's Read here", async () => {
    const board = await openBoard(world, await askOf(world, "follow-fit"));
    await board.page.setViewportSize({ width: 360, height: 420 });
    await openView(board, "Index");
    await followAndRead(board, "Next");
    const fit = await viewOf(board).evaluate((node) => {
      const box = node.getBoundingClientRect();
      return {
        inside:
          box.left >= 0 && box.top >= 0 && box.right <= innerWidth && box.bottom <= innerHeight,
        dialogScrolls: node.scrollHeight > node.clientHeight + 1,
        bodyHeight: (node.querySelector(".as-doc-body") as HTMLElement).clientHeight,
      };
    });
    expect(fit.inside).toBe(true);
    expect(fit.dialogScrolls).toBe(false);
    expect(fit.bodyHeight).toBeGreaterThan(100);
    const names = async () =>
      board.page.evaluate(() => {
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
    const reached: string[] = [];
    for (let at = 0; at < 10; at += 1) {
      await board.page.keyboard.press("Tab");
      const found = await names();
      if (!found.inside) break;
      expect(found.visible).toBe(true);
      reached.push(found.name);
    }
    expect(reached).toEqual([
      "back",
      "reload",
      "links-doc-close",
      "as-doc-body",
      "as-doc-link",
      "as-doc-link",
    ]);
    // The bar's controls, with the keyboard: the focus is on Dismiss and Shift+Tab reaches Read here.
    await linkIn(board, "Plan").click();
    expect((await names()).name).toBe("dismiss");
    const barBox = await barOf(board).boundingBox();
    expect((barBox?.y ?? 0) + (barBox?.height ?? 0)).toBeLessThanOrEqual(420);
    await board.page.keyboard.press("Shift+Tab");
    expect((await names()).name).toBe("follow");
    await sleep(1_100);
    await board.page.keyboard.press("Enter");
    await settled(board);
    expect(sent(board, "read").at(-1)?.via).toEqual(["next.md", "plan.md"]);
    await board.close();
  });
});
