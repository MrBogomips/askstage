import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { ENTRIES_MAX, installedUpdate } from "../src/installed-versions.ts";

// What the plugin's other versions on the machine say of the running one (Issue #229): names only,
// read from the folder beside the plugin root, and only when the bundle is in an install layout.

let cache: string;
beforeEach(() => {
  cache = mkdtempSync(join(tmpdir(), "askstage-installed-"));
});
afterEach(() => rmSync(cache, { recursive: true, force: true }));

const folder = (...names: string[]) => {
  for (const name of names) mkdirSync(join(cache, name, "dist"), { recursive: true });
};
const bundleOf = (version: string) => join(cache, version, "dist", "askstage.mjs");

describe("the check of the plugin's other versions", () => {
  test("a newer folder gives the highest newer version, compared as numbers", () => {
    folder("1.4.0", "1.3.0", "1.5.0", "1.10.0", "1.9.0");
    expect(installedUpdate(bundleOf("1.4.0"), "1.4.0")).toEqual({
      status: "newer",
      version: "1.10.0",
    });
  });

  test("only older folders, or none besides its own, give current", () => {
    folder("1.4.0", "1.3.0", "1.0.0");
    expect(installedUpdate(bundleOf("1.4.0"), "1.4.0")).toEqual({ status: "current" });
    rmSync(join(cache, "1.3.0"), { recursive: true });
    rmSync(join(cache, "1.0.0"), { recursive: true });
    expect(installedUpdate(bundleOf("1.4.0"), "1.4.0")).toEqual({ status: "current" });
  });

  test("names that are not plain versions, files and links are ignored", () => {
    folder("1.4.0", "latest", "1.6.0-beta.1", "1.5", "v1.7.0", "1.8.0+build", "01.2.3.4");
    writeFileSync(join(cache, "9.9.9"), "not a folder");
    mkdirSync(join(cache, "elsewhere"));
    symlinkSync(join(cache, "elsewhere"), join(cache, "8.8.8"));
    expect(installedUpdate(bundleOf("1.4.0"), "1.4.0")).toEqual({ status: "current" });
  });

  test("the root's own name must be the running version, and the bundle must sit in dist/", () => {
    folder("1.4.0", "1.5.0", "server");
    // A checkout or a test: the root is named something else.
    expect(installedUpdate(join(cache, "server", "dist", "askstage.mjs"), "1.4.0")).toBeUndefined();
    // A version folder, but not the running one.
    expect(installedUpdate(bundleOf("1.5.0"), "1.4.0")).toBeUndefined();
    // Not the release's layout.
    expect(installedUpdate(join(cache, "1.4.0", "askstage.mjs"), "1.4.0")).toBeUndefined();
    expect(installedUpdate(join(cache, "1.4.0", "src", "askstage.mjs"), "1.4.0")).toBeUndefined();
    // Neither a relative path nor a running version that is no version.
    expect(installedUpdate("1.4.0/dist/askstage.mjs", "1.4.0")).toBeUndefined();
    expect(installedUpdate(bundleOf("1.4.0"), "latest")).toBeUndefined();
  });

  test("a parent that cannot be read, or that does not hold the running folder, is unknown", () => {
    folder("1.4.0", "1.5.0");
    rmSync(join(cache, "1.4.0"), { recursive: true });
    expect(installedUpdate(bundleOf("1.4.0"), "1.4.0")).toBeUndefined();
    rmSync(cache, { recursive: true });
    expect(installedUpdate(bundleOf("1.4.0"), "1.4.0")).toBeUndefined();
  });

  test("a parent with more entries than the cap is unknown, and is not read to its end", () => {
    folder("1.4.0");
    for (let index = 0; index <= ENTRIES_MAX; index += 1) mkdirSync(join(cache, `junk-${index}`));
    expect(installedUpdate(bundleOf("1.4.0"), "1.4.0")).toBeUndefined();
  });

  test("a running pre-release is not checked: pre-releases are ignored, so is the check", () => {
    folder("1.5.0-rc.1", "1.5.0");
    expect(installedUpdate(bundleOf("1.5.0-rc.1"), "1.5.0-rc.1")).toBeUndefined();
  });
});
