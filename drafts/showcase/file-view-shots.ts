// Captures the docsite's screenshots of the file view (Issue #197) from the showcase fixture in
// kestrel/, as screenshots.ts does: Chromium at a fixed size and a device scale of 2, dark and light.
//
//   bun drafts/showcase/file-view-shots.ts        # writes drafts/showcase/shots/file-<name>-<mode>.png
import { cpSync, mkdirSync } from "node:fs";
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
mkdirSync(OUT, { recursive: true });

const askFor = (mode: string) =>
  session.ask({
    askId: `kestrel-risk-${mode}`,
    title: "Kestrel Checkout · Q3 planning",
    agentName: "Agent",
    questions: [
      {
        id: "risk",
        title: "One-tap checkout: where does the risk check run?",
        topic: "Architecture",
        plain: {
          text: "The spec compares [the two options](docs/checkout-spec.md#the-risk-check); [the handler](src/checkout/authorize.ts:19-23) runs the check inline today.",
          options: [
            { id: "inline", label: "Inline", description: "Score, then authorise.", recommended: true },
            { id: "deferred", label: "Deferred", description: "Authorise, then score." },
          ],
        },
      },
    ],
  });

const shot = async (page: Page, name: string, mode: string) => {
  await page.mouse.move(VIEWPORT.width - 2, VIEWPORT.height - 2);
  await pause(500);
  await page.screenshot({ path: join(OUT, `file-${name}-${mode}.png`) });
  console.log(`shots/file-${name}-${mode}.png`);
};
const lastChat = async (ask: { askId: string }) => {
  const events = await session.collect(ask);
  const all = events.asks?.[0]?.events ?? events.events ?? [];
  return all.filter((event: { type: string }) => event.type === "chat").at(-1);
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
    await page.getByText("Inline", { exact: true }).first().click();

    // 1. The cited section, formatted, beside the question.
    await page.locator(".as-cite").first().click();
    const pane = page.locator(".as-ref");
    await pane.locator("[data-hit]").first().waitFor();
    await pause(600);
    await shot(page, "formatted", mode);

    // 2. The enlarged view, a passage selected, a message sent and answered in the chat.
    await pane.getByRole("button", { name: "Enlarge the view" }).click();
    const big = page.locator('[data-shell="links-doc-big"]');
    await big.waitFor({ state: "visible" });
    const row = big.locator(".as-doc-body tr").filter({ hasText: "Deferred" });
    await row.selectText();
    await row.dispatchEvent("mouseup");
    await big.locator('[data-talk="text"]').fill("Is 0.4 % of cancelled orders measured or estimated?");
    await big.locator('[data-talk="send"]').click();
    await pause(700);
    const asked = await lastChat(ask);
    await session.update(ask.askId, [
      { action: "reply", to: asked?.cursor, text: "Estimated: it is the share of orders above 0.8 in last quarter's scores. I can replay a week of traffic to measure it." },
    ]);
    await pause(900);
    await row.selectText();
    await row.dispatchEvent("mouseup");
    await shot(page, "chat", mode);
    await page.keyboard.press("Escape");
    await big.waitFor({ state: "hidden" });

    // 3. A source file, a question pinned to a passage and its answer in the thread.
    await page.locator(".as-cite").nth(1).click();
    await pane.locator("[data-hit]").first().waitFor();
    await pane.getByRole("button", { name: "Enlarge the view" }).click();
    await big.waitFor({ state: "visible" });
    await big.locator(".as-doc-body [data-hit]").first().click({ position: { x: 40, y: 8 } });
    await big.getByRole("button", { name: "Ask the agent about this" }).click();
    await big.locator('[data-talk="pop-text"]').fill("What happens when the risk engine times out?");
    await big.locator('[data-talk="pop-send"]').click();
    await big.locator("[data-thread]").first().waitFor();
    const pinned = await lastChat(ask);
    await session.update(ask.askId, [
      { action: "reply", to: pinned?.cursor, thread: pinned?.about?.thread, text: "score() throws after 180 ms and the order is refused. I'd rather fall back to deferred: want me to change it?" },
    ]);
    await pause(900);
    await shot(page, "thread", mode);
    await context.close();
  }
} finally {
  await browser.close();
  await session.stop();
}
