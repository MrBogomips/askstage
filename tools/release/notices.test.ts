import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { realpath } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import {
  BUNDLE_PATH,
  type BuiltBundle,
  buildServerBundle,
  buildShellInputs,
  bundleNotices,
  FONTS_FOLDER,
  fontNotices,
  main,
  noticesMarkdown,
  renderNotices,
} from "./notices.ts";

// The notices of the session process bundle. The fixtures are miniature checkouts; the
// real-repository tests build the bundle in memory once.

const ROOT = join(import.meta.dir, "..", "..");
const folders: string[] = [];

afterAll(() => {
  for (const path of folders) rmSync(path, { recursive: true, force: true });
});

const write = (root: string, path: string, text: string): void => {
  mkdirSync(dirname(join(root, path)), { recursive: true });
  writeFileSync(join(root, path), text);
};
const json = (value: unknown): string => JSON.stringify(value);
const store = (name: string, version: string): string =>
  `node_modules/.bun/${name.replace("/", "+")}@${version}/node_modules/${name}`;

type Fixture = { readonly root: string; readonly inputs: string[] };

/** A checkout with a bundle, two licensed packages, one without a licence file, one workspace package. */
const fixture = (options: { readonly bare?: boolean } = {}): Fixture => {
  const root = mkdtempSync(join(tmpdir(), "askstage-notices-"));
  folders.push(root);
  write(root, "LICENSE", "MIT License\n\nCopyright (c) AskStage\n");
  write(root, BUNDLE_PATH, "// the bundle\n");
  write(root, "package.json", json({ name: "askstage", version: "0.1.0", license: "MIT" }));
  write(
    root,
    "packages/server/package.json",
    json({ name: "@askstage/server", version: "0.1.0", license: "MIT" }),
  );
  write(root, "packages/server/src/main.ts", "");
  const react = store("react", "19.3.1");
  write(root, `${react}/package.json`, json({ name: "react", version: "19.3.1", license: "MIT" }));
  write(root, `${react}/LICENSE`, "MIT License\n\nCopyright (c) Meta\n");
  write(root, `${react}/index.js`, "");
  const core = store("@scope/core", "2.4.0");
  write(
    root,
    `${core}/package.json`,
    json({ name: "@scope/core", version: "2.4.0", license: "Apache-2.0" }),
  );
  write(root, `${core}/LICENSE.md`, "Apache ``` License 2.0\n");
  write(root, `${core}/dist/index.js`, "");
  const inputs = [
    join(root, "packages/server/src/main.ts"),
    join(root, react, "index.js"),
    join(root, core, "dist/index.js"),
  ];
  if (options.bare === true) {
    const bare = store("bare", "1.0.0");
    write(root, `${bare}/package.json`, json({ name: "bare", version: "1.0.0", license: "MIT" }));
    write(root, `${bare}/index.js`, "");
    inputs.push(join(root, bare, "index.js"));
  }
  return { root, inputs };
};

const built =
  (inputs: readonly string[], code = "// the bundle\n", shellInputs: readonly string[] = []) =>
  async (): Promise<BuiltBundle> => ({ code, inputs, shellInputs });

describe("bundleNotices on a miniature checkout", () => {
  test("one notice per third-party package with name, version, licence and text, none for AskStage's own", async () => {
    const { root, inputs } = fixture();
    const notices = await bundleNotices(root, { build: built(inputs) });
    expect(
      notices.map(({ notice }) => `${notice.package} ${notice.version} ${notice.licence}`),
    ).toEqual(["@scope/core 2.4.0 Apache-2.0", "react 19.3.1 MIT"]);
    expect(notices[1]?.text).toContain("Copyright (c) Meta");
    expect(notices[0]?.text).toContain("Apache ``` License 2.0");
    expect(notices.some(({ notice }) => notice.package.startsWith("@askstage/"))).toBe(false);
    expect(notices.some(({ notice }) => notice.package === "askstage")).toBe(false);
  });

  test("a package without a licence text fails naming it", async () => {
    const { root, inputs } = fixture({ bare: true });
    await expect(bundleNotices(root, { build: built(inputs) })).rejects.toThrow(
      /bare ships no licence file/,
    );
  });

  test("a bundle that differs from the build fails naming the file and the build", async () => {
    const { root, inputs } = fixture();
    const failure = bundleNotices(root, { build: built(inputs, "// another bundle\n") });
    await expect(failure).rejects.toThrow(BUNDLE_PATH);
    await expect(failure).rejects.toThrow("bun run build:server");
  });

  test("a missing bundle fails naming the file", async () => {
    const { root, inputs } = fixture();
    rmSync(join(root, BUNDLE_PATH));
    await expect(bundleNotices(root, { build: built(inputs) })).rejects.toThrow(
      `${BUNDLE_PATH} is missing`,
    );
  });

  test("the bundle file can be named by the caller", async () => {
    const { root, inputs } = fixture();
    write(root, "elsewhere.mjs", "// built elsewhere\n");
    const notices = await bundleNotices(root, {
      build: built(inputs, "// built elsewhere\n"),
      bundleFile: join(root, "elsewhere.mjs"),
    });
    expect(notices).toHaveLength(2);
  });
});

describe("the shell's script, which a child build inlines in the bundle", () => {
  // The shell's script is built apart from the server's bundle, by a child `bun build` inside a
  // macro, so a package it holds is not among the server build's inputs: it ships with its licence
  // from the shell's own build, whose inputs `bundleNotices` takes in as well.
  test("a package only the shell's script holds has its notice, once, and none for AskStage's own", async () => {
    const { root, inputs } = fixture();
    const parser = store("marked", "18.4.0");
    write(
      root,
      `${parser}/package.json`,
      json({ name: "marked", version: "18.4.0", license: "MIT" }),
    );
    write(root, `${parser}/LICENSE`, "MIT License\n\nCopyright (c) Christopher Jeffrey\n");
    write(root, `${parser}/lib/marked.esm.js`, "");
    const shellInputs = [
      join(root, "packages/view/src/shell/index.ts"),
      join(root, parser, "lib/marked.esm.js"),
      // A package both builds hold has one notice.
      inputs[1] as string,
    ];
    const notices = await bundleNotices(root, {
      build: built(inputs, "// the bundle\n", shellInputs),
    });
    expect(notices.map(({ notice }) => `${notice.package} ${notice.version}`)).toEqual([
      "@scope/core 2.4.0",
      "marked 18.4.0",
      "react 19.3.1",
    ]);
    expect(notices.find(({ notice }) => notice.package === "marked")?.text).toContain(
      "Christopher Jeffrey",
    );
    const markdown = await noticesMarkdown(root, {
      build: built(inputs, "// the bundle\n", shellInputs),
    });
    expect(markdown).toContain("## marked 18.4.0 (MIT)");
  });

  test("a package of the shell's script without a licence text fails naming it", async () => {
    const { root, inputs } = fixture({ bare: true });
    const [bare] = inputs.slice(-1);
    await expect(
      bundleNotices(root, {
        build: built(inputs.slice(0, -1), "// the bundle\n", [bare as string]),
      }),
    ).rejects.toThrow(/bare ships no licence file/);
  });

  test("buildShellInputs builds the entry with a metafile and lists the files it holds", async () => {
    const root = mkdtempSync(join(tmpdir(), "askstage-notices-shell-"));
    folders.push(root);
    write(
      root,
      "node_modules/dep/package.json",
      json({ name: "dep", version: "1.2.3", main: "index.js" }),
    );
    write(root, "node_modules/dep/index.js", "export const d = 1;\n");
    write(root, "src/entry.ts", 'import { d } from "dep";\nconsole.log(d);\n');
    const inputs = await buildShellInputs(join(root, "src/entry.ts"));
    expect(inputs).toContain(join(await realpath(root), "node_modules/dep/index.js"));
    expect(inputs).toContain(join(await realpath(root), "src/entry.ts"));
  });

  test("a shell script that does not build fails with the build's log", async () => {
    const root = mkdtempSync(join(tmpdir(), "askstage-notices-shell-"));
    folders.push(root);
    write(root, "src/entry.ts", 'import { d } from "not-installed-anywhere";\nconsole.log(d);\n');
    await expect(buildShellInputs(join(root, "src/entry.ts"))).rejects.toThrow(
      /the shell's script did not build/,
    );
  });
});

describe("renderNotices and noticesMarkdown", () => {
  test("a section per package with name, version, licence and text, in package order", async () => {
    const { root, inputs } = fixture();
    const markdown = await noticesMarkdown(root, { build: built(inputs) });
    expect(markdown.startsWith("# Third-party notices\n")).toBe(true);
    expect(markdown.match(/^## /gm)).toHaveLength(2);
    expect(markdown.indexOf("## @scope/core 2.4.0 (Apache-2.0)")).toBeGreaterThan(0);
    expect(markdown.indexOf("## @scope/core")).toBeLessThan(
      markdown.indexOf("## react 19.3.1 (MIT)"),
    );
    expect(markdown).toContain("Copyright (c) Meta");
    expect(markdown).not.toContain("@askstage/");
    expect(markdown.endsWith("\n")).toBe(true);
  });

  test("a text holding a code fence is fenced by a longer one", () => {
    const markdown = renderNotices([
      {
        notice: { package: "x", version: "1.0.0", licence: "MIT" },
        text: "before\n```\nafter",
      },
    ]);
    expect(markdown).toContain("````\nbefore\n```\nafter\n````");
  });

  test("no packages is said, not an empty file", () => {
    expect(renderNotices([])).toContain("no third-party package");
  });
});

describe("the fonts the shell embeds", () => {
  const FONT_BUNDLE = '// the bundle\nconst css = "url(data:font/woff2;base64,AAAA)";\n';
  const withFonts = (files: Record<string, string>, code = FONT_BUNDLE): Fixture => {
    const fixed = fixture();
    write(fixed.root, BUNDLE_PATH, code);
    for (const [name, text] of Object.entries(files))
      write(fixed.root, `${FONTS_FOLDER}/${name}`, text);
    return fixed;
  };

  test("each embedded font gets a section with its family and its licence text", async () => {
    const { root, inputs } = withFonts({
      "HankenGrotesk-Variable.woff2": "font",
      "OFL-HankenGrotesk.txt":
        "Copyright 2021 The Hanken Grotesk Project Authors\nSIL OPEN FONT LICENSE Version 1.1\n",
    });
    const markdown = await noticesMarkdown(root, { build: built(inputs, FONT_BUNDLE) });
    expect(markdown).toContain("## Hanken Grotesk (font, OFL-1.1)");
    expect(markdown).toContain("Copyright 2021 The Hanken Grotesk Project Authors");
    expect(markdown).toContain("and the fonts of the shell");
    expect(markdown.match(/^## /gm)).toHaveLength(3);
  });

  test("a font without its licence file fails naming both", async () => {
    const { root, inputs } = withFonts({ "SplineSansMono-Variable.woff2": "font" });
    const lines: string[] = [];
    const out = join(root, "n.md");
    const code = await main(root, ["--out", out], (line) => lines.push(line), {
      build: built(inputs, FONT_BUNDLE),
    });
    expect(code).toBe(1);
    expect(lines.join("\n")).toContain("SplineSansMono-Variable.woff2");
    expect(lines.join("\n")).toContain("OFL-SplineSansMono.txt");
    expect(existsSync(out)).toBe(false);
  });

  test("a bundle that embeds a font with no fonts folder fails, and writes nothing", async () => {
    const fixed = fixture();
    write(fixed.root, BUNDLE_PATH, FONT_BUNDLE);
    const lines: string[] = [];
    const out = join(fixed.root, "n.md");
    const code = await main(fixed.root, ["--out", out], (line) => lines.push(line), {
      build: built(fixed.inputs, FONT_BUNDLE),
    });
    expect(code).toBe(1);
    expect(lines.join("\n")).toContain("embeds 1 font");
    expect(lines.join("\n")).toContain(FONTS_FOLDER);
    expect(existsSync(out)).toBe(false);
  });

  test("a bundle that embeds more fonts than the folder licenses fails", () => {
    const twice = `${FONT_BUNDLE}const more = "url(data:font/woff2;base64,BBBB)";\n`;
    const { root } = withFonts(
      { "HankenGrotesk-Variable.woff2": "font", "OFL-HankenGrotesk.txt": "OFL" },
      twice,
    );
    expect(() => fontNotices(root, twice)).toThrow(/embeds 2 fonts.*holds 1/);
  });

  test("an empty licence file fails", () => {
    const { root } = withFonts({
      "HankenGrotesk-Variable.woff2": "font",
      "OFL-HankenGrotesk.txt": "  \n",
    });
    expect(() => fontNotices(root, FONT_BUNDLE)).toThrow(/OFL-HankenGrotesk\.txt is empty/);
  });

  test("a bundle that embeds no font gets no font section", () => {
    const { root } = withFonts(
      { "HankenGrotesk-Variable.woff2": "font", "OFL-HankenGrotesk.txt": "OFL" },
      "// the bundle\n",
    );
    expect(fontNotices(root, "// the bundle\n")).toEqual([]);
  });
});

describe("main", () => {
  const run = async (root: string, args: string[], build: ReturnType<typeof built>) => {
    const lines: string[] = [];
    const code = await main(root, args, (line) => lines.push(line), { build });
    return { code, lines };
  };

  test("--out writes the notices file", async () => {
    const { root, inputs } = fixture();
    const out = join(root, "out", "THIRD-PARTY-NOTICES.md");
    const { code, lines } = await run(root, ["--out", out], built(inputs));
    expect(code).toBe(0);
    expect(readFileSync(out, "utf8")).toContain("## react 19.3.1 (MIT)");
    expect(lines.join("\n")).toContain("2 packages");
  });

  test("a failure is reported and exits 1, writing nothing", async () => {
    const { root, inputs } = fixture({ bare: true });
    const out = join(root, "n.md");
    const { code, lines } = await run(root, ["--out", out], built(inputs));
    expect(code).toBe(1);
    expect(lines.join("\n")).toContain("bare ships no licence file");
    expect(existsSync(out)).toBe(false);
  });

  test("a missing --out is a usage error", async () => {
    const { root, inputs } = fixture();
    expect((await run(root, [], built(inputs))).code).toBe(2);
    expect((await run(root, ["--out"], built(inputs))).code).toBe(2);
    expect((await run(root, ["--out", "a", "b"], built(inputs))).code).toBe(2);
  });
});

describe("buildServerBundle", () => {
  test("refuses a root that is not the working directory, naming both", async () => {
    const { root } = fixture();
    await expect(buildServerBundle(root)).rejects.toThrow(process.cwd());
    await expect(buildServerBundle(root)).rejects.toThrow(root);
  });
});

describe("the real bundle", () => {
  const onDisk = existsSync(join(ROOT, BUNDLE_PATH));
  const here = process.cwd() === ROOT;
  if (!onDisk) {
    process.stderr.write(
      `notices.test.ts: bundle comparison skipped, ${BUNDLE_PATH} is missing: run bun run build:server\n`,
    );
  }
  let real: BuiltBundle | undefined;
  beforeAll(async () => {
    if (here) real = await buildServerBundle(ROOT);
  });

  test.skipIf(!onDisk || !here)("the in-memory build equals dist/askstage.mjs", () => {
    expect(real?.code === readFileSync(join(ROOT, BUNDLE_PATH), "utf8")).toBe(true);
  });

  test.skipIf(!here)("every font the bundle embeds has its licence", () => {
    const families = fontNotices(ROOT, real?.code ?? "").map((font) => font.family);
    expect(families).toEqual([
      "Funnel Display",
      "Funnel Sans",
      "Hanken Grotesk",
      "Spline Sans Mono",
    ]);
  });

  test.skipIf(!here)(
    "every third-party package among the inputs has one notice, and no AskStage package has",
    async () => {
      const code = real?.code ?? "";
      const dir = mkdtempSync(join(tmpdir(), "askstage-notices-real-"));
      folders.push(dir);
      const bundleFile = join(dir, "askstage.mjs");
      writeFileSync(bundleFile, code);
      const notices = await bundleNotices(ROOT, {
        build: async () => real as BuiltBundle,
        bundleFile,
      });
      const names = notices.map(({ notice }) => `${notice.package}@${notice.version}`);
      const expected = new Set(
        [...(real?.inputs ?? []), ...(real?.shellInputs ?? [])]
          .map((file) =>
            file.match(/node_modules\/\.bun\/[^/]+\/node_modules\/((?:@[^/]+\/)?[^/]+)\//),
          )
          .filter((match): match is RegExpMatchArray => match !== null)
          .map((match) => match[1] as string),
      );
      expect(expected.size).toBeGreaterThan(5);
      expect(new Set(notices.map(({ notice }) => notice.package))).toEqual(expected);
      expect(names).toHaveLength(new Set(names).size);
      for (const { notice, text } of notices) {
        expect(notice.package.startsWith("@askstage/")).toBe(false);
        expect(notice.package).not.toBe("askstage");
        expect(notice.version).not.toBe("");
        expect(notice.licence).not.toBe("");
        expect(text.length).toBeGreaterThan(20);
      }
    },
  );

  test.skipIf(!here)(
    "a third-party package the shell's sources import is among the shell's inputs, so it ships with its notice",
    async () => {
      const manifest = JSON.parse(
        readFileSync(join(ROOT, "packages/view/package.json"), "utf8"),
      ) as {
        dependencies: Record<string, string>;
      };
      const declared = Object.keys(manifest.dependencies).filter(
        (name) => !name.startsWith("@askstage/"),
      );
      expect(declared.length).toBeGreaterThan(0);
      const sources = [...new Bun.Glob("**/*.ts").scanSync(join(ROOT, "packages/view/src/shell"))];
      const text = sources
        .map((file) => readFileSync(join(ROOT, "packages/view/src/shell", file), "utf8"))
        .join("\n");
      // A declared package nothing imports yet is not bundled: only what the sources import counts.
      const imported = declared.filter((name) => new RegExp(`from "${name}(/[^"]*)?"`).test(text));
      const held = (real?.shellInputs ?? []).filter((file) => file.includes("node_modules"));
      for (const name of imported) {
        expect(held.some((file) => file.includes(`/node_modules/${name}/`))).toBe(true);
      }
      // Whatever the shell's script holds is declared by the view: the isolated linker resolves nothing else.
      for (const file of held) {
        // The isolated linker keeps a package at `node_modules/.bun/<name>@<version>/node_modules/<name>`: the last segment names it.
        const name = file.match(/.*\/node_modules\/((?:@[^/]+\/)?[^/]+)\//)?.[1] ?? "";
        expect(declared).toContain(name);
      }
    },
  );
});
