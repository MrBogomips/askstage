import { afterAll, describe, expect, test } from "bun:test";
import {
  chmodSync,
  existsSync,
  lstatSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  realpathSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { configFiles } from "../src/config-files.ts";
import { ensureProjectFolders } from "../src/project-folders.ts";

// The project folders at a session's first ask, on real temporary folders.

const root = realpathSync(mkdtempSync(join(tmpdir(), "askstage-project-folders-")));
afterAll(() => {
  for (const name of readdirSync(root)) chmodSync(join(root, name), 0o700);
  rmSync(root, { recursive: true, force: true });
});

let count = 0;
const freshProject = (): string => {
  count += 1;
  const project = join(root, `project-${count}`);
  mkdirSync(project, { mode: 0o700 });
  return project;
};

const GITIGNORE = "snapshots/\nmedia/\n";
const asRoot = process.getuid?.() === 0;

describe("the project folders", () => {
  test("a fresh project gets .askstage with its two folders and its .gitignore", async () => {
    const project = freshProject();
    expect(await ensureProjectFolders(project)).toEqual({
      kind: "ready",
      created: [".askstage", ".askstage/snapshots", ".askstage/media", ".askstage/.gitignore"],
    });
    expect(readdirSync(join(project, ".askstage")).sort()).toEqual([
      ".gitignore",
      "media",
      "snapshots",
    ]);
    expect(readFileSync(join(project, ".askstage/.gitignore"), "utf8")).toBe(GITIGNORE);
    expect(existsSync(join(project, ".askstage/patches"))).toBe(false);
  });

  test.each([
    ["one without snapshots/", "media/\n"],
    ["an empty one", ""],
    ["one with other lines", "*\n!snapshots/\n"],
  ])("an existing .gitignore is untouched: %s", async (_, text) => {
    const project = freshProject();
    mkdirSync(join(project, ".askstage"));
    writeFileSync(join(project, ".askstage/.gitignore"), text);
    const result = await ensureProjectFolders(project);
    expect(result).toEqual({
      kind: "ready",
      created: [".askstage/snapshots", ".askstage/media"],
    });
    expect(readFileSync(join(project, ".askstage/.gitignore"), "utf8")).toBe(text);
  });

  test("existing folders and what they hold are kept, and a second call creates nothing", async () => {
    const project = freshProject();
    mkdirSync(join(project, ".askstage/media"), { recursive: true });
    writeFileSync(join(project, ".askstage/media/shot.png"), "png");
    await ensureProjectFolders(project);
    expect(readFileSync(join(project, ".askstage/media/shot.png"), "utf8")).toBe("png");
    expect(await ensureProjectFolders(project)).toEqual({ kind: "ready", created: [] });
  });

  test("a .gitignore planted as a symlink is not followed", async () => {
    const project = freshProject();
    const victim = join(root, `victim-${count}.txt`);
    writeFileSync(victim, "untouched");
    mkdirSync(join(project, ".askstage"));
    symlinkSync(victim, join(project, ".askstage/.gitignore"));
    await ensureProjectFolders(project);
    expect(readFileSync(victim, "utf8")).toBe("untouched");
    expect(lstatSync(join(project, ".askstage/.gitignore")).isSymbolicLink()).toBe(true);
  });

  test("a .askstage that is a symlink out of the project is refused, creating nothing", async () => {
    const project = freshProject();
    const outside = join(root, `outside-${count}`);
    mkdirSync(outside);
    symlinkSync(outside, join(project, ".askstage"));
    expect(await ensureProjectFolders(project)).toEqual({
      kind: "failed",
      path: join(project, ".askstage"),
      code: "ENOTDIR",
    });
    expect(readdirSync(outside)).toEqual([]);
  });

  test.skipIf(asRoot)("a read-only project root reports a failure, naming the path", async () => {
    const project = freshProject();
    chmodSync(project, 0o500);
    const result = await ensureProjectFolders(project);
    chmodSync(project, 0o700);
    expect(result).toEqual({ kind: "failed", path: join(project, ".askstage"), code: "EACCES" });
    expect(readdirSync(project)).toEqual([]);
  });

  test.skipIf(asRoot)(
    "a read-only .askstage reports the .gitignore it could not write",
    async () => {
      const project = freshProject();
      for (const folder of ["snapshots", "media"]) {
        mkdirSync(join(project, ".askstage", folder), { recursive: true });
      }
      chmodSync(join(project, ".askstage"), 0o500);
      const result = await ensureProjectFolders(project);
      chmodSync(join(project, ".askstage"), 0o700);
      expect(result).toEqual({
        kind: "failed",
        path: join(project, ".askstage/.gitignore"),
        code: "EACCES",
      });
    },
  );

  test("a project root that does not exist is not created", async () => {
    const missing = join(root, "missing-project");
    expect(await ensureProjectFolders(missing)).toEqual({
      kind: "failed",
      path: join(missing, ".askstage"),
      code: "ENOENT",
    });
    expect(existsSync(missing)).toBe(false);
  });

  test("nothing is created without a project root", async () => {
    expect(await ensureProjectFolders(undefined)).toEqual({ kind: "no-project" });
  });
});

describe("the adapter", () => {
  test("creates the folders under the real path of CLAUDE_PROJECT_DIR", async () => {
    const project = freshProject();
    const linked = join(root, `linked-${count}`);
    symlinkSync(project, linked);
    const files = configFiles({ env: { CLAUDE_PROJECT_DIR: linked } });
    expect(await files.ensureProjectFolders()).toMatchObject({ kind: "ready" });
    expect(readFileSync(join(project, ".askstage/.gitignore"), "utf8")).toBe(GITIGNORE);
    expect(lstatSync(linked).isSymbolicLink()).toBe(true);
  });

  test("creates nothing without CLAUDE_PROJECT_DIR", async () => {
    const files = configFiles({ env: { HOME: freshProject() } });
    expect(await files.ensureProjectFolders()).toEqual({ kind: "no-project" });
  });
});
