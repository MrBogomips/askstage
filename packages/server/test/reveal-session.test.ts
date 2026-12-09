import { afterAll, describe, expect, test } from "bun:test";
import {
  chmodSync,
  mkdtempSync,
  realpathSync,
  renameSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { MEDIA_FOLDER, PICTURE_TOKEN_HEADER, picturePath } from "@askstage/contract";
import { createDocumentOpener, type DocumentSpawn } from "../src/notifier/index.ts";
import { connectBoard, runtimeClock, version } from "./board-host/helpers.ts";
import { composedAsk, composedSessions } from "./composed-session.ts";

// Showing a saved session picture in the composed session (docs/shell-seams.md, board protocol 1.5;
// threat model T-14 and T-16, Issue #92): the real picture store and the real file look over a real
// project folder, the real opener over a spawn that records, driven through the picture route and a
// board socket. The picture the route saved is shown by its number; a name swapped for a link
// after the save is refused; nothing of it reaches the agent or standard error.

const { project, start, remove } = composedSessions();
afterAll(remove);

const PNG = Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13]);

const openerFor = (platform: string, env: Record<string, string>, command: string) => {
  const spawned: { command: string; args: readonly string[] }[] = [];
  const spawn: DocumentSpawn = (used, args) => {
    spawned.push({ command: used, args });
    return {
      on: (event, listener) => {
        if (event === "exit") queueMicrotask(() => (listener as (code: number) => void)(0));
      },
      unref: () => undefined,
    };
  };
  const opener = createDocumentOpener({
    platform,
    env,
    report: () => undefined,
    clock: runtimeClock,
    exists: () => false,
    locate: (name) => (name === command ? `/usr/bin/${command}` : undefined),
    spawn,
  });
  return { opener, spawned };
};

/** An ask, its board socket, and a way to save a picture through the route as the shell does. */
const open = async (askId: string, run: Awaited<ReturnType<typeof start>>) => {
  const asked = await run.call("ask", composedAsk(askId));
  const link = new URL(asked.board);
  const port = Number(link.port);
  const token = link.searchParams.get("t") ?? "";
  const board = await connectBoard(port, askId, token);
  const save = async () => {
    const response = await fetch(`http://127.0.0.1:${port}${picturePath(askId)}`, {
      method: "POST",
      headers: {
        Origin: `http://127.0.0.1:${port}`,
        "Content-Type": "image/png",
        [PICTURE_TOKEN_HEADER]: token,
      },
      body: PNG,
    });
    return {
      status: response.status,
      body: (await response.json()) as { path: string; reveal?: { key: number; as: string } },
    };
  };
  return { asked, board, save };
};

describe("a saved picture is shown by its number, by the opener the platform has", () => {
  test("Linux with a desktop: the route offers the folder, and the request opens .askstage/media, not the picture", async () => {
    const { opener, spawned } = openerFor("linux", { DISPLAY: ":0" }, "xdg-open");
    const run = await start({}, undefined, undefined, undefined, { documentOpener: opener });
    const { board, save } = await open("reveal-linux-x7k2", run);
    const saved = await save();
    expect(saved.status).toBe(201);
    expect(saved.body.path.startsWith(`${MEDIA_FOLDER}/`)).toBe(true);
    expect(saved.body.reveal).toEqual({ key: 1, as: "folder" });
    await board.send({ version, type: "reveal", id: 1, picture: 1 });
    expect(await board.next()).toMatchObject({ type: "done", id: 1 });
    expect(spawned).toEqual([
      { command: "/usr/bin/xdg-open", args: [join(realpathSync(project), MEDIA_FOLDER)] },
    ]);
  });

  test("macOS: open -R and the picture's absolute path under the real project root", async () => {
    const { opener, spawned } = openerFor("darwin", {}, "open");
    const run = await start({}, undefined, undefined, undefined, { documentOpener: opener });
    const { board, save } = await open("reveal-macos-x7k2", run);
    const saved = await save();
    expect(saved.body.reveal).toEqual({ key: 1, as: "file" });
    await board.send({ version, type: "reveal", id: 1, picture: 1 });
    expect(await board.next()).toMatchObject({ type: "done", id: 1 });
    expect(spawned).toEqual([
      {
        command: "/usr/bin/open",
        args: ["-R", join(realpathSync(project), saved.body.path)],
      },
    ]);
  });

  test("WSL: the route offers nothing, and a request is refused, with nothing started", async () => {
    const { opener, spawned } = openerFor(
      "linux",
      { WSL_DISTRO_NAME: "Ubuntu", DISPLAY: ":0" },
      "xdg-open",
    );
    const run = await start({}, undefined, undefined, undefined, { documentOpener: opener });
    const { board, save } = await open("reveal-wsl-x7k2", run);
    const saved = await save();
    expect(saved.body.reveal).toBeUndefined();
    await board.send({ version, type: "reveal", id: 1, picture: 1 });
    expect(await board.next()).toMatchObject({ type: "refused", id: 1, reason: "no-opener" });
    expect(spawned).toEqual([]);
  });

  test("a closed ask still shows its saved picture: the closing screen's Report a bug path", async () => {
    const { opener, spawned } = openerFor("darwin", {}, "open");
    const run = await start({}, undefined, undefined, undefined, { documentOpener: opener });
    const { board, save } = await open("reveal-closed-x7k2", run);
    const { body } = await save();
    await board.send({ version, type: "close", id: 1 });
    expect(await board.next()).toMatchObject({ type: "done", id: 1 });
    await board.send({ version, type: "reveal", id: 2, picture: 1 });
    // The state and the `closed` message of the close come first; the answer to the request is the one with its id.
    let answer = (await board.next()) as { type: string; id?: number };
    while (answer.id !== 2) answer = (await board.next()) as { type: string; id?: number };
    expect(answer).toMatchObject({ type: "done", id: 2 });
    expect(spawned).toEqual([
      { command: "/usr/bin/open", args: ["-R", join(realpathSync(project), body.path)] },
    ]);
  });

  test("a number the route did not give is refused as unknown-picture", async () => {
    const { opener, spawned } = openerFor("darwin", {}, "open");
    const run = await start({}, undefined, undefined, undefined, { documentOpener: opener });
    const { board, save } = await open("reveal-unknown-x7k2", run);
    await save();
    await board.send({ version, type: "reveal", id: 1, picture: 2 });
    expect(await board.next()).toMatchObject({
      type: "refused",
      id: 1,
      reason: "unknown-picture",
    });
    expect(spawned).toEqual([]);
  });
});

describe("T-14: the file is looked at again, as it is now", () => {
  test("a picture removed, or swapped for a symbolic link after the save, is refused, and nothing starts", async () => {
    const { opener, spawned } = openerFor("darwin", {}, "open");
    const run = await start({}, undefined, undefined, undefined, { documentOpener: opener });
    const { board, save } = await open("reveal-swap-x7k2", run);
    const { body } = await save();
    const file = join(realpathSync(project), body.path);
    const kept = `${file}.kept`;
    renameSync(file, kept);
    try {
      await board.send({ version, type: "reveal", id: 1, picture: 1 });
      expect(await board.next()).toMatchObject({
        type: "refused",
        id: 1,
        reason: "picture-missing",
      });
      symlinkSync(kept, file);
      await board.send({ version, type: "reveal", id: 2, picture: 1 });
      expect(await board.next()).toMatchObject({
        type: "refused",
        id: 2,
        reason: "picture-missing",
      });
      expect(spawned).toEqual([]);
    } finally {
      rmSync(file, { force: true });
      rmSync(kept, { force: true });
    }
  });
});

describe("S-2: a failed showing is reported on its own line, with no path", () => {
  test("the real opener's failure writes `showing a saved picture failed`, never the linked-file line or a path", async () => {
    const stubs = mkdtempSync(join(tmpdir(), "askstage-stubs-"));
    try {
      writeFileSync(join(stubs, "xdg-open"), "#!/bin/sh\nexit 1\n");
      chmodSync(join(stubs, "xdg-open"), 0o755);
      const run = await start(
        { DISPLAY: ":0", PATH: `${stubs}:/usr/bin:/bin` },
        undefined,
        undefined,
        undefined,
        { platform: "linux" },
      );
      const { board, save } = await open("reveal-stderr-x7k2", run);
      const { body } = await save();
      expect(body.reveal).toEqual({ key: 1, as: "folder" });
      await board.send({ version, type: "reveal", id: 1, picture: 1 });
      expect(await board.next()).toMatchObject({ type: "refused", id: 1, reason: "open-failed" });
      const written = run.stderr.join("\n");
      expect(run.stderr).toContain(
        "askstage: showing a saved picture failed: OpenerFailedError (OPENER_FAILED)",
      );
      expect(written).not.toContain("linked file");
      expect(written).not.toContain(realpathSync(project));
      expect(written).not.toContain(body.path);
    } finally {
      rmSync(stubs, { recursive: true, force: true });
    }
  });
});

describe("T-13: nothing of showing a picture reaches the agent", () => {
  test("a saved picture and its showing change no tool result, and write nothing to standard error", async () => {
    const { opener } = openerFor("darwin", {}, "open");
    const run = await start({}, undefined, undefined, undefined, { documentOpener: opener });
    const { asked, board, save } = await open("reveal-quiet-x7k2", run);
    const collect = () =>
      run.call("collect", { asks: [{ askId: asked.askId, after: asked.cursor }] });
    const fetch = () => run.call("fetch", { askId: asked.askId, questionId: "database" });
    const before = JSON.stringify([await collect(), await fetch()]);
    const { body } = await save();
    await board.send({ version, type: "reveal", id: 1, picture: 1 });
    expect(await board.next()).toMatchObject({ type: "done", id: 1 });
    const after = JSON.stringify([await collect(), await fetch()]);
    expect(after).toBe(before);
    for (const text of [body.path, realpathSync(project), "media"]) {
      expect(after).not.toContain(text);
      expect(run.stderr.join("\n")).not.toContain(text);
    }
  });
});
