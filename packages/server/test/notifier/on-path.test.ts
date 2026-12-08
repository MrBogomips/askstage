import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import {
  chmodSync,
  mkdirSync,
  mkdtempSync,
  realpathSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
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

describe("T-1: the document opener never runs a program of the project", () => {
  const project = () => join(root, "project");

  test("an absolute PATH folder under the project holding the command is skipped, and the next one is used", () => {
    executable(join(project(), ".venv", "bin"), "xdg-open");
    const file = executable(join(root, "system"), "xdg-open");
    const PATH = `${join(project(), ".venv", "bin")}:${join(root, "system")}`;
    expect(locateOnPath({ PATH }, project())("xdg-open")).toBe(file);
  });

  test("the project's own folder and a folder at any depth under it are skipped", () => {
    executable(project(), "wslview");
    executable(join(project(), "a", "b", "c"), "wslview");
    const PATH = `${project()}:${join(project(), "a", "b", "c")}`;
    expect(locateOnPath({ PATH }, project())("wslview")).toBeUndefined();
  });

  test("a folder outside the project that is a symbolic link into it is skipped", () => {
    executable(join(project(), "tools"), "xdg-open");
    mkdirSync(join(root, "elsewhere"));
    symlinkSync(join(project(), "tools"), join(root, "elsewhere", "bin"));
    const file = executable(join(root, "system"), "xdg-open");
    const PATH = `${join(root, "elsewhere", "bin")}:${join(root, "system")}`;
    expect(locateOnPath({ PATH }, project())("xdg-open")).toBe(file);
    expect(locateOnPath({ PATH: join(root, "elsewhere", "bin") }, project())("xdg-open")).toBe(
      undefined,
    );
  });

  test("a file outside the project that is a symbolic link to a file inside it is refused", () => {
    const inside = executable(join(project(), "tools"), "real-open");
    mkdirSync(join(root, "bin"));
    symlinkSync(inside, join(root, "bin", "xdg-open"));
    expect(locateOnPath({ PATH: join(root, "bin") }, project())("xdg-open")).toBeUndefined();
  });

  test("a folder outside the project is used as before, and a name that only starts like the project's is outside", () => {
    const file = executable(join(root, "usr", "bin"), "xdg-open");
    expect(locateOnPath({ PATH: join(root, "usr", "bin") }, project())("xdg-open")).toBe(file);
    const lookalike = executable(`${project()}-tools`, "xdg-open");
    expect(locateOnPath({ PATH: `${project()}-tools` }, project())("xdg-open")).toBe(lookalike);
  });

  test("a file planted after an earlier lookup counts at the next one", () => {
    const lookup = locateOnPath({ PATH: join(project(), "bin") }, project());
    expect(lookup("xdg-open")).toBeUndefined();
    executable(join(project(), "bin"), "xdg-open");
    expect(lookup("xdg-open")).toBeUndefined();
  });

  test("with no project root the lookup is the one it was; the browser opener's lookup does not know the project", () => {
    const file = executable(join(project(), "bin"), "xdg-open");
    expect(locateOnPath({ PATH: join(project(), "bin") })("xdg-open")).toBe(file);
    expect(onPathOf({ PATH: join(project(), "bin") })("xdg-open")).toBe(true);
  });

  test("a project root that cannot be read is still kept out, by its own name", () => {
    const gone = join(root, "gone");
    executable(join(gone, "bin"), "xdg-open");
    rmSync(join(gone, "bin", "xdg-open"));
    const file = executable(join(root, "system"), "xdg-open");
    expect(
      locateOnPath({ PATH: `${join(gone, "bin")}:${join(root, "system")}` }, gone)("xdg-open"),
    ).toBe(file);
  });
});
