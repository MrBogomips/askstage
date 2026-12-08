import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { checkImports, checkSource, formatViolation, main } from "./check-imports.ts";

const SERVER_UNITS = ["mcp-tools", "board-host", "snapshot", "notifier"];
// The folders of the server that are imported by a relative path, through their index.
const INDEXED_FOLDERS = ["core", "hooks"];
const FOLDERS = [...SERVER_UNITS, ...INDEXED_FOLDERS];
const sourceOf = (unit: string, name: string): string =>
  FOLDERS.includes(unit) ? `packages/server/src/${unit}/${name}` : `packages/${unit}/src/${name}`;
const fileOf = (unit: string): string => sourceOf(unit, "index.ts");
// The specifier an importing file uses for a unit: a relative path to the index of a folder of the
// server, otherwise the specifier as given.
const reach = (file: string, specifier: string): string => {
  const unit = /^@askstage\/(core|hooks)$/.exec(specifier)?.[1];
  if (unit === undefined) return specifier;
  const target = fileOf(unit).split("/");
  const from = file.split("/").slice(0, -1);
  let common = 0;
  while (common < from.length && from[common] === target[common]) common++;
  const up = from.length - common;
  const path = [...Array(up).fill(".."), ...target.slice(common)].join("/");
  return up === 0 ? `./${path}` : path;
};
const importOf = (specifier: string): string =>
  `import { x } from "${specifier}";\nexport { x };\n`;

// Each allowed edge, as [importing unit, specifier].
const ALLOWED: [string, string][] = [
  ["core", "@askstage/contract"],
  ...SERVER_UNITS.flatMap((unit): [string, string][] => [
    [unit, "@askstage/core"],
    [unit, "@askstage/contract"],
  ]),
  ["mod", "@askstage/contract"],
  ["hooks", "@askstage/contract"],
  ["view", "@askstage/contract"],
  ["server", "@askstage/view"],
];

// Disallowed edges, as [importing unit, specifier].
const DISALLOWED: [string, string][] = [
  ["contract", "@askstage/core"],
  ["contract", "@askstage/mod"],
  ["contract", "@askstage/server"],
  ["core", "@askstage/server"],
  ["core", "@askstage/mod"],
  ["core", "@askstage/hooks"],
  ["mcp-tools", "@askstage/server"],
  ["mcp-tools", "@askstage/mod"],
  ["board-host", "@askstage/mod"],
  ["notifier", "@askstage/mod"],
  ["snapshot", "@askstage/mod"],
  ["mod", "@askstage/core"],
  ["mod", "@askstage/server"],
  ["hooks", "@askstage/server"],
  ["hooks", "@askstage/mod"],
  ["core", "@askstage/view"],
  ["mcp-tools", "@askstage/view"],
  ["board-host", "@askstage/view"],
  ["view", "@askstage/server"],
  ["view", "@askstage/core"],
  ["view", "@askstage/mod"],
  ["contract", "@askstage/view"],
  ["mod", "@askstage/view"],
  ["core", "@askstage/unknown"],
];

describe("unit boundaries", () => {
  test.each(ALLOWED)("%s may import %s", (unit, specifier) => {
    const reached = reach(fileOf(unit), specifier);
    expect(checkSource(fileOf(unit), importOf(reached))).toEqual([]);
  });

  test.each(DISALLOWED)("%s may not import %s", (unit, specifier) => {
    const reached = reach(fileOf(unit), specifier);
    const violations = checkSource(fileOf(unit), importOf(reached));
    expect(violations).toHaveLength(1);
    expect(violations[0]).toMatchObject({ file: fileOf(unit), specifier: reached });
  });

  test("a unit may import its own files and package", () => {
    expect(checkSource("packages/server/src/core/a.ts", importOf("./b.ts"))).toEqual([]);
    expect(checkSource("packages/server/src/board-host/a.ts", importOf("./listener/b.ts"))).toEqual(
      [],
    );
    expect(checkSource("packages/mod/src/a.ts", importOf("./b.ts"))).toEqual([]);
    expect(checkSource("packages/mod/src/a.ts", importOf("@askstage/mod"))).toEqual([]);
  });

  test("a server unit may not import another server unit by a relative path", () => {
    const violations = checkSource(
      "packages/server/src/mcp-tools/tools.ts",
      importOf("../board-host/index.ts"),
    );
    expect(violations).toHaveLength(1);
    expect(violations[0]?.rule).toContain("never another server unit");
  });

  test.each([
    ["packages/server/src/core/a.ts", "../../../contract/src/index.ts", "contract"],
    ["packages/server/src/snapshot/a.ts", "../../../contract/src/validate.ts", "contract"],
    ["packages/mod/src/a.ts", "../../contract/src/index.ts", "contract"],
    ["packages/server/test/core/a.test.ts", "../../../contract/src/index.ts", "contract"],
  ])("%s may not reach an allowed unit by the relative path %s", (file, specifier, unit) => {
    const violations = checkSource(file, importOf(specifier));
    expect(violations).toHaveLength(1);
    expect(violations[0]?.target).toBe(unit);
    expect(violations[0]?.rule).toContain(`import @askstage/${unit}`);
  });

  test("a relative path into a unit the rules forbid breaks the unit rule", () => {
    const notifier = checkSource("packages/server/src/core/a.ts", importOf("../notifier/index.ts"));
    expect(notifier.map((violation) => violation.rule)).toEqual([
      expect.stringContaining("core may import only contract"),
    ]);
    const server = checkSource("packages/mod/src/a.ts", importOf("../../server/src/main.ts"));
    expect(server.map((violation) => violation.rule)).toEqual([
      expect.stringContaining("mod may import only contract"),
    ]);
  });

  test("relative paths inside the importing package pass", () => {
    expect(checkSource("packages/server/src/core/a.ts", importOf("./b.ts"))).toEqual([]);
    expect(
      checkSource("packages/server/test/core/a.test.ts", importOf("../../src/core/index.ts")),
    ).toEqual([]);
    expect(checkSource("packages/server/src/core/a.ts", importOf("../core/b.ts"))).toEqual([]);
    expect(checkSource("packages/server/src/snapshot/a.ts", importOf("./b/c.ts"))).toEqual([]);
    expect(checkSource("packages/server/src/snapshot/a.ts", importOf("../snapshot/b.ts"))).toEqual(
      [],
    );
  });

  test("a relative path that leaves packages/ fails", () => {
    const violations = checkSource(
      "packages/server/src/core/a.ts",
      importOf("../../../../tools/x.ts"),
    );
    expect(violations).toHaveLength(1);
    expect(violations[0]?.rule).toContain("outside packages/");
  });

  test.each([
    "/repo/packages/core/src/index.ts",
    "file:///repo/packages/core/src/index.ts",
    "#core",
  ])("%s, which the check cannot resolve to a unit, fails", (specifier) => {
    const violations = checkSource("packages/contract/src/a.ts", importOf(specifier));
    expect(violations).toHaveLength(1);
    expect(violations[0]?.rule).toContain("cannot resolve");
  });

  // The isolated linker links each declared @askstage/* dependency into the package's own
  // node_modules, so such a path leaves the package although its text stays inside it.
  test.each([
    ["packages/mod/src/a.ts", "../node_modules/@askstage/contract/src/index.ts"],
    ["packages/server/src/core/a.ts", "../../node_modules/@askstage/contract/src/index.ts"],
    ["packages/server/src/core/a.ts", "./node_modules/x.ts"],
  ])("%s may not import %s through node_modules", (file, specifier) => {
    const violations = checkSource(file, importOf(specifier));
    expect(violations).toHaveLength(1);
    expect(violations[0]?.rule).toContain("node_modules");
  });

  // The session process entry point, the files of packages/server/src outside the six unit
  // folders, composes the units, and nothing imports it.
  test.each([
    "@askstage/contract",
    "@askstage/contract/validate",
    ...SERVER_UNITS.map((unit) => `./${unit}/index.ts`),
    "./core/index.ts",
    "./hooks/index.ts",
    "./identity.ts",
    "@askstage/view/shell-bundle",
    "@askstage/view/look",
  ])("the session process entry point may import %s", (specifier) => {
    expect(checkSource("packages/server/src/main.ts", importOf(specifier))).toEqual([]);
  });

  // Only the entry point reaches the view: the session process's units get the look's check as an
  // option.
  test.each([
    "packages/server/src/core/a.ts",
    "packages/server/src/board-host/a.ts",
    "packages/server/src/mcp-tools/a.ts",
    "packages/server/src/snapshot/a.ts",
    "packages/server/src/notifier/a.ts",
    "packages/server/src/hooks/a.ts",
  ])("%s may not import @askstage/view/look", (file) => {
    const violations = checkSource(file, importOf("@askstage/view/look"));
    expect(violations).toHaveLength(1);
    expect(violations[0]?.target).toBe("view");
  });

  test.each(["@askstage/mod"])("the session process entry point may not import %s", (specifier) => {
    const violations = checkSource("packages/server/src/main.ts", importOf(specifier));
    expect(violations).toHaveLength(1);
  });

  test("the entry point's rule names it", () => {
    const [violation] = checkSource("packages/server/src/main.ts", importOf("@askstage/mod"));
    expect(violation?.rule).toContain("entry point");
    expect(violation?.rule).toContain("may import only core, contract, mcp-tools");
  });

  test.each([
    ["../core/index.ts", "core"],
    ["@askstage/mod", "mod"],
    ["../board-host/index.ts", "board-host"],
    ["../mcp-tools/index.ts", "mcp-tools"],
    ["../main.ts", "server"],
    ["../core/ask.ts", "core"],
  ])("hooks may not import %s", (specifier, target) => {
    const violations = checkSource("packages/server/src/hooks/runner.ts", importOf(specifier));
    expect(violations).toHaveLength(1);
    expect(violations[0]).toMatchObject({ target });
    expect(violations[0]?.rule).toContain("hooks may import only contract");
  });

  test.each([
    ...SERVER_UNITS.map((unit) => `packages/server/src/${unit}/index.ts`),
    "packages/server/src/core/index.ts",
    "packages/contract/src/index.ts",
    "packages/mod/src/index.ts",
  ])("%s may not import the hooks folder", (file) => {
    const violations = checkSource(file, importOf(reach(file, "@askstage/hooks")));
    expect(violations).toHaveLength(1);
    expect(violations[0]?.target).toBe("hooks");
  });

  test.each([
    ...SERVER_UNITS.flatMap((unit): [string, string][] => [
      [`packages/server/src/${unit}/index.ts`, "../main.ts"],
      [`packages/server/src/${unit}/index.ts`, "../identity.ts"],
      [`packages/server/src/${unit}/index.ts`, "@askstage/server"],
    ]),
    ["packages/server/src/core/index.ts", "@askstage/server"],
    ["packages/server/src/core/index.ts", "../main.ts"],
    ["packages/mod/src/index.ts", "@askstage/server"],
  ])("%s may not import the entry point as %s", (file, specifier) => {
    expect(checkSource(file, importOf(specifier))).toHaveLength(1);
  });

  // core and hooks are folders of the server, reached from outside only through their index; the
  // scoped names are not packages.
  test.each(INDEXED_FOLDERS)("the package name @askstage/%s is not a package", (folder) => {
    const violations = checkSource(fileOf("mcp-tools"), importOf(`@askstage/${folder}`));
    expect(violations).toHaveLength(1);
    expect(violations[0]?.rule).toContain("not one of the AskStage packages");
  });

  test.each([
    ["packages/server/src/mcp-tools/a.ts", "../core/index.ts"],
    ["packages/server/src/mcp-tools/a.ts", "../core/index"],
    ["packages/server/src/mcp-tools/a.ts", "../core"],
    ["packages/server/src/main.ts", "./hooks/index.ts"],
    ["packages/server/test/mcp-tools/a.test.ts", "../../src/core/index.ts"],
  ])("%s may reach a folder through its index, as %s", (file, specifier) => {
    expect(checkSource(file, importOf(specifier))).toEqual([]);
  });

  test.each([
    ["packages/server/src/mcp-tools/a.ts", "../core/ask.ts"],
    ["packages/server/src/main.ts", "./core/lifecycle/index.ts"],
    ["packages/server/src/main.ts", "./hooks/runner.ts"],
    ["packages/server/test/mcp-tools/a.test.ts", "../../src/core/ask.ts"],
  ])("%s may not reach into a folder, as %s", (file, specifier) => {
    const violations = checkSource(file, importOf(specifier));
    expect(violations).toHaveLength(1);
    expect(violations[0]?.rule).toContain("only through its index");
  });

  test("a folder may import its own files, and the tests of a folder reach its files", () => {
    expect(checkSource("packages/server/src/core/a.ts", importOf("./lifecycle/b.ts"))).toEqual([]);
    expect(checkSource("packages/server/src/hooks/a.ts", importOf("./runner.ts"))).toEqual([]);
    expect(
      checkSource("packages/server/test/hooks/a.test.ts", importOf("../../src/hooks/runner.ts")),
    ).toEqual([]);
  });

  test("a shared helper beside the tests of the server is part of the entry point", () => {
    const helper = "packages/server/test/helpers.ts";
    expect(checkSource(helper, importOf("@askstage/contract"))).toEqual([]);
    expect(checkSource(helper, importOf("@askstage/mod"))).toHaveLength(1);
    // A unit's tests may not reach it: it belongs to no unit they may import.
    const violations = checkSource(
      "packages/server/test/hooks/a.test.ts",
      importOf("../helpers.ts"),
    );
    expect(violations).toHaveLength(1);
    expect(violations[0]?.target).toBe("server");
  });

  test("the hooks folder may import contract only", () => {
    const file = sourceOf("hooks", "a.ts");
    expect(checkSource(file, importOf("@askstage/contract"))).toEqual([]);
    expect(checkSource(file, importOf("@askstage/mod"))).toHaveLength(1);
    expect(checkSource(file, importOf("../core/index.ts"))).toHaveLength(1);
  });

  test("third-party packages are outside the unit rules", () => {
    expect(checkSource("packages/mod/src/a.ts", importOf("react"))).toEqual([]);
    expect(checkSource("packages/server/src/core/a.ts", importOf("@scope/lib/sub"))).toEqual([]);
  });

  test("the Markdown parser is imported only from the shell's links folder, and from the view's tests", () => {
    const links = "packages/view/src/shell/links/view.ts";
    expect(checkSource(links, importOf("marked"))).toEqual([]);
    expect(checkSource("packages/view/test/links.test.ts", importOf("marked"))).toEqual([]);
    for (const file of [
      "packages/view/src/shell/shell.ts",
      "packages/view/src/shell/links-view.ts",
      "packages/view/src/look/css.ts",
      "packages/server/src/board-host/shell.ts",
      "packages/contract/src/index.ts",
      "packages/mod/src/a.ts",
    ]) {
      const [violation] = checkSource(file, importOf("marked"));
      expect(violation?.rule).toContain("marked");
      expect(violation?.rule).toContain("packages/view/src/shell/links/");
    }
    // Any way of naming the package counts: a subpath, and the type-only form.
    expect(
      checkSource("packages/view/src/shell/shell.ts", importOf("marked/lib/x.js")),
    ).toHaveLength(1);
    expect(
      checkSource("packages/view/src/shell/shell.ts", 'import type { Token } from "marked";\n'),
    ).toHaveLength(1);
  });

  test("the look reaches nothing of the shell, so the server's plain import of it holds no parser", () => {
    const look = "packages/view/src/look/a.ts";
    expect(checkSource(look, importOf("../shell/links/view.ts"))).toHaveLength(1);
    expect(checkSource(look, importOf("../shell/dom.ts"))).toHaveLength(1);
    expect(checkSource(look, importOf("./tokens.ts"))).toEqual([]);
    expect(
      checkSource("packages/view/src/look/css/a.ts", importOf("../../shell/dom.ts")),
    ).toHaveLength(1);
    // Its own tests may use the shell's helpers; the shell may use the look.
    expect(checkSource("packages/view/src/look/a.test.ts", importOf("../shell/dom.ts"))).toEqual(
      [],
    );
    expect(checkSource("packages/view/src/shell/a.ts", importOf("../look/index.ts"))).toEqual([]);
    const [violation] = checkSource(look, importOf("../shell/dom.ts"));
    expect(violation?.rule).toContain("look");
  });

  test("the rule names the importing unit and what it may import", () => {
    const [violation] = checkSource(fileOf("snapshot"), importOf("@askstage/mod"));
    expect(violation?.rule).toContain("snapshot may import only core, contract");
  });

  test("a unit that may import nothing says so", () => {
    const [violation] = checkSource("packages/contract/src/a.ts", importOf("@askstage/mod"));
    expect(violation?.rule).toContain("contract may import no AskStage unit");
  });
});

describe("runtime-specific imports in core and mod", () => {
  const BUILT_INS = ["node:fs", "fs", "fs/promises", "path", "bun", "bun:sqlite", "bun:test"];

  // The mod runs in Claude Code's mod environment, with no Node and no DOM: it reaches the machine
  // only through the mod API.
  test.each(["core", "mod"])("%s sources may not import Node or Bun built-ins", (unit) => {
    for (const specifier of BUILT_INS) {
      const violations = checkSource(sourceOf(unit, "a.ts"), importOf(specifier));
      expect(violations).toHaveLength(1);
      expect(violations[0]?.rule).toContain("no Node-only or Bun-only API");
    }
  });

  test.each([
    "packages/server/src/core/a.test.ts",
    "packages/server/test/core/helpers.ts",
    "packages/mod/test/fake-mod-api.ts",
  ])("%s, a test file, may import them", (file) => {
    for (const specifier of BUILT_INS) {
      expect(checkSource(file, importOf(specifier))).toEqual([]);
    }
  });

  test("test files still keep to the unit boundaries", () => {
    expect(
      checkSource("packages/server/src/core/a.test.ts", importOf("@askstage/server")),
    ).toHaveLength(1);
  });

  test("other units may import built-ins", () => {
    expect(checkSource(fileOf("board-host"), importOf("node:http"))).toEqual([]);
    expect(checkSource(fileOf("hooks"), importOf("node:fs"))).toEqual([]);
    expect(checkSource("packages/contract/src/a.ts", importOf("node:path"))).toEqual([]);
    expect(checkSource("packages/server/src/main.ts", importOf("bun"))).toEqual([]);
  });
});

describe("triple-slash references", () => {
  const reference = (kind: string, value: string) =>
    `/// <reference ${kind}="${value}" />\nexport {};\n`;

  test.each(["contract", "core", "mod"])(
    "%s sources may not reference type packages or non-ECMAScript libraries",
    (unit) => {
      for (const [kind, value] of [
        ["types", "bun"],
        ["types", "node"],
        ["lib", "dom"],
        ["lib", "webworker"],
      ]) {
        const violations = checkSource(sourceOf(unit, "a.ts"), reference(kind ?? "", value ?? ""));
        expect(violations).toHaveLength(1);
        expect(violations[0]?.rule).toContain("reference no type package");
      }
    },
  );

  test("ECMAScript libraries, test files and other units are allowed", () => {
    expect(checkSource("packages/server/src/core/a.ts", reference("lib", "es2024"))).toEqual([]);
    expect(
      checkSource("packages/server/src/core/a.ts", reference("lib", "esnext.disposable")),
    ).toEqual([]);
    expect(checkSource("packages/server/src/core/a.test.ts", reference("types", "bun"))).toEqual(
      [],
    );
    expect(checkSource(fileOf("board-host"), reference("types", "node"))).toEqual([]);
    expect(checkSource("packages/server/src/main.ts", reference("lib", "dom"))).toEqual([]);
  });

  test("a path reference counts as an import", () => {
    const outside = checkSource(
      "packages/contract/src/a.ts",
      reference("path", "../../server/src/core/globals.d.ts"),
    );
    expect(outside.map((violation) => violation.target)).toEqual(["core"]);
    expect(checkSource("packages/server/src/core/a.ts", reference("path", "local.d.ts"))).toEqual(
      [],
    );
    const allowed = checkSource(
      "packages/mod/src/a.ts",
      reference("path", "../../contract/src/x.d.ts"),
    );
    expect(allowed.map((violation) => violation.rule)).toEqual([
      expect.stringContaining("import @askstage/contract"),
    ]);
  });

  test.each(["/repo/packages/core/src/x.d.ts", "file:///repo/packages/core/src/x.d.ts"])(
    "the absolute path reference %s fails",
    (path) => {
      const violations = checkSource("packages/server/src/core/a.ts", reference("path", path));
      expect(violations.map((violation) => violation.rule)).toEqual([
        expect.stringContaining("cannot resolve"),
      ]);
    },
  );
});

describe("import forms", () => {
  const FORMS: [string, string][] = [
    ["static import", 'import { x } from "@askstage/core";\nexport const y = x;'],
    ["side-effect import", 'import "@askstage/core";'],
    ["namespace import", 'import * as core from "@askstage/core";\nexport const y = core;'],
    ["re-export", 'export { x } from "@askstage/core";'],
    ["star re-export", 'export * from "@askstage/core";'],
    ["namespace re-export", 'export * as core from "@askstage/core";'],
    ["literal dynamic import", 'export const m = await import("@askstage/core");'],
    ["template dynamic import", "export const m = import(`@askstage/core`);"],
    ["require call", 'export const m = require("@askstage/core");'],
    ["import.meta.require call", 'export const m = import.meta.require("@askstage/core");'],
    ["type-only import", 'import type { X } from "@askstage/core";\nexport type Y = X;'],
    ["inline type import", 'import { type X } from "@askstage/core";\nexport type Y = X;'],
    ["unused import", 'import { x } from "@askstage/core";'],
    ["type-only re-export", 'export type { X } from "@askstage/core";'],
    ["type-only star re-export", 'export type * from "@askstage/core";'],
    ["import type query", 'export type Y = import("@askstage/core").X;'],
    [
      "type-only import with a comment",
      'import /* c */ type { X } from "@askstage/core";\nexport type Y = X;',
    ],
    [
      "inline type import with a comment",
      'import { /* c */ type X } from "@askstage/core";\nexport type Y = X;',
    ],
    ["unspaced type-only import", 'import type{X}from"@askstage/core";\nexport type Y = X;'],
    ["unspaced type-only re-export", 'export type{X}from"@askstage/core";'],
    [
      "import type query with attributes",
      'export type Y = import("@askstage/core", { with: { "resolution-mode": "import" } }).X;',
    ],
  ];

  test.each(FORMS)("a %s is seen", (_form, source) => {
    const violations = checkSource("packages/contract/src/a.ts", source);
    expect(violations.map((violation) => violation.specifier)).toEqual(["@askstage/core"]);
  });

  test("imports in a .tsx file are seen", () => {
    const source = 'import { x } from "@askstage/core";\nexport const E = () => <div>{x}</div>;';
    expect(checkSource("packages/mod/src/a.tsx", source)).toHaveLength(1);
  });

  test("a default import named type, or starting with type, is a value import", () => {
    const source = 'import type from "@askstage/core";\nexport const y = type;';
    expect(checkSource("packages/contract/src/a.ts", source)).toHaveLength(1);
    const prefixed = 'import typeX from "@askstage/core";\nexport const y = typeX;';
    expect(checkSource("packages/contract/src/a.ts", prefixed)).toHaveLength(1);
  });

  test("specifiers in strings and line comments are not imports", () => {
    const source = [
      "const s = 'import { x } from \"@askstage/core\"';",
      '// import { y } from "@askstage/core";',
      "export { s };",
    ].join("\n");
    expect(checkSource("packages/contract/src/a.ts", source)).toEqual([]);
  });

  test("a non-literal dynamic import is not resolved", () => {
    const source = "const name = 'x';\nexport const m = import(name);";
    expect(checkSource("packages/contract/src/a.ts", source)).toEqual([]);
  });

  test("a file that does not parse fails", () => {
    const violations = checkSource("packages/server/src/core/a.ts", "import { from;");
    expect(violations).toHaveLength(1);
    expect(violations[0]?.rule).toContain("could not parse");
  });

  test("a file outside the three packages fails", () => {
    const violations = checkSource("packages/other/src/a.ts", importOf("@askstage/contract"));
    expect(violations).toHaveLength(1);
    expect(violations[0]?.rule).toContain("not one of the AskStage packages");
  });
});

describe("the tree and the command", () => {
  let root = "";
  const write = (path: string, source: string) => {
    mkdirSync(dirname(join(root, path)), { recursive: true });
    writeFileSync(join(root, path), source);
  };

  beforeAll(() => {
    root = mkdtempSync(join(tmpdir(), "check-imports-"));
    write("packages/contract/src/index.ts", "export {};\n");
    write("packages/server/src/core/index.ts", importOf("@askstage/contract"));
    write("packages/server/src/core/notes.md", importOf("@askstage/server"));
    write("packages/server/node_modules/dep/index.ts", importOf("@askstage/server"));
    write("packages/mod/src/shell.tsx", "export const S = () => <div />;\n");
    write("packages/mod/src/types.d.ts", "export type T = string;\n");
  });

  afterAll(() => rmSync(root, { recursive: true, force: true }));

  test("a clean tree passes, skipping node_modules and non-source files", async () => {
    const result = await checkImports(root);
    expect(result.violations).toEqual([]);
    expect(result.files).toBe(4);
  });

  test("main exits 0 on a clean tree and 1 on a violation", async () => {
    const lines: string[] = [];
    const log = (line: string) => lines.push(line);
    expect(await main([root], log)).toBe(0);
    expect(lines.join("\n")).toContain("4 files");

    write("packages/contract/src/other.ts", importOf("@askstage/server"));
    lines.length = 0;
    expect(await main([root], log)).toBe(1);
    expect(lines.join("\n")).toContain('packages/contract/src/other.ts: "@askstage/server"');
  });

  test("files in dot folders are checked; symbolic links fail", async () => {
    write("packages/server/src/core/.internal/a.ts", importOf("@askstage/server"));
    symlinkSync(
      join(root, "packages/contract/src/index.ts"),
      join(root, "packages/contract/src/link.ts"),
    );
    const { violations } = await checkImports(root);
    const files = violations.map((violation) => violation.file);
    expect(files).toContain("packages/server/src/core/.internal/a.ts");
    const link = violations.find((violation) => violation.file === "packages/contract/src/link.ts");
    expect(link?.rule).toContain("symbolic link");
  });

  test("a violation prints the file, the specifier and the rule", () => {
    const [violation] = checkSource(
      "packages/mod/src/a.ts",
      importOf("../../server/src/core/index.ts"),
    );
    expect(violation).toBeDefined();
    if (violation) {
      expect(formatViolation(violation)).toBe(
        `packages/mod/src/a.ts: "../../server/src/core/index.ts" (core): ${violation.rule}`,
      );
    }
  });
});
