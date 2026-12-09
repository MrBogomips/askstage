import { afterAll, describe, expect, test } from "bun:test";
import {
  existsSync,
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
import { basename, dirname, join } from "node:path";
import { ASKSTAGE_GITIGNORE } from "@askstage/contract";
import { type SnapshotData, SnapshotWriteError } from "../src/core/index.ts";
import { composePictures, composeSnapshots } from "../src/snapshot-composition.ts";
import { snapshotData } from "./snapshot/data.ts";

// Snapshots as the session process composes them: the unit's writer over the real path of
// CLAUDE_PROJECT_DIR, with `ensureProjectFolders` as its preparer, on real temporary projects: the
// Snapshot folder, no Snapshot without a project root, ignored by git by default, and never outside
// the project.

const root = realpathSync(mkdtempSync(join(tmpdir(), "askstage-snapshot-composition-")));
afterAll(() => {
  rmSync(root, { recursive: true, force: true });
});

const data = snapshotData;
const GITIGNORE = `${ASKSTAGE_GITIGNORE.join("\n")}\n`;

let count = 0;
const fresh = (what: string): string => {
  count += 1;
  const folder = join(root, `${what}-${count}`);
  mkdirSync(folder);
  return folder;
};

const git = (project: string, ...args: string[]): string => {
  const run = Bun.spawnSync(["git", "-C", project, ...args], { env: { PATH: process.env.PATH } });
  if (run.exitCode !== 0) throw new Error(`git ${args.join(" ")}: ${run.stderr.toString()}`);
  return run.stdout.toString();
};

/** A fresh git repository with one commit, so that `git status` reads it as a project. */
const repository = (): string => {
  const project = fresh("project");
  git(project, "init", "--quiet");
  writeFileSync(join(project, "README.md"), "A project.\n");
  git(project, "add", "README.md");
  git(
    project,
    "-c",
    "user.name=Paola Greco",
    "-c",
    "user.email=p@example.com",
    "commit",
    "-qm",
    "init",
  );
  return project;
};

/** Untracked files as `git status` lists them, one by one. */
const untracked = (project: string): string[] =>
  git(project, "status", "--porcelain", "--untracked-files=all").split("\n").filter(Boolean);

const composed = (env: Readonly<Record<string, string>>, folder?: () => string) => {
  const lines: string[] = [];
  const { snapshots } = composeSnapshots({ env, stderr: (line) => lines.push(line) }, folder);
  if (snapshots === undefined) throw new Error("no Snapshot ports");
  return { lines, writer: snapshots.writer };
};

const rejection = async (promise: Promise<unknown>): Promise<unknown> => {
  try {
    await promise;
  } catch (error) {
    return error;
  }
  throw new Error("the Snapshot was written");
};

describe("the Snapshot folder, prepared by the project folders", () => {
  test("the first Snapshot of a project creates .askstage/, its folders and its .gitignore", async () => {
    const project = fresh("project");
    const { writer, lines } = composed({ CLAUDE_PROJECT_DIR: project });
    const { path } = await writer.write(data);
    expect(dirname(path)).toBe(join(project, ".askstage", "snapshots"));
    expect(readdirSync(join(project, ".askstage")).sort()).toEqual([
      ".gitignore",
      "media",
      "snapshots",
    ]);
    expect(readFileSync(join(project, ".askstage", ".gitignore"), "utf8")).toBe(GITIGNORE);
    expect(JSON.parse(readFileSync(path, "utf8"))).toEqual(data);
    expect(lines).toEqual([]);
  });

  test("the folder in effect, read at each Snapshot, takes the file", async () => {
    const project = fresh("project");
    mkdirSync(join(project, "docs", "snaps"), { recursive: true });
    const { writer } = composed({ CLAUDE_PROJECT_DIR: project }, () => "docs/snaps");
    const { path } = await writer.write(data);
    expect(dirname(path)).toBe(join(project, "docs", "snaps"));
    expect(readdirSync(join(project, ".askstage", "snapshots"))).toEqual([]);
  });

  test("git status does not show the Snapshot under the .gitignore it created", async () => {
    const project = repository();
    const { writer } = composed({ CLAUDE_PROJECT_DIR: project });
    const { path } = await writer.write(data);
    expect(existsSync(path)).toBe(true);
    expect(untracked(project)).toEqual(["?? .askstage/.gitignore"]);
  });

  test("an existing .gitignore without snapshots/ is unchanged, and git status shows the Snapshot", async () => {
    const project = repository();
    mkdirSync(join(project, ".askstage"));
    writeFileSync(join(project, ".askstage", ".gitignore"), "media/\n");
    const { writer } = composed({ CLAUDE_PROJECT_DIR: project });
    const { path } = await writer.write(data);
    expect(readFileSync(join(project, ".askstage", ".gitignore"), "utf8")).toBe("media/\n");
    expect(untracked(project)).toEqual([
      "?? .askstage/.gitignore",
      `?? .askstage/snapshots/${basename(path)}`,
    ]);
  });

  test("snapshots linked out of the project is refused naming the folder, writing nothing outside", async () => {
    const project = fresh("project");
    const outside = fresh("outside");
    mkdirSync(join(project, ".askstage"));
    symlinkSync(outside, join(project, ".askstage", "snapshots"));
    const { writer, lines } = composed({ CLAUDE_PROJECT_DIR: project });
    const folder = join(project, ".askstage", "snapshots");
    expect(await rejection(writer.write(data))).toMatchObject({ code: "outside-project", folder });
    expect(readdirSync(outside)).toEqual([]);
    expect(lines).toEqual([`askstage: no Snapshot written to ${folder}: outside-project`]);
  });

  test(".askstage linked out of the project is refused by the preparation, naming the Snapshot folder", async () => {
    const project = fresh("project");
    const outside = fresh("outside");
    symlinkSync(outside, join(project, ".askstage"));
    const { writer } = composed({ CLAUDE_PROJECT_DIR: project });
    expect(await rejection(writer.write(data))).toMatchObject({
      code: "ENOTDIR",
      folder: join(project, ".askstage", "snapshots"),
    });
    expect(readdirSync(outside)).toEqual([]);
  });

  test("a subagent's ask whose root is a worktree still writes under the session project root", async () => {
    const project = fresh("project");
    const worktree = fresh("worktree");
    const subagent: SnapshotData = {
      ...data,
      asked: {
        origin: {
          label: "Subagent Explore",
          cwd: worktree,
          root: worktree,
          directory: ".",
          branch: "explore-checkout",
          worktree: basename(worktree),
        },
      },
    };
    const { writer } = composed({ CLAUDE_PROJECT_DIR: project });
    const { path } = await writer.write(subagent);
    expect(dirname(path)).toBe(join(project, ".askstage", "snapshots"));
    expect(readdirSync(worktree)).toEqual([]);
  });
});

describe("the session project root", () => {
  test("the files take the real path of CLAUDE_PROJECT_DIR, a link to the project included", async () => {
    const project = fresh("project");
    const linked = join(root, `linked-${count}`);
    symlinkSync(project, linked);
    const { writer } = composed({ CLAUDE_PROJECT_DIR: linked });
    const { path } = await writer.write(data);
    expect(dirname(path)).toBe(join(project, ".askstage", "snapshots"));
  });

  test("without CLAUDE_PROJECT_DIR a Snapshot is refused, and the working folder stays as it is", async () => {
    const working = fresh("working");
    const before = process.cwd();
    const { writer, lines } = composed({});
    let error: unknown;
    try {
      process.chdir(working);
      error = await rejection(writer.write(data));
    } finally {
      process.chdir(before);
    }
    expect(error).toBeInstanceOf(SnapshotWriteError);
    expect(error).toMatchObject({ code: "no-project-root", variable: "CLAUDE_PROJECT_DIR" });
    expect(readdirSync(working)).toEqual([]);
    expect(lines).toEqual([
      "askstage: no Snapshot without a session project root: CLAUDE_PROJECT_DIR is not set",
    ]);
  });

  test("a relative CLAUDE_PROJECT_DIR is no project root either", async () => {
    const { writer } = composed({ CLAUDE_PROJECT_DIR: "." });
    expect(await rejection(writer.write(data))).toMatchObject({ code: "no-project-root" });
  });

  test("nothing is read or created until a Snapshot is taken", () => {
    const project = fresh("project");
    composed({ CLAUDE_PROJECT_DIR: project });
    expect(readdirSync(project)).toEqual([]);
  });
});

describe("the session pictures, composed the same way", () => {
  const PNG = Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1]);

  test("the first picture of a project creates .askstage/ and lands, ignored by git, in media", async () => {
    const project = repository();
    const lines: string[] = [];
    const pictures = composePictures({
      env: { CLAUDE_PROJECT_DIR: project },
      stderr: (line) => lines.push(line),
    });
    const saved = await pictures.save("offer-k3x9", PNG);
    if (saved.kind !== "saved") throw new Error(`not saved: ${saved.kind}`);
    expect(saved.path.startsWith(".askstage/media/offer-k3x9-")).toBe(true);
    expect(new Uint8Array(readFileSync(join(project, saved.path)))).toEqual(PNG);
    expect(untracked(project)).toEqual(["?? .askstage/.gitignore"]);
    expect(lines).toEqual([]);
  });

  test("without CLAUDE_PROJECT_DIR a picture is not saved, in one line", async () => {
    const lines: string[] = [];
    const pictures = composePictures({ env: {}, stderr: (line) => lines.push(line) });
    expect(await pictures.save("offer-k3x9", PNG)).toEqual({ kind: "failed" });
    expect(lines).toEqual([
      "askstage: no picture without a session project root: CLAUDE_PROJECT_DIR is not set",
    ]);
  });
});

describe("showing a saved picture: the look at the file again (threat model, T-14, Issue #92)", () => {
  const PNG = Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1]);
  const ASK = "offer-k3x9";

  const saved = async () => {
    const project = fresh("reveal");
    const pictures = composePictures({ env: { CLAUDE_PROJECT_DIR: project }, stderr: () => {} });
    const one = await pictures.save(ASK, PNG);
    if (one.kind !== "saved") throw new Error(`not saved: ${one.kind}`);
    return { project, pictures, one, file: join(realpathSync(project), one.path) };
  };

  test("a picture this run saved is found at its absolute path under .askstage/media", async () => {
    const { pictures, one, file } = await saved();
    expect(pictures.locate(ASK, one.key)).toEqual({ kind: "found", path: file });
    expect(file).toContain("/.askstage/media/");
  });

  test("a number the run did not give, or another ask's, is unknown, whatever is on disk", async () => {
    const { pictures, one } = await saved();
    expect(pictures.locate(ASK, one.key + 1)).toEqual({ kind: "unknown" });
    expect(pictures.locate("other-ask-m2p4", one.key)).toEqual({ kind: "unknown" });
    expect(pictures.locate(ASK, 0)).toEqual({ kind: "unknown" });
  });

  test("a picture removed is missing", async () => {
    const { pictures, one, file } = await saved();
    rmSync(file);
    expect(pictures.locate(ASK, one.key)).toEqual({ kind: "missing" });
  });

  test("a picture replaced by a symbolic link, to a file or out of the project, is missing", async () => {
    const { pictures, one, file } = await saved();
    const outside = join(fresh("elsewhere"), "other.png");
    writeFileSync(outside, PNG);
    rmSync(file);
    symlinkSync(outside, file);
    expect(pictures.locate(ASK, one.key)).toEqual({ kind: "missing" });
  });

  test("a picture replaced by a folder is missing", async () => {
    const { pictures, one, file } = await saved();
    rmSync(file);
    mkdirSync(file);
    expect(pictures.locate(ASK, one.key)).toEqual({ kind: "missing" });
  });

  test("a media folder replaced by a link out of the project is missing", async () => {
    const { project, pictures, one } = await saved();
    const elsewhere = fresh("elsewhere");
    writeFileSync(join(elsewhere, basename(one.path)), PNG);
    const media = join(realpathSync(project), ".askstage", "media");
    rmSync(media, { recursive: true });
    symlinkSync(elsewhere, media);
    expect(pictures.locate(ASK, one.key)).toEqual({ kind: "missing" });
  });

  test("without a session project root nothing was saved, so nothing is found", () => {
    const pictures = composePictures({ env: {}, stderr: () => {} });
    expect(pictures.locate(ASK, 1)).toEqual({ kind: "unknown" });
  });
});
