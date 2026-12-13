import { describe, expect, test } from "bun:test";
import { LIVE_SAY_DELAY_MS, liveSayer } from "../src/shell/live-say.ts";

// The words a page's citation leaves in the pane's live region (Issue #253): cleared first and said
// a moment later, so the same words twice in a row are read twice; as text, never as markup.

const later = (ms: number) => new Promise<void>((done) => setTimeout(done, ms));

describe("liveSayer", () => {
  test("clears the region, says the words a moment later, and says the same words again after a clear", async () => {
    const region = { textContent: "old" } as HTMLElement;
    const say = liveSayer(() => region);
    say("Asked by the page: Notes, whole file");
    expect(region.textContent).toBe("");
    await later(LIVE_SAY_DELAY_MS + 40);
    expect(region.textContent).toBe("Asked by the page: Notes, whole file");
    say("Asked by the page: Notes, whole file");
    expect(region.textContent).toBe("");
    await later(LIVE_SAY_DELAY_MS + 40);
    expect(region.textContent).toBe("Asked by the page: Notes, whole file");
  });

  test("empty words clear the region and cancel words not yet said; markup stays text", async () => {
    const region = { textContent: "" } as HTMLElement;
    const say = liveSayer(() => region);
    say("<b>x</b>");
    say("");
    await later(LIVE_SAY_DELAY_MS + 40);
    expect(region.textContent).toBe("");
    say("<b>x</b>");
    await later(LIVE_SAY_DELAY_MS + 40);
    expect(region.textContent).toBe("<b>x</b>");
  });
});
