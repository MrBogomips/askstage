import { afterAll, describe, expect, test } from "bun:test";
import {
  chmodSync,
  existsSync,
  lstatSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { assemble, main } from "./assemble.ts";

// The release tree. Every test assembles from a miniature built checkout.

const folders: string[] = [];
const temporary = (prefix: string): string => {
  const made = mkdtempSync(join(tmpdir(), prefix));
  folders.push(made);
  return made;
};

afterAll(() => {
  for (const path of folders) rmSync(path, { recursive: true, force: true });
});

const NOTICES = "# Third-party notices\n\nfrom the injected port\n";
const ports = { notices: async () => NOTICES };

const PLUGIN = {
  name: "askstage",
  version: "0.1.0",
  description: "A stage for an agent's questions.",
  license: "MIT",
};

const HOST_PLUGIN = `${JSON.stringify({ name: "askstage", version: "0.1.0" })}\n`;

/** What the tree holds from the checkout, by path: the sources the assembly copies. */
const COPIED: Record<string, string> = {
  ".claude-plugin/plugin.json": `${JSON.stringify(PLUGIN, null, 2)}\n`,
  ".codex-plugin/plugin.json": HOST_PLUGIN,
  ".codex-plugin/mcp.json": '{"mcpServers":{}}\n',
  ".codex-plugin/hooks.json": '{"hooks":{}}\n',
  ".antigravity-plugin/plugin.json": HOST_PLUGIN,
  "mcp_config.json": '{"mcpServers":{}}\n',
  "hooks/hooks.json": '{"hooks":{}}\n',
  "hooks/askstage-mod.js": "export const register = () => {};\n",
  "scripts/askstage": '#!/bin/sh\nexec node "$0"\n',
  "dist/askstage.mjs": "// bundle\n",
  "skills/asking/SKILL.md": "# skill\n",
  "skills/asking/references/forms.md": "# forms\n",
  "skills/help/SKILL.md": "# help\n",
  "examples/choice.html": "<!doctype html>\n",
  "examples/choice.ask.json": "{}\n",
  LICENSE: "MIT License\n\nCopyright (c) 2026 Ada Lovelace\n\nPermission is hereby granted\n",
  "README.md": "# AskStage\n",
  "CHANGELOG.md": "# Changelog\n\n## 0.1.0 - 2026-11-07\n",
};

/** Files a checkout holds that the tree must not. */
const NOISE: Record<string, string> = {
  "package.json": '{"name":"askstage","version":"0.1.0"}\n',
  "bun.lock": "{}\n",
  "AGENTS.md": "# guide\n",
  "CLAUDE.md": "# guide\n",
  ".claude/CLAUDE.md": "# Claude Code only\n",
  "packages/a/src/index.ts": "export {};\n",
  "dist/other.js": "// not the bundle\n",
  "hooks/notes.md": "x\n",
  "scripts/other": "x\n",
  "docs/prd.md": "x\n",
  "tools/release/assemble.ts": "x\n",
  "bin/askstage": "x\n",
  "agents/helper.md": "x\n",
};

const write = (root: string, path: string, text: string): void => {
  mkdirSync(dirname(join(root, path)), { recursive: true });
  writeFileSync(join(root, path), text);
};

const checkout = (
  options: { without?: string[]; versionOf?: Record<string, string> } = {},
): string => {
  const root = temporary("askstage-assemble-checkout-");
  for (const [path, text] of Object.entries({ ...COPIED, ...NOISE })) write(root, path, text);
  write(root, "packages/a/package.json", '{"name":"@askstage/a","version":"0.1.0"}\n');
  chmodSync(join(root, "scripts/askstage"), 0o755);
  for (const [path, version] of Object.entries(options.versionOf ?? {})) {
    const file = join(root, path);
    writeFileSync(
      file,
      readFileSync(file, "utf8").replace(/"version": ?"[^"]*"/, `"version": "${version}"`),
    );
  }
  for (const path of options.without ?? []) rmSync(join(root, path), { recursive: true });
  return root;
};

/** A path for the tree that does not exist yet. */
const target = (): string => join(temporary("askstage-assemble-out-"), "tree");

const filesUnder = (dir: string, prefix = ""): string[] =>
  readdirSync(join(dir, prefix), { withFileTypes: true })
    .flatMap((entry) =>
      entry.isDirectory() ? filesUnder(dir, `${prefix}${entry.name}/`) : [`${prefix}${entry.name}`],
    )
    .sort();

describe("assemble", () => {
  test("the output holds exactly the allowlist, each copied file byte-identical", async () => {
    const root = checkout();
    const out = target();
    const result = await assemble(root, out, ports);
    const expected = [...Object.keys(COPIED), "THIRD-PARTY-NOTICES.md"].sort();
    expect(filesUnder(out)).toEqual(expected);
    expect(result.files).toEqual(expected);
    for (const path of Object.keys(COPIED)) {
      expect(readFileSync(join(out, path)).equals(readFileSync(join(root, path)))).toBe(true);
    }
    expect(readFileSync(join(out, "THIRD-PARTY-NOTICES.md"), "utf8")).toBe(NOTICES);
    expect(result.bytes).toBeGreaterThan(0);
  });

  test("none of the checkout's other files is in the tree", async () => {
    const out = target();
    await assemble(checkout(), out, ports);
    for (const path of Object.keys(NOISE)) expect(existsSync(join(out, path))).toBe(false);
    const names = filesUnder(out).map((path) => path.split("/").pop());
    expect(names).not.toContain("package.json");
    expect(names).not.toContain("bun.lock");
    expect(names).not.toContain("AGENTS.md");
    expect(names).not.toContain("CLAUDE.md");
    expect(existsSync(join(out, ".claude"))).toBe(false);
    expect(existsSync(join(out, "bin"))).toBe(false);
    expect(existsSync(join(out, "agents"))).toBe(false);
  });

  test("the tree is a plugin at its root with no marketplace file of its own", async () => {
    const out = target();
    await assemble(checkout(), out, ports);
    expect(readdirSync(join(out, ".claude-plugin"))).toEqual(["plugin.json"]);
  });

  test("the start script keeps its executable bit", async () => {
    const out = target();
    await assemble(checkout(), out, ports);
    expect(lstatSync(join(out, "scripts/askstage")).mode & 0o111).not.toBe(0);
  });

  test("an existing empty folder is filled", async () => {
    const out = temporary("askstage-assemble-empty-");
    await assemble(checkout(), out, ports);
    expect(existsSync(join(out, "scripts/askstage"))).toBe(true);
  });
});

describe("optional parts", () => {
  test("a checkout with no README, no skills and no examples assembles without them", async () => {
    const out = target();
    const { files } = await assemble(
      checkout({ without: ["README.md", "skills", "examples"] }),
      out,
      ports,
    );
    expect(files).toEqual(
      [
        ...Object.keys(COPIED).filter(
          (path) =>
            path !== "README.md" && !path.startsWith("skills/") && !path.startsWith("examples/"),
        ),
        "THIRD-PARTY-NOTICES.md",
      ].sort(),
    );
    expect(existsSync(join(out, "skills"))).toBe(false);
    expect(existsSync(join(out, "examples"))).toBe(false);
  });
});

describe("assemble refuses and leaves no tree", () => {
  const refused = async (root: string, pattern: RegExp, out = target()) => {
    await expect(assemble(root, out, ports)).rejects.toThrow(pattern);
    expect(existsSync(out) ? readdirSync(out) : []).toEqual([]);
  };

  test("a missing bundle", () =>
    refused(checkout({ without: ["dist/askstage.mjs"] }), /dist\/askstage\.mjs/));
  test("a missing mod", () =>
    refused(checkout({ without: ["hooks/askstage-mod.js"] }), /hooks\/askstage-mod\.js/));
  test("a missing LICENSE", () =>
    refused(checkout({ without: ["LICENSE"] }), /LICENSE is missing/));
  test("a missing CHANGELOG", () =>
    refused(checkout({ without: ["CHANGELOG.md"] }), /CHANGELOG\.md/));

  test("every missing input is named together", async () => {
    const root = checkout({ without: ["dist/askstage.mjs", "hooks/askstage-mod.js"] });
    const failure = assemble(root, target(), ports);
    await expect(failure).rejects.toThrow(/dist\/askstage\.mjs/);
    await expect(failure).rejects.toThrow(/hooks\/askstage-mod\.js/);
  });

  test("a symbolic link in skills, at any depth", async () => {
    const root = checkout();
    symlinkSync("../../README.md", join(root, "skills/asking/link.md"));
    await refused(root, /skills\/asking\/link\.md.*symbolic link/);
    const deep = checkout();
    symlinkSync("/etc/hosts", join(deep, "skills/asking/references/link.md"));
    await refused(deep, /skills\/asking\/references\/link\.md.*symbolic link/);
  });

  test("a skills entry that is a link or a file, not a folder", async () => {
    const linked = checkout({ without: ["skills"] });
    symlinkSync(join(linked, "dist"), join(linked, "skills"));
    await refused(linked, /skills is a symbolic link, not a folder/);
    const file = checkout({ without: ["skills"] });
    write(file, "skills", "x\n");
    await refused(file, /skills is a file, not a folder/);
  });

  test("a README that is a link", () => {
    const root = checkout({ without: ["README.md"] });
    symlinkSync(join(root, "LICENSE"), join(root, "README.md"));
    return refused(root, /README\.md is a symbolic link, not a file/);
  });

  test("a linked input file", () => {
    const root = checkout({ without: ["dist/askstage.mjs"] });
    symlinkSync(join(root, "README.md"), join(root, "dist/askstage.mjs"));
    return refused(root, /dist\/askstage\.mjs.*symbolic link/);
  });

  test("a manifest, a lockfile or a hidden file in a copied folder, or a bin or agents folder", async () => {
    for (const [path, what] of [
      ["skills/asking/package.json", /skills\/asking\/package\.json/],
      ["skills/bun.lock", /skills\/bun\.lock/],
      ["skills/CLAUDE.md", /skills\/CLAUDE\.md/],
      ["skills/asking/AGENTS.md", /skills\/asking\/AGENTS\.md/],
      ["skills/.DS_Store", /skills\/\.DS_Store/],
      ["skills/.hidden/x.md", /skills\/\.hidden\/x\.md/],
      ["examples/.claude-plugin/marketplace.json", /examples\/\.claude-plugin/],
      ["skills/bin/tool", /skills\/bin\/tool/],
      ["skills/asking/agents/a.md", /skills\/asking\/agents\/a\.md/],
    ] as const) {
      const root = checkout();
      write(root, path, "x\n");
      await refused(root, what);
    }
  });

  test("a non-empty output folder, and an output that is a file", async () => {
    const full = temporary("askstage-assemble-full-");
    writeFileSync(join(full, "keep.txt"), "kept\n");
    await expect(assemble(checkout(), full, ports)).rejects.toThrow(/not empty/);
    expect(readdirSync(full)).toEqual(["keep.txt"]);
    const file = join(temporary("askstage-assemble-file-"), "out");
    writeFileSync(file, "x");
    await expect(assemble(checkout(), file, ports)).rejects.toThrow(/not a folder/);
  });

  test("a plugin manifest that is no JSON object is refused for its name too", async () => {
    for (const text of ["null\n", "[]\n", "{\n"]) {
      const root = checkout();
      write(root, ".claude-plugin/plugin.json", text);
      await refused(root, /plugin\.json must be a JSON object naming the plugin askstage/);
    }
  });

  test("a plugin manifest whose name is not askstage, or that has none", async () => {
    for (const name of ["other", undefined]) {
      const root = checkout();
      write(root, ".claude-plugin/plugin.json", `${JSON.stringify({ ...PLUGIN, name })}\n`);
      await refused(root, /plugin\.json.*name.*askstage/);
    }
  });

  test("versions that disagree, naming the file and both versions", async () => {
    const root = checkout({ versionOf: { "packages/a/package.json": "0.2.0" } });
    const failure = assemble(root, target(), ports);
    await expect(failure).rejects.toThrow(/packages\/a\/package\.json/);
    await expect(failure).rejects.toThrow(/0\.2\.0/);
    await expect(failure).rejects.toThrow(/0\.1\.0/);
  });

  test("notices that cannot be written, such as a package with no licence text", async () => {
    const out = target();
    const failing = {
      notices: async () => Promise.reject(new Error("bare ships no licence file")),
    };
    await expect(assemble(checkout(), out, failing)).rejects.toThrow("bare ships no licence file");
    expect(existsSync(out)).toBe(false);
  });
});

describe("a copy that fails half way", () => {
  const unreadable = () => {
    const root = checkout();
    chmodSync(join(root, "README.md"), 0o000);
    return root;
  };

  test("removes the folder it created", async () => {
    const out = target();
    await expect(assemble(unreadable(), out, ports)).rejects.toThrow();
    expect(existsSync(out)).toBe(false);
  });

  test("empties the folder it was given", async () => {
    const out = temporary("askstage-assemble-given-");
    await expect(assemble(unreadable(), out, ports)).rejects.toThrow();
    expect(readdirSync(out)).toEqual([]);
  });
});

describe("main", () => {
  const run = async (root: string, args: string[]) => {
    const lines: string[] = [];
    const code = await main(root, args, (line) => lines.push(line), ports);
    return { code, lines };
  };

  test("--out writes the tree and says how many files", async () => {
    const out = target();
    const { code, lines } = await run(checkout(), ["--out", out]);
    expect(code).toBe(0);
    expect(lines.join("\n")).toContain("19 files");
    expect(existsSync(join(out, ".claude-plugin/plugin.json"))).toBe(true);
    expect(existsSync(join(out, ".claude-plugin/marketplace.json"))).toBe(false);
  });

  test("--root names another checkout", async () => {
    const out = target();
    const { code } = await run(temporary("askstage-assemble-unused-"), [
      "--root",
      checkout(),
      "--out",
      out,
    ]);
    expect(code).toBe(0);
    expect(existsSync(join(out, "README.md"))).toBe(true);
  });

  test("a failure is reported and exits 1", async () => {
    const out = target();
    const { code, lines } = await run(checkout({ without: ["dist/askstage.mjs"] }), ["--out", out]);
    expect(code).toBe(1);
    expect(lines.join("\n")).toContain("dist/askstage.mjs");
    expect(existsSync(out)).toBe(false);
  });

  test("no --out, a repeated flag or another flag is a usage error", async () => {
    const root = checkout();
    for (const args of [[], ["--out"], ["--out", "a", "b"], ["--root", "x"], ["--other", "x"]]) {
      expect((await run(root, args)).code).toBe(2);
    }
  });
});
