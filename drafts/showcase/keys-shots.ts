// Captures the docsite's pictures of the board's keys (Issue #228) from the showcase fixture in
// kestrel/, as screenshots.ts does: Chromium at a fixed size and a device scale of 2, dark and light.
// The header's "Review and send (n)" with its key chip and its tooltip, and the Keyboard shortcuts
// dialog. Only the board is captured: its address never shows.
//
//   bun drafts/showcase/keys-shots.ts   # writes drafts/showcase/shots/{send-keys,shortcuts}-<mode>.png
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
    askId: `kestrel-keys-${mode}`,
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

    // One answer ready, so the header's button is on.
    await select(page, "launch-name");
    await page.getByText("One-tap checkout", { exact: true }).first().click();
    await page.mouse.move(VIEWPORT.width - 2, VIEWPORT.height - 2);
    await pause(1500);

    // The header's button, its chip and its tooltip.
    await page.locator('[data-shell="send-all"]').hover();
    await pause(900);
    const button = await page.locator('[data-shell="send-all"]').boundingBox();
    if (button === null) throw new Error("the header's button is not drawn");
    const x = Math.max(0, button.x + button.width - 560);
    await page.screenshot({ path: join(OUT, `send-keys-${mode}.png`), clip: { x, y: 0, width: 640, height: 150 } });
    console.log(`shots/send-keys-${mode}.png`);

    // The Keyboard shortcuts dialog.
    await page.mouse.move(VIEWPORT.width - 2, VIEWPORT.height - 2);
    await page.locator('[data-shell="question"][data-question="scope"]').focus();
    await page.keyboard.press("?");
    await page.locator('[data-shell="keys"]').waitFor();
    await pause(700);
    // The dialog focuses its title for a screen reader; its ring is not part of the picture.
    await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
    await pause(200);
    await page.screenshot({ path: join(OUT, `shortcuts-${mode}.png`) });
    console.log(`shots/shortcuts-${mode}.png`);
    await context.close();
  }
} finally {
  await browser.close();
  await session.stop();
}
