import { afterAll, describe, expect, test } from "bun:test";
import { chmodSync, mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Spawn } from "../src/notifier/index.ts";
import { composedAsk, composedSessions } from "./composed-session.ts";

// Issue #113, threat model T-15: the browser opener of the composed session is found only in
// absolute folders of PATH outside the project, and started by the absolute file found. The
// project's root reaches the lookup from the entry point (`projectRoot`), so a program the agent
// wrote into a project folder that is on PATH is never started.

const { project, start, remove } = composedSessions();
const outside: string[] = [];
afterAll(() => {
  remove();
  for (const folder of outside) rmSync(folder, { recursive: true, force: true });
});

const opener = (folder: string): string => {
  mkdirSync(folder, { recursive: true });
  const file = join(folder, "xdg-open");
  writeFileSync(file, "#!/bin/sh\n");
  chmodSync(file, 0o755);
  return file;
};

const recordingSpawn = () => {
  const spawned: { command: string; args: readonly string[] }[] = [];
  const spawn: Spawn = (command, args) => {
    spawned.push({ command, args });
    return { on: () => undefined, unref: () => undefined };
  };
  return { spawn, spawned };
};

describe("T-15: the board opener of the composed session", () => {
  test("an xdg-open in a project folder on PATH is not started: the one outside is, by its absolute file", async () => {
    const planted = opener(join(project, "bin"));
    const system = opener(realpathSync(mkdtempSync(join(tmpdir(), "askstage-system-"))));
    outside.push(join(system, ".."));
    const { spawn, spawned } = recordingSpawn();
    const run = await start(
      {
        PATH: `${join(project, "bin")}:${join(system, "..")}`,
        DISPLAY: ":0",
        BROWSER: undefined,
      },
      undefined,
      undefined,
      undefined,
      { platform: "linux", notifier: { exists: () => false, spawn } },
    );
    const asked = await run.call("ask", composedAsk("board-opener-x7k2"));
    expect(asked.board).toBeDefined();
    expect(spawned.map(({ command }) => command)).toEqual([system]);
    expect(spawned[0]?.command).not.toBe(planted);
  });

  test("with only a project folder holding it, no board can be shown and nothing starts", async () => {
    const { spawn, spawned } = recordingSpawn();
    const run = await start(
      { PATH: join(project, "bin"), DISPLAY: ":0", BROWSER: undefined },
      undefined,
      undefined,
      undefined,
      { platform: "linux", notifier: { exists: () => false, spawn } },
    );
    const asked = await run.call("ask", composedAsk("board-opener-y7k2"));
    expect(asked).toMatchObject({ outcome: "unavailable", reason: "no-browser" });
    expect(spawned).toEqual([]);
  });
});
