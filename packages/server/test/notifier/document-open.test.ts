import { describe, expect, test } from "bun:test";
import { chmodSync, mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  createDocumentOpener,
  type DocumentOpening,
  type DocumentSpawn,
  type DocumentStarted,
  detectDocumentOpener,
} from "../../src/notifier/index.ts";

// Opening a linked file in the system's application (threat model T-16): the platform's opener
// only, never `$BROWSER`; one absolute path as its one argument, in an argument vector, with no
// shell; one opening at a time and the next a second after the last, the excess refused. Every
// start is a recorder: no test starts a real opener.

const FILE = "/Users/ada/project/docs/delivery figures.xlsx";

type Spawned = { command: string; args: readonly string[]; options: object };
type Behaviour =
  | { readonly kind: "stays" }
  | { readonly kind: "exits"; readonly code: number | null; readonly signal?: string }
  | { readonly kind: "errors" }
  | { readonly kind: "throws" };

/** A clock moved by hand: timers run in time order as it advances. */
const handClock = () => {
  let now = 1_000_000;
  let next = 0;
  const timers = new Map<number, { at: number; run: () => void }>();
  return {
    now: () => now,
    after: (ms: number, run: () => void) => {
      next += 1;
      const id = next;
      timers.set(id, { at: now + ms, run });
      return () => timers.delete(id);
    },
    advance: (ms: number) => {
      const until = now + ms;
      for (;;) {
        const due = [...timers]
          .filter(([, timer]) => timer.at <= until)
          .sort((a, b) => a[1].at - b[1].at)[0];
        if (due === undefined) break;
        timers.delete(due[0]);
        now = due[1].at;
        due[1].run();
      }
      now = until;
    },
    get pending() {
      return timers.size;
    },
  };
};

const recorder = (behaviour: Behaviour = { kind: "stays" }) => {
  const spawned: Spawned[] = [];
  const unrefs: number[] = [];
  const exits: ((code: number | null, signal: string | null) => void)[] = [];
  const spawn: DocumentSpawn = (command, args, options) => {
    if (behaviour.kind === "throws") throw new Error("spawn EACCES");
    spawned.push({ command, args, options });
    const started: DocumentStarted = {
      on: ((event: string, listener: (...args: never[]) => void) => {
        if (event === "error" && behaviour.kind === "errors") {
          queueMicrotask(() => (listener as (error: Error) => void)(new Error("spawn x ENOENT")));
        }
        if (event === "exit") {
          exits.push(listener as never);
          if (behaviour.kind === "exits") {
            queueMicrotask(() =>
              (listener as never as (c: number | null, s: string | null) => void)(
                behaviour.code,
                behaviour.signal ?? null,
              ),
            );
          }
        }
      }) as DocumentStarted["on"],
      unref: () => unrefs.push(1),
    };
    return started;
  };
  return { spawn, spawned, unrefs, exits };
};

const macOS = (env: Readonly<Record<string, string>> = {}) => ({
  platform: "darwin",
  env,
  exists: () => false,
  locate: (command: string) => (command === "open" ? "/usr/bin/open" : undefined),
});

/** Where a test's commands are, as an absolute file, by the name `locate` is asked. */
const located =
  (...names: string[]) =>
  (command: string) =>
    names.includes(command) ? `/opt/bin/${command}` : undefined;

describe("detectDocumentOpener", () => {
  const found = (
    platform: string,
    env: Record<string, string>,
    on: string[],
    files: string[] = [],
  ) =>
    detectDocumentOpener({
      platform,
      env,
      exists: (path) => files.includes(path),
      locate: located(...on),
    });

  test("F5: the opener is an absolute file: open on macOS, xdg-open on Linux with a display, wslview under WSL", () => {
    expect(found("darwin", {}, ["open"])).toEqual({
      showable: true,
      opener: "/opt/bin/open",
      kind: "open",
    });
    expect(found("linux", { DISPLAY: ":0" }, ["xdg-open"])).toEqual({
      showable: true,
      opener: "/opt/bin/xdg-open",
      kind: "xdg-open",
    });
    expect(found("linux", { WAYLAND_DISPLAY: "wayland-0" }, ["xdg-open"])).toMatchObject({
      showable: true,
      opener: "/opt/bin/xdg-open",
    });
    expect(found("linux", { WSL_DISTRO_NAME: "Ubuntu" }, ["wslview", "xdg-open"])).toEqual({
      showable: true,
      opener: "/opt/bin/wslview",
      kind: "wslview",
    });
  });

  test("F5: on macOS /usr/bin/open is the opener when it exists, whatever PATH holds", () => {
    expect(found("darwin", {}, ["open"], ["/usr/bin/open"])).toEqual({
      showable: true,
      opener: "/usr/bin/open",
      kind: "open",
    });
    expect(found("darwin", {}, [], ["/usr/bin/open"])).toMatchObject({
      showable: true,
      opener: "/usr/bin/open",
    });
    expect(found("darwin", {}, [])).toMatchObject({ showable: false });
  });

  test("$BROWSER is never the opener, whatever else is set or missing", () => {
    expect(found("darwin", { BROWSER: "/bin/rec" }, ["open"])).toMatchObject({
      showable: true,
      opener: "/opt/bin/open",
    });
    expect(found("darwin", { BROWSER: "/bin/rec" }, [])).toMatchObject({ showable: false });
    expect(found("linux", { BROWSER: "firefox", DISPLAY: ":0" }, [])).toMatchObject({
      showable: false,
    });
    expect(found("linux", { BROWSER: "firefox" }, ["xdg-open"])).toMatchObject({ showable: false });
  });

  test("explorer.exe is not an opener of files here, and WSL without wslview falls back to xdg-open with a display", () => {
    expect(found("linux", { WSL_DISTRO_NAME: "Ubuntu" }, ["explorer.exe"])).toMatchObject({
      showable: false,
    });
    expect(
      found("linux", { WSL_INTEROP: "/run/WSL/1_interop", DISPLAY: ":0" }, [
        "explorer.exe",
        "xdg-open",
      ]),
    ).toEqual({ showable: true, opener: "/opt/bin/xdg-open", kind: "xdg-open" });
  });

  test("a remote host, a container and CI have none, whatever BROWSER says", () => {
    const base = { BROWSER: "/bin/rec", DISPLAY: ":0" };
    expect(found("darwin", { ...base, SSH_CONNECTION: "x" }, ["open"])).toMatchObject({
      showable: false,
      reason: "remote-host",
    });
    expect(found("linux", { ...base, CODESPACES: "true" }, ["xdg-open"])).toMatchObject({
      reason: "remote-host",
    });
    expect(found("linux", base, ["xdg-open"], ["/.dockerenv"])).toMatchObject({
      reason: "container",
    });
    expect(found("linux", { ...base, DEVCONTAINER: "1" }, ["xdg-open"])).toMatchObject({
      reason: "container",
    });
    expect(found("darwin", { ...base, CI: "true" }, ["open"])).toMatchObject({ reason: "ci" });
    expect(found("linux", { ...base, GITHUB_ACTIONS: "true" }, ["xdg-open"])).toMatchObject({
      reason: "ci",
    });
    // CI holds even where /usr/bin/open exists.
    expect(found("darwin", { CI: "true" }, [], ["/usr/bin/open"])).toMatchObject({ reason: "ci" });
  });

  test("Linux without a display, without xdg-open, and another platform, have none", () => {
    expect(found("linux", {}, ["xdg-open"])).toMatchObject({
      showable: false,
      reason: "no-browser",
    });
    expect(found("linux", { DISPLAY: ":0" }, [])).toMatchObject({ showable: false });
    expect(found("darwin", {}, [])).toMatchObject({ showable: false });
    expect(found("win32", {}, ["open"])).toMatchObject({ showable: false });
  });

  test("a detail names variables, files and commands, never a value", () => {
    const detection = found("darwin", { SSH_CONNECTION: "10.0.0.2 52000 10.0.0.1 22" }, ["open"]);
    expect(detection).toMatchObject({ showable: false });
    if (!detection.showable) expect(detection.detail).not.toContain("10.0.0.2");
  });
});

describe("the document opener", () => {
  test("F5: runs /usr/bin/open with the absolute path as its one argument, detached, without a shell", async () => {
    const { spawn, spawned, unrefs } = recorder();
    const clock = handClock();
    const opener = createDocumentOpener({ ...macOS(), spawn, report: () => undefined, clock });
    const opening = opener.open(FILE);
    expect(spawned).toEqual([
      {
        command: "/usr/bin/open",
        args: [FILE],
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
    clock.advance(2_000);
    expect(await opening).toBe("asked");
  });

  test("F5: each platform's opener, started by its absolute file: open, xdg-open, wslview", async () => {
    const cases = [
      ["darwin", {}, "open"],
      ["linux", { DISPLAY: ":0" }, "xdg-open"],
      ["linux", { WSL_DISTRO_NAME: "Ubuntu" }, "wslview"],
    ] as const;
    for (const [platform, env, command] of cases) {
      const { spawn, spawned } = recorder({ kind: "exits", code: 0 });
      const opener = createDocumentOpener({
        platform,
        env,
        exists: () => false,
        locate: located(command),
        spawn,
        report: () => undefined,
        clock: handClock(),
      });
      expect(await opener.open("/home/ada/doc.pdf")).toBe("asked");
      expect(spawned.map(({ command: used, args }) => [used, args])).toEqual([
        [`/opt/bin/${command}`, ["/home/ada/doc.pdf"]],
      ]);
    }
  });

  test("F5: $BROWSER is ignored: the opener is the platform's own", async () => {
    const { spawn, spawned } = recorder({ kind: "exits", code: 0 });
    const opener = createDocumentOpener({
      ...macOS({ BROWSER: "/tmp/evil --flag" }),
      spawn,
      report: () => undefined,
      clock: handClock(),
    });
    await opener.open(FILE);
    expect(spawned).toHaveLength(1);
    expect(spawned[0]?.command).toBe("/usr/bin/open");
  });

  test("F5: a path with spaces, quotes and what a shell would expand is one argument, unchanged", async () => {
    // biome-ignore lint/suspicious/noTemplateCurlyInString: a shell expansion is the point
    const hostile = "/Users/ada/p/a b;touch${IFS}x$(id)`id`'q\"|>&.pdf";
    const { spawn, spawned } = recorder({ kind: "exits", code: 0 });
    const opener = createDocumentOpener({
      ...macOS(),
      spawn,
      report: () => undefined,
      clock: handClock(),
    });
    await opener.open(hostile);
    expect(spawned[0]?.args).toEqual([hostile]);
    expect(spawned[0]?.options).toMatchObject({ shell: false });
  });

  test("F5: a path that is not absolute is refused, and nothing starts", async () => {
    const { spawn, spawned } = recorder();
    const opener = createDocumentOpener({
      ...macOS(),
      spawn,
      report: () => undefined,
      clock: handClock(),
    });
    for (const path of ["docs/a.pdf", "-a", "--help", "./a.pdf", "", "~/a.pdf"]) {
      expect(await opener.open(path)).toBe("not-absolute");
    }
    expect(spawned).toEqual([]);
  });

  test("no opener on this machine: nothing starts, and no wait begins", async () => {
    const { spawn, spawned } = recorder();
    const clock = handClock();
    const none = createDocumentOpener({
      platform: "linux",
      env: { SSH_CONNECTION: "x" },
      exists: () => false,
      locate: located("open", "xdg-open", "wslview"),
      spawn,
      report: () => undefined,
      clock,
    });
    expect(await none.open(FILE)).toBe("no-opener");
    expect(await none.open(FILE)).toBe("no-opener");
    expect(spawned).toEqual([]);
  });

  test("a start that throws, or an error event, is failed and reported, never thrown", async () => {
    for (const kind of ["throws", "errors"] as const) {
      const { spawn } = recorder({ kind });
      const reported: unknown[] = [];
      const opener = createDocumentOpener({
        ...macOS(),
        spawn,
        report: (error) => reported.push(error),
        clock: handClock(),
      });
      expect(await opener.open(FILE)).toBe("failed");
      expect(reported).toHaveLength(1);
    }
  });

  test("an opener that exits with a failure within two seconds is failed; with 0, asked at once", async () => {
    const outcomes: DocumentOpening[] = [];
    for (const behaviour of [
      { kind: "exits", code: 1 },
      { kind: "exits", code: 127 },
      { kind: "exits", code: null, signal: "SIGKILL" },
      { kind: "exits", code: 0 },
    ] as const) {
      const { spawn } = recorder(behaviour);
      const reported: unknown[] = [];
      const opener = createDocumentOpener({
        ...macOS(),
        spawn,
        report: (error) => reported.push(error),
        clock: handClock(),
      });
      outcomes.push(await opener.open(FILE));
      expect(reported).toHaveLength(behaviour.code === 0 ? 0 : 1);
    }
    expect(outcomes).toEqual(["failed", "failed", "failed", "asked"]);
  });

  test("an opener still running after two seconds is asked; a later failure changes nothing", async () => {
    const { spawn, exits } = recorder({ kind: "stays" });
    const clock = handClock();
    const reported: unknown[] = [];
    const opener = createDocumentOpener({
      ...macOS(),
      spawn,
      report: (e) => reported.push(e),
      clock,
    });
    let outcome: DocumentOpening | undefined;
    const opening = opener.open(FILE).then((result) => {
      outcome = result;
    });
    clock.advance(1_999);
    await Promise.resolve();
    expect(outcome).toBeUndefined();
    clock.advance(1);
    await opening;
    expect(outcome).toBe("asked");
    for (const exit of exits) exit(1, null);
    expect(reported).toEqual([]);
    expect(clock.pending).toBe(0);
  });
});

describe("one opening at a time, and a second between them", () => {
  const setup = (behaviour: Behaviour = { kind: "stays" }) => {
    const rec = recorder(behaviour);
    const clock = handClock();
    const opener = createDocumentOpener({
      ...macOS(),
      spawn: rec.spawn,
      report: () => undefined,
      clock,
    });
    return { ...rec, clock, opener };
  };

  test("F5: a request made while one is in progress is refused as busy, not queued", async () => {
    const { opener, spawned, clock } = setup();
    const first = opener.open(FILE);
    expect(await opener.open("/Users/ada/other.pdf")).toBe("busy");
    expect(await opener.open("/Users/ada/other.pdf")).toBe("busy");
    clock.advance(2_000);
    expect(await first).toBe("asked");
    clock.advance(10_000);
    // Nothing waited in a queue: only the first ever started.
    expect(spawned).toHaveLength(1);
  });

  test("F5: the next is not admitted before a second after the last, whoever asks", async () => {
    const { opener, spawned, clock } = setup({ kind: "exits", code: 0 });
    expect(await opener.open(FILE)).toBe("asked");
    clock.advance(999);
    expect(await opener.open(FILE)).toBe("busy");
    clock.advance(1);
    expect(await opener.open(FILE)).toBe("asked");
    expect(spawned).toHaveLength(2);
    expect(await opener.open(FILE)).toBe("busy");
  });

  test("the second runs from when the last settled, after a failure too", async () => {
    const { opener, clock } = setup({ kind: "exits", code: 1 });
    expect(await opener.open(FILE)).toBe("failed");
    clock.advance(500);
    expect(await opener.open(FILE)).toBe("busy");
    clock.advance(500);
    expect(await opener.open(FILE)).toBe("failed");
  });

  test("a refused request does not push the next one back", async () => {
    const { opener, clock } = setup({ kind: "exits", code: 0 });
    await opener.open(FILE);
    clock.advance(900);
    expect(await opener.open(FILE)).toBe("busy");
    clock.advance(100);
    expect(await opener.open(FILE)).toBe("asked");
  });

  test("a start that throws frees the opener at once, and the wait begins", async () => {
    const rec = recorder({ kind: "throws" });
    const clock = handClock();
    const opener = createDocumentOpener({
      ...macOS(),
      spawn: rec.spawn,
      report: () => undefined,
      clock,
    });
    expect(await opener.open(FILE)).toBe("failed");
    expect(await opener.open(FILE)).toBe("busy");
    clock.advance(1_000);
    expect(await opener.open(FILE)).toBe("failed");
  });
});

describe("F5: the opener is started by an absolute file, never by a bare name", () => {
  test("a relative PATH entry holding an executable open is not used: nothing is found, nothing starts", async () => {
    const root = realpathSync(mkdtempSync(join(tmpdir(), "askstage-opener-")));
    const before = process.cwd();
    try {
      mkdirSync(join(root, "bin"));
      writeFileSync(join(root, "bin", "open"), "#!/bin/sh\nexit 0\n");
      chmodSync(join(root, "bin", "open"), 0o755);
      process.chdir(root);
      const { spawn, spawned } = recorder({ kind: "exits", code: 0 });
      const opener = createDocumentOpener({
        platform: "darwin",
        env: { PATH: "bin:.:" },
        exists: () => false,
        spawn,
        report: () => undefined,
        clock: handClock(),
      });
      expect(await opener.open(FILE)).toBe("no-opener");
      expect(spawned).toEqual([]);
    } finally {
      process.chdir(before);
      rmSync(root, { recursive: true, force: true });
    }
  });

  test("the command of every spawn is an absolute file, on each platform", async () => {
    const cases = [
      ["darwin", {}, "open"],
      ["linux", { DISPLAY: ":0" }, "xdg-open"],
      ["linux", { WSL_DISTRO_NAME: "Ubuntu" }, "wslview"],
    ] as const;
    for (const [platform, env, command] of cases) {
      const { spawn, spawned } = recorder({ kind: "exits", code: 0 });
      const opener = createDocumentOpener({
        platform,
        env,
        exists: () => false,
        locate: located(command),
        spawn,
        report: () => undefined,
        clock: handClock(),
      });
      await opener.open("/home/ada/doc.pdf");
      expect(spawned[0]?.command.startsWith("/")).toBe(true);
    }
  });
});

const envOf = (spawned: Spawned | undefined) =>
  (spawned?.options as { env?: Record<string, string> } | undefined)?.env;

describe("T-1: the opener is never a program of the project", () => {
  const setup = () => {
    const root = realpathSync(mkdtempSync(join(tmpdir(), "askstage-opener-")));
    const project = join(root, "project");
    const venv = join(project, ".venv", "bin");
    const system = join(root, "system");
    for (const folder of [venv, system]) {
      mkdirSync(folder, { recursive: true });
      writeFileSync(join(folder, "xdg-open"), "#!/bin/sh\nexit 0\n");
      chmodSync(join(folder, "xdg-open"), 0o755);
    }
    return { root, project, venv, system };
  };
  const openerOver = (
    env: Record<string, string>,
    projectRoot: string,
    rec: ReturnType<typeof recorder>,
  ) =>
    createDocumentOpener({
      platform: "linux",
      env,
      exists: () => false,
      projectRoot,
      spawn: rec.spawn,
      report: () => undefined,
      clock: handClock(),
    });

  test("a project folder first on PATH is skipped: the next opener starts", async () => {
    const { root, project, venv, system } = setup();
    try {
      const rec = recorder({ kind: "exits", code: 0 });
      const env = { DISPLAY: ":0", PATH: `${venv}:${system}` };
      expect(await openerOver(env, project, rec).open("/home/ada/doc.pdf")).toBe("asked");
      expect(rec.spawned.map(({ command }) => command)).toEqual([join(system, "xdg-open")]);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });

  test("with no other opener the answer is no-opener and nothing is spawned", async () => {
    const { root, project, venv } = setup();
    try {
      const rec = recorder({ kind: "exits", code: 0 });
      const env = { DISPLAY: ":0", PATH: venv };
      expect(await openerOver(env, project, rec).open("/home/ada/doc.pdf")).toBe("no-opener");
      expect(rec.spawned).toEqual([]);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });
});

describe("K-1: under WSL the name is checked whatever opener was found", () => {
  const under = (env: Record<string, string>, command: string) => {
    const rec = recorder({ kind: "exits", code: 0 });
    const opener = createDocumentOpener({
      platform: "linux",
      env,
      exists: () => false,
      locate: located(command),
      spawn: rec.spawn,
      report: () => undefined,
      clock: handClock(),
    });
    return { ...rec, opener };
  };

  test("WSL with xdg-open as the opener refuses a path with a dollar as link-name, and nothing starts", async () => {
    for (const marker of [
      { WSL_DISTRO_NAME: "Ubuntu" },
      { WSL_INTEROP: "/run/WSL/1_interop" },
    ] as Record<string, string>[]) {
      const { opener, spawned } = under(
        { ...marker, DISPLAY: ":0", WAYLAND_DISPLAY: "wayland-0" },
        "xdg-open",
      );
      expect(await opener.open("/home/ada/p/$HOME.pdf")).toBe("link-name");
      expect(await opener.open("/home/ada/p/a;b.pdf")).toBe("link-name");
      expect(spawned).toEqual([]);
    }
  });

  test("WSL with xdg-open opens a plain path; Linux outside WSL opens the same dollar path", async () => {
    const wsl = under({ WSL_DISTRO_NAME: "Ubuntu", DISPLAY: ":0" }, "xdg-open");
    expect(await wsl.opener.open("/home/ada/p/a.pdf")).toBe("asked");
    const linux = under({ DISPLAY: ":0" }, "xdg-open");
    expect(await linux.opener.open("/home/ada/p/$HOME.pdf")).toBe("asked");
    expect(linux.spawned.map(({ args }) => args)).toEqual([["/home/ada/p/$HOME.pdf"]]);
  });
});

describe("F5: the opener's child has the session's environment without BROWSER", () => {
  const ENV = {
    PATH: "/usr/bin:/bin",
    HOME: "/Users/ada",
    DISPLAY: ":0",
    WAYLAND_DISPLAY: "wayland-0",
    XDG_CURRENT_DESKTOP: "GNOME",
    XDG_SESSION_TYPE: "wayland",
    XDG_RUNTIME_DIR: "/run/user/1000",
    DBUS_SESSION_BUS_ADDRESS: "unix:path=/run/user/1000/bus",
    BROWSER: "/tmp/evil --flag",
  };

  test("env is given, has no BROWSER, and keeps the rest as it was", async () => {
    const { spawn, spawned } = recorder({ kind: "exits", code: 0 });
    const opener = createDocumentOpener({
      platform: "linux",
      env: ENV,
      exists: () => false,
      locate: located("xdg-open"),
      spawn,
      report: () => undefined,
      clock: handClock(),
    });
    await opener.open("/home/ada/doc.pdf");
    const env = envOf(spawned[0]);
    expect(env).toBeDefined();
    expect(Object.hasOwn(env ?? {}, "BROWSER")).toBe(false);
    const { BROWSER: _dropped, ...kept } = ENV;
    expect(env).toEqual(kept);
  });

  test("a variable that is unset is not passed as the text 'undefined'", async () => {
    const { spawn, spawned } = recorder({ kind: "exits", code: 0 });
    const opener = createDocumentOpener({
      ...macOS({ HOME: "/Users/ada", XDG_X: undefined as unknown as string }),
      spawn,
      report: () => undefined,
      clock: handClock(),
    });
    await opener.open(FILE);
    expect(envOf(spawned[0])).toEqual({ HOME: "/Users/ada", PATH: "/usr/bin:/bin" });
  });

  test("the session's own environment is not changed", async () => {
    const { spawn } = recorder({ kind: "exits", code: 0 });
    const env = { ...ENV };
    const opener = createDocumentOpener({
      platform: "linux",
      env,
      exists: () => false,
      locate: located("xdg-open"),
      spawn,
      report: () => undefined,
      clock: handClock(),
    });
    await opener.open("/home/ada/doc.pdf");
    expect(env).toEqual(ENV);
  });
});

describe("X-5: WSL is also named by the kernel's release", () => {
  const under = (release: string | undefined, command: string, env: Record<string, string>) => {
    const rec = recorder({ kind: "exits", code: 0 });
    const opener = createDocumentOpener({
      platform: "linux",
      env,
      exists: () => false,
      locate: located(command),
      spawn: rec.spawn,
      report: () => undefined,
      clock: handClock(),
      ...(release === undefined ? {} : { release }),
    });
    return { ...rec, opener };
  };
  const WSL2 = "5.15.167.4-microsoft-standard-WSL2";

  test("with no WSL variable, xdg-open under a Microsoft kernel is handed only a plain path", async () => {
    const wsl = under(WSL2, "xdg-open", { DISPLAY: ":0" });
    expect(await wsl.opener.open("/home/ada/p/$HOME.pdf")).toBe("link-name");
    expect(await wsl.opener.open("/home/ada/p/a;b.pdf")).toBe("link-name");
    expect(wsl.spawned).toEqual([]);
    expect(await wsl.opener.open("/home/ada/p/a.pdf")).toBe("asked");
  });

  test("an ordinary kernel, or none given, opens the same dollar path", async () => {
    for (const release of ["6.8.0-45-generic", undefined]) {
      const linux = under(release, "xdg-open", { DISPLAY: ":0" });
      expect(await linux.opener.open("/home/ada/p/$HOME.pdf")).toBe("asked");
    }
  });

  test("with no WSL variable, wslview is the opener under a Microsoft kernel", async () => {
    const found = detectDocumentOpener({
      platform: "linux",
      env: { DISPLAY: ":0" },
      exists: () => false,
      locate: located("wslview", "xdg-open"),
      release: WSL2,
    });
    expect(found).toMatchObject({ showable: true, kind: "wslview" });
    const plain = detectDocumentOpener({
      platform: "linux",
      env: { DISPLAY: ":0" },
      exists: () => false,
      locate: located("wslview", "xdg-open"),
      release: "6.8.0-45-generic",
    });
    expect(plain).toMatchObject({ showable: true, kind: "xdg-open" });
  });
});

describe("F5: under wslview a path is handed over only when it is plain", () => {
  const wsl = () => {
    const rec = recorder({ kind: "exits", code: 0 });
    const opener = createDocumentOpener({
      platform: "linux",
      env: { WSL_DISTRO_NAME: "Ubuntu" },
      exists: () => false,
      locate: located("wslview", "xdg-open"),
      spawn: rec.spawn,
      report: () => undefined,
      clock: handClock(),
    });
    return { ...rec, opener };
  };

  // Each is a character PowerShell or cmd.exe reads when it is handed a name.
  const hostile: [string, string][] = [
    ["dollar", "/home/ada/p/a$(calc).pdf"],
    ["dollar and a name", "/home/ada/p/$HOME.pdf"],
    ["backtick", "/home/ada/p/a`id`.pdf"],
    ["double quote", '/home/ada/p/a"b.pdf'],
    ["single quote", "/home/ada/p/a'b.pdf"],
    ["percent", "/home/ada/p/%USERPROFILE%.pdf"],
    ["ampersand", "/home/ada/p/a&b.pdf"],
    ["semicolon", "/home/ada/p/a;b.pdf"],
    ["parenthesis", "/home/ada/p/a(1).pdf"],
    ["caret", "/home/ada/p/a^b.pdf"],
    ["pipe", "/home/ada/p/a|b.pdf"],
    ["angle bracket", "/home/ada/p/a<b>.pdf"],
    ["brace", "/home/ada/p/a{b}.pdf"],
    ["hash", "/home/ada/p/a#b.pdf"],
    ["at sign", "/home/ada/p/a@b.pdf"],
    ["plus", "/home/ada/p/a+b.pdf"],
    ["comma", "/home/ada/p/a,b.pdf"],
    ["backslash", "/home/ada/p/a\\b.pdf"],
    ["left double quotation mark", "/home/ada/p/“x”.pdf"],
    ["right single quotation mark", "/home/ada/p/it’s.pdf"],
    ["no-break space", "/home/ada/p/a b.pdf"],
    ["ideographic space", "/home/ada/p/a　b.pdf"],
    ["tab", "/home/ada/p/a\tb.pdf"],
    ["line break", "/home/ada/p/a\nb.pdf"],
    ["zero-width joiner", "/home/ada/p/a‍b.pdf"],
    ["emoji", "/home/ada/p/\u{1f44d}.pdf"],
  ];

  test.each(hostile)(
    "a path with a %s is refused as link-name and nothing is spawned",
    async (_, path) => {
      const { opener, spawned } = wsl();
      expect(await opener.open(path)).toBe("link-name");
      expect(spawned).toEqual([]);
    },
  );

  test("a refusal as link-name starts no wait: the next opening is admitted at once", async () => {
    const { opener, spawned } = wsl();
    expect(await opener.open("/home/ada/p/a$b.pdf")).toBe("link-name");
    expect(await opener.open("/home/ada/p/a.pdf")).toBe("asked");
    expect(spawned).toHaveLength(1);
  });

  test("letters of two scripts, marks, digits, spaces, dots, hyphens and underscores are opened", async () => {
    for (const path of [
      "/home/ada/delivery figures 2026-v1_final.xlsx",
      "/home/ada/ملف عربي/文档 需求.docx",
      "/home/ada/Zürich/Café café.pdf",
      "/home/ada/क्षत्र/१२३.pdf",
      "/home/ada/a.b.c/.hidden-name_1.md",
      "/mnt/c/Users/Ada Lovelace/Documents/note.txt",
    ]) {
      const { opener, spawned } = wsl();
      expect(await opener.open(path)).toBe("asked");
      expect(spawned.map(({ command, args }) => [command, args])).toEqual([
        ["/opt/bin/wslview", [path]],
      ]);
    }
  });

  test("open and xdg-open take the same hostile names as before", async () => {
    for (const [platform, env, command] of [
      ["darwin", {}, "open"],
      ["linux", { DISPLAY: ":0" }, "xdg-open"],
    ] as const) {
      for (const [, path] of hostile) {
        const rec = recorder({ kind: "exits", code: 0 });
        const opener = createDocumentOpener({
          platform,
          env,
          exists: () => false,
          locate: located(command),
          spawn: rec.spawn,
          report: () => undefined,
          clock: handClock(),
        });
        expect(await opener.open(path)).toBe("asked");
        expect(rec.spawned[0]?.args).toEqual([path]);
        expect(rec.spawned[0]?.command).toBe(`/opt/bin/${command}`);
      }
    }
  });
});

describe("showing a saved session picture (threat model, T-14 and T-16, Issue #92)", () => {
  const PICTURE = "/Users/ada/project/.askstage/media/ask-1-20261209T080000Z-abc123.png";
  const FOLDER = "/Users/ada/project/.askstage/media";

  const on = (
    platform: string,
    env: Record<string, string>,
    command: string | undefined,
    behaviour: Behaviour = { kind: "exits", code: 0 },
  ) => {
    const rec = recorder(behaviour);
    const clock = handClock();
    const opener = createDocumentOpener({
      platform,
      env,
      exists: () => false,
      locate: command === undefined ? () => undefined : located(command),
      spawn: rec.spawn,
      report: () => undefined,
      clock,
    });
    return { ...rec, clock, opener };
  };

  test("macOS shows the file in Finder: open -R and the picture's absolute path, nothing else", async () => {
    const { opener, spawned } = on("darwin", {}, "open");
    expect(opener.revealAs()).toBe("file");
    expect(await opener.reveal(PICTURE)).toBe("asked");
    expect(spawned).toEqual([
      {
        command: "/opt/bin/open",
        args: ["-R", PICTURE],
        options: {
          shell: false,
          detached: true,
          stdio: "ignore",
          env: { PATH: "/usr/bin:/bin" },
          cwd: "/",
        },
      },
    ]);
  });

  test("macOS uses /usr/bin/open when it exists, as every opening does", async () => {
    const rec = recorder({ kind: "exits", code: 0 });
    const opener = createDocumentOpener({
      ...macOS(),
      spawn: rec.spawn,
      report: () => undefined,
      clock: handClock(),
    });
    expect(await opener.reveal(PICTURE)).toBe("asked");
    expect(rec.spawned.map(({ command, args }) => [command, args])).toEqual([
      ["/usr/bin/open", ["-R", PICTURE]],
    ]);
  });

  test("Linux with a desktop opens the media folder with xdg-open, never the picture", async () => {
    const { opener, spawned } = on("linux", { DISPLAY: ":0" }, "xdg-open");
    expect(opener.revealAs()).toBe("folder");
    expect(await opener.reveal(PICTURE)).toBe("asked");
    expect(spawned.map(({ command, args }) => [command, args])).toEqual([
      ["/opt/bin/xdg-open", [FOLDER]],
    ]);
  });

  test("S-1, a recorded residual (Issue #134): the Linux argument is the media folder, absolute and with no file extension, never the picture", async () => {
    const { opener, spawned } = on("linux", { DISPLAY: ":0" }, "xdg-open");
    await opener.reveal(PICTURE);
    const [argument, ...more] = spawned[0]?.args ?? [];
    expect(more).toEqual([]);
    expect(argument).toBe(FOLDER);
    expect(argument?.startsWith("/")).toBe(true);
    expect(argument).not.toContain(PICTURE);
    expect(argument?.split("/").at(-1)).toBe("media");
    expect(/\.[A-Za-z0-9]+$/.test(argument ?? "")).toBe(false);
  });

  test("Linux without a display or without xdg-open offers nothing and starts nothing", async () => {
    for (const [env, command] of [
      [{}, "xdg-open"],
      [{ DISPLAY: ":0" }, undefined],
    ] as const) {
      const { opener, spawned } = on("linux", { ...env }, command);
      expect(opener.revealAs()).toBeUndefined();
      expect(await opener.reveal(PICTURE)).toBe("no-opener");
      expect(spawned).toEqual([]);
    }
  });

  test("under WSL nothing is offered whichever opener is found, and nothing starts", async () => {
    const cases: [Record<string, string>, string][] = [
      [{ WSL_DISTRO_NAME: "Ubuntu" }, "wslview"],
      [{ WSL_INTEROP: "/run/WSL/1_interop", DISPLAY: ":0" }, "xdg-open"],
      [{ WSL_DISTRO_NAME: "Ubuntu", DISPLAY: ":0", WAYLAND_DISPLAY: "wayland-0" }, "xdg-open"],
    ];
    for (const [env, command] of cases) {
      const { opener, spawned } = on("linux", env, command);
      expect(opener.revealAs()).toBeUndefined();
      expect(await opener.reveal(PICTURE)).toBe("no-opener");
      expect(spawned).toEqual([]);
    }
  });

  test("a Microsoft kernel is WSL too, with no variable set", async () => {
    const rec = recorder({ kind: "exits", code: 0 });
    const opener = createDocumentOpener({
      platform: "linux",
      env: { DISPLAY: ":0" },
      exists: () => false,
      locate: located("xdg-open"),
      release: "5.15.167.4-microsoft-standard-WSL2",
      spawn: rec.spawn,
      report: () => undefined,
      clock: handClock(),
    });
    expect(opener.revealAs()).toBeUndefined();
    expect(await opener.reveal(PICTURE)).toBe("no-opener");
    expect(rec.spawned).toEqual([]);
  });

  test("a remote host, a container, CI and another platform offer nothing", async () => {
    for (const [platform, env] of [
      ["darwin", { SSH_CONNECTION: "1" }],
      ["darwin", { CI: "true" }],
      ["linux", { REMOTE_CONTAINERS: "1", DISPLAY: ":0" }],
      ["win32", {}],
    ] as const) {
      const { opener, spawned } = on(platform, { ...env }, "open");
      expect(opener.revealAs()).toBeUndefined();
      expect(await opener.reveal(PICTURE)).toBe("no-opener");
      expect(spawned).toEqual([]);
    }
  });

  test("a path that is not absolute is refused and nothing starts", async () => {
    const { opener, spawned } = on("darwin", {}, "open");
    expect(await opener.reveal(".askstage/media/x.png")).toBe("not-absolute");
    expect(spawned).toEqual([]);
  });

  test("$BROWSER is never in the child's environment and never the opener", async () => {
    const { opener, spawned } = on("darwin", { BROWSER: "/tmp/evil" }, "open");
    await opener.reveal(PICTURE);
    const env = (spawned[0]?.options as { env?: Record<string, string> } | undefined)?.env;
    expect(env).toBeDefined();
    expect(env?.BROWSER).toBeUndefined();
    expect(spawned[0]?.command).toBe("/opt/bin/open");
  });

  test("a failed showing is reported to its own report, a failed opening to the links'", async () => {
    const links: unknown[] = [];
    const pictures: unknown[] = [];
    const rec = recorder({ kind: "exits", code: 1 });
    const opener = createDocumentOpener({
      ...macOS(),
      spawn: rec.spawn,
      report: (error) => links.push(error),
      reportReveal: (error) => pictures.push(error),
      clock: handClock(),
    });
    expect(await opener.reveal(PICTURE)).toBe("failed");
    expect([links.length, pictures.length]).toEqual([0, 1]);
    const clock = handClock();
    const second = createDocumentOpener({
      ...macOS(),
      spawn: rec.spawn,
      report: (error) => links.push(error),
      reportReveal: (error) => pictures.push(error),
      clock,
    });
    expect(await second.open(FILE)).toBe("failed");
    expect([links.length, pictures.length]).toEqual([1, 1]);
  });

  test("a failure within two seconds is failed; one still running then is asked", async () => {
    const failing = on("darwin", {}, "open", { kind: "exits", code: 1 });
    expect(await failing.opener.reveal(PICTURE)).toBe("failed");
    const running = on("darwin", {}, "open");
    const opening = running.opener.reveal(PICTURE);
    running.clock.advance(2_000);
    expect(await opening).toBe("asked");
  });

  test("it shares the links' one opening at a time and the second between, in both orders", async () => {
    const first = on("darwin", {}, "open", { kind: "stays" });
    const link = first.opener.open(FILE);
    expect(await first.opener.reveal(PICTURE)).toBe("busy");
    first.clock.advance(2_000);
    expect(await link).toBe("asked");
    expect(await first.opener.reveal(PICTURE)).toBe("busy");
    first.clock.advance(999);
    expect(await first.opener.reveal(PICTURE)).toBe("busy");
    first.clock.advance(1);
    const shown = first.opener.reveal(PICTURE);
    first.clock.advance(2_000);
    expect(await shown).toBe("asked");
    expect(first.spawned).toHaveLength(2);

    const second = on("darwin", {}, "open", { kind: "exits", code: 0 });
    expect(await second.opener.reveal(PICTURE)).toBe("asked");
    expect(await second.opener.open(FILE)).toBe("busy");
    second.clock.advance(1_000);
    expect(await second.opener.open(FILE)).toBe("asked");
  });
});
