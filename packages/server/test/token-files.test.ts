import { afterAll, describe, expect, test } from "bun:test";
import {
  chmodSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  realpathSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { openConfigFile } from "../src/config-files.ts";
import {
  MAX_TOKEN_FILE_BYTES,
  readTokenFiles,
  resolveTokenPaths,
  tokenLook,
} from "../src/token-files.ts";

// Reading the token override files, on real temporary folders: the per-user file and the
// project's, at most 64 KiB each, never written, and named when they cannot be used. Every test
// passes its own environment, never the developer's.

const root = realpathSync(mkdtempSync(join(tmpdir(), "askstage-token-files-")));
afterAll(() => {
  rmSync(root, { recursive: true, force: true });
});

let count = 0;
/** A fresh folder of mode 0700 holding `tokens.json` with `text`, unless `text` is undefined. */
const folderWith = (text?: string): { folder: string; file: string } => {
  count += 1;
  const folder = join(root, `case-${count}`);
  mkdirSync(folder, { mode: 0o700 });
  const file = join(folder, "tokens.json");
  if (text !== undefined) writeFileSync(file, text, { mode: 0o600 });
  return { folder, file };
};

const asRoot = process.getuid?.() === 0;
const TEXT = '{"tokens": {"radius-control": "4px"}}\n';
const WHOLE = "so all of it was ignored.";

describe("the paths", () => {
  test("the user file is under XDG_CONFIG_HOME when it is absolute, else under HOME/.config", async () => {
    expect(await resolveTokenPaths({ XDG_CONFIG_HOME: "/xdg", HOME: "/home/p" })).toEqual({
      user: "/xdg/askstage/tokens.json",
    });
    expect(await resolveTokenPaths({ HOME: "/home/p" })).toEqual({
      user: "/home/p/.config/askstage/tokens.json",
    });
  });

  test("a relative XDG_CONFIG_HOME is ignored, as the specification says", async () => {
    expect(await resolveTokenPaths({ XDG_CONFIG_HOME: "rel/config", HOME: "/home/p" })).toEqual({
      user: "/home/p/.config/askstage/tokens.json",
    });
    expect(await resolveTokenPaths({ XDG_CONFIG_HOME: "rel/config", HOME: "home" })).toEqual({});
  });

  test("the project file is under the real path of CLAUDE_PROJECT_DIR", async () => {
    const { folder } = folderWith();
    const link = join(root, `link-${count}`);
    symlinkSync(folder, link);
    expect(await resolveTokenPaths({ CLAUDE_PROJECT_DIR: link })).toEqual({
      project: join(folder, ".askstage", "tokens.json"),
    });
  });

  test("no project file without CLAUDE_PROJECT_DIR or with a relative one", async () => {
    expect(await resolveTokenPaths({})).toEqual({});
    expect(await resolveTokenPaths({ CLAUDE_PROJECT_DIR: "project" })).toEqual({});
  });
});

describe("a token file", () => {
  test("absent: nothing and no diagnostic, for each file", async () => {
    const absent = folderWith().file;
    expect(
      await readTokenFiles({ user: absent, project: join(root, "nowhere", "t.json") }),
    ).toEqual({
      problems: [],
    });
  });

  test("no path at all reads as nothing", async () => {
    expect(await readTokenFiles({})).toEqual({ problems: [] });
  });

  test("a regular file gives its text, each file under its own name", async () => {
    const user = folderWith(TEXT).file;
    const project = folderWith('{"dark": {}}').file;
    expect(await readTokenFiles({ user, project })).toEqual({
      user: TEXT,
      project: '{"dark": {}}',
      problems: [],
    });
  });

  test("a symbolic link is read through", async () => {
    const target = folderWith(TEXT).file;
    const { file } = folderWith();
    symlinkSync(target, file);
    expect(await readTokenFiles({ user: file })).toEqual({ user: TEXT, problems: [] });
  });

  test("a file of exactly 64 KiB is read; one byte more is too large and is not read", async () => {
    expect(MAX_TOKEN_FILE_BYTES).toBe(65_536);
    const edge = folderWith(" ".repeat(65_536)).file;
    expect((await readTokenFiles({ user: edge })).user).toHaveLength(65_536);
    const large = folderWith(" ".repeat(65_537)).file;
    let reads = 0;
    const result = await readTokenFiles(
      { project: large },
      {
        open: async (path) => ({
          ...(await openConfigFile(path)),
          read: async () => {
            reads += 1;
            return new Uint8Array();
          },
        }),
      },
    );
    expect(reads).toBe(0);
    expect(result).toEqual({
      problems: [
        {
          level: "ignored",
          source: "project",
          path: "",
          message: `The file is larger than 64 KiB, ${WHOLE}`,
        },
      ],
    });
  });

  test.skipIf(asRoot)("a file the user cannot read is ignored whole and named", async () => {
    const { file } = folderWith(TEXT);
    chmodSync(file, 0o000);
    expect(await readTokenFiles({ user: file })).toEqual({
      problems: [
        {
          level: "ignored",
          source: "user",
          path: "",
          message: `The file could not be read, ${WHOLE}`,
        },
      ],
    });
  });

  test("a directory, or a file in a folder's place, is ignored whole and named", async () => {
    const asDirectory = folderWith().file;
    mkdirSync(asDirectory);
    const inFolder = join(folderWith(TEXT).file, "deeper.json");
    const result = await readTokenFiles({ user: asDirectory, project: inFolder });
    expect(result.user).toBeUndefined();
    expect(result.project).toBeUndefined();
    expect(result.problems.map(({ source, message }) => [source, message])).toEqual([
      ["user", `This is not a regular file, ${WHOLE}`],
      ["project", `The file could not be read, ${WHOLE}`],
    ]);
  });

  test("a named pipe in the file's place is ignored whole, and never opened", async () => {
    const { file } = folderWith();
    expect(Bun.spawnSync(["mkfifo", file]).exitCode).toBe(0);
    const result = await readTokenFiles({ user: file });
    expect(result.problems).toEqual([
      {
        level: "ignored",
        source: "user",
        path: "",
        message: `This is not a regular file, ${WHOLE}`,
      },
    ]);
  });

  test.each([
    ["group-writable", 0o620, "file"],
    ["world-writable", 0o602, "file"],
    ["in a world-writable folder", 0o600, "folder"],
  ] as const)(
    "a file others can write (%s) is ignored whole and named",
    async (_case, mode, what) => {
      const { folder, file } = folderWith(TEXT);
      chmodSync(file, mode);
      if (what === "folder") chmodSync(folder, 0o777);
      const result = await readTokenFiles({ project: file });
      expect(result).toEqual({
        problems: [
          {
            level: "ignored",
            source: "project",
            path: "",
            message: `Other users of this machine can write this file or its folder, ${WHOLE}`,
          },
        ],
      });
    },
  );

  test("a file in a folder the user owns with mode 0755 and 0644 is read", async () => {
    const { folder, file } = folderWith(TEXT);
    chmodSync(file, 0o644);
    chmodSync(folder, 0o755);
    expect(await readTokenFiles({ user: file })).toEqual({ user: TEXT, problems: [] });
  });

  test("one file's problem leaves the other's text", async () => {
    const good = folderWith(TEXT).file;
    const bad = folderWith(TEXT).file;
    chmodSync(bad, 0o666);
    const result = await readTokenFiles({ user: good, project: bad });
    expect(result.user).toBe(TEXT);
    expect(result.project).toBeUndefined();
    expect(result.problems).toHaveLength(1);
  });

  test("no message holds a path of the machine or a code", async () => {
    const bad = folderWith(TEXT).file;
    chmodSync(bad, 0o666);
    const big = folderWith(" ".repeat(70_000)).file;
    const result = await readTokenFiles({ user: big, project: bad });
    for (const problem of result.problems) {
      expect(problem.message).not.toContain(root);
      expect(problem.message).not.toMatch(/E[A-Z]{3,}/);
    }
  });

  test("never throws, whatever a call fails with", async () => {
    const { file } = folderWith(TEXT);
    const throwing = async (): Promise<never> => {
      throw "not even an error";
    };
    for (const io of [{ stat: throwing }, { open: throwing }, { realpath: throwing }]) {
      const result = await readTokenFiles({ user: file, project: file }, io);
      expect(result.user).toBeUndefined();
      expect(result.problems.length).toBeGreaterThan(0);
    }
  });

  test("never writes and never creates a folder", async () => {
    const { folder } = folderWith();
    const before = readdirSync(folder);
    await readTokenFiles({
      user: join(folder, "askstage", "tokens.json"),
      project: join(root, "no-such-project", ".askstage", "tokens.json"),
    });
    expect(readdirSync(folder)).toEqual(before);
    expect(existsSync(join(root, "no-such-project"))).toBe(false);
  });
});

describe("the look a connect asks for", () => {
  const checked = (calls: unknown[]) => (files: { user?: string; project?: string }) => {
    calls.push(files);
    return {
      look: {
        themes: [],
        colours: { dark: {}, light: {} },
        scalars: {},
        animation: true,
      },
      diagnostics: [],
    };
  };

  test("reads both files again at each call, hands their text to the check and builds the message", async () => {
    const home = folderWith().folder;
    const project = folderWith().folder;
    mkdirSync(join(project, ".askstage"), { mode: 0o700 });
    const file = join(project, ".askstage", "tokens.json");
    writeFileSync(file, '{"v": 1}', { mode: 0o600 });
    const calls: unknown[] = [];
    const look = tokenLook({ HOME: home, CLAUDE_PROJECT_DIR: project }, checked(calls));
    const first = await look();
    expect(first).toMatchObject({ type: "look", themes: [], animation: true, diagnostics: [] });
    writeFileSync(file, '{"v": 2}');
    await look();
    expect(calls).toEqual([{ project: '{"v": 1}' }, { project: '{"v": 2}' }]);
  });

  test("puts the problems of the files before the check's own diagnostics", async () => {
    const project = folderWith().folder;
    mkdirSync(join(project, ".askstage"), { mode: 0o700 });
    const file = join(project, ".askstage", "tokens.json");
    writeFileSync(file, TEXT, { mode: 0o666 });
    chmodSync(file, 0o666);
    const own = { level: "ignored" as const, source: "user" as const, path: "dark", message: "x" };
    const look = tokenLook({ CLAUDE_PROJECT_DIR: project }, () => ({
      look: { themes: [], colours: { dark: {}, light: {} }, scalars: {}, animation: true },
      diagnostics: [own],
    }));
    const message = await look();
    expect(message.diagnostics.map(({ source, path }) => [source, path])).toEqual([
      ["project", ""],
      ["user", "dark"],
    ]);
  });
});
