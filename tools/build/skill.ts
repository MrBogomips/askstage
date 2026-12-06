// `bun run build:skill`: writes the plugin's skills (`skills/`) from their sources in
// `tools/build/skill/`. Every file is copied as it is, except that a `{{asking-rules}}` line in a
// Markdown file becomes the asking rules, in the contract's order and words, so the skill describes
// the rules the hooks apply. `skills/` is generated: edit the sources and run this. The tests fail
// when `skills/` differs from what this would write.
//
// Usage: bun tools/build/skill.ts [--size]
//   --size   print each skill file's size in characters and an estimate in tokens, and write nothing

import { mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { ASKING_RULE_TEXTS, ASKING_RULES } from "@askstage/contract";

export const ROOT = join(import.meta.dir, "../..");
export const SKILL_SOURCES = join(import.meta.dir, "skill");
export const SKILLS_OUT = join(ROOT, "skills");

const MARKER = /^(\s*)\{\{asking-rules\}\}$/m;

const filesUnder = (folder: string): string[] =>
  readdirSync(folder, { withFileTypes: true, recursive: true })
    .filter((entry) => entry.isFile())
    .map((entry) => relative(folder, join(entry.parentPath, entry.name)))
    .sort();

/** The asking rules as Markdown list items, indented as the marker is. */
export const askingRulesMarkdown = (indent: string): string =>
  ASKING_RULES.map((rule) => `${indent}- \`${rule}\`: ${ASKING_RULE_TEXTS[rule]}`).join("\n");

/** One source file as it is written to `skills/`. */
export function renderSource(path: string, text: string): string {
  if (!path.endsWith(".md")) return text;
  const rendered = text.replace(MARKER, (_line, indent: string) => askingRulesMarkdown(indent));
  const left = /\{\{[^}]*\}\}/.exec(rendered);
  if (left) throw new Error(`${path}: unknown marker ${left[0]}`);
  return rendered;
}

/** Every file of `skills/`, by path relative to it, as the sources make it. */
export function renderSkills(sources = SKILL_SOURCES): Map<string, string> {
  return new Map(
    filesUnder(sources).map((path) => [
      path,
      renderSource(path, readFileSync(join(sources, path), "utf8")),
    ]),
  );
}

/** The paths where `skills/` differs from what the sources make: changed, missing or extra. */
export function staleSkillFiles(out = SKILLS_OUT, sources = SKILL_SOURCES): string[] {
  const wanted = renderSkills(sources);
  let present: string[] = [];
  try {
    present = filesUnder(out);
  } catch {
    present = [];
  }
  const stale = [...wanted].filter(([path, text]) => {
    try {
      return readFileSync(join(out, path), "utf8") !== text;
    } catch {
      return true;
    }
  });
  return [...stale.map(([path]) => path), ...present.filter((path) => !wanted.has(path))].sort();
}

/** Replaces `skills/` with what the sources make. */
export function writeSkills(out = SKILLS_OUT, sources = SKILL_SOURCES): string[] {
  const files = renderSkills(sources);
  rmSync(out, { recursive: true, force: true });
  for (const [path, text] of files) {
    mkdirSync(dirname(join(out, path)), { recursive: true });
    writeFileSync(join(out, path), text);
  }
  return [...files.keys()];
}

/**
 * A size in tokens, estimated: no tokenizer of the model ships with the repository. English prose
 * with code runs near four characters a token; the estimate rounds up to the next ten.
 */
export const estimatedTokens = (text: string): number => Math.ceil(text.length / 4 / 10) * 10;

if (import.meta.main) {
  if (process.argv.includes("--size")) {
    let total = 0;
    for (const [path, text] of renderSkills()) {
      total += text.length;
      process.stdout.write(
        `${path}: ${text.length} characters, about ${estimatedTokens(text)} tokens\n`,
      );
    }
    process.stdout.write(`all: ${total} characters, about ${Math.ceil(total / 40) * 10} tokens\n`);
  } else {
    const written = writeSkills();
    process.stdout.write(`build:skill: wrote ${written.length} files to skills/\n`);
  }
}
