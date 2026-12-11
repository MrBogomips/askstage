// Captures the docsite's screenshot of what a link shows (Issue #196) from the showcase fixture in
// kestrel/, as screenshots.ts does: Chromium at a fixed size and a device scale of 2, dark and light.
//
//   bun drafts/showcase/link-kinds-shots.ts       # writes drafts/showcase/shots/link-kinds-<mode>.png
import { cpSync, mkdirSync, writeFileSync } from "node:fs";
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
cpSync(join(FIXTURE, "src"), join(session.project, "src"), { recursive: true });
writeFileSync(join(session.project, "docs", "capacity.xlsx"), Buffer.from("PK\u0003\u0004"));
mkdirSync(OUT, { recursive: true });

const browser = await chromium.launch({
  channel: "chromium",
  headless: true,
  args: ["--disable-site-isolation-trials", "--disable-features=site-per-process,IsolateOrigins"],
});
try {
  for (const mode of ["dark", "light"] as const) {
    const ask = await session.ask({
      askId: `kestrel-links-${mode}`,
      title: "Kestrel Checkout · Q3 planning",
      agentName: "Agent",
      questions: [
        {
          id: "risk",
          title: "One-tap checkout: where does the risk check run?",
          topic: "Architecture",
          plain: {
            text: [
              "Inline is what [the handler](src/checkout/authorize.ts:19-23) does today and what [the spec](docs/checkout-spec.md#the-risk-check) recommends.",
              "",
              "Deferred would reopen [the timeout PR](https://github.com/kestrel-shop/checkout/pull/232) and [KES-418](https://kestrel.atlassian.net/browse/KES-418); its cost is in [the capacity sheet](docs/capacity.xlsx) and [the provider's notes](https://docs.example.com/payments/void).",
            ].join("\n"),
            options: [
              { id: "inline", label: "Inline", description: "Score, then authorise.", recommended: true },
              { id: "deferred", label: "Deferred", description: "Authorise, then score." },
            ],
          },
        },
      ],
    });
    const context = await browser.newContext({ viewport: VIEWPORT, deviceScaleFactor: 2, colorScheme: mode });
    const page = await context.newPage();
    await page.goto(ask.board);
    await page.waitForSelector(".as-cite");
    await page.locator(".as-cite").filter({ hasText: "the timeout PR" }).hover();
    await pause(900);
    await page.screenshot({ path: join(OUT, `link-kinds-${mode}.png`), clip: { x: 0, y: 220, width: 1100, height: 215 } });
    console.log(`shots/link-kinds-${mode}.png`);
    await context.close();
  }
} finally {
  await browser.close();
  await session.stop();
}
