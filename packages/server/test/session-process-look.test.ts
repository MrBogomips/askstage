import { afterAll, describe, expect, test } from "bun:test";
import { chmodSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { BOARD_PROTOCOL_VERSION } from "@askstage/contract";
import { validateLook } from "@askstage/contract/validate";
import { lookFrom } from "@askstage/view/look";
import { type BoardSocket, openSocket } from "./board-host/helpers.ts";
import { composedAsk, composedSessions } from "./composed-session.ts";

// The token files in the composed session process: read at each connect from the user's folder and
// the project's, checked by the look's own function the entry point hands in, and sent to the
// board as the `look` message, with what was ignored and never a file's text.

const { project, start, remove } = composedSessions();
const configs = mkdtempSync(join(tmpdir(), "askstage-look-config-"));
afterAll(() => {
  remove();
  rmSync(configs, { recursive: true, force: true });
});

const version = BOARD_PROTOCOL_VERSION;
const ASK_ID = "look-check-r4k9";

// A file in a private folder, written with the modes asked for whatever the umask.
const write = (folder: string, name: string, text: string, mode = 0o600): string => {
  mkdirSync(folder, { recursive: true, mode: 0o700 });
  chmodSync(folder, 0o700);
  const file = join(folder, name);
  writeFileSync(file, text, { mode });
  chmodSync(file, mode);
  return file;
};
const projectFile = (text: string, mode?: number) =>
  write(join(project, ".askstage"), "tokens.json", text, mode);

let users = 0;
/** An XDG_CONFIG_HOME of its own, so that the developer's own file is never read. */
const userHome = (text?: string): string => {
  users += 1;
  const home = join(configs, `user-${users}`);
  mkdirSync(home, { recursive: true });
  if (text !== undefined) write(join(home, "askstage"), "tokens.json", text);
  return home;
};

const connect = async (board: string): Promise<BoardSocket> => {
  const link = new URL(board);
  const socket = await openSocket(Number(link.port), ASK_ID, { token: link.searchParams.get("t") });
  socket.send({ version, type: "connect", token: link.searchParams.get("t") });
  expect(await socket.next()).toMatchObject({ type: "board" });
  expect(await socket.next()).toMatchObject({ type: "state" });
  return socket;
};

const asked = async (run: Awaited<ReturnType<typeof start>>) => {
  const outcome = await run.call("ask", composedAsk(ASK_ID));
  return outcome.board as string;
};

const finish = async (run: Awaited<ReturnType<typeof start>>) => {
  run.emit("SIGTERM");
  await run.session.ended;
};

describe("the look message of a composed session", () => {
  test("a project file with one valid colour and one invalid value gives the colour and names the other's path", async () => {
    const file = projectFile(
      JSON.stringify({ tokens: { "space-1": "a secret wide gap" }, dark: { "ink-1": "#FFC107" } }),
    );
    const run = await start({ XDG_CONFIG_HOME: userHome() }, undefined, undefined, undefined, {
      checkTokens: lookFrom,
    });
    try {
      const socket = await connect(await asked(run));
      const message = await socket.next();
      expect(validateLook(message).ok).toBe(true);
      expect(message).toMatchObject({
        type: "look",
        themes: [],
        colours: { dark: { "ink-1": "#FFC107" }, light: {} },
        scalars: {},
        animation: true,
      });
      const { diagnostics } = message as { diagnostics: { source: string; path: string }[] };
      expect(diagnostics.map(({ source, path }) => [source, path])).toEqual([
        ["project", "tokens.space-1"],
      ]);
      const text = JSON.stringify(message);
      expect(text).not.toContain("secret");
      expect(text).not.toContain(project);
      expect(text).not.toContain("tokens.json");
      expect(run.stderr.join("\n")).not.toContain("secret");
    } finally {
      await finish(run);
      rmSync(file);
    }
  });

  test("the project file wins over the user's, key by key", async () => {
    const file = projectFile(JSON.stringify({ tokens: { "radius-control": "4px" } }));
    const home = userHome(
      JSON.stringify({ tokens: { "radius-control": "9px", "radius-panel": "10px" } }),
    );
    const run = await start({ XDG_CONFIG_HOME: home }, undefined, undefined, undefined, {
      checkTokens: lookFrom,
    });
    try {
      const socket = await connect(await asked(run));
      expect(await socket.next()).toMatchObject({
        scalars: { "radius-control": "4px", "radius-panel": "10px" },
        diagnostics: [],
      });
    } finally {
      await finish(run);
      rmSync(file);
    }
  });

  test("an edited file applies on the next connect", async () => {
    const file = projectFile(JSON.stringify({ tokens: { "radius-control": "4px" } }));
    const run = await start({ XDG_CONFIG_HOME: userHome() }, undefined, undefined, undefined, {
      checkTokens: lookFrom,
    });
    try {
      const board = await asked(run);
      const first = await connect(board);
      expect(await first.next()).toMatchObject({ scalars: { "radius-control": "4px" } });
      writeFileSync(file, JSON.stringify({ tokens: { "radius-control": "12px" } }));
      const second = await connect(board);
      expect(await second.next()).toMatchObject({ scalars: { "radius-control": "12px" } });
    } finally {
      await finish(run);
      rmSync(file);
    }
  });

  test("a file others can write is ignored whole and named, and carries no value", async () => {
    const file = projectFile(JSON.stringify({ tokens: { "radius-control": "4px" } }), 0o666);
    const run = await start({ XDG_CONFIG_HOME: userHome() }, undefined, undefined, undefined, {
      checkTokens: lookFrom,
    });
    try {
      const socket = await connect(await asked(run));
      const message = (await socket.next()) as { scalars: object; diagnostics: unknown[] };
      expect(message.scalars).toEqual({});
      expect(message.diagnostics).toEqual([
        {
          source: "project",
          path: "",
          message:
            "Other users of this machine can write this file or its folder, so all of it was ignored.",
        },
      ]);
    } finally {
      await finish(run);
      rmSync(file);
    }
  });

  test("no files give the defaults, with nothing named", async () => {
    const run = await start({ XDG_CONFIG_HOME: userHome() }, undefined, undefined, undefined, {
      checkTokens: lookFrom,
    });
    try {
      const socket = await connect(await asked(run));
      expect(await socket.next()).toEqual({
        version,
        type: "look",
        themes: [],
        colours: { dark: {}, light: {} },
        scalars: {},
        animation: true,
        diagnostics: [],
      });
    } finally {
      await finish(run);
    }
  });

  test("without the check the entry point hands in, no look is sent", async () => {
    const run = await start({ XDG_CONFIG_HOME: userHome() });
    try {
      const socket = await connect(await asked(run));
      await Bun.sleep(80);
      expect(socket.types).not.toContain("look");
    } finally {
      await finish(run);
    }
  });
});
