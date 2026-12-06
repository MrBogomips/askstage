import { afterAll, describe, expect, test } from "bun:test";
import { replayNotice } from "../src/core/index.ts";
import { REPLAYED_LINE } from "../src/session-process.ts";
import {
  boardTarget,
  composedAsk,
  composedSessions,
  launchedBoard,
  waitForFile,
} from "./composed-session.ts";

// Issue #14 through the composed session process: a launch link opened a second time writes one
// actionable line on stderr, shows the browser what to do, and tells the agent in its next result.

const { recorder, start, remove } = composedSessions();
afterAll(remove);

describe("a launch link opened twice", () => {
  test("writes one line on stderr, and the agent's next result carries the notice", async () => {
    const { script, record } = recorder("replayed");
    const run = await start({ BROWSER: script });
    const asked = await run.call("ask", composedAsk("order-db-replay-r2k8"));
    const opened = await waitForFile(record);
    expect(await launchedBoard(opened, String(asked.board))).toBe(boardTarget(String(asked.board)));

    const again = await fetch(new URL(opened.trim()), { redirect: "manual" });
    expect(again.status).toBe(410);
    expect(await again.text()).toContain("already used");
    // A third try is no news: the line and the notice come once.
    await fetch(new URL(opened.trim()), { redirect: "manual" });
    expect(run.stderr.filter((line) => line.includes(REPLAYED_LINE))).toHaveLength(1);

    const result = await run.callRaw("collect", {
      asks: [{ askId: asked.askId, after: asked.cursor }],
    });
    const texts = (result.content as { type: string; text: string }[]).map((part) => part.text);
    expect(texts.at(-1)).toBe(replayNotice(asked.askId));
    const next = await run.callRaw("collect", {
      asks: [{ askId: asked.askId, after: asked.cursor }],
    });
    expect(JSON.stringify(next.content)).not.toContain("used twice");
    await run.client.close();
  });
});
