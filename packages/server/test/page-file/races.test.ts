import { afterAll, describe, expect, test } from "bun:test";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { PAGES_FOLDER } from "@askstage/contract";
import { linkFilesOf } from "../../src/link-files.ts";
import { readPageFile } from "../../src/page-files.ts";

// Claim D5's four races: a second process swaps a page file, or a folder on its path, for a link
// to something outside the project, as fast as it can, while this process reads the page in a
// loop. The reader must never return the outside content.
//
// Where the racer renames the page file itself, the file's change time moves at every swap, so
// the reader refuses it all along (Issue #122: a file touched all the time is never read); what is
// asked of such a race is that nothing outside is read, and that the page reads again once the
// racer has stopped.
//
// A rare failure of one of these on a stalled or virtual runner (the file system's clock lagging the
// wall clock by 60 ms or more) is the residual R-6 of the threat model, and not necessarily a
// regression: run it again before looking for one.

const RACE_MS = 1_500;
// The racer runs a little longer than the reads, so that it is still swapping at the last read.
const RACER_MS = RACE_MS + 200;
const RACER = join(import.meta.dir, "racer.ts");

const made: string[] = [];
afterAll(() => {
  for (const folder of made) rmSync(folder, { recursive: true, force: true });
});

const temporaryFolder = (prefix: string): string => {
  const folder = mkdtempSync(join(tmpdir(), prefix));
  made.push(folder);
  return folder;
};

type Mode = "hardlink" | "linkonly" | "folder" | "both";
type Seen = { inside: number; refused: number; outside: number; after: string | undefined };

/** A fresh project and outside world for one race, so that no race inherits another's leftovers. */
const world = (): { root: string; pages: string; outsideFile: string; outsideFolder: string } => {
  const root = temporaryFolder("askstage-race-");
  const pages = join(root, PAGES_FOLDER);
  mkdirSync(join(pages, "racedir"), { recursive: true });
  writeFileSync(join(pages, "race.html"), "<p>inside</p>");
  mkdirSync(join(root, "docs"), { recursive: true });
  writeFileSync(join(root, "docs", "race.md"), "<p>inside</p>");
  writeFileSync(join(pages, "racedir", "x.html"), "<p>inside</p>");
  const outsideFolder = temporaryFolder("askstage-outside-");
  const outsideFile = join(outsideFolder, "secret.html");
  writeFileSync(outsideFile, "<p>OUTSIDE the project</p>");
  writeFileSync(join(outsideFolder, "x.html"), "<p>OUTSIDE through a folder</p>");
  return { root, pages, outsideFile, outsideFolder };
};

type Reader = (root: string) => Promise<string | undefined>;

/** The page file `name`, as the session process reads it for an ask. */
const pageReader =
  (name: string): Reader =>
  async (root) => {
    const read = await readPageFile(root, `${PAGES_FOLDER}/${name}`);
    return read.ok ? Buffer.from(read.bytes).toString() : undefined;
  };

/** The Markdown file `docs/<name>`, as the session process reads it for the view. */
const linkReader =
  (name: string): Reader =>
  async (root) => {
    const read = await linkFilesOf(root).read(`docs/${name}`);
    return read.ok ? read.text : undefined;
  };

const race = async (
  mode: Mode,
  read: Reader,
  extension = "html",
  folder = PAGES_FOLDER,
): Promise<Seen> => {
  const { root, outsideFile, outsideFolder } = world();
  const swapped = join(root, folder);
  const racer = Bun.spawn(
    [
      process.execPath,
      RACER,
      mode,
      swapped,
      outsideFile,
      outsideFolder,
      String(RACER_MS),
      extension,
    ],
    { stdout: "ignore", stderr: "inherit" },
  );
  const seen: Seen = { inside: 0, refused: 0, outside: 0, after: undefined };
  const until = Date.now() + RACE_MS;
  while (Date.now() < until) {
    const text = await read(root);
    if (text === undefined) seen.refused++;
    else if (text === "<p>inside</p>") seen.inside++;
    else seen.outside++;
  }
  expect(await racer.exited).toBe(0);
  seen.after = await read(root);
  return seen;
};

const TIMEOUT_MS = 15_000;

describe("D5: the page-file reader under a racing second process", () => {
  test(
    "D5: a hard link to an outside file swapped in for the page is never read",
    async () => {
      const seen = await race("hardlink", pageReader("race.html"));
      expect(seen.outside).toBe(0);
      expect(seen.refused).toBeGreaterThan(0);
      expect(seen.after).toBe("<p>inside</p>");
    },
    TIMEOUT_MS,
  );

  test(
    "D5: a hard link to an outside file added and removed with no other step is never read",
    async () => {
      // The name is the outside file or nothing: no read of the inside file is expected.
      const seen = await race("linkonly", pageReader("linkonly.html"));
      expect(seen.outside).toBe(0);
      expect(seen.refused).toBeGreaterThan(0);
    },
    TIMEOUT_MS,
  );

  test(
    "D5: a folder on the path swapped for a symbolic link to an outside folder is never followed",
    async () => {
      const seen = await race("folder", pageReader("racedir/x.html"));
      expect(seen.outside).toBe(0);
      expect(seen.refused).toBeGreaterThan(0);
      expect(seen.inside).toBeGreaterThan(0);
    },
    TIMEOUT_MS,
  );

  test(
    "D5: a hard link removed again, then the folder swapped for a link, is never read",
    async () => {
      const seen = await race("both", pageReader("racedir/x.html"));
      expect(seen.outside).toBe(0);
      expect(seen.refused).toBeGreaterThan(0);
      expect(seen.after).toBe("<p>inside</p>");
    },
    TIMEOUT_MS,
  );

  test(
    "D5: a Markdown file the view reads, swapped for a hard link to an outside file, is never read",
    async () => {
      const seen = await race("hardlink", linkReader("race.md"), "md", "docs");
      expect(seen.outside).toBe(0);
      expect(seen.refused).toBeGreaterThan(0);
      expect(seen.after).toBe("<p>inside</p>");
    },
    TIMEOUT_MS,
  );

  test(
    "D5: a Markdown file the view reads, with a hard link added and removed under another name, is never read",
    async () => {
      const seen = await race("linkonly", linkReader("linkonly.md"), "md", "docs");
      expect(seen.outside).toBe(0);
      expect(seen.refused).toBeGreaterThan(0);
    },
    TIMEOUT_MS,
  );
});
