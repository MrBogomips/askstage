import { afterAll, describe, expect, test } from "bun:test";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { PAGES_FOLDER } from "@askstage/contract";
import { pictureLink, readLink } from "../../src/board-host/link-requests.ts";
import { AskCore } from "../../src/core/index.ts";
import { linkFilesOf } from "../../src/link-files.ts";
import { pageFilesOf } from "../../src/page-files.ts";
import { PNG_RGB_3X2 } from "../board-host/picture-fixtures.ts";
import { ASK_ID, askOf, fakePorts } from "../core/fakes.ts";

// Issue #127: a read that has to wait for a file written a moment ago waits without stopping the
// session process. A 1 ms timer is the witness: a blocked thread lets it fire once or not at all,
// a wait that lets the loop run lets it fire dozens of times. The files are real and the clock is
// the real one, so the wait is the real margin, 60 ms at least.

const made: string[] = [];
afterAll(() => {
  for (const folder of made) rmSync(folder, { recursive: true, force: true });
});

const project = (): string => {
  const root = mkdtempSync(join(tmpdir(), "askstage-wait-"));
  made.push(root);
  mkdirSync(join(root, PAGES_FOLDER), { recursive: true });
  mkdirSync(join(root, "docs"));
  return root;
};

/** Runs `run` with a 1 ms timer going, and says how many times the timer fired and how long it took. */
const timed = async <T>(run: () => Promise<T>) => {
  let ticks = 0;
  const timer = setInterval(() => {
    ticks++;
  }, 1);
  const started = performance.now();
  try {
    const result = await run();
    return { result, ticks, took: performance.now() - started };
  } finally {
    clearInterval(timer);
  }
};

const MANY = 10;
const PAGED = { id: "paged", title: "Which one?" };
const PAGE = `${PAGES_FOLDER}/wait.html`;

describe("the wait for a file written a moment ago does not stop the process", () => {
  test("a page file a call has ready", async () => {
    const root = project();
    writeFileSync(join(root, PAGE), "<p>just written</p>");
    const call = pageFilesOf(root).forCall?.();
    if (call === undefined) throw new Error("the page files have no call");
    const { ticks, took } = await timed(async () => call.prepare?.([PAGE]));
    expect(took).toBeGreaterThan(50);
    expect(ticks).toBeGreaterThan(MANY);
    const read = call.read(PAGE);
    expect(read.ok && Buffer.from(read.bytes).toString()).toBe("<p>just written</p>");
  });

  test("an ask that declares a page just written", async () => {
    const root = project();
    writeFileSync(join(root, PAGE), "<p>just written</p>");
    const core = new AskCore({ ...fakePorts().ports, pages: pageFilesOf(root) });
    const { result, ticks } = await timed(() =>
      core.ask(askOf({ questions: [PAGED], pages: [{ file: PAGE, questions: ["paged"] }] })),
    );
    expect(result).toMatchObject({ kind: "created" });
    expect(ticks).toBeGreaterThan(MANY);
  });

  test("an update that declares a page rewritten a moment ago", async () => {
    const root = project();
    writeFileSync(join(root, PAGE), "<p>first</p>");
    const core = new AskCore({ ...fakePorts().ports, pages: pageFilesOf(root) });
    await Bun.sleep(80);
    const first = await core.ask(
      askOf({ questions: [PAGED], pages: [{ file: PAGE, questions: ["paged"] }] }),
    );
    expect(first).toMatchObject({ kind: "created" });
    writeFileSync(join(root, PAGE), "<p>second</p>");
    const request = {
      askId: ASK_ID,
      actions: [{ action: "page", file: PAGE, questions: ["paged"] }],
    };
    const { result, ticks } = await timed(async () => {
      const pages = await core.readyPages(request);
      return core.update(request, pages);
    });
    expect(result).toMatchObject({ kind: "updated", applied: [{ action: "page", rev: 2 }] });
    expect(ticks).toBeGreaterThan(MANY);
  });

  test("a linked Markdown file and a picture, read for the view", async () => {
    const root = project();
    writeFileSync(join(root, "docs", "doc.md"), "# Plan\n\n![flow](pic.png)\n");
    writeFileSync(join(root, "docs", "pic.png"), PNG_RGB_3X2);
    const serving = {
      core: {
        link: () => ({
          kind: "found",
          link: { kind: "markdown", name: "doc", file: "docs/doc.md" },
        }),
      },
      links: linkFilesOf(root),
    } as never;
    const document = await timed(() => readLink(serving, "ask", { id: 1, key: "doc" } as never));
    expect(document.result).toMatchObject({ type: "document" });
    expect(document.ticks).toBeGreaterThan(MANY);
    writeFileSync(join(root, "docs", "pic.png"), PNG_RGB_3X2);
    const picture = await timed(() =>
      pictureLink(serving, "ask", { id: 2, key: "doc", target: "pic.png" } as never),
    );
    expect(picture.result).toMatchObject({ type: "picture" });
    expect(picture.ticks).toBeGreaterThan(MANY);
  });
});
