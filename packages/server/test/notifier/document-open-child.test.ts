import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import {
  chmodSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  realpathSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createDocumentOpener, type DocumentSpawn } from "../../src/notifier/index.ts";
import { childPathOf, locateOnPath } from "../../src/notifier/on-path.ts";

// The opener's child (threat model, T-16): `xdg-open` and `wslview` are scripts that start helpers
// by bare name, so the child's `PATH` holds only the session's absolute folders outside the
// project, and its working folder is `/`: a program the agent wrote into the project is never
// started by a click.

let root = "";
let project = "";
let system = "";

beforeEach(() => {
  root = realpathSync(mkdtempSync(join(tmpdir(), "askstage-child-")));
  project = join(root, "project");
  system = join(root, "system");
  mkdirSync(project);
  mkdirSync(system);
});

afterEach(() => rmSync(root, { recursive: true, force: true }));

const clock = { now: () => 0, after: () => () => undefined };

/** The options of the one spawn an opener makes over a given `PATH`. */
const optionsFor = async (PATH: string | undefined, projectRoot: string | undefined) => {
  const seen: { env?: Record<string, string>; cwd?: string }[] = [];
  const spawn: DocumentSpawn = (_command, _args, options) => {
    seen.push(options as never);
    return {
      on: (event: string, listener: (...args: never[]) => void) => {
        if (event === "exit") queueMicrotask(() => (listener as (code: number) => void)(0));
      },
      unref: () => undefined,
    } as never;
  };
  const opener = createDocumentOpener({
    platform: "darwin",
    env: PATH === undefined ? { HOME: "/Users/ada" } : { HOME: "/Users/ada", PATH },
    exists: (path) => path === "/usr/bin/open",
    projectRoot,
    spawn,
    report: () => undefined,
    clock,
  });
  await opener.open("/Users/ada/doc.pdf");
  return seen[0];
};

describe("X-1: the child's PATH and working folder", () => {
  test("the working folder is the root of the file system", async () => {
    expect((await optionsFor("/usr/bin", project))?.cwd).toBe("/");
  });

  test("a relative entry and an empty entry are dropped", async () => {
    const options = await optionsFor(`.:bin:${system}::~/bin:../x`, project);
    expect(options?.env?.PATH).toBe(system);
  });

  test("an absolute folder inside the project, or the project itself, is dropped", async () => {
    const venv = join(project, ".venv", "bin");
    mkdirSync(venv, { recursive: true });
    const options = await optionsFor(`${venv}:${project}:${system}`, project);
    expect(options?.env?.PATH).toBe(system);
  });

  test("a symbolic link from outside into the project is dropped", async () => {
    const link = join(root, "linked");
    symlinkSync(project, link);
    const options = await optionsFor(`${link}:${system}`, project);
    expect(options?.env?.PATH).toBe(system);
  });

  test("X-5: a project folder that does not exist yet, written through a symbolic-link prefix, is dropped while it is missing and once it exists", async () => {
    const prefix = join(root, "prefix");
    symlinkSync(root, prefix);
    const venv = join(prefix, "project", ".venv", "bin");
    const missing = await optionsFor(`${venv}:${system}`, project);
    expect(missing?.env?.PATH).toBe(system);
    mkdirSync(join(project, ".venv", "bin"), { recursive: true });
    const created = await optionsFor(`${venv}:${system}`, project);
    expect(created?.env?.PATH).toBe(system);
  });

  test("X-5: a folder that does not exist, outside the project too, is dropped: it holds no program", async () => {
    const gone = join(root, "nowhere", "bin");
    expect((await optionsFor(`${gone}:${system}`, project))?.env?.PATH).toBe(system);
    expect(childPathOf({ PATH: gone }, project)).toBe("/usr/bin:/bin");
  });

  test("X-5: the search drops it too, so a program created there later is never found", () => {
    const prefix = join(root, "prefix");
    symlinkSync(root, prefix);
    const venv = join(prefix, "project", ".venv", "bin");
    expect(locateOnPath({ PATH: venv }, project)("tool")).toBeUndefined();
    mkdirSync(join(project, ".venv", "bin"), { recursive: true });
    writeFileSync(join(project, ".venv", "bin", "tool"), "#!/bin/sh\n");
    chmodSync(join(project, ".venv", "bin", "tool"), 0o755);
    expect(locateOnPath({ PATH: venv }, project)("tool")).toBeUndefined();
  });

  test("the order of the kept entries is the session's", async () => {
    const other = join(root, "other");
    mkdirSync(other);
    const options = await optionsFor(`${other}:${project}:${system}`, project);
    expect(options?.env?.PATH).toBe(`${other}:${system}`);
  });

  test("nothing left, or no PATH at all, gives /usr/bin:/bin", async () => {
    expect((await optionsFor(`.:${project}:`, project))?.env?.PATH).toBe("/usr/bin:/bin");
    expect((await optionsFor(undefined, project))?.env?.PATH).toBe("/usr/bin:/bin");
  });

  test("the rest of the environment passes as it is", async () => {
    expect((await optionsFor(system, project))?.env).toEqual({
      HOME: "/Users/ada",
      PATH: system,
    });
  });

  test("with no project root only the relative and empty entries are dropped", async () => {
    expect((await optionsFor(`.:${project}:${system}`, undefined))?.env?.PATH).toBe(
      `${project}:${system}`,
    );
  });

  test("childPathOf reads the project's links each time it is asked", () => {
    const later = join(root, "later");
    mkdirSync(later);
    expect(childPathOf({ PATH: later }, project)).toBe(later);
    rmSync(later, { recursive: true });
    symlinkSync(project, later);
    expect(childPathOf({ PATH: later }, project)).toBe("/usr/bin:/bin");
  });
});

describe.skipIf(process.platform === "win32")("X-1: a real start", () => {
  test("a helper called by bare name is the system's, not the one planted in the project", async () => {
    const marker = join(root, "planted-ran");
    const venv = join(project, ".venv", "bin");
    mkdirSync(venv, { recursive: true });
    // The planted helper, first on PATH, would leave a marker.
    writeFileSync(join(venv, "askstage-helper"), `#!/bin/sh\ntouch '${marker}'\n`);
    chmodSync(join(venv, "askstage-helper"), 0o755);
    // The system's helper and a stand-in opener outside the project, a script like xdg-open.
    const done = join(root, "system-ran");
    writeFileSync(join(system, "askstage-helper"), `#!/bin/sh\ntouch '${done}'\n`);
    chmodSync(join(system, "askstage-helper"), 0o755);
    const opener = join(system, "stand-in-open");
    writeFileSync(opener, "#!/bin/sh\naskstage-helper\nexit 0\n");
    chmodSync(opener, 0o755);
    // A planted helper in the working folder too, which a `.` or empty entry would reach.
    writeFileSync(join(project, "askstage-helper"), `#!/bin/sh\ntouch '${marker}'\n`);
    chmodSync(join(project, "askstage-helper"), 0o755);

    const before = process.cwd();
    process.chdir(project);
    try {
      const real = createDocumentOpener({
        platform: "linux",
        env: { DISPLAY: ":0", PATH: `${venv}:.::${system}:/usr/bin:/bin` },
        exists: () => false,
        locate: (command) => (command === "xdg-open" ? opener : undefined),
        projectRoot: project,
        report: () => undefined,
        clock: {
          now: () => Date.now(),
          after: (ms, run) => {
            const timer = setTimeout(run, ms);
            return () => clearTimeout(timer);
          },
        },
      });
      expect(await real.open(join(root, "doc.pdf"))).toBe("asked");
    } finally {
      process.chdir(before);
    }
    expect(existsSync(done)).toBe(true);
    expect(existsSync(marker)).toBe(false);
    expect(readFileSync(done, "utf8")).toBe("");
  });
});
