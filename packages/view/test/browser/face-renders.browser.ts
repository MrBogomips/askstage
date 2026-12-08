// `faceRenders`: whether a named font face draws in this browser, so that a sweep set that names a
// face runs only where the face is there and says so where it is not.

import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import type { Browser, Page } from "playwright";
import { faceRenders, launchBrowser } from "./harness.ts";
import { type Sink, startSink } from "./sink.ts";

let sink: Sink;
let browser: Browser;
let page: Page;
beforeAll(async () => {
  sink = await startSink();
  browser = await launchBrowser(sink);
  page = await browser.newPage();
});
afterAll(async () => {
  await browser.close();
  await sink.close();
});

describe("faceRenders", () => {
  test("a face that does not exist does not render, though the browser's font check says it does", async () => {
    expect(await faceRenders(page, "NoSuchFace123")).toBe(false);
    // `document.fonts.check` answers true for a face that does not exist: it cannot tell.
    expect(await page.evaluate(() => document.fonts.check('16px "NoSuchFace123"'))).toBe(true);
  });

  test("a generic family is not a face either: it falls back to itself", async () => {
    expect(await faceRenders(page, "serif")).toBe(false);
  });

  test.skipIf(process.platform !== "darwin")("Zapfino renders on a Mac", async () => {
    expect(await faceRenders(page, "Zapfino")).toBe(true);
  });
});
