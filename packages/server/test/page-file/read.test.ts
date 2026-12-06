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
import { makeFolders, openConfined, pageFilesOf, readPageFile } from "../../src/page-files.ts";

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

const refusalOf = (root: string, file: unknown): string => {
  const result = readPageFile(root, file);
  return result.ok ? "read" : result.reason;
};

describe("readPageFile", () => {
  test("reads a valid page file with its exact bytes", () => {
    const { root, pages } = project();
    const bytes = Buffer.from("<!doctype html><p>café ✓</p>\n", "utf8");
    writeFileSync(join(pages, "one.html"), bytes);
    mkdirSync(join(pages, "nested"));
    writeFileSync(join(pages, "nested", "two.html"), "<p>two</p>");
    const read = readPageFile(root, page("one.html"));
    expect(read.ok).toBe(true);
    if (read.ok) expect(Buffer.from(read.bytes).equals(bytes)).toBe(true);
    const nested = readPageFile(root, page("nested/two.html"));
    expect(nested.ok && Buffer.from(nested.bytes).toString()).toBe("<p>two</p>");
  });

  test("refuses a path that is not a page path as invalid-path", () => {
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
      expect(refusalOf(root, file)).toBe("invalid-path");
    }
  });

  test("refuses a missing file as not-found", () => {
    const { root } = project();
    expect(refusalOf(root, page("missing.html"))).toBe("not-found");
    expect(refusalOf(root, page("missing-folder/x.html"))).toBe("not-found");
  });

  test("refuses a missing project root as not-found", () => {
    expect(refusalOf(join(tmpdir(), `askstage-no-such-root-${Date.now()}`), page("x.html"))).toBe(
      "not-found",
    );
  });

  test("refuses a symbolic link to a file as not-a-file", () => {
    const { root, pages } = project();
    const outside = join(temporaryFolder("askstage-outside-"), "x.html");
    writeFileSync(outside, "<p>outside</p>");
    symlinkSync(outside, join(pages, "link.html"));
    writeFileSync(join(pages, "real.html"), "<p>inside</p>");
    symlinkSync(join(pages, "real.html"), join(pages, "inner-link.html"));
    expect(refusalOf(root, page("link.html"))).toBe("not-a-file");
    expect(refusalOf(root, page("inner-link.html"))).toBe("not-a-file");
  });

  test("refuses a dangling symbolic link as not-a-file, saying nothing of its target", () => {
    const { root, pages } = project();
    symlinkSync(join(root, "nowhere.html"), join(pages, "dangling.html"));
    expect(refusalOf(root, page("dangling.html"))).toBe("not-a-file");
  });

  test("refuses a file reached through a symbolically linked folder on the path", () => {
    const { root, pages } = project();
    const outside = temporaryFolder("askstage-outside-");
    writeFileSync(join(outside, "x.html"), "<p>outside</p>");
    symlinkSync(outside, join(pages, "linked-dir"));
    expect(refusalOf(root, page("linked-dir/x.html"))).toBe("not-a-file");
  });

  test("refuses a symbolically linked pages folder", () => {
    const root = temporaryFolder("askstage-page-file-");
    const elsewhere = temporaryFolder("askstage-outside-");
    writeFileSync(join(elsewhere, "x.html"), "<p>outside</p>");
    mkdirSync(join(root, ".askstage"));
    symlinkSync(elsewhere, join(root, PAGES_FOLDER));
    expect(refusalOf(root, page("x.html"))).toBe("not-a-file");
  });

  test("refuses a symbolically linked .askstage folder", () => {
    const root = temporaryFolder("askstage-page-file-");
    const elsewhere = temporaryFolder("askstage-outside-");
    mkdirSync(join(elsewhere, "pages"));
    writeFileSync(join(elsewhere, "pages", "x.html"), "<p>outside</p>");
    symlinkSync(elsewhere, join(root, ".askstage"));
    expect(refusalOf(root, page("x.html"))).toBe("not-a-file");
  });

  test("refuses a linked folder on the path the same way whatever the link points to", () => {
    const root = temporaryFolder("askstage-page-file-");
    symlinkSync(join(root, "nowhere"), join(root, ".askstage"));
    expect(refusalOf(root, page("x.html"))).toBe("not-a-file");
    const other = project();
    symlinkSync(join(other.root, "nowhere"), join(other.pages, "dangling-dir"));
    expect(refusalOf(other.root, page("dangling-dir/x.html"))).toBe("not-a-file");
  });

  test("follows a symbolic link above the project root, which is the user's", () => {
    const { root, pages } = project();
    writeFileSync(join(pages, "x.html"), "<p>inside</p>");
    const alias = join(temporaryFolder("askstage-alias-"), "root");
    symlinkSync(root, alias);
    expect(refusalOf(alias, page("x.html"))).toBe("read");
  });

  test("refuses a file with a second name (a hard link) as not-a-file", () => {
    const { root, pages } = project();
    writeFileSync(join(root, "secret.html"), "<p>secret</p>");
    linkSync(join(root, "secret.html"), join(pages, "hard.html"));
    expect(refusalOf(root, page("hard.html"))).toBe("not-a-file");
  });

  test("refuses a FIFO without blocking", () => {
    const { root, pages } = project();
    const fifo = join(pages, "fifo.html");
    const made = Bun.spawnSync(["mkfifo", fifo]);
    expect(made.exitCode).toBe(0);
    // With no writer, an open without O_NONBLOCK would hang this test until its timeout.
    expect(refusalOf(root, page("fifo.html"))).toBe("not-a-file");
  });

  test("refuses a folder named like a page", () => {
    const { root, pages } = project();
    mkdirSync(join(pages, "folder.html"));
    expect(refusalOf(root, page("folder.html"))).toBe("not-a-file");
  });

  test("reads a file of exactly the size limit and refuses one byte more as too-large", () => {
    const { root, pages } = project();
    writeFileSync(join(pages, "limit.html"), "x".repeat(PAGE_LIMITS.pageBytes));
    writeFileSync(join(pages, "big.html"), "x".repeat(PAGE_LIMITS.pageBytes + 1));
    const limit = readPageFile(root, page("limit.html"));
    expect(limit.ok && limit.bytes.length).toBe(PAGE_LIMITS.pageBytes);
    expect(refusalOf(root, page("big.html"))).toBe("too-large");
  });

  test("refuses bytes that are not UTF-8 as not-text", () => {
    const { root, pages } = project();
    writeFileSync(join(pages, "binary.html"), Buffer.from([0x3c, 0x70, 0x3e, 0xff, 0xfe]));
    writeFileSync(join(pages, "cut.html"), Buffer.from([0x3c, 0x70, 0x3e, 0xe2, 0x9c]));
    expect(refusalOf(root, page("binary.html"))).toBe("not-text");
    expect(refusalOf(root, page("cut.html"))).toBe("not-text");
  });

  test("refuses every read on a platform that is neither darwin nor linux", () => {
    const { root, pages } = project();
    writeFileSync(join(pages, "x.html"), "<p>inside</p>");
    const platform = Object.getOwnPropertyDescriptor(process, "platform");
    Object.defineProperty(process, "platform", { value: "win32", configurable: true });
    try {
      expect(refusalOf(root, page("x.html"))).toBe("not-a-file");
    } finally {
      if (platform) Object.defineProperty(process, "platform", platform);
    }
    expect(refusalOf(root, page("x.html"))).toBe("read");
  });
});

describe("pageFilesOf", () => {
  test("reads through the project root it was given", () => {
    const { root, pages } = project();
    writeFileSync(join(pages, "x.html"), "<p>inside</p>");
    const read = pageFilesOf(root).read(page("x.html"));
    expect(read.ok && Buffer.from(read.bytes).toString()).toBe("<p>inside</p>");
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
