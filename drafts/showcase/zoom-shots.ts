// Captures the docsite's picture of the page zoom (Issue #155) from the showcase fixture in
// kestrel/, as screenshots.ts does: Chromium at a fixed size and a device scale of 2, dark and light.
// The page frame's head line with the zoom group, after "Whole page", over the top of the page.
// Only the board is captured: its address never shows.
//
//   bun drafts/showcase/zoom-shots.ts   # writes drafts/showcase/shots/page-zoom-<mode>.png
import { cpSync, mkdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { chromium } from "playwright";
import { startSession } from "../../packages/view/test/browser/session.ts";

const HERE = import.meta.dir;
const FIXTURE = join(HERE, "kestrel");
const OUT = join(HERE, "shots");
const VIEWPORT = { width: 1440, height: 900 };
const pause = (ms: number) => new Promise((done) => setTimeout(done, ms));

const session = await startSession();
cpSync(join(FIXTURE, "docs"), join(session.project, "docs"), { recursive: true });
session.writePage("roadmap.html", readFileSync(join(FIXTURE, "pages", "roadmap.html"), "utf8"));
mkdirSync(OUT, { recursive: true });

const browser = await chromium.launch({
  channel: "chromium",
  headless: true,
  args: ["--disable-site-isolation-trials", "--disable-features=site-per-process,IsolateOrigins"],
});
try {
  for (const mode of ["dark", "light"] as const) {
    const ask = await session.ask({
      askId: `kestrel-zoom-${mode}`,
      title: "Kestrel Checkout · Q3 planning",
      agentName: "Agent",
      links: [{ name: "Checkout spec, draft 4", file: "docs/checkout-spec.md" }],
      questions: [{ id: "scope", title: "What ships in the 3.0 release?", topic: "Roadmap" }],
      pages: [{ file: ".askstage/pages/roadmap.html", questions: ["scope"] }],
    });
    const context = await browser.newContext({ viewport: VIEWPORT, deviceScaleFactor: 2, colorScheme: mode });
    const page = await context.newPage();
    await page.goto(ask.board);
    await page.waitForSelector('[data-shell="question"]');
    await page.click('[data-shell="question"][data-question="scope"]');
    await pause(1500);

    // "Whole page" fits the page in its frame; the percentage says the scale it chose.
    await page.locator('[data-shell="zoom-whole"]').click();
    await pause(900);
    await page.locator('[data-shell="zoom-percent"]').hover();
    await pause(900);
    const head = await page.locator('[data-shell="page-bar"]').boundingBox();
    if (head === null) throw new Error("the page's head line is not drawn");
    await page.screenshot({
      path: join(OUT, `page-zoom-${mode}.png`),
      clip: { x: head.x, y: head.y - 8, width: head.width, height: 440 },
    });
    console.log(`shots/page-zoom-${mode}.png`);
    await context.close();
  }
} finally {
  await browser.close();
  await session.stop();
}
