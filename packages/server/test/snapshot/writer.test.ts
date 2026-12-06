import { afterAll, describe, expect, test } from "bun:test";
import {
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  realpathSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { link, open, unlink } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { SNAPSHOT_NAME_PATTERN } from "@askstage/contract";
import { type Randomness, SnapshotWriteError } from "../../src/core/index.ts";
import type { SnapshotFileSystem } from "../../src/snapshot/file-system.ts";
import type { FolderResult } from "../../src/snapshot/files.ts";
import { createSnapshotWriter, type SnapshotWriterOptions } from "../../src/snapshot/index.ts";
import { snapshotData as data } from "./data.ts";

// The Snapshot's file: the data as JSON, written by the file side into the Snapshot folder. On real
// temporary projects, with a fake preparer; the entry point's wiring, with `ensureProjectFolders`,
// is tested in `snapshot-composition.test.ts`.

const root = realpathSync(mkdtempSync(join(tmpdir(), "askstage-snapshot-writer-")));
afterAll(() => {
  rmSync(root, { recursive: true, force: true });
});

const SNAPSHOT_FOLDER = ".askstage/snapshots";
const NAME = new RegExp(SNAPSHOT_NAME_PATTERN);

let count = 0;
const fresh = (what: string): string => {
  count += 1;
  const folder = join(root, `${what}-${count}`);
  mkdirSync(folder);
  return folder;
};

const random: Randomness = { bytes: (n) => crypto.getRandomValues(new Uint8Array(n)) };

/** A preparer that creates `.askstage/snapshots` when missing, as the entry point's does, and records its calls. */
const creating =
  (calls: string[]) =>
  async (projectRoot: string): Promise<FolderResult> => {
    calls.push(projectRoot);
    mkdirSync(join(projectRoot, SNAPSHOT_FOLDER), { recursive: true });
    return { kind: "ready", created: [] };
  };

type Setup = {
  readonly lines: string[];
  readonly prepared: string[];
  readonly options: SnapshotWriterOptions;
};

const setup = (
  projectRoot: string | undefined,
  more: Partial<SnapshotWriterOptions> = {},
): Setup => {
  const lines: string[] = [];
  const prepared: string[] = [];
  return {
    lines,
    prepared,
    options: {
      projectRoot,
      folder: SNAPSHOT_FOLDER,
      prepareFolders: creating(prepared),
      randomness: random,
      report: (line) => lines.push(line),
      ...more,
    },
  };
};

const rejection = async (promise: Promise<unknown>): Promise<unknown> => {
  try {
    await promise;
  } catch (error) {
    return error;
  }
  throw new Error("the Snapshot was written");
};

describe("the Snapshot's file", () => {
  test("is the data as indented JSON with a final newline, in the Snapshot folder", async () => {
    const project = fresh("project");
    const { options, lines, prepared } = setup(project);
    const { path } = await createSnapshotWriter(options).write(data);
    expect(dirname(path)).toBe(join(project, SNAPSHOT_FOLDER));
    const name = path.slice(dirname(path).length + 1);
    expect(name).toMatch(NAME);
    expect(name.startsWith(`${data.ask.askId}-20261031T161205Z-`)).toBe(true);
    expect(name.endsWith(".json")).toBe(true);
    const text = readFileSync(path, "utf8");
    expect(text).toBe(`${JSON.stringify(data, null, 2)}\n`);
    expect(JSON.parse(text)).toEqual(data);
    expect(prepared).toEqual([project]);
    expect(lines).toEqual([]);
  });

  test("holds the agent's content as JSON text, never as markup the file would run", async () => {
    const project = fresh("project");
    const { options } = setup(project);
    const hostile = {
      ...data,
      ask: {
        ...data.ask,
        document: {
          ...data.ask.document,
          title: "</script><script>alert(1)</script>",
        },
      },
    };
    const { path } = await createSnapshotWriter(options).write(hostile);
    const text = readFileSync(path, "utf8");
    expect(path.endsWith(".json")).toBe(true);
    expect(JSON.parse(text).ask.document.title).toBe("</script><script>alert(1)</script>");
  });

  test("the same data gives the same bytes under another name each time", async () => {
    const project = fresh("project");
    const { options } = setup(project);
    const writer = createSnapshotWriter(options);
    const first = await writer.write(data);
    const second = await writer.write(data);
    expect(second.path).not.toBe(first.path);
    expect(readFileSync(second.path, "utf8")).toBe(readFileSync(first.path, "utf8"));
    expect(readdirSync(join(project, SNAPSHOT_FOLDER))).toHaveLength(2);
  });

  test("a Snapshot of an ask whose ID is not well formed is refused with a RangeError, writing nothing", async () => {
    const project = fresh("project");
    const { options } = setup(project);
    const error = await rejection(
      createSnapshotWriter(options).write({
        ...data,
        ask: { ...data.ask, askId: "../escape" },
      }),
    );
    expect(error).toBeInstanceOf(RangeError);
    expect(readdirSync(join(project, SNAPSHOT_FOLDER))).toEqual([]);
  });
});

describe("no Snapshot without a project root", () => {
  test("is refused at once: nothing is read, prepared or written, in the working folder neither", async () => {
    const working = fresh("working");
    const calls: string[] = [];
    const refused = (name: string) => async (path: string) => {
      calls.push(`${name} ${path}`);
      throw Object.assign(new Error("no call expected"), { code: "EIO" });
    };
    const fs: SnapshotFileSystem = {
      open: refused("open"),
      link: refused("link"),
      unlink: refused("unlink"),
      realpath: refused("realpath"),
      readFile: refused("readFile"),
    };
    const { options, lines, prepared } = setup(undefined, { fs });
    const before = process.cwd();
    let error: unknown;
    try {
      process.chdir(working);
      error = await rejection(createSnapshotWriter(options).write(data));
    } finally {
      process.chdir(before);
    }
    expect(error).toBeInstanceOf(SnapshotWriteError);
    expect(error).toMatchObject({
      code: "no-project-root",
      variable: "CLAUDE_PROJECT_DIR",
      folder: undefined,
    });
    expect({ calls, prepared }).toEqual({ calls: [], prepared: [] });
    expect(lines).toEqual([
      "askstage: no Snapshot without a session project root: CLAUDE_PROJECT_DIR is not set",
    ]);
    expect(readdirSync(working)).toEqual([]);
  });
});

describe("what .askstage/ holds is never deleted by the unit", () => {
  const KEPT: Readonly<Record<string, string>> = {
    ".askstage/.gitignore": "snapshots/\n",
    ".askstage/media/shot.png": "png",
    ".askstage/snapshots/offer-k3x9-20261031T161205Z-a1b2c3.json": '{"an":"earlier Snapshot"}',
  };
  const full = (code: string) => Object.assign(new Error("refused"), { code });

  test("Snapshots written and failed keep every file there, removing only their own", async () => {
    const project = fresh("project");
    for (const [path, text] of Object.entries(KEPT)) {
      mkdirSync(dirname(join(project, path)), { recursive: true });
      writeFileSync(join(project, path), text);
    }
    // How the next write goes: through `link`, in place, or failing in the partial or final file.
    let mode: "link" | "in-place" | "partial-fails" | "in-place-fails" = "link";
    const unlinked: string[] = [];
    const fs: Partial<SnapshotFileSystem> = {
      unlink: async (path) => {
        unlinked.push(path);
        await unlink(path);
      },
      link: async (existing, path) => {
        if (mode === "in-place" || mode === "in-place-fails") throw full("EXDEV");
        await link(existing, path);
      },
      open: async (path, flags) => {
        const handle = await open(path, flags);
        const partial = path.endsWith(".partial");
        const fails = mode === (partial ? "partial-fails" : "in-place-fails");
        if (!fails) return handle;
        return {
          writeFile: async () => {
            throw full("ENOSPC");
          },
          sync: () => handle.sync(),
          close: () => handle.close(),
        };
      },
    };
    const { options } = setup(project, { fs });
    const writer = createSnapshotWriter(options);
    const outcomes: string[] = [];
    for (const next of ["link", "in-place", "partial-fails", "in-place-fails"] as const) {
      mode = next;
      outcomes.push(
        await writer.write(data).then(
          () => "saved",
          (error: SnapshotWriteError) => error.code,
        ),
      );
    }
    expect(outcomes).toEqual(["saved", "saved", "ENOSPC", "ENOSPC"]);
    for (const [path, text] of Object.entries(KEPT)) {
      expect(readFileSync(join(project, path), "utf8")).toBe(text);
    }
    const own = (path: string) => {
      const name = path.slice(join(project, SNAPSHOT_FOLDER).length + 1);
      const final = name.replace(/^\.(.*)\.partial$/, "$1");
      return final.startsWith(`${data.ask.askId}-`) && NAME.test(final);
    };
    expect(unlinked.length).toBeGreaterThan(0);
    expect(unlinked.filter((path) => !own(path))).toEqual([]);
    expect(readdirSync(join(project, SNAPSHOT_FOLDER))).toHaveLength(3);
  });

  test("the unit's only removal is `unlink`, and only its file system calls it", () => {
    const folder = join(import.meta.dir, "..", "..", "src", "snapshot");
    const sources = readdirSync(folder).map((name) => ({
      name,
      text: readFileSync(join(folder, name), "utf8"),
    }));
    const importing = sources.filter(({ text }) => /from "node:fs/.test(text));
    expect(importing.map(({ name }) => name)).toEqual(["file-system.ts"]);
    expect(importing[0]?.text).toContain(
      'import { link, open, readFile, realpath, unlink } from "node:fs/promises";',
    );
    for (const { text } of sources) expect(text).not.toMatch(/\b(rm|rmdir|rmSync|rename)\(/);
  });
});
