import { describe, expect, test } from "bun:test";
import { quoteFileText, SNAPSHOT_FOLDER } from "@askstage/contract";
import { configCoreWith, type FakeFile, fakeConfig } from "./config-fakes.ts";

// A `snapshotFolder` that fails the syntactic check is dropped before the merge, with a warning
// naming the value, so the folder in effect is the other file's or `.askstage/snapshots`.

const v = "1.0";

const read = async (user: FakeFile, project: FakeFile) => {
  const fakes = fakeConfig({ user, project });
  const { core } = configCoreWith(fakes);
  return { core, settings: await core.settings(), diagnosed: fakes.diagnosed };
};

describe("the Snapshot folder stays inside the project", () => {
  test("the default is `.askstage/snapshots`", () => {
    expect(SNAPSHOT_FOLDER).toBe(".askstage/snapshots");
  });

  test.each([
    ["docs/snapshots", "docs/snapshots"],
    ["./out/../snaps", "snaps"],
    ["docs/snapshots/", "docs/snapshots"],
    ["a//b/./c", "a/b/c"],
  ])("%s is kept as %s", async (folder, kept) => {
    const { core, settings, diagnosed } = await read(undefined, {
      version: v,
      snapshotFolder: folder,
    });
    expect(settings.values.snapshotFolder).toBe(kept);
    expect(core.snapshotFolder()).toBe(kept);
    expect(diagnosed).toEqual([]);
  });

  test.each([
    "/tmp/snaps",
    "~/snaps",
    "..",
    "../shared",
    "a/../../b",
    "a\\b",
    "",
    ".",
    "a/..",
    "snaps\u0000x",
  ])("%j is replaced by .askstage/snapshots with a warning naming it", async (folder) => {
    const { core, settings, diagnosed } = await read(
      { version: v, snapshotFolder: folder },
      undefined,
    );
    expect(settings.values.snapshotFolder).toBe(".askstage/snapshots");
    expect(core.snapshotFolder()).toBe(".askstage/snapshots");
    expect(diagnosed).toEqual([
      `Askstage: ~/.config/askstage/config.json sets snapshotFolder to ${quoteFileText(folder)}, which leaves the project: the default is used instead.`,
    ]);
    expect(settings.diagnostics).toEqual(diagnosed);
  });

  test("a project folder that leaves the project falls to the user file's, not the default", async () => {
    const { settings, diagnosed } = await read(
      { version: v, snapshotFolder: "team/snapshots" },
      { version: v, snapshotFolder: "../outside" },
    );
    expect(settings.values.snapshotFolder).toBe("team/snapshots");
    expect(diagnosed).toHaveLength(1);
    expect(diagnosed[0]).toContain(".askstage/config.json sets snapshotFolder");
  });

  test("the project file's folder stands over the user file's", async () => {
    const { settings } = await read(
      { version: v, snapshotFolder: "team/snapshots" },
      { version: v, snapshotFolder: "mine" },
    );
    expect(settings.values.snapshotFolder).toBe("mine");
  });

  test("the folder is the default until the settings are read", async () => {
    const fakes = fakeConfig({ project: { version: v, snapshotFolder: "mine" } });
    const { core } = configCoreWith(fakes);
    expect(core.snapshotFolder()).toBe(".askstage/snapshots");
    await core.settings();
    expect(core.snapshotFolder()).toBe("mine");
  });
});
