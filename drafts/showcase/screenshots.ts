// Captures the docsite's screenshots of AskStage in action, from the showcase board in kestrel/.
// It runs the session process from the sources (the browser tests' harness), in Chromium at a fixed
// size and a device scale of 2, in the dark and the light mode. Only the page's content is captured:
// the board's address, which carries the token, never shows.
//
//   bun drafts/showcase/screenshots.ts            # writes drafts/showcase/shots/<name>-<mode>.png

import { cpSync, mkdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { chromium, type Frame, type Page } from "playwright";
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
    askId: `kestrel-q3-${mode}`,
    title: "Kestrel Checkout · Q3 planning",
    agentName: "Agent",
    links: [{ name: "Checkout spec, draft 4", file: "docs/checkout-spec.md" }],
    questions: [
      { id: "scope", title: "What ships in the 3.0 release?", topic: "Roadmap" },
      {
        id: "risk",
        title: "One-tap checkout: where does the risk check run?",
        topic: "Architecture",
        links: [
          { name: "Checkout spec", file: "docs/checkout-spec.md" },
          { name: "Authorize handler", file: "src/checkout/authorize.ts" },
        ],
      },
      {
        id: "launch-name",
        title: "Name of the feature at launch",
        topic: "Launch",
        plain: {
          text: "Marketing needs the name for the in-app banner and the release notes by **15 September**.",
          options: [
            { id: "one-tap", label: "One-tap checkout", description: "Says what it does; the name the team already uses.", recommended: true },
            { id: "express", label: "Express checkout", description: "Familiar from other shops, but less specific." },
            { id: "pass", label: "Kestrel Pass", description: "A brand of its own; needs a launch campaign to explain it." },
          ],
        },
      },
    ],
    pages: [
      { file: ".askstage/pages/roadmap.html", questions: ["scope"] },
      { file: ".askstage/pages/sequence.html", questions: ["risk"] },
    ],
  });

const part = (page: Page, name: string) => page.locator(`[data-shell="${name}"]`);
const select = async (page: Page, id: string): Promise<Frame | null> => {
  await page.click(`[data-shell="question"][data-question="${id}"]`);
  await pause(900);
  return page.frames().find((frame) => frame.url().includes("/p/")) ?? null;
};
const shot = async (page: Page, name: string, mode: string, frame?: Frame | null) => {
  await frame?.evaluate(() => window.scrollTo(0, 0));
  await page.mouse.move(VIEWPORT.width - 2, VIEWPORT.height - 2);
  await pause(500);
  await page.screenshot({ path: join(OUT, `${name}-${mode}.png`) });
  console.log(`shots/${name}-${mode}.png`);
};

// Headless Chromium lays an out-of-process frame out at the wrong scale when the device scale is 2:
// the capture browser keeps the page's frame in the board's process. Only for these captures.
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

    // The agent opens the conversation, the user asks, the agent answers.
    await session.update(ask.askId, [
      { action: "reply", text: "I drafted the 3.0 scope from the team's estimates: 40 of 42 engineer-weeks. One-tap checkout needs Risk engine v2, so I kept both in." },
    ]);
    await pause(400);
    await part(page, "composer-text").fill("Could Gift cards make it if we drop Tracing everywhere?");
    await part(page, "composer-text").press("Enter");
    await pause(600);
    const events = await session.collect(ask);
    const chat = (events.asks?.[0]?.events ?? []).filter((event: { type: string }) => event.type === "chat").at(-1);
    await session.update(ask.askId, [
      { action: "reply", to: chat?.cursor, text: "Not quite: Gift cards ends in December, after the 31 October cut. It would ship half-done. Wallet payments is the better trade if you need room." },
      { action: "activity", text: "Re-running the capacity model" },
    ]);
    await pause(600);

    // 1. The roadmap, with a draft: the user takes an epic out.
    const roadmap = await select(page, "scope");
    await roadmap?.click('button.epic:has-text("Price-drop alerts")');
    await shot(page, "roadmap", mode, roadmap);

    // 2. The sequence diagram, a step chosen, its source opened beside the question.
    const sequence = await select(page, "risk");
    await sequence?.click('.msg[data-i="2"] .hit');
    await sequence?.click('button.opt[data-id="inline"]');
    await shot(page, "sequence", mode, sequence);
    await sequence?.click("button.cite");
    await pause(1200);
    await shot(page, "sequence-source", mode, sequence);

    // 3. A plain question, drawn by the shell.
    await select(page, "launch-name");
    await page.getByText("One-tap checkout", { exact: true }).first().click();
    await shot(page, "plain", mode);

    // 4. The spec, read in the board.
    await part(page, "links-open").click();
    await pause(400);
    await page.getByRole("button", { name: "Read here" }).first().click();
    await pause(1000);
    await shot(page, "markdown", mode);

    await context.close();
  }
} finally {
  await browser.close();
  await session.stop();
}
