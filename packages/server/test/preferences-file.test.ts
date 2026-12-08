import { afterAll, describe, expect, test } from "bun:test";
import {
  chmodSync,
  lstatSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  realpathSync,
  rmSync,
  statSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { preferenceStorage, preferencesPath } from "../src/preferences-file.ts";

// Issue #2, the file adapter (docs/shell-seams.md, section 7.4; threat model, T-11): the path from
// the environment, the read, and the write through a temporary file renamed over the target.

const root = realpathSync(mkdtempSync(join(tmpdir(), "askstage-preferences-")));
afterAll(() => rmSync(root, { recursive: true, force: true }));

let count = 0;
/** A fresh XDG_CONFIG_HOME inside the temporary root; its `askstage` folder does not exist yet. */
const fresh = () => {
  count += 1;
  const xdg = join(root, `xdg-${count}`);
  mkdirSync(xdg);
  return { xdg, folder: join(xdg, "askstage"), file: join(xdg, "askstage", "preferences.json") };
};
const storageIn = (xdg: string) => {
  const storage = preferenceStorage({ env: { XDG_CONFIG_HOME: xdg } });
  if (storage === undefined) throw new Error("no storage");
  return storage;
};
const held = (file: string) => JSON.parse(readFileSync(file, "utf8")) as Record<string, unknown>;

describe("the path", () => {
  const home = join(root, "home");
  test.each([
    [
      "an absolute XDG_CONFIG_HOME",
      { XDG_CONFIG_HOME: "/x/xdg", HOME: home },
      "/x/xdg/askstage/preferences.json",
    ],
    ["HOME alone", { HOME: "/x/home" }, "/x/home/.config/askstage/preferences.json"],
    [
      "a relative XDG_CONFIG_HOME",
      { XDG_CONFIG_HOME: "conf", HOME: "/x/home" },
      "/x/home/.config/askstage/preferences.json",
    ],
    [
      "an empty XDG_CONFIG_HOME",
      { XDG_CONFIG_HOME: "", HOME: "/x/home" },
      "/x/home/.config/askstage/preferences.json",
    ],
    ["neither", {}, undefined],
    ["a relative HOME", { HOME: "home" }, undefined],
  ])("%s", (_case, env, expected) => {
    expect(preferencesPath(env)).toBe(expected);
  });

  test("with no path there is no storage: the preferences stay in memory", () => {
    expect(preferenceStorage({ env: {} })).toBeUndefined();
  });

  test("the storage names its path", () => {
    expect(preferenceStorage({ env: { HOME: "/x/home" } })?.path).toBe(
      "/x/home/.config/askstage/preferences.json",
    );
  });
});

describe("reading", () => {
  test("a missing file, and a missing folder, are absent", () => {
    const { xdg } = fresh();
    expect(storageIn(xdg).read()).toEqual({ kind: "absent" });
  });

  test("a file is its text", () => {
    const { xdg, folder, file } = fresh();
    mkdirSync(folder);
    writeFileSync(file, '{"version":"1.0","mode":"dark"}');
    expect(storageIn(xdg).read()).toEqual({
      kind: "read",
      text: '{"version":"1.0","mode":"dark"}',
    });
  });

  test("a link is never followed: it reads as absent", () => {
    const { xdg, folder, file } = fresh();
    mkdirSync(folder);
    const target = join(root, "elsewhere.json");
    writeFileSync(target, '{"version":"1.0","mode":"dark"}');
    symlinkSync(target, file);
    expect(storageIn(xdg).read()).toEqual({ kind: "absent" });
  });

  test("a folder where the file belongs is unreadable, and is never read", () => {
    const { xdg, folder, file } = fresh();
    mkdirSync(file, { recursive: true });
    expect(folder).toBeDefined();
    expect(storageIn(xdg).read()).toEqual({ kind: "unreadable", code: "EISDIR" });
  });

  test("a FIFO where the file belongs is unreadable, and the read does not wait on it", () => {
    const { xdg, folder, file } = fresh();
    mkdirSync(folder);
    expect(Bun.spawnSync(["mkfifo", file]).exitCode).toBe(0);
    expect(storageIn(xdg).read()).toEqual({ kind: "unreadable", code: "ENOTFILE" });
  });

  test("a file another account owns, or others can write, is unreadable", () => {
    const { xdg, folder, file } = fresh();
    mkdirSync(folder);
    writeFileSync(file, '{"version":"1.0","mode":"dark"}', { mode: 0o600 });
    const someoneElse = preferenceStorage({
      env: { XDG_CONFIG_HOME: xdg },
      uid: (process.getuid?.() ?? 0) + 1,
    });
    expect(someoneElse?.read()).toEqual({ kind: "unreadable", code: "EPERM" });
    chmodSync(file, 0o602);
    expect(storageIn(xdg).read()).toEqual({ kind: "unreadable", code: "EPERM" });
    chmodSync(file, 0o660);
    expect(storageIn(xdg).read()).toEqual({
      kind: "read",
      text: '{"version":"1.0","mode":"dark"}',
    });
  });

  test("a file past a megabyte is unreadable", () => {
    const { xdg, folder, file } = fresh();
    mkdirSync(folder);
    writeFileSync(file, "x".repeat(1_048_577));
    expect(storageIn(xdg).read()).toEqual({ kind: "unreadable", code: "EFBIG" });
  });
});

describe("writing", () => {
  test("creates the folder 0700 and the file 0600, holding the version and the change", async () => {
    const { xdg, folder, file } = fresh();
    await storageIn(xdg).write({ mode: "dark", widths: { chat: 360 } });
    expect(held(file)).toEqual({ version: "1.0", mode: "dark", widths: { chat: 360 } });
    expect(statSync(file).mode & 0o777).toBe(0o600);
    expect(statSync(folder).mode & 0o777).toBe(0o700);
  });

  test("reads the file again, merges, and keeps every key the change does not name, unknown ones too", async () => {
    const { xdg, folder, file } = fresh();
    mkdirSync(folder);
    writeFileSync(
      file,
      JSON.stringify({
        version: "1.2",
        theme: "Violet",
        density: "tight",
        widths: { rail: 300, chat: 340 },
      }),
    );
    await storageIn(xdg).write({ mode: "dark", widths: { chat: 360 } });
    expect(held(file)).toEqual({
      version: "1.2",
      theme: "Violet",
      density: "tight",
      mode: "dark",
      widths: { rail: 300, chat: 360 },
    });
  });

  test("two writers that wrote at different times keep each other's keys; for one key the last wins", async () => {
    const { xdg, file } = fresh();
    const one = storageIn(xdg);
    const two = storageIn(xdg);
    await one.write({ mode: "dark", list: "rail" });
    await two.write({ animation: "off", list: "strip", advance: "on" });
    await one.write({ widths: { rail: 300 } });
    expect(held(file)).toEqual({
      version: "1.0",
      mode: "dark",
      list: "strip",
      animation: "off",
      advance: "on",
      widths: { rail: 300 },
    });
  });

  test("a link at the file is replaced, not followed: its target is left as it is", async () => {
    const { xdg, folder, file } = fresh();
    mkdirSync(folder);
    const target = join(root, `target-${count}.json`);
    const original = '{"version":"1.0","mode":"light","secret":1}';
    writeFileSync(target, original);
    symlinkSync(target, file);
    await storageIn(xdg).write({ list: "rail" });
    expect(lstatSync(file).isSymbolicLink()).toBe(false);
    expect(held(file)).toEqual({ version: "1.0", list: "rail" });
    expect(readFileSync(target, "utf8")).toBe(original);
  });

  test("a FIFO at the file does not hold the write: it is replaced by the change", async () => {
    const { xdg, folder, file } = fresh();
    mkdirSync(folder);
    expect(Bun.spawnSync(["mkfifo", file]).exitCode).toBe(0);
    await storageIn(xdg).write({ mode: "dark" });
    expect(held(file)).toEqual({ version: "1.0", mode: "dark" });
  });

  test("a file that is not JSON, or not of major 1, is replaced by the change", async () => {
    const { xdg, folder, file } = fresh();
    mkdirSync(folder);
    writeFileSync(file, "{broken");
    await storageIn(xdg).write({ mode: "dark" });
    expect(held(file)).toEqual({ version: "1.0", mode: "dark" });
    writeFileSync(file, '{"version":"2.0","mode":"light","x":1}');
    await storageIn(xdg).write({ list: "rail" });
    expect(held(file)).toEqual({ version: "1.0", list: "rail" });
  });

  test("leaves no temporary file behind, after a write or a failed one", async () => {
    const { xdg, folder, file } = fresh();
    const storage = storageIn(xdg);
    await storage.write({ mode: "dark" });
    expect(readdirSync(folder)).toEqual(["preferences.json"]);
    rmSync(file);
    mkdirSync(join(file, "inside"), { recursive: true });
    await expect(storage.write({ mode: "light" })).rejects.toMatchObject({
      code: expect.any(String),
    });
    expect(readdirSync(folder)).toEqual(["preferences.json"]);
  });

  test("a folder that cannot be made rejects with the system's code", async () => {
    const { xdg } = fresh();
    writeFileSync(join(xdg, "askstage"), "a file where the folder belongs");
    await expect(storageIn(xdg).write({ mode: "dark" })).rejects.toMatchObject({
      code: expect.stringMatching(/^E/),
    });
  });

  test("a folder that exists keeps its own mode", async () => {
    const { xdg, folder } = fresh();
    mkdirSync(folder, { mode: 0o755 });
    chmodSync(folder, 0o755);
    await storageIn(xdg).write({ mode: "dark" });
    expect(statSync(folder).mode & 0o777).toBe(0o755);
  });
});
