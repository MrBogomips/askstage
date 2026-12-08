// Import-boundary check: fails on any import that crosses the dependency diagram, between the
// packages and between the server units and folders, on relative paths that leave their package or
// reach into a folder other than through its index, and on Node or Bun built-ins in the sources of
// core and mod. Repository tooling, not a shipped unit: it may use Bun APIs.
//
// Usage: bun tools/check-imports.ts [root]

import { readdir } from "node:fs/promises";
import { builtinModules } from "node:module";
import { join, posix, relative, sep } from "node:path";

export type Violation = {
  file: string;
  specifier: string;
  target: string;
  rule: string;
};

const SERVER_UNITS = new Set(["mcp-tools", "board-host", "snapshot", "notifier"]);

// The folders of packages/server that are units of the diagram imported by a relative path and
// only through their index, so the rest of the server sees them as it would see a package's
// exports.
const INDEXED_FOLDERS = new Set(["core", "hooks"]);

// What each unit may import. A change to the dependency diagram updates this table in the same
// commit.
const ALLOWED: Readonly<Record<string, readonly string[]>> = {
  contract: [],
  core: ["contract"],
  "mcp-tools": ["core", "contract"],
  "board-host": ["core", "contract"],
  snapshot: ["core", "contract"],
  notifier: ["core", "contract"],
  // The session process entry point: the files in packages/server/src outside the six unit
  // folders, which compose the units and run the hook mode and the local API client of `hooks`.
  // No unit lists `server`, so nothing imports it.
  // It also imports the shell's bundle from `view`, which a Bun macro inlines at build time, and the
  // look's own check of the token files (`@askstage/view/look`), which it hands to the session
  // process as an option; no unit inside the server sees the view (docs/spine.md).
  server: ["core", "contract", "mcp-tools", "board-host", "snapshot", "notifier", "hooks", "view"],
  mod: ["contract"],
  // The board in the browser: it shares only the contract with the session process.
  view: ["contract"],
  hooks: ["contract"],
};

const PACKAGES = new Set(["contract", "server", "mod", "view"]);
// The mod runs in Claude Code's mod environment, with no Node and no DOM: everything outside it is
// reached through the mod API. The core stays free of the runtime too.
const RUNTIME_NEUTRAL = new Set(["core", "mod"]);
// core and mod compile contract's sources too, so its type references would reach them.
const TYPE_ISOLATED = new Set(["contract", "core", "mod"]);
const SOURCE_FILE = /\.[cm]?[jt]sx?$/;
const SKIPPED_DIRECTORIES = new Set(["node_modules", "dist", "coverage"]);
const SCOPE = "@askstage/";

const RULE_BUILT_IN = "core and mod use no Node-only or Bun-only API outside their tests";
const RULE_OUTSIDE = "resolves outside packages/: not an AskStage unit";
const RULE_UNKNOWN = "not one of the AskStage packages: contract, server, mod, view";
const RULE_UNRESOLVED =
  "the check cannot resolve absolute paths, file URLs or subpath imports: use @askstage/<unit>, or a relative path inside the package";
const RULE_NODE_MODULES =
  "a relative path into node_modules, where the isolated linker links other packages: import @askstage/<unit> or a third-party package by name";
const RULE_REFERENCE =
  "contract, core and mod reference no type package and no library beyond ECMAScript outside their tests: core and mod compile without DOM, Node or Bun types";
const RULE_INDEX =
  "core and hooks are reached from outside their folder only through its index: import ../<folder>/index.ts, never a file inside it";
const RULE_LINK = "a symbolic link under packages/, which the check does not follow";
const RULE_LOOK =
  "the look reaches nothing of the shell: the session process imports the look as plain code, so what the look imports would reach it, and the shell's parser with it (threat model, T-16)";

// Third-party packages that only one folder may import, with the folder (repository-relative, with
// the trailing slash). The view's own tests may import them too. The Markdown parser runs in the
// board's page with the token in reach: it stays in the shell's links folder, where the builder that
// uses only its token list lives, and out of every page, server unit and the look (threat model, T-16).
const RESTRICTED_PACKAGES: Readonly<Record<string, string>> = {
  marked: "packages/view/src/shell/links/",
};
const LOOK_FOLDER = "packages/view/src/look/";
const SHELL_FOLDER = "packages/view/src/shell";

type Target =
  | { kind: "unit"; unit: string }
  // A relative path into the inside of an indexed folder of the server, from outside the folder.
  | { kind: "folder-interior"; unit: string }
  // A relative path into another package: it would bypass that package's exports and the
  // importer's dependency declaration.
  | { kind: "other-package"; unit: string }
  | { kind: "node-modules" }
  | { kind: "built-in" }
  | { kind: "outside" }
  | { kind: "unknown" }
  | { kind: "unresolved" }
  | { kind: "third-party" };

// The unit a repository path belongs to. Paths are repository-relative with forward slashes.
const unitOfPath = (path: string): Target => {
  const [top, pkg, area, folder] = path.split("/");
  if (top !== "packages" || pkg === undefined) return { kind: "outside" };
  if (!PACKAGES.has(pkg)) return { kind: "unknown" };
  const inArea = area === "src" || area === "test";
  const folderUnit = SERVER_UNITS.has(folder ?? "") || INDEXED_FOLDERS.has(folder ?? "");
  if (pkg === "server" && inArea && folder !== undefined && folderUnit) {
    return { kind: "unit", unit: folder };
  }
  return { kind: "unit", unit: pkg };
};

const isBuiltIn = (specifier: string): boolean =>
  specifier === "bun" ||
  specifier.startsWith("bun:") ||
  specifier.startsWith("node:") ||
  // Under Bun this list also names ws and undici, which core has no use for either.
  builtinModules.includes(specifier);

// Whether a relative path reaches into an indexed folder from outside it, other than through the
// folder itself or its index file.
const reachesInterior = (file: string, resolved: string, unit: string): boolean => {
  if (!INDEXED_FOLDERS.has(unit)) return false;
  const owner = unitOfPath(file);
  if (owner.kind === "unit" && owner.unit === unit) return false;
  const folder = `packages/server/src/${unit}`;
  return !(
    resolved === folder ||
    (/\/index(\.[cm]?[jt]sx?)?$/.test(resolved) && posix.dirname(resolved) === folder)
  );
};

const targetOf = (file: string, specifier: string): Target => {
  if (specifier.startsWith(SCOPE)) {
    const [pkg = ""] = specifier.slice(SCOPE.length).split("/");
    return PACKAGES.has(pkg) ? { kind: "unit", unit: pkg } : { kind: "unknown" };
  }
  if (specifier.startsWith(".")) {
    const resolved = posix.normalize(posix.join(posix.dirname(file), specifier));
    // The text of such a path may stay inside the package while its target lies in another one.
    if (resolved.split("/").includes("node_modules")) return { kind: "node-modules" };
    const target = unitOfPath(resolved);
    if (target.kind === "unit" && reachesInterior(file, resolved, target.unit)) {
      return { kind: "folder-interior", unit: target.unit };
    }
    const leaves = resolved.split("/")[1] !== file.split("/")[1];
    return target.kind === "unit" && leaves ? { kind: "other-package", unit: target.unit } : target;
  }
  if (/^(\/|#|file:)/.test(specifier)) return { kind: "unresolved" };
  if (isBuiltIn(specifier)) return { kind: "built-in" };
  return { kind: "third-party" };
};

const isTestFile = (file: string): boolean =>
  /\.test\.[cm]?[jt]sx?$/.test(file) || file.split("/")[2] === "test";

const unitRule = (unit: string): string => {
  const allowed = ALLOWED[unit] ?? [];
  const may = allowed.length === 0 ? "no AskStage unit" : `only ${allowed.join(", ")}`;
  const server = SERVER_UNITS.has(unit) ? "; never another server unit" : "";
  const folder = INDEXED_FOLDERS.has(unit)
    ? "; imported from outside its folder only through its index"
    : "";
  const who =
    unit === "server"
      ? "the session process entry point (files in packages/server/src outside the six unit folders)"
      : unit;
  return `${who} may import ${may}${server}${folder}`;
};

const relativeRule = (target: string): string =>
  `a relative path may not leave its package: import @askstage/${target}, so its exports and the importer's declared dependencies apply`;

// Type-only imports and exports leave no trace in Bun's scan, so they are rewritten as value ones
// first; comments may sit between the keywords. A rewrite inside a string or comment changes
// nothing the scan reports.
const GAP = String.raw`(?:\s|\/\*[\s\S]*?\*\/|\/\/[^\n]*\n)`;
const TYPE_IMPORT = new RegExp(String.raw`\bimport${GAP}+type\b${GAP}*(?!from\b)(?=[\w$*{])`, "g");
const TYPE_EXPORT = new RegExp(String.raw`\bexport${GAP}+type\b${GAP}*(?=[*{])`, "g");
const INLINE_TYPE = new RegExp(
  String.raw`([{,]${GAP}*)type${GAP}+(?=[\w$]+${GAP}*(?:,|}|as\b))`,
  "g",
);
const asValueImports = (source: string): string =>
  source.replace(TYPE_IMPORT, "import ").replace(TYPE_EXPORT, "export ").replace(INLINE_TYPE, "$1");

// Import type queries such as `import("x").T`, with or without import attributes, and Bun's
// `import.meta.require("x")` leave no trace either. This pattern also matches inside strings and
// comments: such a match fails the check loudly rather than passing silently.
const IMPORT_CALL = /\bimport(?:\.meta\.require)?\s*\(\s*(["'`])([^"'`$\n]+)\1\s*(?:,[^)]*)?\)/g;

// Triple-slash references bring in type packages and libraries, or other files.
const REFERENCE =
  /^[ \t]*\/\/\/[ \t]*<reference[ \t]+(types|lib|path)[ \t]*=[ \t]*(["'])([^"'\n]*)\2/gm;

const loaderOf = (file: string): "ts" | "tsx" | "js" => {
  if (/\.[jt]sx$/.test(file)) return "tsx";
  return /\.[cm]?ts$/.test(file) ? "ts" : "js";
};

const specifiersOf = (file: string, source: string): string[] => {
  const transpiler = new Bun.Transpiler({ loader: loaderOf(file) });
  const scanned = transpiler.scanImports(asValueImports(source)).map((entry) => entry.path);
  const queried = [...source.matchAll(IMPORT_CALL)].map((match) => match[2] ?? "");
  return [...new Set([...scanned, ...queried])];
};

// The package a bare specifier names: `marked/lib/x.js` is `marked`, `@scope/lib/sub` is `@scope/lib`.
const packageOfSpecifier = (specifier: string): string => {
  const parts = specifier.split("/");
  return specifier.startsWith("@") ? parts.slice(0, 2).join("/") : (parts[0] ?? specifier);
};

const restrictedViolation = (
  file: string,
  unit: string,
  specifier: string,
): Violation | undefined => {
  const name = packageOfSpecifier(specifier);
  const folder = RESTRICTED_PACKAGES[name];
  if (folder === undefined || file.startsWith(folder)) return undefined;
  if (unit === "view" && isTestFile(file)) return undefined;
  const rule = `${name} may be imported only under ${folder} (and by the view's tests)`;
  return { file, specifier, target: name, rule };
};

const lookViolation = (file: string, specifier: string): Violation | undefined => {
  if (!specifier.startsWith(".") || !file.startsWith(LOOK_FOLDER) || isTestFile(file)) {
    return undefined;
  }
  const resolved = posix.normalize(posix.join(posix.dirname(file), specifier));
  const inShell = resolved === SHELL_FOLDER || resolved.startsWith(`${SHELL_FOLDER}/`);
  return inShell ? { file, specifier, target: "shell", rule: RULE_LOOK } : undefined;
};

const violationOf = (file: string, unit: string, specifier: string): Violation | undefined => {
  const target = targetOf(file, specifier);
  const rule = lookViolation(file, specifier);
  if (rule !== undefined) return rule;
  switch (target.kind) {
    case "third-party":
      return restrictedViolation(file, unit, specifier);
    case "outside":
      return { file, specifier, target: "outside packages/", rule: RULE_OUTSIDE };
    case "unknown":
      return { file, specifier, target: "unknown", rule: RULE_UNKNOWN };
    case "unresolved":
      return { file, specifier, target: "unresolved", rule: RULE_UNRESOLVED };
    case "node-modules":
      return { file, specifier, target: "node_modules", rule: RULE_NODE_MODULES };
    case "built-in":
      if (!RUNTIME_NEUTRAL.has(unit) || isTestFile(file)) return undefined;
      return { file, specifier, target: "built-in", rule: RULE_BUILT_IN };
    case "folder-interior":
      if (target.unit !== unit && !ALLOWED[unit]?.includes(target.unit)) {
        return { file, specifier, target: target.unit, rule: unitRule(unit) };
      }
      return { file, specifier, target: target.unit, rule: RULE_INDEX };
    case "unit":
    case "other-package": {
      // The unit rule comes first, so a forbidden edge reports the boundary it crosses.
      if (target.unit !== unit && !ALLOWED[unit]?.includes(target.unit)) {
        return { file, specifier, target: target.unit, rule: unitRule(unit) };
      }
      if (target.kind === "unit") return undefined;
      return { file, specifier, target: target.unit, rule: relativeRule(target.unit) };
    }
  }
};

const referenceViolations = (file: string, unit: string, source: string): Violation[] =>
  [...source.matchAll(REFERENCE)].flatMap(([, kind = "", , value = ""]) => {
    const specifier = `/// <reference ${kind}="${value}" />`;
    if (kind === "path") {
      // A bare path is relative to the file; absolute paths and file URLs stay as written and fail.
      const path = /^(\.|\/|file:)/.test(value) ? value : `./${value}`;
      const violation = violationOf(file, unit, path);
      return violation ? [{ ...violation, specifier }] : [];
    }
    if (!TYPE_ISOLATED.has(unit) || isTestFile(file)) return [];
    if (kind === "lib" && /^es/i.test(value)) return [];
    return [{ file, specifier, target: "reference", rule: RULE_REFERENCE }];
  });

// Checks one file; `file` is its repository-relative path with forward slashes.
export const checkSource = (file: string, source: string): Violation[] => {
  const owner = unitOfPath(file);
  if (owner.kind !== "unit") {
    return [{ file, specifier: "", target: "-", rule: RULE_UNKNOWN }];
  }
  let specifiers: string[];
  try {
    specifiers = specifiersOf(file, source);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return [{ file, specifier: "", target: "-", rule: `could not parse: ${message}` }];
  }
  return [
    ...specifiers.flatMap((specifier) => violationOf(file, owner.unit, specifier) ?? []),
    ...referenceViolations(file, owner.unit, source),
  ];
};

type Walk = { files: string[]; links: string[] };

const walk = async (root: string, directory: string): Promise<Walk> => {
  const entries = await readdir(join(root, directory), { withFileTypes: true });
  const nested = await Promise.all(
    entries.map(async (entry): Promise<Walk> => {
      const path = posix.join(directory, entry.name);
      if (entry.isSymbolicLink()) return { files: [], links: [path] };
      if (entry.isDirectory()) {
        return SKIPPED_DIRECTORIES.has(entry.name) ? { files: [], links: [] } : walk(root, path);
      }
      const source = entry.isFile() && SOURCE_FILE.test(entry.name);
      return { files: source ? [path] : [], links: [] };
    }),
  );
  return {
    files: nested.flatMap((result) => result.files),
    links: nested.flatMap((result) => result.links),
  };
};

export const checkImports = async (
  root: string,
): Promise<{ files: number; violations: Violation[] }> => {
  const { files, links } = await walk(root, "packages");
  files.sort();
  const results = await Promise.all(
    files.map(async (file) => checkSource(file, await Bun.file(join(root, file)).text())),
  );
  const linked = links
    .sort()
    .map((file) => ({ file, specifier: "", target: "-", rule: RULE_LINK }));
  return { files: files.length, violations: [...results.flat(), ...linked] };
};

export const formatViolation = (violation: Violation): string =>
  `${violation.file}: "${violation.specifier}" (${violation.target}): ${violation.rule}`;

export const main = async (
  args: readonly string[],
  log: (line: string) => void = console.log,
): Promise<number> => {
  const root = args[0] ?? join(import.meta.dir, "..");
  const { files, violations } = await checkImports(root);
  for (const violation of violations) log(formatViolation(violation));
  const where = relative(process.cwd(), root).split(sep).join("/") || ".";
  const outcome =
    violations.length === 1 ? "1 violation" : `${violations.length || "no"} violations`;
  log(`check:imports: ${files} files under ${where}/packages, ${outcome}`);
  return violations.length === 0 ? 0 : 1;
};

if (import.meta.main) {
  process.exitCode = await main(Bun.argv.slice(2));
}
