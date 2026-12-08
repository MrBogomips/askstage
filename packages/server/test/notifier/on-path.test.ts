import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { chmodSync, mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { findOnPath, locateOnPath, onPathOf } from "../../src/notifier/on-path.ts";

// Where a command is on PATH (threat model, T-16): the document opener looks only in absolute
// folders and gets an absolute file; the browser opener keeps its old rule.

let root = "";
let before = "";

const executable = (folder: string, name: string) => {
  mkdirSync(folder, { recursive: true });
  const file = join(folder, name);
  writeFileSync(file, "#!/bin/sh\nexit 0\n");
  chmodSync(file, 0o755);
  return file;
};

beforeEach(() => {
  before = process.cwd();
  root = realpathSync(mkdtempSync(join(tmpdir(), "askstage-onpath-")));
  process.chdir(root);
});

afterEach(() => {
  process.chdir(before);
  rmSync(root, { recursive: true, force: true });
});

describe("the document opener's lookup", () => {
  test("F5: a relative PATH entry holding the command is never used, whatever its form", () => {
    executable(join(root, "bin"), "open");
    executable(root, "open");
    for (const PATH of [".", "bin", "./bin", "", ":", "bin:.", "~/bin", "../x"]) {
      expect({ PATH, found: locateOnPath({ PATH })("open") }).toEqual({ PATH, found: undefined });
    }
  });

  test("F5: an absolute entry's file is found, and given as an absolute file", () => {
    const file = executable(join(root, "tools"), "open");
    expect(locateOnPath({ PATH: join(root, "tools") })("open")).toBe(file);
  });

  test("F5: with a relative entry first, the absolute one after it is the one found", () => {
    executable(join(root, "bin"), "open");
    const file = executable(join(root, "tools"), "open");
    expect(locateOnPath({ PATH: `bin:.:${join(root, "tools")}` })("open")).toBe(file);
  });

  test("F5: nothing found when the file is not executable, is a folder, or PATH is unset", () => {
    mkdirSync(join(root, "tools", "open"), { recursive: true });
    writeFileSync(join(root, "tools", "plain"), "x");
    chmodSync(join(root, "tools", "plain"), 0o644);
    expect(locateOnPath({ PATH: join(root, "tools") })("open")).toBeUndefined();
    expect(locateOnPath({ PATH: join(root, "tools") })("plain")).toBeUndefined();
    expect(locateOnPath({})("open")).toBeUndefined();
  });
});

describe("the browser opener's lookup keeps its rule", () => {
  test("a relative entry still counts, as it did", () => {
    executable(join(root, "bin"), "open");
    expect(onPathOf({ PATH: "bin" })("open")).toBe(true);
    expect(onPathOf({ PATH: "." })("open")).toBe(false);
    expect(findOnPath({ PATH: "bin" }, "open", false)).toBe(join("bin", "open"));
    expect(findOnPath({ PATH: "bin" }, "open", true)).toBeUndefined();
  });
});
