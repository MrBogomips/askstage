// The licence notices of the code a bundle holds: for each package its inputs come from, the
// package's name, version and licence, and its licence file's text. AskStage's own packages take the
// repository's `LICENSE`.

import { readdir, readFile } from "node:fs/promises";
import { join, resolve, sep } from "node:path";

export type LicenceNotice = {
  readonly package: string;
  readonly version: string;
  readonly licence: string;
};

export type NoticeFile = { readonly notice: LicenceNotice; readonly text: string };

type Metafile = {
  readonly outputs: Readonly<
    Record<string, { readonly inputs?: Readonly<Record<string, { bytesInOutput: number }>> }>
  >;
};

// Plugin modules are keyed `<namespace>:<path>`; files by their path relative to the build's cwd.
const PLUGIN_MODULE = /^[a-z][a-z0-9-]*:/;

/** The files the metafile lists for the bundle's outputs, as absolute paths, sorted. */
export const chunkInputs = (metafile: Metafile, cwd: string): string[] => {
  const files = Object.values(metafile.outputs).flatMap((output) =>
    Object.keys(output.inputs ?? {})
      .filter((path) => !PLUGIN_MODULE.test(path))
      .map((path) => resolve(cwd, path)),
  );
  return [...new Set(files)].sort();
};

const LICENCE_FILE = /^(licen[cs]e|copying|notice)([.-].*)?$/i;

// The innermost package folder under node_modules, or the repository for AskStage's own packages.
const packageOf = (file: string, root: string): string => {
  const parts = file.split(sep);
  const at = parts.lastIndexOf("node_modules");
  if (at === -1) return root;
  const scoped = parts[at + 1]?.startsWith("@") === true;
  return parts.slice(0, at + (scoped ? 3 : 2)).join(sep);
};

const noticeOf = async (dir: string): Promise<NoticeFile> => {
  const manifest = JSON.parse(await readFile(join(dir, "package.json"), "utf8")) as {
    readonly name?: string;
    readonly version?: string;
    readonly license?: string;
  };
  const name = manifest.name ?? dir;
  const file = (await readdir(dir)).find((entry) => LICENCE_FILE.test(entry));
  if (file === undefined) throw new Error(`${name} ships no licence file in ${dir}`);
  return {
    notice: {
      package: name,
      version: manifest.version ?? "0.0.0",
      licence: manifest.license ?? "see text",
    },
    text: (await readFile(join(dir, file), "utf8")).trim(),
  };
};

/** One notice per package the inputs come from, by package name. */
export const collectNotices = async (
  inputs: readonly string[],
  root: string,
): Promise<NoticeFile[]> => {
  const dirs = [...new Set(inputs.map((input) => packageOf(input, root)))];
  const notices = await Promise.all(dirs.map(noticeOf));
  return notices.sort((a, b) => (a.notice.package < b.notice.package ? -1 : 1));
};
