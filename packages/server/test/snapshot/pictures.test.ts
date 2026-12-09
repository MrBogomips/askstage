import { afterAll, describe, expect, test } from "bun:test";
import {
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  realpathSync,
  rmSync,
  symlinkSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { FEEDBACK_LIMITS, MEDIA_FOLDER, SNAPSHOT_RANDOM } from "@askstage/contract";
import type { Randomness } from "../../src/core/index.ts";
import type { FolderResult } from "../../src/snapshot/files.ts";
import { createPictureStore, type PictureStoreOptions } from "../../src/snapshot/index.ts";

// The session pictures (FR-23, threat model T-6 and T-14): each one the feedback dialog sends is
// written under `.askstage/media/` with the Snapshot writer's rules, a name the process chooses,
// inside the project, nothing overwritten, and at most twenty an ask.

const root = realpathSync(mkdtempSync(join(tmpdir(), "askstage-pictures-")));
afterAll(() => {
  rmSync(root, { recursive: true, force: true });
});

let count = 0;
const freshProject = (): string => {
  count += 1;
  const project = join(root, `project-${count}`);
  mkdirSync(project);
  return project;
};

const PNG = Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3]);
const ASK_ID = "offer-k3x9";
const NOW = new Date("2026-10-31T16:12:05.987Z");
const NAME = /^offer-k3x9-20261031T161205Z-[a-z0-9]{6}\.png$/;

const random: Randomness = {
  bytes: (n) =>
    Uint8Array.from({ length: n }, () =>
      Math.floor(Math.random() * SNAPSHOT_RANDOM.alphabet.length),
    ),
};

/** A preparer that creates `.askstage/media` when missing, as the entry point's does. */
const creating =
  (calls: string[] = []) =>
  async (projectRoot: string): Promise<FolderResult> => {
    calls.push(projectRoot);
    mkdirSync(join(projectRoot, MEDIA_FOLDER), { recursive: true });
    return { kind: "ready", created: [] };
  };

const storeIn = (projectRoot: string | undefined, more: Partial<PictureStoreOptions> = {}) => {
  const lines: string[] = [];
  const store = createPictureStore({
    projectRoot,
    prepareFolders: creating(),
    randomness: random,
    report: (line) => lines.push(line),
    now: () => NOW,
    ...more,
  });
  return { store, lines };
};

describe("a session picture", () => {
  test("is written under .askstage/media as it came, and named relative to the project", async () => {
    const project = freshProject();
    const calls: string[] = [];
    const { store, lines } = storeIn(project, { prepareFolders: creating(calls) });
    const saved = await store.save(ASK_ID, PNG);
    if (saved.kind !== "saved") throw new Error(`not saved: ${saved.kind}`);
    expect(saved.path.startsWith(`${MEDIA_FOLDER}/`)).toBe(true);
    const name = saved.path.slice(MEDIA_FOLDER.length + 1);
    expect(name).toMatch(NAME);
    expect(readdirSync(join(project, MEDIA_FOLDER))).toEqual([name]);
    expect(new Uint8Array(readFileSync(join(project, saved.path)))).toEqual(PNG);
    expect(calls).toEqual([project]);
    expect(lines).toEqual([]);
  });

  test("two in the same second get two files", async () => {
    const project = freshProject();
    const { store } = storeIn(project);
    const [one, two] = await Promise.all([store.save(ASK_ID, PNG), store.save(ASK_ID, PNG)]);
    expect(one?.kind).toBe("saved");
    expect(two?.kind).toBe("saved");
    expect(readdirSync(join(project, MEDIA_FOLDER))).toHaveLength(2);
  });

  test("an ask saves twenty at most; another ask keeps its own count", async () => {
    const project = freshProject();
    const { store } = storeIn(project);
    for (let n = 0; n < FEEDBACK_LIMITS.picturesPerAsk; n += 1) {
      expect((await store.save(ASK_ID, PNG)).kind).toBe("saved");
    }
    expect(await store.save(ASK_ID, PNG)).toEqual({ kind: "spent" });
    expect((await store.save("other-ask-m2p4", PNG)).kind).toBe("saved");
    expect(readdirSync(join(project, MEDIA_FOLDER))).toHaveLength(
      FEEDBACK_LIMITS.picturesPerAsk + 1,
    );
  });

  test("without a session project root is not saved, says so in one line, and spends no count", async () => {
    const { store, lines } = storeIn(undefined);
    expect(await store.save(ASK_ID, PNG)).toEqual({ kind: "failed" });
    expect(lines).toEqual([
      "askstage: no picture without a session project root: CLAUDE_PROJECT_DIR is not set",
    ]);
    const project = freshProject();
    const { store: later } = storeIn(project);
    for (let n = 0; n < FEEDBACK_LIMITS.picturesPerAsk; n += 1) await later.save(ASK_ID, PNG);
    expect(await later.save(ASK_ID, PNG)).toEqual({ kind: "spent" });
  });

  test("a failed write gives its count back", async () => {
    const project = freshProject();
    let refuse = true;
    const { store, lines } = storeIn(project, {
      fs: {
        open: async (path, flags) => {
          if (refuse) throw Object.assign(new Error("EACCES: refused"), { code: "EACCES" });
          const { open } = await import("node:fs/promises");
          return open(path, flags);
        },
      },
    });
    expect(await store.save(ASK_ID, PNG)).toEqual({ kind: "failed" });
    expect(lines).toEqual([
      `askstage: no picture written to ${join(project, MEDIA_FOLDER)}: EACCES`,
    ]);
    refuse = false;
    for (let n = 0; n < FEEDBACK_LIMITS.picturesPerAsk; n += 1) {
      expect((await store.save(ASK_ID, PNG)).kind).toBe("saved");
    }
  });

  test("a media folder linked out of the project is refused, writing nothing outside", async () => {
    const project = freshProject();
    const outside = freshProject();
    mkdirSync(join(project, ".askstage"));
    symlinkSync(outside, join(project, MEDIA_FOLDER));
    const { store, lines } = storeIn(project, {
      prepareFolders: async () => ({ kind: "ready", created: [] }),
    });
    expect(await store.save(ASK_ID, PNG)).toEqual({ kind: "failed" });
    expect(readdirSync(outside)).toEqual([]);
    expect(lines).toEqual([
      `askstage: no picture written to ${join(project, MEDIA_FOLDER)}: outside-project`,
    ]);
  });
});

describe("the pictures an ask saved in this run (Issue #92)", () => {
  const savedOf = async (store: ReturnType<typeof storeIn>["store"], askId = ASK_ID) => {
    const saved = await store.save(askId, PNG);
    if (saved.kind !== "saved") throw new Error(`not saved: ${saved.kind}`);
    return saved;
  };

  test("each gets a number from 1 in its ask, and the number finds the file the save named", async () => {
    const { store } = storeIn(freshProject());
    const one = await savedOf(store);
    const two = await savedOf(store);
    const other = await savedOf(store, "other-ask-m2p4");
    expect([one.key, two.key, other.key]).toEqual([1, 2, 1]);
    expect(store.find(ASK_ID, 1)).toBe(one.path);
    expect(store.find(ASK_ID, 2)).toBe(two.path);
    expect(store.find("other-ask-m2p4", 1)).toBe(other.path);
  });

  test("pictures sent together get numbers of their own", async () => {
    const { store } = storeIn(freshProject());
    const saved = await Promise.all([savedOf(store), savedOf(store), savedOf(store)]);
    expect(new Set(saved.map(({ key }) => key)).size).toBe(3);
    for (const { key, path } of saved) expect(store.find(ASK_ID, key)).toBe(path);
  });

  test("a number the ask was not given, a number of another ask and anything else find nothing", async () => {
    const { store } = storeIn(freshProject());
    await savedOf(store);
    expect(store.find(ASK_ID, 2)).toBeUndefined();
    expect(store.find("other-ask-m2p4", 1)).toBeUndefined();
    for (const key of [0, -1, 1.5, Number.NaN, Number.MAX_SAFE_INTEGER + 1]) {
      expect(store.find(ASK_ID, key)).toBeUndefined();
    }
  });

  test("a failed write has no number, and the next picture takes the next one", async () => {
    const project = freshProject();
    const { store } = storeIn(project, {
      fs: {
        open: async () => {
          throw Object.assign(new Error("denied"), { code: "EACCES" });
        },
      },
    });
    expect((await store.save(ASK_ID, PNG)).kind).toBe("failed");
    expect(store.find(ASK_ID, 1)).toBeUndefined();
    const { store: working } = storeIn(project);
    expect((await savedOf(working)).key).toBe(1);
  });

  test("a store of a later run knows none of an earlier run's pictures", async () => {
    const project = freshProject();
    const { store } = storeIn(project);
    await savedOf(store);
    const { store: later } = storeIn(project);
    expect(later.find(ASK_ID, 1)).toBeUndefined();
  });
});
