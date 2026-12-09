import { afterAll, expect, test } from "bun:test";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { connectBoard, version } from "./board-host/helpers.ts";
import { composedAsk, composedSessions } from "./composed-session.ts";

// Issue #127: the update tool waits for a page written a moment ago before ask-core applies the
// update. On the composed session, with the real page files and the real clock, a page written just
// before the call is young, and the update that declares it is applied, not refused.

const { project, start, remove } = composedSessions();
afterAll(remove);

test("the update tool declares a page written just before the call", async () => {
  const pages = join(project, ".askstage", "pages");
  mkdirSync(pages, { recursive: true });
  const run = await start({});
  const askId = "update-fresh-x7k2";
  const asked = await run.call("ask", composedAsk(askId));
  const link = new URL(asked.board);
  const board = await connectBoard(Number(link.port), askId, link.searchParams.get("t") ?? "");
  writeFileSync(join(pages, "fresh.html"), "<p>just written</p>");
  const updated = await run.call("update", {
    askId,
    actions: [{ action: "page", file: ".askstage/pages/fresh.html", questions: ["database"] }],
  });
  expect(updated).toMatchObject({
    askId,
    applied: [{ action: "page", file: ".askstage/pages/fresh.html", rev: 1 }],
  });
  // The page the board is served is the bytes just written.
  await board.send({ version, type: "ticket", id: 1, file: ".askstage/pages/fresh.html" });
  // The update's own state messages come first.
  let issued = (await board.next()) as { type: string; path: string };
  for (let at = 0; at < 5 && issued.type !== "issued"; at += 1) {
    issued = (await board.next()) as { type: string; path: string };
  }
  expect(issued.type).toBe("issued");
  const served = await fetch(`http://127.0.0.1:${link.port}${issued.path}`);
  expect(await served.text()).toContain("<p>just written</p>");
});
