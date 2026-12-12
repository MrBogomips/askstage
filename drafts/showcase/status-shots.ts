// Captures the docsite's pictures of the status bar (Issue #229) from the showcase fixture in kestrel/,
// as screenshots.ts does: Chromium at a fixed size and a device scale of 2, dark and light. The
// session here runs from the checkout, which is no install layout, so it tells the board nothing of an
// update: the script writes one state into the board's opening state on its way through the socket
// ("newer" for the bar, "current" for the popover). Only the board is captured: its address never shows.
//
//   bun drafts/showcase/status-shots.ts   # writes drafts/showcase/shots/{status-bar,version-popover}-<mode>.png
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
    askId: `kestrel-status-${mode}`,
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

type Update = { readonly status: "current" } | { readonly status: "newer"; readonly version: string };

// Adds `update` to the state messages that come from the session process; the rest goes as it is.
const withUpdate = async (page: Page, update: Update) => {
  await page.routeWebSocket(/.*/, (socket) => {
    const server = socket.connectToServer();
    socket.onMessage((message) => server.send(message));
    server.onMessage((message) => {
      if (typeof message !== "string") return socket.send(message);
      try {
        const data = JSON.parse(message);
        if (data?.type === "state") data.update = update;
        socket.send(JSON.stringify(data));
      } catch {
        socket.send(message);
      }
    });
  });
};

const browser = await chromium.launch({
  channel: "chromium",
  headless: true,
  args: ["--disable-site-isolation-trials", "--disable-features=site-per-process,IsolateOrigins"],
});
try {
  for (const mode of ["dark", "light"] as const) {
    const shots: readonly [string, Update][] = [
      ["status-bar", { status: "newer", version: "1.6.0" }],
      ["version-popover", { status: "current" }],
    ];
    for (const [name, update] of shots) {
      const ask = await askFor(`${mode}-${name}`);
      const context = await browser.newContext({ viewport: VIEWPORT, deviceScaleFactor: 2, colorScheme: mode });
      const page = await context.newPage();
      await withUpdate(page, update);
      await page.goto(ask.board);
      await page.waitForSelector('[data-shell="question"]');
      await select(page, "launch-name");
      await page.mouse.move(VIEWPORT.width / 2, VIEWPORT.height / 2);
      if (name === "version-popover") {
        await page.locator('[data-shell="version"]').click();
        await page.locator('[data-shell="version-menu"]').waitFor({ state: "visible" });
      }
      await pause(900);
      const height = name === "version-popover" ? 260 : 120;
      await page.screenshot({
        path: join(OUT, `${name}-${mode}.png`),
        clip: { x: VIEWPORT.width - 720, y: VIEWPORT.height - height, width: 720, height },
      });
      console.log(`shots/${name}-${mode}.png`);
      await context.close();
    }
  }
} finally {
  await browser.close();
  await session.stop();
}
