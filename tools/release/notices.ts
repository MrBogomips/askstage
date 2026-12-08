// The licence notices of the session process bundle. The mod build ships its notices in its own
// file; `build:server` is a plain `bun build` command and ships none, so the release writes them.
// This module builds the bundle again in memory with the options of `build:server` plus a metafile,
// checks that the result equals `dist/askstage.mjs` byte for byte (so the notices describe the
// bundle that ships), and takes the notices of the metafile's inputs as the mod build does
// (`tools/build/notices.ts`), AskStage's own packages excluded (the repository's LICENSE covers them).
// The shell's script is built apart, by a child `bun build` inside a macro (`packages/view/build/shell-bundle.ts`),
// so a third-party package it holds (the Markdown parser) is not among the server build's inputs:
// the shell's script is built again here with a metafile, by the same options, and its inputs get
// their notices too.
// The shell's fonts are embedded in the bundle as data: addresses; each ships under the SIL Open
// Font License, which travels with the font, so each font in `FONTS_FOLDER` gets its licence file.
//
// The bundle's comments carry each module's path relative to the working directory, so the build
// is the shipped one only when it runs at the repository root.
//
// Usage: bun tools/release/notices.ts --out <file>

import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve, sep } from "node:path";
import { SHELL_BUILD, SHELL_ENTRY } from "../../packages/view/build/shell-build.ts";
import { chunkInputs, collectNotices, type NoticeFile } from "../build/notices.ts";

/** The bundle, relative to the root. */
export const BUNDLE_PATH = "dist/askstage.mjs";
/** The session process's entry, as `build:server` names it. */
const SERVER_ENTRY = "packages/server/src/main.ts";
const REBUILD = "run bun run build:server";
/** The shell's fonts and their licences, relative to the root: `<Family>-*.woff2` and `OFL-<Family>.txt`. */
export const FONTS_FOLDER = "packages/view/src/look/fonts";
/** What the bundle holds when the shell's style sheet embeds a font. */
const EMBEDDED_FONT = "data:font/woff2";

/** A font the bundle embeds: its family as people write it, and its licence text. */
export type FontNotice = { readonly family: string; readonly text: string };

export type BuiltBundle = {
  /** What the build produced, as `build:server` writes it. */
  readonly code: string;
  /** The files the metafile lists, as absolute paths. */
  readonly inputs: readonly string[];
  /** The files the shell's script is built from, as absolute paths: its inline script is in the bundle. */
  readonly shellInputs: readonly string[];
};

export type NoticePorts = {
  /** Builds the bundle in memory; the real build when absent. */
  readonly build?: (root: string) => Promise<BuiltBundle>;
  /** The shipped bundle to compare with; `<root>/dist/askstage.mjs` when absent. */
  readonly bundleFile?: string;
};

/**
 * Builds the shell's script as `shell-bundle.ts` does, with a metafile, and lists the files it holds
 * as absolute paths. The metafile's paths are relative to the working directory, whatever the entry.
 */
export const buildShellInputs = async (entry: string = SHELL_ENTRY): Promise<string[]> => {
  const result = await Bun.build({
    entrypoints: [entry],
    ...SHELL_BUILD,
    metafile: true,
    throw: false,
  });
  if (!result.success || result.metafile === undefined) {
    throw new Error(`the shell's script did not build:\n${result.logs.join("\n")}`);
  }
  return chunkInputs(result.metafile, process.cwd());
};

/** Builds `packages/server/src/main.ts` as `build:server` does, with a metafile. */
export const buildServerBundle = async (root: string): Promise<BuiltBundle> => {
  if (resolve(root) !== process.cwd()) {
    throw new Error(
      `the bundle can be rebuilt only with ${process.cwd()} as the repository root, not ${root}: ` +
        "its comments carry paths relative to the working directory",
    );
  }
  const result = await Bun.build({
    entrypoints: [SERVER_ENTRY],
    target: "node",
    format: "esm",
    metafile: true,
  });
  const [output] = result.outputs;
  if (!result.success || output === undefined || result.metafile === undefined) {
    throw new Error(`the bundle did not build:\n${result.logs.join("\n")}`);
  }
  return {
    code: await output.text(),
    inputs: chunkInputs(result.metafile, root),
    shellInputs: await buildShellInputs(),
  };
};

const shipped = (root: string, ports: NoticePorts): string => {
  const file = ports.bundleFile ?? join(root, BUNDLE_PATH);
  if (!existsSync(file)) throw new Error(`${BUNDLE_PATH} is missing: ${REBUILD}`);
  return readFileSync(file, "utf8");
};

/**
 * The notices for the third-party packages of the bundle and of the shell's script in it, sorted by name. Fails when the bundle on
 * disk is not what the build produces, and when a package has no licence text.
 */
export const bundleNotices = async (
  root: string,
  ports: NoticePorts = {},
): Promise<NoticeFile[]> => {
  const onDisk = shipped(root, ports);
  const { code, inputs, shellInputs } = await (ports.build ?? buildServerBundle)(root);
  if (code !== onDisk) {
    throw new Error(
      `${BUNDLE_PATH} is not what the build of ${SERVER_ENTRY} produces, so its notices would describe another bundle: ${REBUILD}`,
    );
  }
  // AskStage's own packages are not third-party code, whether they sit in `packages/` or are linked
  // into `node_modules`: only what a package manager installed gets a notice.
  const installed = [...inputs, ...shellInputs].filter((file) =>
    file.split(sep).includes("node_modules"),
  );
  return collectNotices(installed, root);
};

/** "SplineSansMono" as people write it: "Spline Sans Mono". */
const familyName = (file: string): string => file.replace(/([a-z])([A-Z])/g, "$1 $2");

const plural = (count: number, word: string): string => `${count} ${word}${count === 1 ? "" : "s"}`;

/**
 * The fonts of `FONTS_FOLDER` with their licence texts, sorted by family, when the bundle embeds a
 * font; none otherwise. Fails when a font has no `OFL-<Family>.txt` beside it, when that file is
 * empty, and when the bundle embeds a different number of fonts than the folder holds: a font
 * embedded from anywhere else would otherwise ship without its licence.
 */
export const fontNotices = (root: string, code: string): FontNotice[] => {
  const embedded = code.split(EMBEDDED_FONT).length - 1;
  if (embedded === 0) return [];
  const folder = join(root, FONTS_FOLDER);
  const files = existsSync(folder) ? readdirSync(folder) : [];
  const fonts = files.filter((file) => file.endsWith(".woff2")).sort();
  if (fonts.length !== embedded) {
    throw new Error(
      `the bundle embeds ${plural(embedded, "font")} but ${FONTS_FOLDER} holds ${fonts.length}: every embedded font needs its file and its OFL licence there`,
    );
  }
  return fonts.map((font) => {
    const family = font.split("-")[0] ?? font;
    const licence = `OFL-${family}.txt`;
    if (!files.includes(licence)) {
      throw new Error(`the font ${font} ships without its licence: add ${FONTS_FOLDER}/${licence}`);
    }
    const text = readFileSync(join(folder, licence), "utf8").trimEnd();
    if (text.trim() === "") throw new Error(`${FONTS_FOLDER}/${licence} is empty`);
    return { family: familyName(family), text };
  });
};

// A fence longer than any run of backticks in the text, so the text cannot close it.
const fenceFor = (text: string): string => {
  const longest = Math.max(0, ...[...text.matchAll(/`+/g)].map((run) => run[0].length));
  return "`".repeat(Math.max(3, longest + 1));
};

/** The `THIRD-PARTY-NOTICES.md` text: a section per package with name, version, licence and text. */
export const renderNotices = (
  notices: readonly NoticeFile[],
  fonts: readonly FontNotice[] = [],
): string => {
  const what =
    fonts.length === 0 ? "the packages below" : "the packages below and the fonts of the shell";
  const head = [
    "# Third-party notices",
    "",
    `AskStage's session process (\`${BUNDLE_PATH}\`) bundles code of ${what}. AskStage's own code is MIT-licensed (see LICENSE).`,
  ];
  if (notices.length === 0 && fonts.length === 0) {
    return `${[...head, "", "The bundle holds no third-party package."].join("\n")}\n`;
  }
  const section = (title: string, text: string) => {
    const fence = fenceFor(text);
    return [`## ${title}`, "", fence, text, fence].join("\n");
  };
  const sections = [
    ...notices.map(({ notice, text }) =>
      section(`${notice.package} ${notice.version} (${notice.licence})`, text),
    ),
    ...fonts.map(({ family, text }) => section(`${family} (font, OFL-1.1)`, text)),
  ];
  return `${[...head, "", ...sections.flatMap((section) => [section, ""])].join("\n").trimEnd()}\n`;
};

/** The notices file for the bundle at `root`. */
export const noticesMarkdown = async (root: string, ports: NoticePorts = {}): Promise<string> =>
  renderNotices(await bundleNotices(root, ports), fontNotices(root, shipped(root, ports)));

const USAGE = "usage: bun tools/release/notices.ts --out <file>";

/** The command line: the exit code for `--out <file>`. */
export const main = async (
  root: string,
  args: readonly string[],
  log: (line: string) => void,
  ports: NoticePorts = {},
): Promise<number> => {
  const [flag, out, ...rest] = args;
  if (flag !== "--out" || out === undefined || rest.length > 0) {
    log(USAGE);
    return 2;
  }
  try {
    const notices = await bundleNotices(root, ports);
    const fonts = fontNotices(root, shipped(root, ports));
    mkdirSync(dirname(out), { recursive: true });
    writeFileSync(out, renderNotices(notices, fonts));
    log(`notices: wrote ${out} for ${notices.length} packages and ${fonts.length} fonts`);
    return 0;
  } catch (error) {
    log(`notices: ${error instanceof Error ? error.message : String(error)}`);
    return 1;
  }
};

if (import.meta.main) {
  process.exitCode = await main(join(import.meta.dir, "..", ".."), Bun.argv.slice(2), console.log);
}
