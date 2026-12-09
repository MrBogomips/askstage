// A tab whose board link the running session does not know (Issue #9): a tab of a session that is
// over, reaching a new session on the same port. The host refuses its upgrade before holding a
// socket, which a browser shows only as a close; the shell then asks the host about its own link and
// ends as a refused `connect` did (docs/EXPERIENCE.md, a link that is not this session's). With the
// host out of reach it keeps trying again.
//
// The tab is made by what it would offer: its socket offers a token the host does not know (the real
// host refuses the real upgrade with 403), and its question about its link goes to the host with that
// token in place of its own, so the host's answer is the real one.

import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import type { Page } from "playwright";
import { newAsk, startWorld, stopWorld, until, type World } from "./harness.ts";

let world: World;
beforeAll(async () => {
  world = await startWorld();
});
afterAll(async () => {
  await stopWorld(world);
});

declare global {
  var __sockets: number | undefined;
}

const UNKNOWN = "unknownTokenxxxxxxxxx";

// A page that opens its sockets with a token the host does not know, and counts them.
const staleTab = async (board: string, linkAnswer: "host" | "unreachable"): Promise<Page> => {
  const page = await world.context.newPage();
  await page.addInitScript((unknown) => {
    const Native = window.WebSocket;
    window.__sockets = 0;
    window.WebSocket = class extends Native {
      constructor(url: string | URL, protocols?: string | string[]) {
        const offered = [protocols ?? []].flat();
        super(
          url,
          offered.map((p) => (p.startsWith("askstage.t.") ? `askstage.t.${unknown}` : p)),
        );
        window.__sockets = (window.__sockets ?? 0) + 1;
      }
    } as typeof WebSocket;
  }, UNKNOWN);
  const url = new URL(board);
  await page.route(
    (target) => target.pathname === url.pathname && target.searchParams.has("t"),
    async (route) => {
      if (route.request().method() !== "HEAD") return route.continue();
      if (linkAnswer === "unreachable") return route.abort("connectionrefused");
      const stale = new URL(route.request().url());
      stale.searchParams.set("t", UNKNOWN);
      return route.fulfill({ response: await route.fetch({ url: stale.href }) });
    },
  );
  await page.goto(board);
  return page;
};

const sockets = (page: Page) => page.evaluate(() => window.__sockets ?? 0);

describe("a tab the running session does not know", () => {
  test("ends as a refused connect does, and opens no further socket", async () => {
    const ask = await newAsk(world, "stale-tab");
    const page = await staleTab(ask.board, "host");
    try {
      await page.waitForSelector('[data-shell="root"][data-ended="token"]', { timeout: 8_000 });
      expect(await page.locator('[data-shell="ended"]').innerText()).toContain(
        "This link does not open a board of the running session.",
      );
      const before = await sockets(page);
      await new Promise((done) => setTimeout(done, 1_800));
      expect(await sockets(page)).toBe(before);
      expect(await page.locator('[data-shell="connection"]').innerText()).toBe("");
    } finally {
      await page.close();
    }
  });

  test("keeps trying again while the host cannot be reached", async () => {
    const ask = await newAsk(world, "stale-down");
    const page = await staleTab(ask.board, "unreachable");
    try {
      await until(async () => (await sockets(page)) >= 3, "three attempts", 8_000);
      expect(
        await page
          .locator('[data-shell="root"]')
          .evaluate((root) => root.getAttribute("data-ended")),
      ).toBeNull();
      expect(await page.locator('[data-shell="connection"]').innerText()).toContain(
        "Connection lost",
      );
    } finally {
      await page.close();
    }
  });
});
