import { afterAll, describe, expect, test } from "bun:test";
import {
  chmodSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  realpathSync,
  renameSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createDocumentOpener, type DocumentSpawn } from "../src/notifier/index.ts";
import { connectBoard, runtimeClock, version } from "./board-host/helpers.ts";
import { composedAsk, composedSessions } from "./composed-session.ts";

// Named links in the composed session (docs/shell-seams.md, group F): the real link files over a
// real project folder and the real opener over a spawn that records, driven through a board socket.
// F5: one opening, one absolute path under the project's real root. F6: nothing of a read or an
// opening reaches the agent. T-6: a name swapped for a symbolic link after the ask is refused.

const { project, start, remove } = composedSessions();
afterAll(remove);

const PLAN = "# Plan\n\nThe plan text, which only the user's board reads.";
const docs = join(project, "docs");
mkdirSync(docs, { recursive: true });
writeFileSync(join(docs, "plan.md"), PLAN);
writeFileSync(join(docs, "figures.xlsx"), "not read");

/** An opener over the real one, whose spawn records what it was given instead of starting it. */
const recordingOpener = () => {
  const spawned: { command: string; args: readonly string[] }[] = [];
  const spawn: DocumentSpawn = (command, args) => {
    spawned.push({ command, args });
    return {
      on: (event, listener) => {
        if (event === "exit") queueMicrotask(() => (listener as (code: number) => void)(0));
      },
      unref: () => undefined,
    };
  };
  const opener = createDocumentOpener({
    platform: "linux",
    env: { DISPLAY: ":0" },
    report: () => undefined,
    clock: runtimeClock,
    exists: () => false,
    locate: (command) => `/usr/bin/${command}`,
    spawn,
  });
  return { opener, spawned };
};

/** A folder outside the project, for a program of the machine. */
const outside: string[] = [];
const runtimeSystem = (): string => {
  const folder = mkdtempSync(join(tmpdir(), "askstage-system-"));
  outside.push(folder);
  return folder;
};
afterAll(() => {
  for (const folder of outside) rmSync(folder, { recursive: true, force: true });
});

const linked = (askId: string) =>
  composedAsk(askId, {
    links: [
      { name: "Plan", file: "docs/plan.md" },
      { name: "Figures", file: "docs/figures.xlsx" },
      { name: "Reference", url: "https://example.com/ref" },
    ],
  });

const open = async (askId: string, run: Awaited<ReturnType<typeof start>>) => {
  const asked = await run.call("ask", linked(askId));
  const link = new URL(asked.board);
  const board = await connectBoard(Number(link.port), askId, link.searchParams.get("t") ?? "");
  return { asked, board };
};

describe("F5: the link files and the opener, as the entry point composes them", () => {
  test("F5: a read gives the file's text and an open starts the opener once, with one absolute path under the real project root", async () => {
    const { opener, spawned } = recordingOpener();
    const run = await start({}, undefined, undefined, undefined, { documentOpener: opener });
    const { board } = await open("links-open-x7k2", run);
    await board.send({ version, type: "read", id: 1, key: 1 });
    expect(await board.next()).toMatchObject({ type: "document", id: 1, key: 1, text: PLAN });
    await board.send({ version, type: "open", id: 2, key: 2 });
    expect(await board.next()).toMatchObject({ type: "done", id: 2 });
    expect(spawned).toEqual([
      { command: "/usr/bin/xdg-open", args: [join(realpathSync(project), "docs", "figures.xlsx")] },
    ]);
  });

  test("F2: a read shows an edit made after the ask", async () => {
    const { opener } = recordingOpener();
    const run = await start({}, undefined, undefined, undefined, { documentOpener: opener });
    const { board } = await open("links-edit-x7k2", run);
    writeFileSync(join(docs, "plan.md"), "# Plan\n\nEdited.");
    await board.send({ version, type: "read", id: 1, key: 1 });
    expect(await board.next()).toMatchObject({ type: "document", text: "# Plan\n\nEdited." });
    writeFileSync(join(docs, "plan.md"), PLAN);
  });

  test("F2: a name swapped for a symbolic link after the ask is refused by both requests, and nothing starts", async () => {
    const { opener, spawned } = recordingOpener();
    const run = await start({}, undefined, undefined, undefined, { documentOpener: opener });
    const { board } = await open("links-swap-x7k2", run);
    renameSync(join(docs, "plan.md"), join(docs, "plan.kept"));
    symlinkSync(join(docs, "plan.kept"), join(docs, "plan.md"));
    try {
      await board.send({ version, type: "read", id: 1, key: 1 });
      expect(await board.next()).toMatchObject({ type: "refused", id: 1, reason: "link-missing" });
      await board.send({ version, type: "open", id: 2, key: 1 });
      expect(await board.next()).toMatchObject({ type: "refused", id: 2, reason: "link-missing" });
      expect(spawned).toEqual([]);
    } finally {
      rmSync(join(docs, "plan.md"));
      renameSync(join(docs, "plan.kept"), join(docs, "plan.md"));
    }
  });

  test("F5: a session with no opener of its own refuses an open on a machine with none, as no-opener", async () => {
    const run = await start({}, undefined, undefined, undefined, {
      documentOpener: createDocumentOpener({
        platform: "linux",
        env: { SSH_CONNECTION: "x" },
        report: () => undefined,
        clock: { now: () => Date.now(), after: () => () => undefined },
        exists: () => false,
        locate: (command) => `/usr/bin/${command}`,
      }),
    });
    const { board } = await open("links-none-x7k2", run);
    await board.send({ version, type: "open", id: 1, key: 2 });
    expect(await board.next()).toMatchObject({ type: "refused", id: 1, reason: "no-opener" });
  });
});

describe("T-1: the session's own opener is never a program of the project", () => {
  // The session as the entry point composes it, with no opener given: `PATH` begins with a folder
  // of the project, as an activated environment leaves it, and an executable `xdg-open` there
  // writes a marker. A copy outside the project does the same, as the control.
  const marked = (folder: string, marker: string) => {
    mkdirSync(folder, { recursive: true });
    writeFileSync(join(folder, "xdg-open"), `#!/bin/sh\n: > '${marker}'\n`);
    chmodSync(join(folder, "xdg-open"), 0o755);
  };
  const root = realpathSync(project);
  const env = (path: string) => ({ PATH: path, DISPLAY: ":0" });
  const linux = { platform: "linux" } as const;

  test("T-1: a project folder on PATH holding xdg-open is not run: the answer is no-opener and nothing starts", async () => {
    const venv = join(root, ".venv-t1", "bin");
    const planted = join(root, "planted-t1");
    marked(venv, planted);
    const run = await start(env(venv), undefined, undefined, undefined, linux);
    const { board } = await open("links-t1-none-x7k2", run);
    await board.send({ version, type: "open", id: 1, key: 2 });
    expect(await board.next()).toMatchObject({ type: "refused", id: 1, reason: "no-opener" });
    await new Promise((done) => setTimeout(done, 200));
    expect(existsSync(planted)).toBe(false);
  });

  test("T-1: the next folder of PATH outside the project is used, and its xdg-open runs", async () => {
    const venv = join(root, ".venv-t1b", "bin");
    const away = runtimeSystem();
    const system = join(away, "bin");
    const planted = join(root, "planted-t1b");
    const ran = join(away, "ran");
    marked(venv, planted);
    marked(system, ran);
    const run = await start(env(`${venv}:${system}`), undefined, undefined, undefined, linux);
    const { board } = await open("links-t1-next-x7k2", run);
    await board.send({ version, type: "open", id: 1, key: 2 });
    expect(await board.next()).toMatchObject({ type: "done", id: 1 });
    expect(existsSync(ran)).toBe(true);
    expect(existsSync(planted)).toBe(false);
  });
});

describe("F6: nothing of a link's use reaches the agent", () => {
  test("F6: a read and an opening change no tool result, and write nothing to standard error", async () => {
    const { opener } = recordingOpener();
    const run = await start({}, undefined, undefined, undefined, { documentOpener: opener });
    const { asked, board } = await open("links-quiet-x7k2", run);
    const collect = () =>
      run.call("collect", { asks: [{ askId: asked.askId, after: asked.cursor }] });
    const fetch = () => run.call("fetch", { askId: asked.askId, questionId: "database" });
    const before = JSON.stringify([await collect(), await fetch()]);
    await board.send({ version, type: "read", id: 1, key: 1 });
    await board.next();
    await board.send({ version, type: "open", id: 2, key: 2 });
    await board.next();
    const after = JSON.stringify([await collect(), await fetch()]);
    expect(after).toBe(before);
    for (const text of [PLAN, realpathSync(project)]) {
      expect(after).not.toContain(text);
      expect(run.stderr.join("\n")).not.toContain(text);
    }
    expect(run.stderr.join("\n")).not.toContain("figures");
  });
});
