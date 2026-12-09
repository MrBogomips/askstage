import { afterAll, describe, expect, test } from "bun:test";
import {
  chmodSync,
  closeSync,
  constants,
  linkSync,
  lstatSync,
  mkdirSync,
  mkdtempSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { PAGE_LIMITS, PAGES_FOLDER } from "@askstage/contract";
import { type Looks, REAL_LOOKS } from "../../src/file-looks.ts";
import {
  type ChildPath,
  makeFolders,
  openBelow,
  openConfined,
  pageFilesOf,
  readPageFile,
} from "../../src/page-files.ts";

// The confined page-file reader (page contract, section 4.1; threat model T-6), on real temporary
// project folders.

const made: string[] = [];
afterAll(() => {
  for (const folder of made) rmSync(folder, { recursive: true, force: true });
});

const temporaryFolder = (prefix: string): string => {
  const folder = mkdtempSync(join(tmpdir(), prefix));
  made.push(folder);
  return folder;
};

/** A project root with an empty pages folder. */
const project = (): { root: string; pages: string } => {
  const root = temporaryFolder("askstage-page-file-");
  const pages = join(root, PAGES_FOLDER);
  mkdirSync(pages, { recursive: true });
  return { root, pages };
};

const page = (name: string): string => `${PAGES_FOLDER}/${name}`;

const refusalOf = async (root: string, file: unknown): Promise<string> => {
  const result = await readPageFile(root, file);
  return result.ok ? "read" : result.reason;
};

describe("readPageFile", () => {
  test("reads a valid page file with its exact bytes", async () => {
    const { root, pages } = project();
    const bytes = Buffer.from("<!doctype html><p>café ✓</p>\n", "utf8");
    writeFileSync(join(pages, "one.html"), bytes);
    mkdirSync(join(pages, "nested"));
    writeFileSync(join(pages, "nested", "two.html"), "<p>two</p>");
    const read = await readPageFile(root, page("one.html"));
    expect(read.ok).toBe(true);
    if (read.ok) expect(Buffer.from(read.bytes).equals(bytes)).toBe(true);
    const nested = await readPageFile(root, page("nested/two.html"));
    expect(nested.ok && Buffer.from(nested.bytes).toString()).toBe("<p>two</p>");
  });

  test("refuses a path that is not a page path as invalid-path", async () => {
    const { root } = project();
    writeFileSync(join(root, "secret.html"), "<p>secret</p>");
    for (const file of [
      "secret.html",
      "../secret.html",
      `${PAGES_FOLDER}/../../secret.html`,
      `${PAGES_FOLDER}/./x.html`,
      "/etc/hosts",
      join(root, "secret.html"),
      page("notes.txt"),
      page("x.html.txt"),
      page("a b.html"),
      42,
      undefined,
    ]) {
      expect(await refusalOf(root, file)).toBe("invalid-path");
    }
  });

  test("refuses a missing file as not-found", async () => {
    const { root } = project();
    expect(await refusalOf(root, page("missing.html"))).toBe("not-found");
    expect(await refusalOf(root, page("missing-folder/x.html"))).toBe("not-found");
  });

  test("refuses a missing project root as not-found", async () => {
    expect(
      await refusalOf(join(tmpdir(), `askstage-no-such-root-${Date.now()}`), page("x.html")),
    ).toBe("not-found");
  });

  test("refuses a symbolic link to a file as not-a-file", async () => {
    const { root, pages } = project();
    const outside = join(temporaryFolder("askstage-outside-"), "x.html");
    writeFileSync(outside, "<p>outside</p>");
    symlinkSync(outside, join(pages, "link.html"));
    writeFileSync(join(pages, "real.html"), "<p>inside</p>");
    symlinkSync(join(pages, "real.html"), join(pages, "inner-link.html"));
    expect(await refusalOf(root, page("link.html"))).toBe("not-a-file");
    expect(await refusalOf(root, page("inner-link.html"))).toBe("not-a-file");
  });

  test("refuses a dangling symbolic link as not-a-file, saying nothing of its target", async () => {
    const { root, pages } = project();
    symlinkSync(join(root, "nowhere.html"), join(pages, "dangling.html"));
    expect(await refusalOf(root, page("dangling.html"))).toBe("not-a-file");
  });

  test("refuses a file reached through a symbolically linked folder on the path", async () => {
    const { root, pages } = project();
    const outside = temporaryFolder("askstage-outside-");
    writeFileSync(join(outside, "x.html"), "<p>outside</p>");
    symlinkSync(outside, join(pages, "linked-dir"));
    expect(await refusalOf(root, page("linked-dir/x.html"))).toBe("not-a-file");
  });

  test("refuses a symbolically linked pages folder", async () => {
    const root = temporaryFolder("askstage-page-file-");
    const elsewhere = temporaryFolder("askstage-outside-");
    writeFileSync(join(elsewhere, "x.html"), "<p>outside</p>");
    mkdirSync(join(root, ".askstage"));
    symlinkSync(elsewhere, join(root, PAGES_FOLDER));
    expect(await refusalOf(root, page("x.html"))).toBe("not-a-file");
  });

  test("refuses a symbolically linked .askstage folder", async () => {
    const root = temporaryFolder("askstage-page-file-");
    const elsewhere = temporaryFolder("askstage-outside-");
    mkdirSync(join(elsewhere, "pages"));
    writeFileSync(join(elsewhere, "pages", "x.html"), "<p>outside</p>");
    symlinkSync(elsewhere, join(root, ".askstage"));
    expect(await refusalOf(root, page("x.html"))).toBe("not-a-file");
  });

  test("refuses a linked folder on the path the same way whatever the link points to", async () => {
    const root = temporaryFolder("askstage-page-file-");
    symlinkSync(join(root, "nowhere"), join(root, ".askstage"));
    expect(await refusalOf(root, page("x.html"))).toBe("not-a-file");
    const other = project();
    symlinkSync(join(other.root, "nowhere"), join(other.pages, "dangling-dir"));
    expect(await refusalOf(other.root, page("dangling-dir/x.html"))).toBe("not-a-file");
  });

  test("follows a symbolic link above the project root, which is the user's", async () => {
    const { root, pages } = project();
    writeFileSync(join(pages, "x.html"), "<p>inside</p>");
    const alias = join(temporaryFolder("askstage-alias-"), "root");
    symlinkSync(root, alias);
    expect(await refusalOf(alias, page("x.html"))).toBe("read");
  });

  test("refuses a file with a second name (a hard link) as not-a-file", async () => {
    const { root, pages } = project();
    writeFileSync(join(root, "secret.html"), "<p>secret</p>");
    linkSync(join(root, "secret.html"), join(pages, "hard.html"));
    expect(await refusalOf(root, page("hard.html"))).toBe("not-a-file");
  });

  test("refuses a FIFO without blocking", async () => {
    const { root, pages } = project();
    const fifo = join(pages, "fifo.html");
    const made = Bun.spawnSync(["mkfifo", fifo]);
    expect(made.exitCode).toBe(0);
    // With no writer, an open without O_NONBLOCK would hang this test until its timeout.
    expect(await refusalOf(root, page("fifo.html"))).toBe("not-a-file");
  });

  test("refuses a folder named like a page", async () => {
    const { root, pages } = project();
    mkdirSync(join(pages, "folder.html"));
    expect(await refusalOf(root, page("folder.html"))).toBe("not-a-file");
  });

  test("reads a file of exactly the size limit and refuses one byte more as too-large", async () => {
    const { root, pages } = project();
    writeFileSync(join(pages, "limit.html"), "x".repeat(PAGE_LIMITS.pageBytes));
    writeFileSync(join(pages, "big.html"), "x".repeat(PAGE_LIMITS.pageBytes + 1));
    const limit = await readPageFile(root, page("limit.html"));
    expect(limit.ok && limit.bytes.length).toBe(PAGE_LIMITS.pageBytes);
    expect(await refusalOf(root, page("big.html"))).toBe("too-large");
  });

  test("refuses bytes that are not UTF-8 as not-text", async () => {
    const { root, pages } = project();
    writeFileSync(join(pages, "binary.html"), Buffer.from([0x3c, 0x70, 0x3e, 0xff, 0xfe]));
    writeFileSync(join(pages, "cut.html"), Buffer.from([0x3c, 0x70, 0x3e, 0xe2, 0x9c]));
    expect(await refusalOf(root, page("binary.html"))).toBe("not-text");
    expect(await refusalOf(root, page("cut.html"))).toBe("not-text");
  });

  test("refuses every read on a platform that is neither darwin nor linux", async () => {
    const { root, pages } = project();
    writeFileSync(join(pages, "x.html"), "<p>inside</p>");
    const platform = Object.getOwnPropertyDescriptor(process, "platform");
    Object.defineProperty(process, "platform", { value: "win32", configurable: true });
    try {
      expect(await refusalOf(root, page("x.html"))).toBe("not-a-file");
    } finally {
      if (platform) Object.defineProperty(process, "platform", platform);
    }
    expect(await refusalOf(root, page("x.html"))).toBe("read");
  });
});

describe("a refusal for a file that kept changing (Issue #128)", () => {
  const CHANGING = { ok: false, reason: "not-a-file", changing: true } as const;

  test("a file still young after the wait, which a clock that does not move never settles, says it kept changing", async () => {
    const { root, pages } = project();
    writeFileSync(join(pages, "busy.html"), "<p>busy</p>");
    const frozen = REAL_LOOKS.now();
    const looks: Looks = { ...REAL_LOOKS, now: () => frozen, sleep: () => undefined };
    expect(await readPageFile(root, page("busy.html"), openConfined, looks)).toEqual(CHANGING);
  });

  test("a change time ahead of the clock says so in the same way", async () => {
    const { root, pages } = project();
    writeFileSync(join(pages, "ahead.html"), "<p>ahead</p>");
    const looks: Looks = { ...REAL_LOOKS, now: () => REAL_LOOKS.now() - 3_600_000_000_000n };
    expect(await readPageFile(root, page("ahead.html"), openConfined, looks)).toEqual(CHANGING);
  });

  test("a file with a second name, a folder and a link are refused without it: they are link problems", async () => {
    const { root, pages } = project();
    writeFileSync(join(root, "outside.html"), "<p>outside</p>");
    linkSync(join(root, "outside.html"), join(pages, "hard.html"));
    symlinkSync(join(root, "outside.html"), join(pages, "soft.html"));
    mkdirSync(join(pages, "dir.html"));
    await Bun.sleep(80);
    for (const name of ["hard.html", "soft.html", "dir.html"]) {
      expect(await readPageFile(root, page(name))).toEqual({ ok: false, reason: "not-a-file" });
    }
  });
});

describe("pageFilesOf", () => {
  test("a call's prepare reads through the project root, waiting for a page just written", async () => {
    const { root, pages } = project();
    writeFileSync(join(pages, "x.html"), "<p>inside</p>");
    const call = pageFilesOf(root).forCall?.();
    if (call === undefined) throw new Error("the page files have no call");
    await call.prepare?.([page("x.html"), "../x.html"]);
    const read = call.read(page("x.html"));
    expect(read.ok && Buffer.from(read.bytes).toString()).toBe("<p>inside</p>");
    expect(call.read("../x.html")).toEqual({ ok: false, reason: "invalid-path" });
  });

  test("a read that no prepare came before never waits: a page just written is refused", () => {
    const { root, pages } = project();
    writeFileSync(join(pages, "x.html"), "<p>inside</p>");
    expect(pageFilesOf(root).read(page("x.html"))).toEqual({
      ok: false,
      reason: "not-a-file",
      changing: true,
    });
    expect(pageFilesOf(root).read("../x.html")).toEqual({ ok: false, reason: "invalid-path" });
  });

  test("with no project root, refuses every read as not-found", () => {
    const files = pageFilesOf(undefined);
    expect(files.read(page("x.html"))).toEqual({ ok: false, reason: "not-found" });
    expect(files.read("../x.html")).toEqual({ ok: false, reason: "not-found" });
  });
});

describe("makeFolders and openConfined", () => {
  test("creates nested folders, each a real folder, and accepts folders that exist", () => {
    const root = temporaryFolder("askstage-page-file-");
    expect(makeFolders(root, [".askstage", "pages", "deep"])).toBe(true);
    expect(lstatSync(join(root, ".askstage", "pages", "deep")).isDirectory()).toBe(true);
    expect(makeFolders(root, [".askstage", "pages", "deep"])).toBe(true);
  });

  test("refuses to create below a symbolically linked folder", () => {
    const root = temporaryFolder("askstage-page-file-");
    const elsewhere = temporaryFolder("askstage-outside-");
    symlinkSync(elsewhere, join(root, ".askstage"));
    expect(makeFolders(root, [".askstage", "pages"])).toBe(false);
    expect(makeFolders(root, [".askstage"])).toBe(false);
  });

  test("refuses when a segment is a regular file, or the root is missing", () => {
    const root = temporaryFolder("askstage-page-file-");
    writeFileSync(join(root, ".askstage"), "not a folder");
    expect(makeFolders(root, [".askstage", "pages"])).toBe(false);
    expect(makeFolders(root, [".askstage"])).toBe(false);
    expect(makeFolders(join(root, "missing"), ["x"])).toBe(false);
  });

  // Root ignores folder permissions, so the refusal cannot be provoked when the tests run as root.
  test.skipIf(process.getuid?.() === 0)("refuses when a folder cannot be created", () => {
    const root = temporaryFolder("askstage-page-file-");
    mkdirSync(join(root, ".askstage"));
    chmodSync(join(root, ".askstage"), 0o500);
    try {
      expect(makeFolders(root, [".askstage", "pages"])).toBe(false);
    } finally {
      chmodSync(join(root, ".askstage"), 0o700);
    }
  });

  test("an exclusive create of a name that exists is refused as exists", () => {
    const { root, pages } = project();
    writeFileSync(join(pages, "x.html"), "<p>inside</p>");
    const flags = constants.O_WRONLY | constants.O_CREAT | constants.O_EXCL;
    expect(openConfined(root, [".askstage", "pages", "x.html"], flags)).toEqual({
      ok: false,
      reason: "exists",
    });
    const created = openConfined(root, [".askstage", "pages", "new.html"], flags);
    expect(created.ok).toBe(true);
    if (created.ok) closeSync(created.fd);
  });
});

// The Linux walk opens each folder through the one before it, by /proc/self/fd. Its logic is the
// same with a child named by its path, which every platform has: these tests run it so; the real
// /proc look-up runs in the tests above on Linux.
describe("openBelow, the folder-by-folder walk", () => {
  const byPath: ChildPath = (_fd, folderPath, name) => join(folderPath, name);
  const codeOf = (run: () => unknown): string | undefined => {
    try {
      const opened = run() as { ok: boolean; fd: number };
      if (opened.ok) closeSync(opened.fd);
      return undefined;
    } catch (error) {
      return (error as NodeJS.ErrnoException).code;
    }
  };

  test("opens a file folders down, and the root itself with no segment", () => {
    const { root, pages } = project();
    mkdirSync(join(pages, "sub"));
    writeFileSync(join(pages, "sub", "x.html"), "<p>x</p>");
    const segments = [...PAGES_FOLDER.split("/"), "sub", "x.html"];
    const opened = openBelow(root, segments, constants.O_RDONLY, byPath);
    expect(opened).toMatchObject({ ok: true, path: join(root, ...segments) });
    if (opened.ok) closeSync(opened.fd);
    const itself = openBelow(root, [], constants.O_RDONLY | constants.O_DIRECTORY, byPath);
    expect(itself).toMatchObject({ ok: true, path: root });
    if (itself.ok) closeSync(itself.fd);
  });

  test("a linked folder fails the same way whatever it points to, a linked file with ELOOP", () => {
    const { root, pages } = project();
    const elsewhere = temporaryFolder("askstage-outside-");
    writeFileSync(join(elsewhere, "x.html"), "<p>outside</p>");
    symlinkSync(elsewhere, join(pages, "real-target"));
    symlinkSync(join(root, "nowhere"), join(pages, "no-target"));
    symlinkSync(join(elsewhere, "x.html"), join(pages, "file-link.html"));
    const open =
      (...rest: string[]) =>
      () =>
        openBelow(root, [...PAGES_FOLDER.split("/"), ...rest], constants.O_RDONLY, byPath);
    // Linux says ELOOP for a linked folder, darwin ENOTDIR; openConfined refuses both as
    // not-a-file. What matters is that the target makes no difference: never ENOENT.
    const folderLink = codeOf(open("real-target", "x.html"));
    expect(["ELOOP", "ENOTDIR"]).toContain(folderLink ?? "opened");
    expect(codeOf(open("no-target", "x.html"))).toBe(folderLink);
    expect(codeOf(open("file-link.html"))).toBe("ELOOP");
  });

  test("a missing folder fails with ENOENT, a file in place of a folder with ENOTDIR", () => {
    const { root, pages } = project();
    writeFileSync(join(pages, "plain.html"), "x");
    const open =
      (...rest: string[]) =>
      () =>
        openBelow(root, [...PAGES_FOLDER.split("/"), ...rest], constants.O_RDONLY, byPath);
    expect(codeOf(open("missing", "x.html"))).toBe("ENOENT");
    expect(codeOf(open("plain.html", "x.html"))).toBe("ENOTDIR");
  });
});
