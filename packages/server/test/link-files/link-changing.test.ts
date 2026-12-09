import { afterAll, describe, expect, test } from "bun:test";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pictureLink, readLink } from "../../src/board-host/link-requests.ts";
import { type Looks, REAL_LOOKS } from "../../src/file-looks.ts";
import { linkFilesOf } from "../../src/link-files.ts";
import { PNG_RGB_3X2 } from "../board-host/picture-fixtures.ts";

// Issue #128: a linked file that kept changing while it was read keeps the reason of a missing
// file, with a detail that says so; a file that is really not a plain file is told as before.

const made: string[] = [];
afterAll(() => {
  for (const folder of made) rmSync(folder, { recursive: true, force: true });
});

const project = (): string => {
  const root = mkdtempSync(join(tmpdir(), "askstage-changing-"));
  made.push(root);
  mkdirSync(join(root, "docs"));
  writeFileSync(join(root, "docs", "doc.md"), "# Plan\n\n![flow](pic.png)\n");
  writeFileSync(join(root, "docs", "pic.png"), PNG_RGB_3X2);
  return root;
};

// A clock that does not move: a file written now is never settled.
const frozen = (): Looks => {
  const at = REAL_LOOKS.now();
  return { ...REAL_LOOKS, now: () => at, sleep: () => undefined };
};

const serving = (root: string, looks?: Looks) =>
  ({
    core: {
      link: () => ({ kind: "found", link: { kind: "markdown", name: "doc", file: "docs/doc.md" } }),
    },
    links: linkFilesOf(root, undefined, looks),
  }) as never;

describe("the link files' refusal for a file that kept changing", () => {
  test("the text and the bytes carry `changing`, and keep the reason not-a-file", async () => {
    const root = project();
    const files = linkFilesOf(root, undefined, frozen());
    expect(await files.read("docs/doc.md")).toEqual({
      ok: false,
      reason: "not-a-file",
      changing: true,
    });
    expect(await files.readBytes("docs/pic.png", 1_024)).toEqual({
      ok: false,
      reason: "not-a-file",
      changing: true,
    });
  });

  test("a missing file does not", async () => {
    const root = project();
    const files = linkFilesOf(root, undefined, frozen());
    expect(await files.read("docs/none.md")).toEqual({ ok: false, reason: "not-found" });
  });

  test("the board is refused as a missing file, with a detail that says the file kept changing", async () => {
    const root = project();
    const reply = await readLink(serving(root, frozen()), "ask", { id: 7, key: "doc" } as never);
    expect(reply).toMatchObject({ type: "refused", id: 7, reason: "link-missing" });
    expect(JSON.stringify(reply)).toContain("kept changing");
    const picture = await pictureLink(serving(root, frozen()), "ask", {
      id: 8,
      key: "doc",
      target: "pic.png",
    } as never);
    expect(picture).toMatchObject({ type: "refused", reason: "link-missing" });
  });

  test("a file that is gone is told as before", async () => {
    const root = project();
    rmSync(join(root, "docs", "doc.md"));
    const reply = await readLink(serving(root), "ask", { id: 9, key: "doc" } as never);
    expect(reply).toMatchObject({ type: "refused", reason: "link-missing" });
    expect(JSON.stringify(reply)).not.toContain("kept changing");
  });
});
