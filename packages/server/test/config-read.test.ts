import { afterAll, describe, expect, test } from "bun:test";
import {
  chmodSync,
  mkdirSync,
  mkdtempSync,
  realpathSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  configFiles,
  type FileStatus,
  type OpenedFile,
  openConfigFile,
  readConfigFile,
} from "../src/config-files.ts";

// Reading the configuration files, on real temporary folders: the text, absent, unreadable, and
// whether another user can write the file or its folder. Every test passes its own environment,
// never the developer's.

const root = realpathSync(mkdtempSync(join(tmpdir(), "askstage-config-read-")));
afterAll(() => {
  chmodSync(root, 0o700);
  rmSync(root, { recursive: true, force: true });
});

let count = 0;
/** A fresh folder of mode 0700 holding `config.json` with `text`, unless `text` is undefined. */
const folderWith = (text?: string): { folder: string; file: string } => {
  count += 1;
  const folder = join(root, `case-${count}`);
  mkdirSync(folder, { mode: 0o700 });
  const file = join(folder, "config.json");
  if (text !== undefined) writeFileSync(file, text, { mode: 0o600 });
  return { folder, file };
};

const asRoot = process.getuid?.() === 0;
const TEXT = '{"version": "1.0", "theme": "dark"}\n';

describe("a configuration file", () => {
  test("absent", async () => {
    expect(await readConfigFile(folderWith().file)).toEqual({ kind: "absent" });
  });

  test("no path at all reads as absent", async () => {
    expect(await readConfigFile(undefined)).toEqual({ kind: "absent" });
  });

  test("a regular file gives its text", async () => {
    const { file } = folderWith(TEXT);
    expect(await readConfigFile(file)).toEqual({ kind: "read", text: TEXT, othersCanWrite: false });
  });

  test.skipIf(asRoot)("a file the user cannot read is unreadable", async () => {
    const { file } = folderWith(TEXT);
    chmodSync(file, 0o000);
    expect(await readConfigFile(file)).toEqual({ kind: "unreadable", code: "EACCES" });
  });

  test("a symlinked file is read through", async () => {
    const target = folderWith(TEXT).file;
    const { file } = folderWith();
    symlinkSync(target, file);
    expect(await readConfigFile(file)).toEqual({ kind: "read", text: TEXT, othersCanWrite: false });
  });

  test("a symlink to nothing reads as absent", async () => {
    const { file } = folderWith();
    symlinkSync(join(root, "nowhere.json"), file);
    expect(await readConfigFile(file)).toEqual({ kind: "absent" });
  });

  test("a directory in the file's place is unreadable", async () => {
    const { file } = folderWith();
    mkdirSync(file);
    expect(await readConfigFile(file)).toEqual({ kind: "unreadable", code: "EISDIR" });
  });

  test("a file in a folder's place is unreadable", async () => {
    const { file } = folderWith(TEXT);
    expect(await readConfigFile(join(file, "config.json"))).toEqual({
      kind: "unreadable",
      code: "ENOTDIR",
    });
  });

  test("a named pipe in the file's place is unreadable, and never opened", async () => {
    const { file } = folderWith();
    const made = Bun.spawnSync(["mkfifo", file]);
    expect(made.exitCode).toBe(0);
    expect(await readConfigFile(file)).toEqual({ kind: "unreadable", code: "ENOTFILE" });
  });

  test("a read that fails with no code is unreadable as EIO", async () => {
    const { file } = folderWith(TEXT);
    const open = async (path: string): Promise<OpenedFile> => ({
      ...(await openConfigFile(path)),
      read: async () => {
        throw new Error("the disk went away");
      },
    });
    expect(await readConfigFile(file, { open })).toEqual({ kind: "unreadable", code: "EIO" });
  });

  test("a file larger than a configuration can be is unreadable, and never read", async () => {
    const { file } = folderWith(" ".repeat(1_048_577));
    expect(await readConfigFile(file)).toEqual({ kind: "unreadable", code: "EFBIG" });
  });

  test("a file of exactly the limit is read; one byte more is too large", async () => {
    expect(await readConfigFile(folderWith("0123456789").file, {}, 10)).toMatchObject({
      kind: "read",
      text: "0123456789",
    });
    expect(await readConfigFile(folderWith("0123456789!").file, {}, 10)).toEqual({
      kind: "unreadable",
      code: "EFBIG",
    });
  });

  test("a byte-order mark is kept, as a read of the file gives it", async () => {
    const { file } = folderWith("\uFEFF{}");
    expect(await readConfigFile(file)).toMatchObject({ kind: "read", text: "\uFEFF{}" });
  });
});

/** What the descriptor's `fstat` says, whatever a name said before it was opened. */
type Spy = { reads: number[]; closed: number; opened: number };
const opening =
  (
    spy: Spy,
    over: { status?: (real: FileStatus) => FileStatus; read?: (limit: number) => Uint8Array },
  ) =>
  async (path: string): Promise<OpenedFile> => {
    const real = await openConfigFile(path);
    spy.opened += 1;
    return {
      stat: async () => (over.status ? over.status(await real.stat()) : real.stat()),
      read: async (limit) => {
        spy.reads.push(limit);
        return over.read ? over.read(limit) : real.read(limit);
      },
      close: async () => {
        spy.closed += 1;
        await real.close();
      },
    };
  };
const spyOn = (): Spy => ({ reads: [], closed: 0, opened: 0 });
const statusOf = (real: FileStatus, over: Partial<FileStatus>): FileStatus => ({
  mode: over.mode ?? real.mode,
  uid: over.uid ?? real.uid,
  size: over.size ?? real.size,
  isFile: over.isFile ?? (() => real.isFile()),
  isDirectory: over.isDirectory ?? (() => real.isDirectory()),
});

/** Settles within a second, or fails the test instead of hanging it. */
const settles = <T>(work: Promise<T>): Promise<T> =>
  Promise.race([
    work,
    new Promise<never>((_, reject) => setTimeout(() => reject(new Error("never settled")), 1500)),
  ]);

describe("the checks are made on the opened file (T-14)", () => {
  test("a name that was a small file and opens as a non-file is unreadable, and never read", async () => {
    const { file } = folderWith(TEXT);
    const spy = spyOn();
    const open = opening(spy, {
      status: (real) => statusOf(real, { isFile: () => false, size: 0 }),
    });
    expect(await settles(readConfigFile(file, { open }))).toEqual({
      kind: "unreadable",
      code: "ENOTFILE",
    });
    expect(spy.reads).toEqual([]);
    expect(spy.closed).toBe(1);
  });

  test("a name that opens as a directory is unreadable as EISDIR", async () => {
    const { file } = folderWith(TEXT);
    const spy = spyOn();
    const open = opening(spy, { status: (real) => statusOf(real, { isDirectory: () => true }) });
    expect(await readConfigFile(file, { open })).toEqual({ kind: "unreadable", code: "EISDIR" });
    expect(spy.reads).toEqual([]);
    expect(spy.closed).toBe(1);
  });

  test("an opened file larger than the limit is EFBIG, whatever an earlier stat said", async () => {
    const { file } = folderWith(TEXT);
    const spy = spyOn();
    const open = opening(spy, { status: (real) => statusOf(real, { size: 5_000_000 }) });
    const small = async (path: string) => statusOf(await stat(path), { size: 1 });
    expect(await readConfigFile(file, { open, stat: small })).toEqual({
      kind: "unreadable",
      code: "EFBIG",
    });
    expect(spy.reads).toEqual([]);
    expect(spy.closed).toBe(1);
  });

  test("a file that grew after the status is read for no more than the limit and a byte", async () => {
    const { file } = folderWith(TEXT);
    const spy = spyOn();
    const open = opening(spy, {
      status: (real) => statusOf(real, { size: 1 }),
      read: (limit) => new Uint8Array(limit).fill(32),
    });
    expect(await readConfigFile(file, { open }, 100)).toEqual({
      kind: "unreadable",
      code: "EFBIG",
    });
    expect(spy.reads).toEqual([101]);
    expect(spy.closed).toBe(1);
  });

  test("the descriptor is closed after a read, and after a read that fails", async () => {
    const { file } = folderWith(TEXT);
    const ok = spyOn();
    await readConfigFile(file, { open: opening(ok, {}) });
    expect(ok.closed).toBe(1);
    const failing = spyOn();
    await readConfigFile(file, {
      open: opening(failing, {
        read: () => {
          throw Object.assign(new Error("gone"), { code: "EIO" });
        },
      }),
    });
    expect(failing.closed).toBe(1);
  });

  test("a failed open is reported with its code, and nothing is left to close", async () => {
    const { file } = folderWith(TEXT);
    const open = async (): Promise<OpenedFile> => {
      throw Object.assign(new Error("no"), { code: "EMFILE" });
    };
    expect(await readConfigFile(file, { open })).toEqual({ kind: "unreadable", code: "EMFILE" });
  });

  test("the owner and mode come from the opened file, not from its name", async () => {
    const { file } = folderWith(TEXT);
    const spy = spyOn();
    const mine = process.getuid?.() ?? 0;
    const open = opening(spy, { status: (real) => statusOf(real, { mode: 0o100666 }) });
    expect(await readConfigFile(file, { open })).toMatchObject({ othersCanWrite: true });
    const other = opening(spy, { status: (real) => statusOf(real, { uid: mine + 1 }) });
    expect(await readConfigFile(file, { open: other })).toMatchObject({ othersCanWrite: true });
  });

  const hasMkfifo = Bun.spawnSync(["which", "mkfifo"]).exitCode === 0;

  test.skipIf(!hasMkfifo)(
    "a named pipe swapped in after the stat settles as unreadable and never blocks",
    async () => {
      const { file } = folderWith();
      expect(Bun.spawnSync(["mkfifo", file]).exitCode).toBe(0);
      const small = folderWith(TEXT).file;
      const lying = async (path: string): Promise<FileStatus> => stat(path === file ? small : path);
      expect(await settles(readConfigFile(file, { stat: lying }))).toEqual({
        kind: "unreadable",
        code: "ENOTFILE",
      });
    },
  );

  test.skipIf(!hasMkfifo)("a named pipe with a writer settles as unreadable too", async () => {
    const { file } = folderWith();
    expect(Bun.spawnSync(["mkfifo", file]).exitCode).toBe(0);
    const writer = Bun.spawn(["sh", "-c", `exec 3<>"${file}"; sleep 3`]);
    try {
      expect(await settles(readConfigFile(file))).toEqual({
        kind: "unreadable",
        code: "ENOTFILE",
      });
    } finally {
      writer.kill();
    }
  });
});

describe("others can write it", () => {
  test("when the file is group-writable", async () => {
    const { file } = folderWith(TEXT);
    chmodSync(file, 0o620);
    expect(await readConfigFile(file)).toMatchObject({ kind: "read", othersCanWrite: true });
  });

  test("when the file is world-writable", async () => {
    const { file } = folderWith(TEXT);
    chmodSync(file, 0o602);
    expect(await readConfigFile(file)).toMatchObject({ kind: "read", othersCanWrite: true });
  });

  test("when its folder is world-writable", async () => {
    const { folder, file } = folderWith(TEXT);
    chmodSync(folder, 0o777);
    expect(await readConfigFile(file)).toMatchObject({ kind: "read", othersCanWrite: true });
  });

  test("when a symlinked file's own folder, or its target's, is writable by others", async () => {
    const target = folderWith(TEXT);
    const link = folderWith();
    symlinkSync(target.file, link.file);
    chmodSync(target.folder, 0o770);
    expect(await readConfigFile(link.file)).toMatchObject({ othersCanWrite: true });
    chmodSync(target.folder, 0o700);
    chmodSync(link.folder, 0o730);
    expect(await readConfigFile(link.file)).toMatchObject({ othersCanWrite: true });
  });

  test("when another owner holds the file or its folder", async () => {
    const { folder, file } = folderWith(TEXT);
    const someoneElse =
      (held: string) =>
      async (path: string): Promise<FileStatus> => {
        const status = await stat(path);
        return {
          mode: status.mode,
          size: status.size,
          uid: path === held ? status.uid + 1 : status.uid,
          isFile: () => status.isFile(),
          isDirectory: () => status.isDirectory(),
        };
      };
    const fileOfSomeoneElse = async (path: string): Promise<OpenedFile> => {
      const real = await openConfigFile(path);
      return {
        ...real,
        stat: async () => {
          const status = await real.stat();
          return {
            mode: status.mode,
            size: status.size,
            uid: status.uid + 1,
            isFile: () => status.isFile(),
            isDirectory: () => status.isDirectory(),
          };
        },
      };
    };
    const held1 = await readConfigFile(file, { open: fileOfSomeoneElse });
    expect(held1).toEqual({ kind: "read", text: TEXT, othersCanWrite: true });
    for (const held of [folder]) {
      const read = await readConfigFile(file, { stat: someoneElse(held) });
      expect({ held, read }).toEqual({
        held,
        read: { kind: "read", text: TEXT, othersCanWrite: true },
      });
    }
  });

  test("when the folder's status cannot be read", async () => {
    const { folder, file } = folderWith(TEXT);
    const failing = async (path: string): Promise<FileStatus> => {
      if (path === folder) throw Object.assign(new Error("denied"), { code: "EACCES" });
      return stat(path);
    };
    expect(await readConfigFile(file, { stat: failing })).toMatchObject({
      kind: "read",
      othersCanWrite: true,
    });
  });

  test("not when the file is 0644 in a 0755 folder the user owns", async () => {
    const { folder, file } = folderWith(TEXT);
    chmodSync(file, 0o644);
    chmodSync(folder, 0o755);
    expect(await readConfigFile(file)).toMatchObject({ othersCanWrite: false });
  });
});

describe("the adapter's reads", () => {
  test("read the user and the project file at their paths, with the panel's paths", async () => {
    const home = folderWith().folder;
    const project = folderWith().folder;
    mkdirSync(join(home, ".config/askstage"), { recursive: true, mode: 0o700 });
    mkdirSync(join(project, ".askstage"));
    writeFileSync(join(home, ".config/askstage/config.json"), TEXT, { mode: 0o600 });
    writeFileSync(join(project, ".askstage/config.json"), '{"version": "1.0"}', { mode: 0o600 });
    const files = configFiles({ env: { HOME: home, CLAUDE_PROJECT_DIR: project } });
    expect(files.paths).toEqual({
      user: "~/.config/askstage/config.json",
      project: ".askstage/config.json",
    });
    expect(await files.userFile()).toEqual({ kind: "read", text: TEXT, othersCanWrite: false });
    expect(await files.projectFile()).toEqual({
      kind: "read",
      text: '{"version": "1.0"}',
      othersCanWrite: false,
    });
  });

  test("read no file without HOME, XDG_CONFIG_HOME or CLAUDE_PROJECT_DIR", async () => {
    const files = configFiles({ env: {} });
    expect(files.paths).toEqual({});
    expect(await files.userFile()).toEqual({ kind: "absent" });
    expect(await files.projectFile()).toEqual({ kind: "absent" });
  });

  test("touch nothing until a file is read", async () => {
    const calls: string[] = [];
    const files = configFiles({
      env: { HOME: root, CLAUDE_PROJECT_DIR: root },
      fs: {
        open: async (path) => {
          calls.push(path);
          return openConfigFile(path);
        },
      },
    });
    expect(calls).toEqual([]);
    await files.userFile();
    expect(calls.length).toBeGreaterThan(0);
  });
});
