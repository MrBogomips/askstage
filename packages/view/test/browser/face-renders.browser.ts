// `faceRenders`: whether a named font face draws in this browser, so that a sweep set that names a
// face runs only where the face is there and is registered as skipped where it is not.

import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import type { Browser, Page } from "playwright";
import { faceRenders, launchBrowser, SWEEP_FACES, sweepFacesRender } from "./harness.ts";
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
  // `document.fonts.check` cannot tell: in Chromium it answers true for a face that does not exist.
  test("a face that does not exist does not render", async () => {
    expect(await faceRenders(page, "NoSuchFace123")).toBe(false);
  });

  test.skipIf(process.platform !== "darwin")("Zapfino renders on a Mac", async () => {
    expect(await faceRenders(page, "Zapfino")).toBe(true);
  });

  // The sweep files skip their sets on this answer: on a Mac every face must be there, or its sets
  // never run; a face that is not there is left out, never counted as drawn.
  test.skipIf(process.platform !== "darwin")(
    "the sweep's own check finds all its faces on a Mac",
    async () => {
      expect([...(await sweepFacesRender())].sort()).toEqual(Object.values(SWEEP_FACES).sort());
    },
  );
});
