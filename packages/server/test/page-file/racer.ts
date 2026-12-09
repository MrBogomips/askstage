// Swaps a page file, or a folder on its path, for a link to something outside, as fast as it can,
// while the test reads the page in a loop: claim D5 asserts that the reader never returns outside
// content. Started by races.test.ts in a child process.
//   bun racer.ts hardlink|linkonly|folder|both <pages folder> <outside file> <outside folder> <milliseconds> [extension]

import { linkSync, renameSync, symlinkSync, unlinkSync } from "node:fs";
import { join } from "node:path";

const [mode, pages, outsideFile, outsideFolder, duration, extension = "html"] = process.argv.slice(
  2,
) as [string, string, string, string, string, string?];
const until = Date.now() + Number(duration);

const quietly = (run: () => void): void => {
  try {
    run();
  } catch {
    // The other half of the swap is in flight: try again on the next turn.
  }
};

/** The page swapped for a hard link to the outside file, then put back. */
const hardlink = (): void => {
  const file = join(pages, `race.${extension}`);
  quietly(() => linkSync(outsideFile, `${file}.link`));
  quietly(() => renameSync(file, `${file}.real`));
  quietly(() => renameSync(`${file}.link`, file));
  quietly(() => renameSync(file, `${file}.gone`));
  quietly(() => renameSync(`${file}.real`, file));
  quietly(() => unlinkSync(`${file}.gone`));
};

/** Nothing but the link and its removal, as tight as it goes: the name is the outside file or nothing. */
const linkonly = (): void => {
  const file = join(pages, `linkonly.${extension}`);
  quietly(() => linkSync(outsideFile, file));
  quietly(() => unlinkSync(file));
};

/** A folder on the path swapped for a symbolic link to the outside folder, then put back. */
const folder = (): void => {
  const dir = join(pages, "racedir");
  quietly(() => symlinkSync(outsideFolder, `${dir}.link`));
  quietly(() => renameSync(dir, `${dir}.real`));
  quietly(() => renameSync(`${dir}.link`, dir));
  quietly(() => unlinkSync(dir));
  quietly(() => renameSync(`${dir}.real`, dir));
};

/**
 * A hard link to the outside file, removed again once it may have been opened, then the folder
 * swapped for a link to the outside folder: the name then leads to the same file, which has one name.
 */
const both = (): void => {
  const dir = join(pages, "racedir");
  const file = join(dir, "x.html");
  quietly(() => linkSync(join(outsideFolder, "x.html"), `${file}.link`));
  quietly(() => renameSync(file, `${file}.real`));
  quietly(() => renameSync(`${file}.link`, file));
  quietly(() => unlinkSync(file));
  quietly(() => symlinkSync(outsideFolder, `${dir}.link`));
  quietly(() => renameSync(dir, `${dir}.real`));
  quietly(() => renameSync(`${dir}.link`, dir));
  quietly(() => unlinkSync(dir));
  quietly(() => renameSync(`${dir}.real`, dir));
  quietly(() => renameSync(`${file}.real`, file));
};

const SWAPS: Readonly<Record<string, () => void>> = { hardlink, linkonly, folder, both };
const swap = SWAPS[mode];
if (swap === undefined) {
  process.stderr.write(`racer: unknown mode ${mode}\n`);
  process.exit(2);
}
while (Date.now() < until) swap();
