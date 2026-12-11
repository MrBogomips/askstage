import { afterAll, describe, expect, test } from "bun:test";
import {
  chmodSync,
  linkSync,
  mkdirSync,
  mkdtempSync,
  realpathSync,
  rmSync,
  symlinkSync,
  unlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { isAbsolute, join } from "node:path";
import { LINK_VIEW_BYTES } from "@askstage/contract";
import { errorCode } from "../../src/file-errors.ts";
import { linkFilesOf } from "../../src/link-files.ts";
import {
  type ChildPath,
  type ConfinedOpener,
  openBelow,
  openConfined,
} from "../../src/page-files.ts";

// The files a link names (page contract, section 3.1; threat model T-6 and T-16): the look at the
// declaration, which reads nothing; the read for the Markdown view; and the absolute path for the
// system's opener. Each on real temporary folders, once with the platform's own open and once with
// the folder-by-folder walk Linux uses, so that both branches are held on any machine [F2].

const made: string[] = [];
afterAll(() => {
  for (const folder of made) rmSync(folder, { recursive: true, force: true });
});

const temporaryFolder = (prefix: string): string => {
  const folder = mkdtempSync(join(tmpdir(), prefix));
  made.push(folder);
  return folder;
};

const project = (): string => {
  const root = temporaryFolder("askstage-link-files-");
  mkdirSync(join(root, "docs"));
  return root;
};

const byPath: ChildPath = (_fd, folderPath, name) => join(folderPath, name);

/** Linux's walk, which looks each folder up by its path here, as `openBelow`'s own tests do. */
const walking: ConfinedOpener = (root, segments, flags) => {
  let real: string;
  try {
    real = realpathSync(root);
  } catch {
    return { ok: false, reason: "not-found" };
  }
  try {
    return openBelow(real, segments, flags, byPath);
  } catch (error) {
    const code = errorCode(error);
    return { ok: false, reason: code === "ENOENT" ? "not-found" : "not-a-file" };
  }
};

const openers: [string, ConfinedOpener][] = [
  ["the platform's own open", openConfined],
  ["the folder-by-folder walk", walking],
];

describe.each(openers)("the link files, with %s", (_name, open) => {
  const files = (root: string | undefined) => linkFilesOf(root, open);
  const checkOf = (root: string, file: string) => {
    const result = files(root).check(file);
    return result.ok ? "ok" : result.reason;
  };
  const readOf = async (root: string, file: string) => {
    const result = await files(root).read(file);
    return result.ok ? "read" : result.reason;
  };
  const pathOf = (root: string, file: string) => {
    const result = files(root).absolutePath(file);
    return result.ok ? "path" : result.reason;
  };

  describe("the check at the declaration", () => {
    test("F2: takes a regular file with one name, with spaces and letters of any script in its names", () => {
      const root = project();
      mkdirSync(join(root, "docs", "Übersicht 文档"), { recursive: true });
      writeFileSync(join(root, "docs", "delivery figures.xlsx"), "x");
      writeFileSync(join(root, "docs", "Übersicht 文档", "需求 草稿.md"), "# x");
      writeFileSync(join(root, "README.markdown"), "# x");
      for (const file of [
        "docs/delivery figures.xlsx",
        "docs/Übersicht 文档/需求 草稿.md",
        "README.markdown",
      ]) {
        expect(checkOf(root, file)).toBe("ok");
      }
    });

    test("F2: reads nothing: a file over the view's limit, or not UTF-8, is still a file", () => {
      const root = project();
      writeFileSync(join(root, "docs", "big.md"), "x".repeat(LINK_VIEW_BYTES + 1));
      writeFileSync(join(root, "docs", "binary.md"), Buffer.from([0xff, 0xfe, 0x00]));
      expect(checkOf(root, "docs/big.md")).toBe("ok");
      expect(checkOf(root, "docs/binary.md")).toBe("ok");
    });

    test("F2: refuses a path the grammar refuses as invalid-path", () => {
      const root = project();
      writeFileSync(join(root, "docs", "a.php"), "x");
      writeFileSync(join(root, "secret.md"), "x");
      for (const file of [
        "docs/a.php",
        "../secret.md",
        "docs/../secret.md",
        "/etc/hosts.txt",
        "docs//a.md",
        "docs\\a.md",
        "",
      ]) {
        expect(checkOf(root, file)).toBe("invalid-path");
      }
      expect(files(root).check(42 as never)).toEqual({ ok: false, reason: "invalid-path" });
    });

    test("F2: refuses a file that is not there, and a project root that is not there, as not-found", () => {
      const root = project();
      expect(checkOf(root, "docs/missing.md")).toBe("not-found");
      expect(checkOf(root, "nowhere/missing.md")).toBe("not-found");
      expect(checkOf(join(tmpdir(), `askstage-no-such-root-${Date.now()}`), "docs/a.md")).toBe(
        "not-found",
      );
    });

    test("F2: refuses a symbolic link at any position, whatever it points to, as not-a-file", () => {
      const root = project();
      const outside = temporaryFolder("askstage-outside-");
      writeFileSync(join(outside, "x.md"), "outside");
      writeFileSync(join(root, "docs", "real.md"), "inside");
      mkdirSync(join(root, "real-dir"));
      writeFileSync(join(root, "real-dir", "x.md"), "inside");
      symlinkSync(join(outside, "x.md"), join(root, "docs", "outside.md"));
      symlinkSync(join(root, "docs", "real.md"), join(root, "docs", "inside.md"));
      symlinkSync(join(root, "nowhere.md"), join(root, "docs", "dangling.md"));
      symlinkSync(outside, join(root, "linked-outside"));
      symlinkSync(join(root, "real-dir"), join(root, "linked-inside"));
      symlinkSync(join(root, "nowhere"), join(root, "linked-dangling"));
      const refusals = [
        "docs/outside.md",
        "docs/inside.md",
        "docs/dangling.md",
        "linked-outside/x.md",
        "linked-inside/x.md",
        "linked-dangling/x.md",
      ].map((file) => checkOf(root, file));
      // The same answer whatever the link points to: a refusal says nothing of the target.
      expect(new Set(refusals)).toEqual(new Set(["not-a-file"]));
    });

    test("F2: follows a symbolic link above the project root, which is the user's", () => {
      const root = project();
      writeFileSync(join(root, "docs", "x.md"), "inside");
      const alias = join(temporaryFolder("askstage-alias-"), "root");
      symlinkSync(root, alias);
      expect(checkOf(alias, "docs/x.md")).toBe("ok");
    });

    test("F2: refuses a second name (a hard link), a folder and a FIFO as not-a-file, the FIFO without blocking", () => {
      const root = project();
      writeFileSync(join(root, "secret.md"), "secret");
      linkSync(join(root, "secret.md"), join(root, "docs", "hard.md"));
      mkdirSync(join(root, "docs", "folder.md"));
      expect(Bun.spawnSync(["mkfifo", join(root, "docs", "fifo.md")]).exitCode).toBe(0);
      for (const file of ["docs/hard.md", "docs/folder.md", "docs/fifo.md"]) {
        expect(checkOf(root, file)).toBe("not-a-file");
      }
    });

    test("F2: a file that cannot be opened is refused as not-a-file", () => {
      if (process.getuid?.() === 0) return;
      const root = project();
      writeFileSync(join(root, "docs", "locked.md"), "x");
      chmodSync(join(root, "docs", "locked.md"), 0o000);
      expect(checkOf(root, "docs/locked.md")).toBe("not-a-file");
    });
  });

  describe("the read of a source file (1.4)", () => {
    test("F12: the same reader: text, no link at any position, text only, the view's size", async () => {
      const root = project();
      mkdirSync(join(root, "src"));
      mkdirSync(join(root, "real"));
      writeFileSync(join(root, "src", "retry.ts"), "export const retry = 1; // é\n");
      writeFileSync(join(root, "src", "binary.ts"), Buffer.from([0xff, 0xfe, 0x00]));
      writeFileSync(join(root, "src", "big.ts"), "x".repeat(LINK_VIEW_BYTES + 1));
      writeFileSync(join(root, "real", "inner.ts"), "secret");
      symlinkSync(join(root, "real", "inner.ts"), join(root, "src", "link.ts"));
      symlinkSync(join(root, "real"), join(root, "src", "dir"));
      expect(await files(root).read("src/retry.ts")).toMatchObject({
        ok: true,
        text: "export const retry = 1; // é\n",
      });
      expect(await readOf(root, "src/binary.ts")).toBe("not-text");
      expect(await readOf(root, "src/big.ts")).toBe("too-large");
      expect(await readOf(root, "src/link.ts")).toBe("not-a-file");
      expect(await readOf(root, "src/dir/inner.ts")).toBe("not-a-file");
      // A name the grammar refuses is never opened: a dotfile, a lock file, a type not listed.
      expect(await readOf(root, "src/.secrets.json")).toBe("invalid-path");
      expect(await readOf(root, "package-lock.json")).toBe("invalid-path");
      expect(await readOf(root, "src/key.pem")).toBe("invalid-path");
    });
  });

  describe("the read for the Markdown view", () => {
    test("F2: returns the file's text as it is now, each time", async () => {
      const root = project();
      const file = join(root, "docs", "a.md");
      writeFileSync(file, "# First\n\ncafé ✓\n");
      expect(await files(root).read("docs/a.md")).toEqual({
        ok: true,
        text: "# First\n\ncafé ✓\n",
        bytes: Buffer.byteLength("# First\n\ncafé ✓\n"),
      });
      writeFileSync(file, "# Second\n");
      expect(await files(root).read("docs/a.md")).toEqual({
        ok: true,
        text: "# Second\n",
        bytes: 9,
      });
      writeFileSync(file, "");
      expect(await files(root).read("docs/a.md")).toEqual({ ok: true, text: "", bytes: 0 });
    });

    test("F2: takes a file of exactly the limit and refuses one byte more as too-large", async () => {
      const root = project();
      writeFileSync(join(root, "docs", "limit.md"), "x".repeat(LINK_VIEW_BYTES));
      writeFileSync(join(root, "docs", "over.md"), "x".repeat(LINK_VIEW_BYTES + 1));
      const limit = await files(root).read("docs/limit.md");
      expect(limit.ok && limit.text.length).toBe(LINK_VIEW_BYTES);
      expect(await readOf(root, "docs/over.md")).toBe("too-large");
    });

    test("F2: refuses bytes that are not UTF-8 as not-text", async () => {
      const root = project();
      writeFileSync(join(root, "docs", "binary.md"), Buffer.from([0x23, 0x20, 0xff, 0xfe]));
      writeFileSync(join(root, "docs", "cut.md"), Buffer.from([0x23, 0x20, 0xe2, 0x9c]));
      expect(await readOf(root, "docs/binary.md")).toBe("not-text");
      expect(await readOf(root, "docs/cut.md")).toBe("not-text");
    });

    test("F2: refuses what the check refuses, with the same reasons, never throwing", async () => {
      const root = project();
      writeFileSync(join(root, "secret.md"), "secret");
      linkSync(join(root, "secret.md"), join(root, "docs", "hard.md"));
      symlinkSync(join(root, "secret.md"), join(root, "docs", "link.md"));
      mkdirSync(join(root, "docs", "folder.md"));
      expect(await readOf(root, "docs/hard.md")).toBe("not-a-file");
      expect(await readOf(root, "docs/link.md")).toBe("not-a-file");
      expect(await readOf(root, "docs/folder.md")).toBe("not-a-file");
      expect(await readOf(root, "docs/missing.md")).toBe("not-found");
      expect(await readOf(root, "docs/a.php")).toBe("invalid-path");
      expect(await readOf(join(root, "gone"), "docs/a.md")).toBe("not-found");
    });

    test("F2: a name swapped for a symbolic link after the declaration is refused: the open is made again", async () => {
      const root = project();
      const outside = temporaryFolder("askstage-outside-");
      writeFileSync(join(outside, "secret.md"), "outside");
      writeFileSync(join(root, "docs", "a.md"), "inside");
      expect(checkOf(root, "docs/a.md")).toBe("ok");
      unlinkSync(join(root, "docs", "a.md"));
      symlinkSync(join(outside, "secret.md"), join(root, "docs", "a.md"));
      expect(await readOf(root, "docs/a.md")).toBe("not-a-file");
      expect(pathOf(root, "docs/a.md")).toBe("not-a-file");
    });

    test("F2: a folder swapped for a link to another folder is refused at its position", async () => {
      const root = project();
      const outside = temporaryFolder("askstage-outside-");
      writeFileSync(join(outside, "a.md"), "outside");
      mkdirSync(join(root, "docs", "sub"));
      writeFileSync(join(root, "docs", "sub", "a.md"), "inside");
      expect(await readOf(root, "docs/sub/a.md")).toBe("read");
      rmSync(join(root, "docs", "sub"), { recursive: true });
      symlinkSync(outside, join(root, "docs", "sub"));
      expect(await readOf(root, "docs/sub/a.md")).toBe("not-a-file");
    });
  });

  describe("the absolute path for the system's opener", () => {
    test("F2: is the real project root joined with the checked segments, after the same check", () => {
      const root = project();
      writeFileSync(join(root, "docs", "delivery figures.xlsx"), "x");
      const alias = join(temporaryFolder("askstage-alias-"), "root");
      symlinkSync(root, alias);
      const real = realpathSync(root);
      const direct = files(root).absolutePath("docs/delivery figures.xlsx");
      const aliased = files(alias).absolutePath("docs/delivery figures.xlsx");
      for (const result of [direct, aliased]) {
        expect(result).toEqual({ ok: true, path: join(real, "docs", "delivery figures.xlsx") });
        expect(result.ok && isAbsolute(result.path)).toBe(true);
      }
    });

    test("F2: is refused for what the check refuses", () => {
      const root = project();
      writeFileSync(join(root, "secret.md"), "secret");
      linkSync(join(root, "secret.md"), join(root, "docs", "hard.md"));
      symlinkSync(join(root, "secret.md"), join(root, "docs", "link.md"));
      mkdirSync(join(root, "docs", "folder.pdf"));
      expect(pathOf(root, "docs/hard.md")).toBe("not-a-file");
      expect(pathOf(root, "docs/link.md")).toBe("not-a-file");
      expect(pathOf(root, "docs/folder.pdf")).toBe("not-a-file");
      expect(pathOf(root, "docs/missing.pdf")).toBe("not-found");
      expect(pathOf(root, "../x.pdf")).toBe("invalid-path");
      expect(pathOf(join(root, "gone"), "docs/a.pdf")).toBe("not-found");
    });

    test("Issue #196: an iWork file (numbers, pages, key) is a single plain file; one saved as a package, which is a folder, is refused", () => {
      const root = project();
      for (const type of ["numbers", "pages", "key"]) {
        writeFileSync(join(root, "docs", `single.${type}`), Buffer.from([0x50, 0x4b, 0x03, 0x04]));
        mkdirSync(join(root, "docs", `package.${type}`));
        // What a package holds is no more reachable than the folder is.
        writeFileSync(join(root, "docs", `package.${type}`, "Index.zip"), "x");
        expect(checkOf(root, `docs/single.${type}`)).toBe("ok");
        expect(pathOf(root, `docs/single.${type}`)).toBe("path");
        expect(checkOf(root, `docs/package.${type}`)).toBe("not-a-file");
        expect(pathOf(root, `docs/package.${type}`)).toBe("not-a-file");
      }
    });

    test("Issue #196: an iWork file is handed to the opener only when it starts as a ZIP archive does: a PEM key, an empty file or anything else is refused", () => {
      const root = project();
      mkdirSync(join(root, "secrets"));
      mkdirSync(join(root, ".ssh"));
      const zip = Buffer.from([0x50, 0x4b, 0x03, 0x04, 0x14, 0x00]);
      const refusals: Record<string, string | Buffer> = {
        "docs/id_rsa.key": "-----BEGIN OPENSSH PRIVATE KEY-----\nabc\n",
        "docs/empty.key": "",
        "docs/short.numbers": Buffer.from([0x50, 0x4b, 0x03]),
        "docs/not.pages": "PK is not enough",
      };
      for (const [name, content] of Object.entries(refusals))
        writeFileSync(join(root, name), content);
      writeFileSync(join(root, "docs", "deck.key"), zip);
      writeFileSync(join(root, "docs", "budget.numbers"), zip);
      writeFileSync(join(root, "docs", "memo.PAGES"), zip);
      writeFileSync(join(root, "secrets", "deck.key"), zip);
      writeFileSync(join(root, ".ssh", "x.key"), zip);
      for (const name of Object.keys(refusals)) {
        // The declaration takes the name; the look at the bytes is made when it is opened.
        expect(checkOf(root, name)).toBe("ok");
        expect({ name, result: pathOf(root, name) }).toEqual({ name, result: "not-iwork" });
      }
      for (const name of ["docs/deck.key", "docs/budget.numbers", "docs/memo.PAGES"]) {
        expect({ name, result: pathOf(root, name) }).toEqual({ name, result: "path" });
      }
      // By name, refused before any file is looked at, whatever the file holds.
      expect(checkOf(root, "secrets/deck.key")).toBe("invalid-path");
      expect(pathOf(root, "secrets/deck.key")).toBe("invalid-path");
      expect(checkOf(root, ".ssh/x.key")).toBe("invalid-path");
      expect(pathOf(root, ".ssh/x.key")).toBe("invalid-path");
      // A file that is not an iWork name is not looked at for it.
      writeFileSync(join(root, "docs", "plain.pdf"), "no zip");
      expect(pathOf(root, "docs/plain.pdf")).toBe("path");
    });

    test("F2: reads nothing of the file: one over the view's limit, or not text, still has a path", () => {
      const root = project();
      writeFileSync(join(root, "docs", "deck.pptx"), Buffer.alloc(LINK_VIEW_BYTES + 10, 0xff));
      expect(pathOf(root, "docs/deck.pptx")).toBe("path");
    });
  });

  test("with no project root, every look is refused as not-found", async () => {
    const none = files(undefined);
    expect(none.check("docs/a.md")).toEqual({ ok: false, reason: "not-found" });
    expect(await none.read("docs/a.md")).toEqual({ ok: false, reason: "not-found" });
    expect(none.absolutePath("docs/a.md")).toEqual({ ok: false, reason: "not-found" });
  });
});

describe("a platform that is neither darwin nor linux", () => {
  test("F2: every look is refused: no link can be refused at every position there", async () => {
    const root = project();
    writeFileSync(join(root, "docs", "x.md"), "inside");
    const files = linkFilesOf(root);
    const platform = Object.getOwnPropertyDescriptor(process, "platform");
    Object.defineProperty(process, "platform", { value: "win32", configurable: true });
    try {
      expect(files.check("docs/x.md")).toEqual({ ok: false, reason: "not-a-file" });
      expect(await files.read("docs/x.md")).toEqual({ ok: false, reason: "not-a-file" });
      expect(files.absolutePath("docs/x.md")).toEqual({ ok: false, reason: "not-a-file" });
    } finally {
      if (platform) Object.defineProperty(process, "platform", platform);
    }
    expect(files.check("docs/x.md")).toEqual({ ok: true });
  });
});
