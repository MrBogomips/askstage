import { afterAll, describe, expect, test } from "bun:test";
import { mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { BOARD_PROTOCOL_VERSION } from "@askstage/contract";
import { openSocket } from "./board-host/helpers.ts";
import { composedAsk, composedSessions } from "./composed-session.ts";

// The update state in the composed session process (Issue #229): the entry point gives the
// bundle's own path, and a board's opening state carries what the versions beside it say. Without
// the path, or outside an install layout, the state carries none.

const { start, remove } = composedSessions();
const cache = mkdtempSync(join(tmpdir(), "askstage-update-cache-"));
afterAll(() => {
  remove();
  rmSync(cache, { recursive: true, force: true });
});

const ASK_ID = "update-check-m3x7";
for (const version of ["1.4.0", "1.5.0"])
  mkdirSync(join(cache, version, "dist"), { recursive: true });

const openingState = async (extra: { version: string; bundlePath?: string }) => {
  const run = await start({}, undefined, undefined, undefined, extra);
  try {
    const outcome = await run.call("ask", composedAsk(ASK_ID));
    const link = new URL(outcome.board as string);
    const token = link.searchParams.get("t");
    const socket = await openSocket(Number(link.port), ASK_ID, { token });
    socket.send({ version: BOARD_PROTOCOL_VERSION, type: "connect", token });
    expect(await socket.next()).toMatchObject({ type: "board" });
    return (await socket.next()) as Record<string, unknown>;
  } finally {
    run.emit("SIGTERM");
    await run.session.ended;
  }
};

describe("the opening state's update in a composed session", () => {
  test("a bundle with a newer version beside it says so", async () => {
    const state = await openingState({
      version: "1.4.0",
      bundlePath: join(cache, "1.4.0", "dist", "askstage.mjs"),
    });
    expect(state.update).toEqual({ status: "newer", version: "1.5.0" });
  });

  test("the newest one beside it says current", async () => {
    const state = await openingState({
      version: "1.5.0",
      bundlePath: join(cache, "1.5.0", "dist", "askstage.mjs"),
    });
    expect(state.update).toEqual({ status: "current" });
  });

  test("no bundle path, or one outside an install layout, says nothing", async () => {
    expect("update" in (await openingState({ version: "1.4.0" }))).toBe(false);
    const elsewhere = await openingState({
      version: "1.4.0",
      bundlePath: join(cache, "checkout", "dist", "askstage.mjs"),
    });
    expect("update" in elsewhere).toBe(false);
  });
});
