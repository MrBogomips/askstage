// Captures the docsite's pictures of Send (Issues #204, #205 and #208) from the showcase fixture in
// kestrel/, as screenshots.ts does: Chromium at a fixed size and a device scale of 2, dark and light.
// The head line of the page frame, with Postpone and Decline… and one of them named, and the review
// dialog that lists the answers to send, with its note for the agent written (Issue #231). Only
// the board is captured: its address never shows.
//
//   bun drafts/showcase/review-shots.ts   # writes drafts/showcase/shots/{head-line,review}-<mode>.png
import { cpSync, mkdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { chromium, type Page } from "playwright";
import { startSession } from "../../packages/view/test/browser/session.ts";

const HERE = import.meta.dir;
const FIXTURE = join(HERE, "kestrel");
const OUT = join(HERE, "shots");
const VIEWPORT = { width: 1440, height: 900 };
const pause = (ms: number) => new Promise((done) => setTimeout(done, ms));

const session = await startSession();
cpSync(join(FIXTURE, "docs"), join(session.project, "docs"), { recursive: true });
cpSync(join(FIXTURE, "src"), join(session.project, "src"), { recursive: true });
for (const page of ["roadmap", "sequence"]) {
  session.writePage(`${page}.html`, readFileSync(join(FIXTURE, "pages", `${page}.html`), "utf8"));
}
mkdirSync(OUT, { recursive: true });

const askFor = (mode: string) =>
  session.ask({
    askId: `kestrel-send-${mode}`,
    title: "Kestrel Checkout · Q3 planning",
    agentName: "Agent",
    links: [{ name: "Checkout spec, draft 4", file: "docs/checkout-spec.md" }],
    questions: [
      { id: "scope", title: "What ships in the 3.0 release?", topic: "Roadmap" },
      { id: "risk", title: "One-tap checkout: where does the risk check run?", topic: "Architecture" },
      {
        id: "launch-name",
        title: "Name of the feature at launch",
        topic: "Launch",
        plain: {
          text: "Marketing needs the name for the in-app banner and the release notes by **15 September**.",
          options: [
            { id: "one-tap", label: "One-tap checkout", description: "Says what it does; the name the team already uses.", recommended: true },
            { id: "express", label: "Express checkout", description: "Familiar from other shops, but less specific." },
          ],
        },
      },
    ],
    pages: [
      { file: ".askstage/pages/roadmap.html", questions: ["scope"] },
      { file: ".askstage/pages/sequence.html", questions: ["risk"] },
    ],
  });

const select = async (page: Page, id: string) => {
  await page.click(`[data-shell="question"][data-question="${id}"]`);
  await pause(900);
  return page.frames().find((frame) => frame.url().includes("/p/")) ?? null;
};

const browser = await chromium.launch({
  channel: "chromium",
  headless: true,
  args: ["--disable-site-isolation-trials", "--disable-features=site-per-process,IsolateOrigins"],
});
try {
  for (const mode of ["dark", "light"] as const) {
    const ask = await askFor(mode);
    const context = await browser.newContext({ viewport: VIEWPORT, deviceScaleFactor: 2, colorScheme: mode });
    const page = await context.newPage();
    await page.goto(ask.board);
    await page.waitForSelector('[data-shell="question"]');

    const roadmap = await select(page, "scope");
    await roadmap?.click('button.epic:has-text("Price-drop alerts")');
    const sequence = await select(page, "risk");
    await sequence?.click('.msg[data-i="2"] .hit');
    await sequence?.click('button.opt[data-id="inline"]');
    await select(page, "launch-name");
    await page.getByText("One-tap checkout", { exact: true }).first().click();
    await page.mouse.move(VIEWPORT.width - 2, VIEWPORT.height - 2);
    await pause(1500);

    // The head line, with Postpone named.
    await page.locator('[data-shell="postpone"]').hover();
    await pause(900);
    await page.screenshot({ path: join(OUT, `head-line-${mode}.png`), clip: { x: 280, y: 52, width: 830, height: 150 } });
    console.log(`shots/head-line-${mode}.png`);

    // The review.
    await page.mouse.move(VIEWPORT.width - 2, VIEWPORT.height - 2);
    await page.locator('[data-shell="send-all"]').click();
    await page.locator('[data-shell="list-dialog"]').waitFor();
    await pause(1500);
    // The note for the agent (Issue #231), opened and written, and one value opened.
    await page.locator('[data-shell="note-open"]').click();
    await page
      .locator('[data-shell="note-field"]')
      .fill("Go ahead with the scope, but keep the risk check behind a flag until the audit is done.");
    await page.locator('[data-shell="list-dialog"] .as-value summary').first().click();
    await page.mouse.move(VIEWPORT.width - 2, VIEWPORT.height - 2);
    await pause(400);
    await page.screenshot({ path: join(OUT, `review-${mode}.png`) });
    console.log(`shots/review-${mode}.png`);
    await context.close();
  }
} finally {
  await browser.close();
  await session.stop();
}
