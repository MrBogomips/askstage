// Feedback and the Help menu (EXPERIENCE.md, Feedback, steps 1 to 5; threat model, T-14), against
// the real session process and the real shell in Chromium: the menu, the chat in fixed words, the
// agent's draft in the dialog, "Continue on GitHub" (which lands on the sink, never on the internet),
// the session picture from a stubbed screen capture, and where it is saved.

import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { existsSync, readdirSync, readFileSync, realpathSync, rmSync } from "node:fs";
import { join } from "node:path";
import { DOCS_URL, ISSUE_NEW_URL, MEDIA_FOLDER, SOURCE_URL } from "@askstage/contract";
import type { Page } from "playwright";
import { Board, newAsk, sleep, startWorld, stopWorld, until, type World } from "./harness.ts";
import type { TestAsk } from "./session.ts";

let world: World;
beforeAll(async () => {
  world = await startWorld();
  // A screen capture the test controls: a canvas stream, its tracks recorded so a test can see
  // that the sharing stopped.
  await world.context.addInitScript(() => {
    type Capture = {
      stopped: string[];
      refuse: boolean;
      surface: string;
      frozen: boolean;
      dialogOpen: boolean | undefined;
      dialogOpenLater: boolean | undefined;
      slow: boolean;
    };
    const state: Capture = {
      stopped: [],
      refuse: false,
      surface: "browser",
      frozen: false,
      dialogOpen: undefined,
      dialogOpenLater: undefined,
      slow: false,
    };
    (globalThis as unknown as { __capture: Capture }).__capture = state;
    if (navigator.mediaDevices === undefined) return;
    navigator.mediaDevices.getDisplayMedia = async () => {
      const dialog = document.querySelector<HTMLDialogElement>('[data-shell="feedback"]');
      state.dialogOpen = dialog?.open;
      // A slow picker: the test can act while the browser asks.
      if (state.slow) await new Promise((resolve) => setTimeout(resolve, 1_000));
      state.dialogOpenLater = dialog?.open;
      if (state.refuse) throw new DOMException("refused", "NotAllowedError");
      const canvas = document.createElement("canvas");
      canvas.width = 1200;
      canvas.height = 700;
      const context = canvas.getContext("2d");
      // A frozen capture never draws, so it never gives a frame.
      const stream = canvas.captureStream(state.frozen ? 0 : 10);
      const timer = state.frozen
        ? undefined
        : setInterval(() => {
            if (context === null) return;
            context.fillStyle = "#3a7";
            context.fillRect(0, 0, 1200, 700);
          }, 30);
      for (const track of stream.getTracks()) {
        const stop = track.stop.bind(track);
        const settings = track.getSettings.bind(track);
        track.getSettings = () => ({ ...settings(), displaySurface: state.surface });
        track.stop = () => {
          clearInterval(timer);
          state.stopped.push(track.kind);
          stop();
        };
      }
      return stream;
    };
  });
});
afterAll(async () => {
  await stopWorld(world);
});

const BUG = {
  action: "feedback",
  kind: "bug",
  title: "Send hides on a short window",
  environment: "AskStage 0.0.0 · a harness 2.1 · Chromium · macOS · local",
  happened: "Send moved below the edge. <b>not markup</b>",
  expected: "Send stays in view.",
  steps: "Make the window 400 px high.",
};

/** An ask with its board open. */
async function boardFor(label: string): Promise<{ board: Board; ask: TestAsk }> {
  const ask = await newAsk(world, label);
  return { board: await Board.open(world, ask), ask };
}

const chats = (board: Board) => board.up.filter((message) => message.type === "chat");

/** Runs `act` and returns the page it opened in a new tab. */
async function popupOf(page: Page, act: () => Promise<unknown>): Promise<Page> {
  const [popup] = await Promise.all([page.context().waitForEvent("page"), act()]);
  await popup.waitForLoadState("domcontentloaded").catch(() => undefined);
  return popup;
}

const drafted = async (board: Board, ask: TestAsk, more: Record<string, unknown> = {}) => {
  const result = await world.session.update(ask.askId, [{ ...BUG, ...more }]);
  expect(result.applied).toEqual([{ action: "feedback" }]);
  await until(
    () => board.part("feedback").evaluate((d) => (d as HTMLDialogElement).open),
    "the dialog",
  );
};

describe("the Help menu", () => {
  test("names the version and links the documentation and the source in a new tab", async () => {
    const { board } = await boardFor("help-links");
    await board.part("help").click();
    expect(await board.shown("help-menu")).toBe(true);
    expect(await board.part("help").getAttribute("aria-expanded")).toBe("true");
    expect(await board.text("help-version")).toMatch(/^AskStage \d+\.\d+\.\d+/);
    for (const [help, href] of [
      ["docs", DOCS_URL],
      ["source", SOURCE_URL],
    ] as const) {
      const link = board.page.locator(`[data-help="${help}"]`);
      expect(await link.getAttribute("target")).toBe("_blank");
      expect(await link.getAttribute("rel")).toBe("noopener noreferrer");
      expect(await link.getAttribute("href")).toBe(href);
    }
    expect(await board.page.locator('[data-help="draft"]').isVisible()).toBe(false);
    await board.page.keyboard.press("Escape");
    expect(await board.shown("help-menu")).toBe(false);
    await board.part("help").click();
    await board.part("title").click();
    expect(await board.shown("help-menu")).toBe(false);
    await board.page.close();
  });

  test("Report a bug tells the agent in fixed words, and says the agent will ask", async () => {
    const { board, ask } = await boardFor("help-bug");
    await board.part("help").click();
    await board.page.locator('[data-help="bug"]').click();
    await until(() => board.shown("help-note"), "the menu's note");
    expect(await board.text("help-note")).toBe(
      "Sent to your agent. It will ask you a few questions in the chat.",
    );
    expect(chats(board).map((message) => message.text)).toEqual([
      "I want to report a bug in AskStage.",
    ]);
    const heard = await world.session.collect(ask);
    expect(JSON.stringify(heard)).toContain("I want to report a bug in AskStage.");
    await board.page.close();
  });

  test("the closing screen's event asks for the same", async () => {
    const { board } = await boardFor("help-event");
    await board
      .part("root")
      .evaluate((root) =>
        root.dispatchEvent(new CustomEvent("askstage:help", { detail: { action: "feedback" } })),
      );
    await until(() => chats(board).length > 0, "the chat message");
    expect(chats(board)[0]?.text).toBe("I want to give feedback on AskStage.");
    await board.page.close();
  });

  test("once the session is closed, Give feedback opens GitHub's empty format", async () => {
    const { board, ask } = await boardFor("help-closed");
    await world.session.update(ask.askId, [{ action: "close", reason: "Done." }]);
    await board.part("notice").waitFor({ state: "visible" });
    await board.part("help").click();
    const popup = await popupOf(board.page, () =>
      board.page.locator('[data-help="feedback"]').click(),
    );
    expect(popup.url()).toBe(`${ISSUE_NEW_URL}?template=feedback.md`);
    expect(chats(board)).toEqual([]);
    await popup.close();
    await board.page.close();
  });
});

describe("Help on a board that ended in this tab", () => {
  test("Report a bug opens GitHub's empty format: no agent hears this tab any more", async () => {
    const { board, ask } = await boardFor("help-ended");
    const other = await Board.open(world, ask);
    await until(() => board.part("root").getAttribute("data-ended"), "the board to end");
    const before = chats(board).length;
    await board.part("help").click();
    const popup = await popupOf(board.page, () => board.page.locator('[data-help="bug"]').click());
    expect(popup.url()).toBe(`${ISSUE_NEW_URL}?template=bug.md`);
    expect(chats(board).length).toBe(before);
    await popup.close();
    await other.page.close();
    await board.page.close();
  });
});

describe("the agent's drafted Issue", () => {
  test("opens the dialog with the draft as text in fields, and stays in the Help menu", async () => {
    const { board, ask } = await boardFor("draft-open");
    await drafted(board, ask);
    expect(await board.part("feedback-title").inputValue()).toBe(
      "[bug] Send hides on a short window",
    );
    const body = await board.part("feedback-body").inputValue();
    expect(body).toContain("## What happened\nSend moved below the edge. <b>not markup</b>\n");
    expect(body).toContain("## Session\n4 questions, 2 pages, 0 rewrites.");
    expect(body).toEndWith("## Pictures\nNone.\n");
    expect(await board.page.locator("dialog b").count()).toBe(0);
    await board.page.keyboard.press("Escape");
    expect(await board.part("feedback").evaluate((d) => (d as HTMLDialogElement).open)).toBe(false);
    await board.part("help").click();
    await board.page.locator('[data-help="draft"]').click();
    expect(await board.part("feedback").evaluate((d) => (d as HTMLDialogElement).open)).toBe(true);
    await board.page.close();
  });

  test("a new draft replaces an unedited one, and waits beside the user's edits", async () => {
    const { board, ask } = await boardFor("draft-newer");
    await drafted(board, ask);
    await world.session.update(ask.askId, [{ ...BUG, title: "Second title" }]);
    await until(
      async () => (await board.part("feedback-title").inputValue()) === "[bug] Second title",
      "the new draft",
    );
    await board.part("feedback-title").fill("[bug] My own title");
    await world.session.update(ask.askId, [{ ...BUG, title: "Third title" }]);
    await until(() => board.shown("feedback-newer"), "the new draft's note");
    expect(await board.part("feedback-title").inputValue()).toBe("[bug] My own title");
    await board.part("feedback-use-newer").click();
    expect(await board.part("feedback-title").inputValue()).toBe("[bug] Third title");
    expect(await board.shown("feedback-newer")).toBe(false);
    await board.page.close();
  });

  test("a new draft after edits opens a closed dialog again, with the note", async () => {
    const { board, ask } = await boardFor("draft-reopen");
    await drafted(board, ask);
    await board.part("feedback-title").fill("[bug] My own title");
    await board.part("feedback-close").click();
    await world.session.update(ask.askId, [{ ...BUG, title: "Second title" }]);
    await until(
      () => board.part("feedback").evaluate((d) => (d as HTMLDialogElement).open),
      "the dialog",
    );
    expect(await board.shown("feedback-newer")).toBe(true);
    expect(await board.part("feedback-title").inputValue()).toBe("[bug] My own title");
    await board.page.close();
  });

  test("Continue opens GitHub's new-Issue page with the edited title and body", async () => {
    const { board, ask } = await boardFor("draft-continue");
    await drafted(board, ask);
    await board.part("feedback-title").fill("[bug] Edited title");
    const popup = await popupOf(board.page, () => board.part("feedback-continue").click());
    const address = new URL(popup.url());
    expect(`${address.origin}${address.pathname}`).toBe(ISSUE_NEW_URL);
    expect(address.searchParams.get("template")).toBe("bug.md");
    expect(address.searchParams.get("title")).toBe("[bug] Edited title");
    expect(address.searchParams.get("body")).toContain("## Steps\nMake the window 400 px high.");
    expect(popup.url()).not.toContain(ask.token);
    await popup.close();
    await board.page.close();
  });

  test("Continue refuses a text that holds this board's link, saying why, and opens nothing", async () => {
    const { board, ask } = await boardFor("draft-leak");
    await drafted(board, ask);
    const body = await board.part("feedback-body").inputValue();
    await board.part("feedback-body").fill(`${body}\n${ask.board}\n`);
    const pages = world.context.pages().length;
    await board.part("feedback-continue").click();
    await until(() => board.shown("feedback-note"), "the note");
    expect(await board.text("feedback-note")).toStartWith("Not opened: the text holds");
    expect(world.context.pages().length).toBe(pages);
    await board.page.close();
  });
});

describe("the session picture", () => {
  test("is taken once, the sharing stopped, previewed with the warning, and counted in the body", async () => {
    const { board, ask } = await boardFor("shot-take");
    await drafted(board, ask);
    expect(await board.shown("capture")).toBe(true);
    await board.part("capture").click();
    await until(() => board.shown("shot-preview"), "the preview");
    expect(await board.text("shot-warning")).toBe(
      "It shows your questions and answers. Look at it before you attach it: the repository is public.",
    );
    const stopped = await board.page.evaluate(
      () => (globalThis as unknown as { __capture: { stopped: string[] } }).__capture.stopped,
    );
    expect(stopped).toEqual(["video"]);
    expect(await board.part("feedback-body").inputValue()).toEndWith(
      "## Pictures\n1 picture, attached by the reporter.\n",
    );
    await board.part("shot-remove").click();
    expect(await board.shown("shot-preview")).toBe(false);
    expect(await board.part("feedback-body").inputValue()).toEndWith("## Pictures\nNone.\n");
    await board.page.close();
  });

  test("is saved under .askstage/media only once the user continues, and the dialog says where", async () => {
    const { board, ask } = await boardFor("shot-save");
    await drafted(board, ask);
    await board.part("capture").click();
    await until(() => board.shown("shot-preview"), "the preview");
    expect(existsSync(join(world.session.project, MEDIA_FOLDER, "x"))).toBe(false);
    const popup = await popupOf(board.page, () => board.part("feedback-continue").click());
    expect(new URL(popup.url()).searchParams.get("body")).toContain(
      "## Pictures\n1 picture, attached by the reporter.",
    );
    await popup.close();
    const said = await until(async () => {
      const text = await board.text("feedback-saved");
      return text.startsWith("Drop the picture") ? text : undefined;
    }, "the saved note");
    const path = /saved at (\S+) into the Issue\.$/.exec(said)?.[1] ?? "";
    expect(path).toMatch(
      new RegExp(`^\\.askstage/media/${ask.askId}-\\d{8}T\\d{6}Z-\\w{6}\\.png$`),
    );
    const bytes = readFileSync(join(world.session.project, path));
    expect([...bytes.subarray(0, 4)]).toEqual([0x89, 0x50, 0x4e, 0x47]);
    await board.page.close();
  });

  test("a refused sharing says so and keeps no picture", async () => {
    const { board, ask } = await boardFor("shot-refused");
    await drafted(board, ask);
    await board.page.evaluate(() => {
      (globalThis as unknown as { __capture: { refuse: boolean } }).__capture.refuse = true;
    });
    await board.part("capture").click();
    await until(() => board.shown("feedback-note"), "the note");
    expect(await board.text("feedback-note")).toBe(
      "No picture: the browser's sharing was refused or stopped.",
    );
    expect(await board.shown("shot-preview")).toBe(false);
    await board.page.close();
  });

  test.each([["window"], ["monitor"]])(
    "a %s shared in place of the tab is not kept: it would show the address bar and the token",
    async (surface) => {
      const { board, ask } = await boardFor(`shot-${surface}`);
      await drafted(board, ask);
      await board.page.evaluate((chosen) => {
        (globalThis as unknown as { __capture: { surface: string } }).__capture.surface = chosen;
      }, surface);
      await board.part("capture").click();
      await until(() => board.shown("feedback-note"), "the note");
      expect(await board.text("feedback-note")).toBe(
        "No picture: share this tab, not a window or the screen, which would show the board's address and its token.",
      );
      expect(await board.shown("shot-preview")).toBe(false);
      const stopped = await board.page.evaluate(
        () => (globalThis as unknown as { __capture: { stopped: string[] } }).__capture.stopped,
      );
      expect(stopped).toEqual(["video"]);
      await board.page.close();
    },
  );

  test("a capture that never gives a frame ends with a note, the sharing stopped", async () => {
    const { board, ask } = await boardFor("shot-frozen");
    await drafted(board, ask);
    await board.page.evaluate(() => {
      (globalThis as unknown as { __capture: { frozen: boolean } }).__capture.frozen = true;
    });
    await board.part("capture").click();
    await until(() => board.shown("feedback-note"), "the note", 15_000);
    expect(await board.text("feedback-note")).toBe(
      "No picture: the browser's sharing was refused or stopped.",
    );
    const stopped = await board.page.evaluate(
      () => (globalThis as unknown as { __capture: { stopped: string[] } }).__capture.stopped,
    );
    expect(stopped).toEqual(["video"]);
    await board.page.close();
  });

  test("Continue clicked twice saves the picture once", async () => {
    const { board, ask } = await boardFor("shot-twice");
    await drafted(board, ask);
    await board.part("capture").click();
    await until(() => board.shown("shot-preview"), "the preview");
    const popups: Page[] = [];
    board.page.context().on("page", (popup) => popups.push(popup));
    await board.part("feedback-continue").evaluate((button) => {
      (button as HTMLButtonElement).click();
      (button as HTMLButtonElement).click();
    });
    await until(async () => (await board.text("feedback-saved")).startsWith("Drop"), "the save");
    await sleep(300);
    const media = join(world.session.project, MEDIA_FOLDER);
    expect(readdirSync(media).filter((name) => name.startsWith(ask.askId))).toHaveLength(1);
    for (const popup of popups) await popup.close();
    await board.page.close();
  });

  test("the dialog steps aside while the picture is taken, and comes back", async () => {
    const { board, ask } = await boardFor("shot-aside");
    await drafted(board, ask);
    await board.part("capture").click();
    await until(() => board.shown("shot-preview"), "the preview");
    const open = await board.page.evaluate(
      () =>
        (globalThis as unknown as { __capture: { dialogOpen: boolean | undefined } }).__capture
          .dialogOpen,
    );
    expect(open).toBe(false);
    expect(await board.part("feedback").evaluate((d) => (d as HTMLDialogElement).open)).toBe(true);
    await board.page.close();
  });

  test("the preview opens at its own size in a box that scrolls, to be read before it is attached", async () => {
    const { board, ask } = await boardFor("shot-zoom");
    await drafted(board, ask);
    expect(await board.shown("shot-zoom")).toBe(false);
    await board.part("capture").click();
    await until(() => board.shown("shot-preview"), "the preview");
    expect(await board.text("shot-zoom")).toBe("Full size");
    await board.part("shot-zoom").click();
    expect(await board.text("shot-zoom")).toBe("Smaller");
    expect(await board.part("shot-zoom").getAttribute("aria-pressed")).toBe("true");
    const zoomed = await board.part("shot-preview").evaluate((canvas) => {
      const style = getComputedStyle(canvas);
      const box = getComputedStyle(canvas.parentElement as HTMLElement);
      return {
        width: canvas.getBoundingClientRect().width,
        pixels: (canvas as HTMLCanvasElement).width,
        fit: style.objectFit,
        overflow: box.overflow,
      };
    });
    expect(zoomed).toEqual({ width: 1200, pixels: 1200, fit: "none", overflow: "auto" });
    await board.part("shot-zoom").click();
    expect(await board.part("shot-preview").getAttribute("data-zoom")).toBeNull();
    await board.part("shot-remove").click();
    expect(await board.shown("shot-zoom")).toBe(false);
    await board.page.close();
  });

  test("a new draft while the browser asks to share does not bring the dialog back over the board", async () => {
    const { board, ask } = await boardFor("shot-busy");
    await drafted(board, ask);
    await board.page.evaluate(() => {
      (globalThis as unknown as { __capture: { slow: boolean } }).__capture.slow = true;
    });
    await board.part("capture").click();
    await sleep(100);
    await world.session.update(ask.askId, [{ ...BUG, title: "Send hides, take two" }]);
    await until(() => board.shown("shot-preview"), "the preview");
    const later = await board.page.evaluate(
      () =>
        (globalThis as unknown as { __capture: { dialogOpenLater: boolean | undefined } }).__capture
          .dialogOpenLater,
    );
    expect(later).toBe(false);
    expect(await board.part("feedback").evaluate((d) => (d as HTMLDialogElement).open)).toBe(true);
    await board.page.close();
  });

  test("a picture replaced while it is being saved is saved too, with a note about the first", async () => {
    const { board, ask } = await boardFor("shot-swap");
    await drafted(board, ask);
    await board.part("capture").click();
    await until(() => board.shown("shot-preview"), "the preview");
    await board.page.route("**/m/**", async (route) => {
      await sleep(800);
      await route.continue();
    });
    const first = await popupOf(board.page, () => board.part("feedback-continue").click());
    await first.close();
    await board.part("capture").click();
    await sleep(200);
    const second = await popupOf(board.page, () => board.part("feedback-continue").click());
    await second.close();
    await until(async () => (await board.text("feedback-saved")).startsWith("Drop"), "the save");
    expect(await board.text("feedback-saved")).toMatch(
      /^Drop the picture saved at \.askstage\/media\/\S+\.png into the Issue\. The picture you replaced was saved at \.askstage\/media\/\S+\.png: delete it there if you do not want it\.$/,
    );
    const media = join(world.session.project, MEDIA_FOLDER);
    expect(readdirSync(media).filter((name) => name.startsWith(ask.askId))).toHaveLength(2);
    await board.page.close();
  });

  test("a picture taken again after its save says where the first one went", async () => {
    const { board, ask } = await boardFor("shot-again");
    await drafted(board, ask);
    await board.part("capture").click();
    await until(() => board.shown("shot-preview"), "the preview");
    const popup = await popupOf(board.page, () => board.part("feedback-continue").click());
    await popup.close();
    const first = await until(async () => {
      const text = await board.text("feedback-saved");
      return /saved at (\S+) into the Issue\.$/.exec(text)?.[1];
    }, "the save");
    await board.part("capture").click();
    await until(
      async () => (await board.text("feedback-saved")).startsWith("The picture you replaced"),
      "the note",
    );
    expect(await board.text("feedback-saved")).toBe(
      `The picture you replaced was saved at ${first}: delete it there if you do not want it.`,
    );
    await board.page.close();
  });

  test("a picture taken after the last Continue is not saved without one", async () => {
    const { board, ask } = await boardFor("shot-after");
    await drafted(board, ask);
    await board.part("capture").click();
    await until(() => board.shown("shot-preview"), "the preview");
    await board.page.route("**/m/**", async (route) => {
      await sleep(800);
      await route.continue();
    });
    const popups: Page[] = [];
    board.page.context().on("page", (popup) => popups.push(popup));
    await board.part("feedback-continue").evaluate((button) => {
      (button as HTMLButtonElement).click();
      (button as HTMLButtonElement).click();
    });
    await board.part("capture").click();
    await until(
      async () => (await board.text("feedback-saved")).startsWith("The picture you replaced"),
      "the note",
    );
    await sleep(1_500);
    const media = join(world.session.project, MEDIA_FOLDER);
    expect(readdirSync(media).filter((name) => name.startsWith(ask.askId))).toHaveLength(1);
    for (const popup of popups) await popup.close();
    await board.page.close();
  });

  describe("shows the saved picture in the file manager (Issue #92)", () => {
    /** A drafted dialog, a picture taken and, after Continue, saved: the path the dialog names. */
    const savedPicture = async (label: string) => {
      const { board, ask } = await boardFor(label);
      await drafted(board, ask);
      await board.part("capture").click();
      await until(() => board.shown("shot-preview"), "the preview");
      const popup = await popupOf(board.page, () => board.part("feedback-continue").click());
      await popup.close();
      const path = await until(async () => {
        const text = await board.text("feedback-saved");
        return /saved at (\S+) into the Issue\.$/.exec(text)?.[1];
      }, "the save");
      return { board, ask, path };
    };
    /** Presses the control once its hold is over. */
    const showIt = async (board: Board) => {
      await until(
        async () => (await board.part("feedback-reveal").getAttribute("aria-disabled")) === null,
        "the hold on the control",
      );
      await board.part("feedback-reveal").click();
    };
    const reveals = (board: Board) => board.up.filter((message) => message.type === "reveal");

    test("on macOS the control reads Show in Finder, and a press shows the file the session saved", async () => {
      world.session.revealing("file");
      const { board, ask, path } = await savedPicture("reveal-file");
      expect(await board.shown("feedback-reveal")).toBe(true);
      expect(await board.text("feedback-reveal")).toBe("Show in Finder");
      const before = JSON.stringify(await world.session.collect(ask));
      const shown = world.session.revealed().length;
      await showIt(board);
      await until(() => world.session.revealed().length === shown + 1, "the showing");
      expect(world.session.revealed().at(-1)).toBe(join(realpathSync(world.session.project), path));
      // The request names the picture by its number, and no path rides on it.
      expect(reveals(board)).toHaveLength(1);
      const sent = reveals(board)[0] as Record<string, unknown>;
      expect(Object.keys(sent).sort()).toEqual(["id", "picture", "type", "version"]);
      expect(sent.picture).toBe(1);
      await until(
        () => board.down.some((message) => message.type === "done" && message.id === sent.id),
        "the answer",
      );
      expect(await board.shown("feedback-note")).toBe(false);
      // The agent is told nothing.
      expect(JSON.stringify(await world.session.collect(ask))).toBe(before);
      await board.page.close();
    });

    test("on a Linux desktop it reads Open its folder", async () => {
      world.session.revealing("folder");
      const { board, path } = await savedPicture("reveal-folder");
      expect(await board.text("feedback-reveal")).toBe("Open its folder");
      await showIt(board);
      await until(() => reveals(board).length === 1, "the request");
      expect(await board.text("feedback-saved")).toContain(path);
      await board.page.close();
    });

    test("where the session cannot do it (WSL, no desktop opener) there is no control, and the line with the path stays", async () => {
      world.session.revealing("none");
      const { board, path } = await savedPicture("reveal-none");
      expect(await board.shown("feedback-reveal")).toBe(false);
      expect(await board.text("feedback-saved")).toBe(
        `Drop the picture saved at ${path} into the Issue.`,
      );
      await board.page.close();
    });

    test("a file manager that cannot be started is told in plain words, with the path, and the control stays", async () => {
      world.session.revealing("file", "failed");
      const { board, path } = await savedPicture("reveal-failed");
      await showIt(board);
      await until(() => board.shown("feedback-note"), "the note");
      expect(await board.text("feedback-note")).toBe(
        `The folder could not be opened. The picture is at ${path}.`,
      );
      expect(await board.shown("feedback-reveal")).toBe(true);
      await board.page.close();
    });

    test("U-1, F-1: where the control lands on Continue's place it is held for a second, so a press there starts nothing", async () => {
      world.session.revealing("file");
      for (const [width, height] of [
        [1024, 768],
        [700, 800],
        [480, 800],
        [1100, 900],
        [360, 800],
      ] as const) {
        const { board, ask } = await boardFor(`reveal-hold-${width}`);
        await board.page.setViewportSize({ width, height });
        await drafted(board, ask);
        await board.part("capture").click();
        await until(() => board.shown("shot-preview"), "the preview");
        // Continue's box as it is at the press: the press is the mouse's, at its centre, with no
        // scrolling after the box is read.
        await board.part("feedback-continue").scrollIntoViewIfNeeded();
        const at = await board.part("feedback-continue").boundingBox();
        if (at === null) throw new Error("Continue has no box");
        const popup = await popupOf(board.page, () =>
          board.page.mouse.click(at.x + at.width / 2, at.y + at.height / 2),
        );
        await popup.close();
        await until(
          async () => (await board.text("feedback-saved")).startsWith("Drop"),
          "the save",
        );
        const control = await board.part("feedback-reveal").boundingBox();
        if (control === null) throw new Error("the control has no box");
        const overlap =
          control.x < at.x + at.width &&
          at.x < control.x + control.width &&
          control.y < at.y + at.height &&
          at.y < control.y + control.height;
        const shown = world.session.revealed().length;
        if (overlap) {
          // A second press, aimed at Continue, within the hold: it lands on the control.
          const x = Math.max(control.x, at.x) + 2;
          const y = Math.max(control.y, at.y) + 2;
          const hit = await board.page.evaluate(
            ([px, py]) =>
              document.elementFromPoint(px as number, py as number)?.getAttribute("data-shell"),
            [x, y],
          );
          expect(hit).toBe("feedback-reveal");
          expect(await board.part("feedback-reveal").getAttribute("aria-disabled")).toBe("true");
          await board.page.mouse.click(x, y);
          await sleep(300);
          expect(reveals(board)).toHaveLength(0);
          expect(world.session.revealed()).toHaveLength(shown);
        }
        // The hold ends: the control then does what it says.
        await showIt(board);
        await until(() => reveals(board).length === 1, "the request");
        await board.page.close();
      }
    });

    test("the row that holds the saved line and the control adds no space before a picture is saved", async () => {
      for (const [width, height] of [
        [1100, 900],
        [360, 800],
      ] as const) {
        const { board, ask } = await boardFor(`reveal-empty-${width}`);
        await board.page.setViewportSize({ width, height });
        await drafted(board, ask);
        const body = board.page.locator(".as-dialog-body").first();
        const withRow = (await body.boundingBox())?.height ?? 0;
        await board.page.evaluate(() => {
          for (const row of document.querySelectorAll<HTMLElement>(".as-saved")) row.remove();
        });
        const without = (await body.boundingBox())?.height ?? 0;
        expect({ width, withRow }).toEqual({ width, withRow: without });
        await board.page.close();
      }
    });

    test("a picture removed has no control, and one taken again has it only once saved", async () => {
      world.session.revealing("file");
      const { board } = await savedPicture("reveal-removed");
      await board.part("shot-remove").click();
      expect(await board.shown("feedback-reveal")).toBe(false);
      await board.part("capture").click();
      await until(() => board.shown("shot-preview"), "the preview");
      expect(await board.shown("feedback-reveal")).toBe(false);
      await board.page.close();
    });

    test("a picture that is gone from the folder is refused, and the dialog says where it was", async () => {
      world.session.revealing("file");
      const { board, path } = await savedPicture("reveal-gone");
      rmSync(join(world.session.project, path));
      const shown = world.session.revealed().length;
      await showIt(board);
      await until(() => board.shown("feedback-note"), "the note");
      expect(await board.text("feedback-note")).toBe(
        `The folder could not be opened. The picture is at ${path}.`,
      );
      expect(world.session.revealed()).toHaveLength(shown);
      await board.page.close();
    });
  });

  test("over LAN there is no Capture", async () => {
    const { board, ask } = await boardFor("shot-lan");
    await board.part("root").evaluate((root) => {
      root.dataset.network = "lan";
    });
    await drafted(board, ask);
    expect(await board.shown("capture")).toBe(false);
    await board.page.close();
  });
});
