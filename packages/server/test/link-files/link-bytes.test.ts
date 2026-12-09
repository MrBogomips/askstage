import { afterAll, describe, expect, test } from "bun:test";
import {
  chmodSync,
  linkSync,
  mkdirSync,
  mkdtempSync,
  rmSync,
  symlinkSync,
  unlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { LINK_PICTURE_BYTES, LINK_VIEW_BYTES } from "@askstage/contract";
import { linkFilesOf } from "../../src/link-files.ts";
import { readPageFile } from "../../src/page-files.ts";

// The bytes of a file a link or a document names, for a picture (board protocol 1.4, Issue #124):
// the link files' rules (the confined open, no symbolic link, one name, the three looks) at the
// picture limit, without the check that the bytes are UTF-8. A page file and a Markdown file are
// read as before [F2, F9].

const made: string[] = [];
afterAll(() => {
  for (const folder of made) rmSync(folder, { recursive: true, force: true });
});
const project = (): string => {
  const root = mkdtempSync(join(tmpdir(), "askstage-link-bytes-"));
  made.push(root);
  mkdirSync(join(root, "img"));
  return root;
};
const PNG_START = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0xff, 0xfe, 0x00]);
const reasonOf = async (root: string, file: string, limit = LINK_PICTURE_BYTES) => {
  const result = await linkFilesOf(root).readBytes(file, limit);
  return result.ok ? "read" : result.reason;
};

describe("readBytes", () => {
  test("returns the bytes of a file that is not UTF-8, as they are now, each time", async () => {
    const root = project();
    writeFileSync(join(root, "img", "a.png"), PNG_START);
    const first = await linkFilesOf(root).readBytes("img/a.png", LINK_PICTURE_BYTES);
    expect(first.ok && [...first.bytes]).toEqual([...PNG_START]);
    writeFileSync(join(root, "img", "a.png"), Buffer.from([1, 2, 3]));
    const second = await linkFilesOf(root).readBytes("img/a.png", LINK_PICTURE_BYTES);
    expect(second.ok && [...second.bytes]).toEqual([1, 2, 3]);
    writeFileSync(join(root, "img", "a.png"), Buffer.alloc(0));
    expect(await linkFilesOf(root).readBytes("img/a.png", LINK_PICTURE_BYTES)).toEqual({
      ok: true,
      bytes: new Uint8Array(),
    });
  });

  test("takes a file of exactly the limit and refuses one byte more as too-large", async () => {
    const root = project();
    writeFileSync(join(root, "img", "limit.png"), Buffer.alloc(LINK_PICTURE_BYTES, 7));
    writeFileSync(join(root, "img", "over.png"), Buffer.alloc(LINK_PICTURE_BYTES + 1, 7));
    const limit = await linkFilesOf(root).readBytes("img/limit.png", LINK_PICTURE_BYTES);
    expect(limit.ok && limit.bytes.length).toBe(LINK_PICTURE_BYTES);
    expect(await reasonOf(root, "img/over.png")).toBe("too-large");
    expect(await reasonOf(root, "img/limit.png", LINK_PICTURE_BYTES - 1)).toBe("too-large");
  });

  test("refuses what the other looks refuse, with the same reasons, never throwing", async () => {
    const root = project();
    writeFileSync(join(root, "secret.png"), PNG_START);
    linkSync(join(root, "secret.png"), join(root, "img", "hard.png"));
    symlinkSync(join(root, "secret.png"), join(root, "img", "link.png"));
    mkdirSync(join(root, "img", "folder.png"));
    expect(await reasonOf(root, "img/hard.png")).toBe("not-a-file");
    expect(await reasonOf(root, "img/link.png")).toBe("not-a-file");
    expect(await reasonOf(root, "img/folder.png")).toBe("not-a-file");
    expect(await reasonOf(root, "img/missing.png")).toBe("not-found");
    expect(await reasonOf(root, "img/a.html")).toBe("invalid-path");
    expect(await reasonOf(root, "../secret.png")).toBe("invalid-path");
    expect(await reasonOf(join(root, "gone"), "img/a.png")).toBe("not-found");
    expect(await linkFilesOf(undefined).readBytes("img/a.png", 10)).toEqual({
      ok: false,
      reason: "not-found",
    });
  });

  test("a path through a symbolic link folder is refused", async () => {
    const root = project();
    const outside = mkdtempSync(join(tmpdir(), "askstage-link-bytes-out-"));
    made.push(outside);
    writeFileSync(join(outside, "a.png"), PNG_START);
    symlinkSync(outside, join(root, "img", "sub"));
    expect(await reasonOf(root, "img/sub/a.png")).toBe("not-a-file");
  });

  test("a name swapped for a symbolic link is refused: the open is made again", async () => {
    const root = project();
    const outside = mkdtempSync(join(tmpdir(), "askstage-link-bytes-out-"));
    made.push(outside);
    writeFileSync(join(outside, "secret.png"), PNG_START);
    writeFileSync(join(root, "img", "a.png"), PNG_START);
    expect(await reasonOf(root, "img/a.png")).toBe("read");
    unlinkSync(join(root, "img", "a.png"));
    symlinkSync(join(outside, "secret.png"), join(root, "img", "a.png"));
    expect(await reasonOf(root, "img/a.png")).toBe("not-a-file");
  });

  test("a file that cannot be opened is refused as not-a-file", async () => {
    if (process.getuid?.() === 0) return;
    const root = project();
    writeFileSync(join(root, "img", "locked.png"), PNG_START);
    chmodSync(join(root, "img", "locked.png"), 0o000);
    expect(await reasonOf(root, "img/locked.png")).toBe("not-a-file");
  });
});

describe("what the bytes' read left as it was", () => {
  test("a Markdown file that is not UTF-8 is still refused as not-text", async () => {
    const root = project();
    writeFileSync(join(root, "img", "binary.md"), Buffer.from([0x23, 0x20, 0xff, 0xfe]));
    expect(await linkFilesOf(root).read("img/binary.md")).toEqual({
      ok: false,
      reason: "not-text",
    });
  });

  test("a Markdown file over the view's limit is still too-large", async () => {
    const root = project();
    writeFileSync(join(root, "img", "over.md"), "x".repeat(LINK_VIEW_BYTES + 1));
    expect(await linkFilesOf(root).read("img/over.md")).toEqual({ ok: false, reason: "too-large" });
  });

  test("a page file that is not UTF-8 is still refused as not-text", async () => {
    const root = project();
    mkdirSync(join(root, ".askstage", "pages"), { recursive: true });
    writeFileSync(join(root, ".askstage", "pages", "p.html"), Buffer.from([0x3c, 0xff, 0xfe]));
    expect(await readPageFile(root, ".askstage/pages/p.html")).toEqual({
      ok: false,
      reason: "not-text",
    });
  });
});
