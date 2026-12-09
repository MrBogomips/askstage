import { afterAll, afterEach, beforeEach, describe, expect, test } from "bun:test";
import {
  chmodSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  realpathSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createNotifier, locateOnPath, type Spawn } from "../../src/notifier/index.ts";

// Opening a board in the browser: the opener starts with an argument
// vector, never through a shell, returns at once and never throws; with `spawn` faked, then once
// for real with a recorder script as `BROWSER`.

const LINK = "http://127.0.0.1:47213/b/order-db-choice-x7k2?t=pV3xK9qLmT2wR7nB4cYh8A";
// What a shell would expand, split or run, were one to parse the link.
// biome-ignore lint/suspicious/noTemplateCurlyInString: a shell expansion is the point
const HOSTILE = "http://127.0.0.1:47213/b/x;touch${IFS}/tmp/pwned?t=$(id)`id`&a=b|c>d 'e\"f";

type Spawned = { command: string; args: readonly string[]; options: object };

const fakeSpawn = (behaviour: "ok" | "throws" | "fails" = "ok") => {
  const spawned: Spawned[] = [];
  const unrefs: number[] = [];
  const spawn: Spawn = (command, args, options) => {
    if (behaviour === "throws") throw new Error("spawn EACCES");
    spawned.push({ command, args, options });
    return {
      on: (event, listener) => {
        if (event === "error" && behaviour === "fails") {
          queueMicrotask(() =>
            listener(Object.assign(new Error("spawn x ENOENT"), { code: "ENOENT" })),
          );
        }
      },
      unref: () => unrefs.push(1),
    };
  };
  return { spawn, spawned, unrefs };
};

const macOS = (env: Readonly<Record<string, string>> = {}) => ({
  platform: "darwin",
  env,
  exists: () => false,
  locate: (command: string) => (command === "open" ? "/usr/bin/open" : undefined),
  // These tests are about the opener: the link it is given passes through unchanged.
  launch: (link: string) => link,
});

describe("the opener", () => {
  test("runs open with the link as its one argument, detached, without a shell", () => {
    const { spawn, spawned, unrefs } = fakeSpawn();
    const reported: unknown[] = [];
    createNotifier({ ...macOS(), spawn, report: (error) => reported.push(error) }).open(LINK);
    expect(spawned).toEqual([
      {
        command: "/usr/bin/open",
        args: [LINK],
        options: {
          shell: false,
          detached: true,
          stdio: "ignore",
          env: { PATH: "/usr/bin:/bin" },
          cwd: "/",
        },
      },
    ]);
    expect(unrefs).toEqual([1]);
    expect(reported).toEqual([]);
  });

  test("passes a link holding shell metacharacters as one argument, unchanged", () => {
    const { spawn, spawned } = fakeSpawn();
    createNotifier({ ...macOS(), spawn, report: () => undefined }).open(HOSTILE);
    expect(spawned[0]?.args).toEqual([HOSTILE]);
    expect(spawned[0]?.options).toMatchObject({ shell: false });
  });

  test("takes BROWSER as one command, never split", () => {
    const { spawn, spawned } = fakeSpawn();
    const env = { BROWSER: "/opt/my browser/firefox --new-tab" };
    createNotifier({ ...macOS(env), spawn, report: () => undefined }).open(LINK);
    expect(spawned[0]?.command).toBe("/opt/my browser/firefox --new-tab");
    expect(spawned[0]?.args).toEqual([LINK]);
  });

  test("reports a start that throws or fails, and returns normally", async () => {
    for (const behaviour of ["throws", "fails"] as const) {
      const { spawn } = fakeSpawn(behaviour);
      const reported: unknown[] = [];
      const notifier = createNotifier({ ...macOS(), spawn, report: (e) => reported.push(e) });
      expect(() => notifier.open(LINK)).not.toThrow();
      await Bun.sleep(1);
      expect(reported).toHaveLength(1);
    }
  });

  test("opens nothing, and reports it, when no board can be shown at the open", () => {
    const { spawn, spawned } = fakeSpawn();
    const reported: unknown[] = [];
    const notifier = createNotifier({
      ...macOS({ SSH_TTY: "/dev/pts/1" }),
      spawn,
      report: (error) => reported.push(error),
    });
    notifier.open(LINK);
    expect(spawned).toEqual([]);
    expect(reported).toHaveLength(1);
    expect(String((reported[0] as { code?: string }).code)).toBe("NO_BOARD_OPENER");
  });
});

describe("the launch link", () => {
  const LAUNCH = "http://127.0.0.1:47213/o/Qw8nZ2kLpR5tV7xB3cYh9A";

  test("the opener receives the launch link made for the board's link, never the board's link", () => {
    const { spawn, spawned } = fakeSpawn();
    const asked: string[] = [];
    const launch = (link: string) => {
      asked.push(link);
      return LAUNCH;
    };
    createNotifier({ ...macOS(), spawn, launch, report: () => undefined }).open(LINK);
    expect(asked).toEqual([LINK]);
    expect(spawned.map(({ args }) => args)).toEqual([[LAUNCH]]);
    expect(JSON.stringify(spawned)).not.toContain("t=");
  });

  test("with no launch link, nothing starts and the failure is reported, naming no link", () => {
    const { spawn, spawned } = fakeSpawn();
    const reported: unknown[] = [];
    const notifier = createNotifier({
      ...macOS(),
      spawn,
      launch: () => undefined,
      report: (error) => reported.push(error),
    });
    notifier.open(LINK);
    expect(spawned).toEqual([]);
    expect(reported).toHaveLength(1);
    expect(String(reported[0])).not.toContain(LINK);
  });
});

describe("the check", () => {
  test("says a board can be shown, naming no opener", async () => {
    const notifier = createNotifier({ ...macOS(), report: () => undefined });
    expect(await notifier.check()).toEqual({ showable: true });
  });

  test("says why not, with the reason and a detail", async () => {
    const notifier = createNotifier({ ...macOS({ CI: "true" }), report: () => undefined });
    expect(await notifier.check()).toEqual({
      showable: false,
      reason: "ci",
      detail: expect.stringContaining("CI") as unknown as string,
    });
  });
});

const folder = mkdtempSync(join(tmpdir(), "askstage-opener-"));
afterAll(() => rmSync(folder, { recursive: true, force: true }));

describe("the opener's file (Issue #113, threat model T-15)", () => {
  let before = "";
  let root = "";

  const executable = (dir: string, name: string): string => {
    mkdirSync(dir, { recursive: true });
    const file = join(dir, name);
    writeFileSync(file, "#!/bin/sh\n");
    chmodSync(file, 0o755);
    return file;
  };

  const linux = (PATH: string, projectRoot?: string) => {
    const { spawn, spawned } = fakeSpawn();
    const reported: unknown[] = [];
    const notifier = createNotifier({
      platform: "linux",
      env: { PATH, DISPLAY: ":0" },
      exists: () => false,
      launch: (link) => link,
      spawn,
      report: (error) => reported.push(error),
      ...(projectRoot === undefined ? {} : { projectRoot }),
    });
    return { notifier, spawned, reported };
  };

  beforeEach(() => {
    before = process.cwd();
    root = realpathSync(mkdtempSync(join(tmpdir(), "askstage-opener-file-")));
    process.chdir(root);
  });

  afterEach(() => {
    process.chdir(before);
    rmSync(root, { recursive: true, force: true });
  });

  test("a relative PATH entry holding the opener is not found: nothing can be shown, nothing starts", async () => {
    executable(join(root, "bin"), "xdg-open");
    for (const PATH of ["bin", "./bin", ".", ":bin", "bin:/nowhere"]) {
      const { notifier, spawned, reported } = linux(PATH);
      expect(await notifier.check()).toMatchObject({ showable: false, reason: "no-browser" });
      notifier.open(LINK);
      expect(spawned).toEqual([]);
      expect(String((reported[0] as { code?: string }).code)).toBe("NO_BOARD_OPENER");
    }
  });

  test("with a relative entry first, the absolute entry's file is the one started, by its absolute path", () => {
    executable(join(root, "bin"), "xdg-open");
    const system = executable(join(root, "system"), "xdg-open");
    const { notifier, spawned } = linux(`bin:${join(root, "system")}`);
    notifier.open(LINK);
    expect(spawned.map(({ command, args }) => ({ command, args }))).toEqual([
      { command: system, args: [LINK] },
    ]);
  });

  test("an absolute entry inside the project is not looked in either", () => {
    executable(join(root, "project", "bin"), "xdg-open");
    const system = executable(join(root, "system"), "xdg-open");
    const { notifier, spawned } = linux(
      `${join(root, "project", "bin")}:${join(root, "system")}`,
      join(root, "project"),
    );
    notifier.open(LINK);
    expect(spawned.map(({ command }) => command)).toEqual([system]);
  });

  test("macOS's own open is started when it exists, whatever PATH holds", () => {
    executable(join(root, "bin"), "open");
    const { spawn, spawned } = fakeSpawn();
    createNotifier({
      platform: "darwin",
      env: { PATH: "bin" },
      exists: (path) => path === "/usr/bin/open",
      launch: (link) => link,
      spawn,
      report: () => undefined,
    }).open(LINK);
    expect(spawned.map(({ command }) => command)).toEqual(["/usr/bin/open"]);
  });
});

describe("the opener's child and a bare BROWSER (Issue #140, threat model T-15)", () => {
  let before = "";
  let root = "";
  let project = "";
  let system = "";

  const executable = (dir: string, name: string): string => {
    mkdirSync(dir, { recursive: true });
    const file = join(dir, name);
    writeFileSync(file, "#!/bin/sh\n");
    chmodSync(file, 0o755);
    return file;
  };

  const started = (env: Record<string, string>) => {
    const { spawn, spawned } = fakeSpawn();
    const reported: unknown[] = [];
    const notifier = createNotifier({
      platform: "linux",
      env: { DISPLAY: ":0", HOME: "/home/ada", ...env },
      exists: () => false,
      launch: (link) => link,
      projectRoot: project,
      spawn,
      report: (error) => reported.push(error),
    });
    return { notifier, spawned, reported };
  };

  beforeEach(() => {
    before = process.cwd();
    root = realpathSync(mkdtempSync(join(tmpdir(), "askstage-opener-child-")));
    project = join(root, "project");
    system = join(root, "system");
    mkdirSync(project);
    process.chdir(project);
  });

  afterEach(() => {
    process.chdir(before);
    rmSync(root, { recursive: true, force: true });
  });

  test("the child's PATH is the absolute folders outside the project, and it starts in /", () => {
    const xdg = executable(system, "xdg-open");
    const venv = join(project, ".venv", "bin");
    mkdirSync(venv, { recursive: true });
    const { notifier, spawned } = started({ PATH: `bin:.:${venv}::${system}` });
    notifier.open(LINK);
    expect(spawned[0]?.command).toBe(xdg);
    expect(spawned[0]?.options).toEqual({
      shell: false,
      detached: true,
      stdio: "ignore",
      env: { DISPLAY: ":0", HOME: "/home/ada", PATH: system },
      cwd: "/",
    });
  });

  test("a BROWSER that is a bare name is the absolute file found outside the project, never the project's", () => {
    const planted = executable(join(project, "bin"), "my-browser");
    const real = executable(system, "my-browser");
    const { notifier, spawned } = started({
      BROWSER: "my-browser",
      PATH: `bin:${join(project, "bin")}:${system}`,
    });
    notifier.open(LINK);
    expect(spawned.map(({ command }) => command)).toEqual([real]);
    expect(real).not.toBe(planted);
  });

  test("a bare BROWSER found only in the project shows no board and starts nothing", async () => {
    executable(join(project, "bin"), "my-browser");
    const { notifier, spawned, reported } = started({
      BROWSER: "my-browser",
      PATH: `bin:${join(project, "bin")}`,
    });
    expect(await notifier.check()).toMatchObject({ showable: false, reason: "no-browser" });
    notifier.open(LINK);
    expect(spawned).toEqual([]);
    expect(String((reported[0] as { code?: string }).code)).toBe("NO_BOARD_OPENER");
  });

  test("a BROWSER with a slash is started as written", () => {
    const { notifier, spawned } = started({ BROWSER: "/opt/b/browser", PATH: system });
    notifier.open(LINK);
    expect(spawned.map(({ command }) => command)).toEqual(["/opt/b/browser"]);
  });
});

describe("PATH lookup", () => {
  test("finds an executable file in a PATH folder, and nothing else", () => {
    const tool = join(folder, "opener-tool");
    writeFileSync(tool, "#!/bin/sh\n");
    chmodSync(tool, 0o755);
    const plain = join(folder, "not-executable");
    writeFileSync(plain, "");
    const locate = locateOnPath({ PATH: `/nowhere::${folder}` });
    expect(locate("opener-tool")).toBe(tool);
    expect(locate("not-executable")).toBeUndefined();
    expect(locate("missing")).toBeUndefined();
    expect(locateOnPath({})("opener-tool")).toBeUndefined();
  });
});

describe("a real run", () => {
  test("the BROWSER recorder receives the link as its only argument", async () => {
    const record = join(folder, "argv.txt");
    const recorder = join(folder, "recorder.sh");
    writeFileSync(
      recorder,
      `#!/bin/sh\nprintf '%s\\n' "$#" "$@" > '${record}.part'\nmv '${record}.part' '${record}'\n`,
    );
    chmodSync(recorder, 0o755);
    const reported: unknown[] = [];
    const notifier = createNotifier({
      platform: process.platform,
      env: { PATH: process.env.PATH ?? "", BROWSER: recorder },
      launch: (link) => link,
      // Inside a container the rule shows no board, so the run there skips the marker files.
      ...(existsSync("/.dockerenv") || existsSync("/run/.containerenv")
        ? { exists: () => false }
        : {}),
      report: (error) => reported.push(error),
    });
    expect(await notifier.check()).toEqual({ showable: true });
    notifier.open(HOSTILE);
    for (let tries = 0; tries < 200 && !existsSync(record); tries += 1) await Bun.sleep(10);
    expect(readFileSync(record, "utf8")).toBe(`1\n${HOSTILE}\n`);
    expect(existsSync("/tmp/pwned")).toBe(false);
    expect(reported).toEqual([]);
  });
});
