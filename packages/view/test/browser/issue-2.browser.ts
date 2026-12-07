// Issue #2 (docs/shell-seams.md, section 7): the user's preferences survive a new session. A
// preference is set through the shell's `preferenceStore` module in the page, the session process is
// stopped and started again with the same XDG_CONFIG_HOME, and the new board's first `state` carries
// it. The session process is the real one, as every browser test's is.

import { afterAll, describe, expect, test } from "bun:test";
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, realpathSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DEFAULT_PREFERENCES } from "@askstage/contract";
import { Board, newAsk, startWorld, stopWorld, until, type World } from "./harness.ts";

const configHome = realpathSync(mkdtempSync(join(tmpdir(), "askstage-issue-2-")));
afterAll(() => rmSync(configHome, { recursive: true, force: true }));
const FILE = join(configHome, "askstage", "preferences.json");

// The store's module and its imports, as one script for the page.
const storeScript = execFileSync(
  process.execPath,
  ["build", join(import.meta.dir, "issue-2-store-entry.ts"), "--target=browser"],
  { encoding: "utf8", maxBuffer: 16 * 1024 * 1024 },
);

/** A store in the page, which asks over the shell's own socket through the test, and hears each state. */
async function storeInPage(board: Board): Promise<void> {
  const { page } = board;
  await page.exposeFunction("__askSession", (request: Record<string, unknown>) =>
    board.request(request),
  );
  await page.evaluate(storeScript);
  await page.evaluate(
    ([first]) => {
      globalThis.__prefs.bind({
        request: (request) =>
          (globalThis as unknown as { __askSession: (r: unknown) => Promise<never> }).__askSession(
            request,
          ),
      });
      globalThis.__prefs.feed(first as never);
    },
    [board.lastState().preferences],
  );
}

describe("Issue #2: preferences kept across sessions", () => {
  test("Issue #2: a preference set through preferenceStore comes back in the first state of a new session on the same XDG_CONFIG_HOME", async () => {
    let first: World | undefined;
    try {
      first = await startWorld({ configHome });
      const board = await Board.open(first, await newAsk(first, "issue2-a"));
      // A new user's board opens on the defaults.
      expect(board.lastState().preferences).toEqual(DEFAULT_PREFERENCES);
      await storeInPage(board);
      const saved = await board.page.evaluate(() =>
        globalThis.__prefs.store.set({ mode: "dark", theme: "Violet", widths: { chat: 360 } }),
      );
      expect(saved).toBe("saved");
      expect(await board.page.evaluate(() => globalThis.__prefs.store.current)).toEqual({
        ...DEFAULT_PREFERENCES,
        mode: "dark",
        theme: "Violet",
        widths: { rail: 280, chat: 360 },
      });
      // The write follows the reply: the session process coalesces and writes behind it.
      const written = await until(() => {
        try {
          const file = JSON.parse(readFileSync(FILE, "utf8"));
          return file.mode === "dark" ? file : undefined;
        } catch {
          return undefined;
        }
      }, "preferences.json to hold the change");
      expect(written).toEqual({
        version: "1.0",
        mode: "dark",
        theme: "Violet",
        widths: { chat: 360 },
      });
    } finally {
      await stopWorld(first);
    }

    let second: World | undefined;
    try {
      second = await startWorld({ configHome });
      const board = await Board.open(second, await newAsk(second, "issue2-b"));
      const state = board.down.find((message) => message.type === "state");
      expect(state?.preferences).toEqual({
        ...DEFAULT_PREFERENCES,
        mode: "dark",
        theme: "Violet",
        widths: { rail: 280, chat: 360 },
      });
      expect(state?.agent).toBe("working");
    } finally {
      await stopWorld(second);
    }
  });

  test("Issue #2: a theme chosen and a list width set with the shell's own controls are back on a new session's board, on another port", async () => {
    let first: World | undefined;
    let port = "";
    try {
      first = await startWorld({ configHome });
      const board = await Board.open(first, await newAsk(first, "issue2-look-a"));
      port = new URL(board.page.url()).port;
      await board.part("view").click();
      await board.part("theme").locator('[data-theme="Rose"]').click();
      const splitter = board.part("list-splitter");
      const before = Number(await splitter.getAttribute("aria-valuenow"));
      await splitter.focus();
      await board.page.keyboard.press("ArrowRight");
      await until(() => {
        try {
          const file = JSON.parse(readFileSync(FILE, "utf8"));
          return file.theme === "Rose" && file.widths?.rail === before + 16 ? file : undefined;
        } catch {
          return undefined;
        }
      }, "preferences.json to hold the theme and the width");
      // The second session starts while the first still holds its port.
      let second: World | undefined;
      try {
        second = await startWorld({ configHome });
        const again = await Board.open(second, await newAsk(second, "issue2-look-b"));
        expect(new URL(again.page.url()).port).not.toBe(port);
        await until(
          async () =>
            (await again
              .part("theme")
              .locator('[data-theme="Rose"]')
              .getAttribute("aria-checked")) === "true",
          "the chosen theme on the new board",
        );
        expect(
          await again.page.evaluate(() => document.documentElement.getAttribute("data-theme")),
        ).toBe(
          await board.page.evaluate(() => document.documentElement.getAttribute("data-theme")),
        );
        expect(Number(await again.part("list-splitter").getAttribute("aria-valuenow"))).toBe(
          before + 16,
        );
      } finally {
        await stopWorld(second);
      }
    } finally {
      await stopWorld(first);
    }
  });

  test("Issue #2: a value the session process refuses is rolled back in the page's store", async () => {
    let world: World | undefined;
    try {
      world = await startWorld({ configHome });
      const board = await Board.open(world, await newAsk(world, "issue2-c"));
      await storeInPage(board);
      const result = await board.page.evaluate(async () => {
        const before = globalThis.__prefs.store.current;
        const outcome = await globalThis.__prefs.store.set({ widths: { rail: 100 } });
        return { outcome, restored: globalThis.__prefs.store.current === before };
      });
      expect(result).toEqual({ outcome: "refused", restored: true });
    } finally {
      await stopWorld(world);
    }
  });
});
