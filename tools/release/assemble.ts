// `bun tools/release/assemble.ts --out <dir>`: copies, from a built checkout and by an explicit
// allowlist, the plugin a user installs into an empty folder, and generates the bundle's notices.
// The tree is a plugin at its root (`.claude-plugin/plugin.json`) and carries no marketplace file:
// users install it from the owner's marketplace, whose entry reads the `release` branch. The tree
// holds no `package.json`, lockfile, `bin/` or `agents/` (so Claude Code runs no install on the
// user's machine), no symbolic link and no source. Every check runs before the first byte is
// written: a refused assembly leaves no tree.
//
// What the tree holds is the four lists below. To ship another file or folder, add its path to the
// list that says whether the assembly refuses when it is absent (required) or skips it (optional).
//
// Usage: bun tools/release/assemble.ts --out <dir> [--root <checkout>]

import {
  copyFileSync,
  existsSync,
  lstatSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { dirname, join } from "node:path";
import { noticesMarkdown } from "./notices.ts";
import { HOST_MANIFESTS, PLUGIN_MANIFEST, versionProblems } from "./versions.ts";

/** Single files copied as they are; the assembly refuses when one is missing. */
const REQUIRED_FILES: readonly string[] = [
  PLUGIN_MANIFEST,
  ...HOST_MANIFESTS,
  ".codex-plugin/mcp.json",
  ".codex-plugin/hooks.json",
  "mcp_config.json",
  "hooks/hooks.json",
  "hooks/askstage-mod.js",
  "scripts/askstage",
  "dist/askstage.mjs",
  "LICENSE",
  "CHANGELOG.md",
];

/** Single files copied when the checkout has them. */
const OPTIONAL_FILES: readonly string[] = ["README.md"];

/** Folders copied whole, file by file; the assembly refuses when one is missing. */
const REQUIRED_FOLDERS: readonly string[] = [];

/** Folders copied whole, file by file, when the checkout has them. */
const OPTIONAL_FOLDERS: readonly string[] = ["skills", "examples"];

export const NOTICES_PATH = "THIRD-PARTY-NOTICES.md";

// What would make Claude Code run an install on the user's machine, or load an agent, or that is
// not part of the plugin: refused wherever it sits in a copied folder.
const REFUSED_NAMES = new Set([
  "package.json",
  "bun.lock",
  "bun.lockb",
  "package-lock.json",
  "npm-shrinkwrap.json",
  "yarn.lock",
  "pnpm-lock.yaml",
  // Instruction files for coding agents: the repository's, never the plugin's.
  "AGENTS.md",
  "CLAUDE.md",
]);
const REFUSED_FOLDERS = new Set(["bin", "agents"]);

export type AssemblePorts = {
  /** The notices file's text; the bundle's notices (`notices.ts`) when absent. */
  readonly notices?: (root: string) => Promise<string>;
};

export type Assembled = {
  /** The tree's files, relative to it, sorted. */
  readonly files: string[];
  readonly bytes: number;
};

type Copy = { readonly path: string };

const kindOf = (root: string, path: string): "file" | "folder" | "link" | "other" | "missing" => {
  try {
    const stat = lstatSync(join(root, path));
    if (stat.isSymbolicLink()) return "link";
    if (stat.isDirectory()) return "folder";
    return stat.isFile() ? "file" : "other";
  } catch {
    return "missing";
  }
};

const refusedWithin = (path: string, below: string): string | undefined => {
  const parts = path.slice(below.length + 1).split("/");
  const name = parts[parts.length - 1] as string;
  if (name.startsWith(".")) return `${path} is a hidden file`;
  if (parts.some((part) => part.startsWith("."))) return `${path} is in a hidden folder`;
  if (REFUSED_NAMES.has(name)) return `${path} is a file the tree must not hold (${name})`;
  const folder = parts.slice(0, -1).find((part) => REFUSED_FOLDERS.has(part));
  return folder === undefined
    ? undefined
    : `${path} is in a ${folder}/ folder, which the tree must not hold`;
};

/** Every file below a folder, relative to the root; problems for links, odd files and refused names. */
const walk = (root: string, folder: string, below: string, found: Copy[], problems: string[]) => {
  for (const entry of readdirSync(join(root, folder), { withFileTypes: true }).sort((a, b) =>
    a.name < b.name ? -1 : 1,
  )) {
    const path = `${folder}/${entry.name}`;
    if (entry.isSymbolicLink()) problems.push(`${path} is a symbolic link`);
    else if (entry.isDirectory()) walk(root, path, below, found, problems);
    else if (!entry.isFile()) problems.push(`${path} is neither a file nor a folder`);
    else {
      const refused = refusedWithin(path, below);
      if (refused === undefined) found.push({ path });
      else problems.push(refused);
    }
  }
};

const inputs = (root: string, problems: string[]): Copy[] => {
  const found: Copy[] = [];
  const take = (paths: readonly string[], required: boolean, wanted: "file" | "folder") => {
    for (const path of paths) {
      const kind = kindOf(root, path);
      if (kind === wanted) {
        if (wanted === "file") found.push({ path });
        else walk(root, path, path, found, problems);
      } else if (kind === "missing") {
        if (required) problems.push(`${path} is missing`);
      } else {
        problems.push(`${path} is a ${kind === "link" ? "symbolic link" : kind}, not a ${wanted}`);
      }
    }
  };
  take(REQUIRED_FILES, true, "file");
  take(OPTIONAL_FILES, false, "file");
  take(REQUIRED_FOLDERS, true, "folder");
  take(OPTIONAL_FOLDERS, false, "folder");
  return found;
};

/** The name the tree is installed under (`askstage@mrbogomips`) and its skill's prefix. */
const PLUGIN_NAME = "askstage";

const nameProblem = (root: string): string | undefined => {
  const path = join(root, PLUGIN_MANIFEST);
  // A missing manifest is reported as a missing required file.
  if (!existsSync(path)) return undefined;
  let parsed: unknown;
  try {
    parsed = JSON.parse(readFileSync(path, "utf8"));
  } catch {
    parsed = undefined;
  }
  if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
    return `${PLUGIN_MANIFEST} must be a JSON object naming the plugin ${PLUGIN_NAME}`;
  }
  const name = (parsed as { name?: unknown }).name;
  return name === PLUGIN_NAME
    ? undefined
    : `${PLUGIN_MANIFEST} must name the plugin ${PLUGIN_NAME}, not ${JSON.stringify(name ?? null)}`;
};

const outProblem = (out: string): string | undefined => {
  if (!existsSync(out)) return undefined;
  if (!statSync(out).isDirectory()) return `the output ${out} is not a folder`;
  return readdirSync(out).length > 0 ? `the output folder ${out} is not empty` : undefined;
};

const fail = (problems: readonly string[]): never => {
  throw new Error(`assemble: ${problems.join("\n")}`);
};

/**
 * Assembles the release tree of the built checkout `root` into `out`, which must not exist or be an
 * empty folder. Throws, writing nothing, when an input is missing or linked, a copied folder holds a
 * refused file, the versions disagree, or the notices cannot be made.
 */
export const assemble = async (
  root: string,
  out: string,
  ports: AssemblePorts = {},
): Promise<Assembled> => {
  const problems: string[] = [];
  const refusedOut = outProblem(out);
  if (refusedOut !== undefined) problems.push(refusedOut);
  problems.push(...versionProblems(root));
  const refusedName = nameProblem(root);
  if (refusedName !== undefined) problems.push(refusedName);
  const copies = inputs(root, problems);
  if (problems.length > 0) return fail(problems);
  let notices: string;
  try {
    notices = await (ports.notices ?? noticesMarkdown)(root);
  } catch (error) {
    return fail([error instanceof Error ? error.message : String(error)]);
  }

  const existed = existsSync(out);
  try {
    mkdirSync(out, { recursive: true });
    for (const { path } of copies) {
      mkdirSync(dirname(join(out, path)), { recursive: true });
      copyFileSync(join(root, path), join(out, path));
    }
    writeFileSync(join(out, NOTICES_PATH), notices);
  } catch (error) {
    if (existed)
      for (const name of readdirSync(out))
        rmSync(join(out, name), { recursive: true, force: true });
    else rmSync(out, { recursive: true, force: true });
    throw error;
  }
  const files = [...copies.map(({ path }) => path), NOTICES_PATH].sort();
  const bytes = files.reduce((sum, path) => sum + statSync(join(out, path)).size, 0);
  return { files, bytes };
};

const USAGE = "usage: bun tools/release/assemble.ts --out <dir> [--root <checkout>]";

type Options = { readonly out: string; readonly root?: string };

const optionsOf = (args: readonly string[]): Options | undefined => {
  let out: string | undefined;
  let root: string | undefined;
  for (let at = 0; at < args.length; at += 2) {
    const value = args[at + 1];
    if (value === undefined) return undefined;
    if (args[at] === "--out" && out === undefined) out = value;
    else if (args[at] === "--root" && root === undefined) root = value;
    else return undefined;
  }
  return out === undefined ? undefined : { out, ...(root === undefined ? {} : { root }) };
};

/** The command line: the exit code for `--out <dir>` and an optional `--root <checkout>`. */
export const main = async (
  defaultRoot: string,
  args: readonly string[],
  log: (line: string) => void,
  ports: AssemblePorts = {},
): Promise<number> => {
  const options = optionsOf(args);
  if (options === undefined) {
    log(USAGE);
    return 2;
  }
  try {
    const { files, bytes } = await assemble(options.root ?? defaultRoot, options.out, ports);
    log(`assemble: wrote ${files.length} files (${bytes} bytes) to ${options.out}`);
    return 0;
  } catch (error) {
    log(error instanceof Error ? error.message : String(error));
    return 1;
  }
};

if (import.meta.main) {
  process.exitCode = await main(join(import.meta.dir, "..", ".."), Bun.argv.slice(2), console.log);
}
