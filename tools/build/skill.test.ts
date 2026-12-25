import { describe, expect, test } from "bun:test";
import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { ASKING_RULES } from "@askstage/contract";
import {
  askingRulesMarkdown,
  estimatedTokens,
  ROOT,
  renderSkills,
  renderSource,
  staleSkillFiles,
  writeSkills,
} from "./skill.ts";

const skills = renderSkills();
const skill = skills.get("askstage/SKILL.md") ?? "";
const pages = skills.get("askstage/references/pages.md") ?? "";
const EXAMPLES = join(ROOT, "examples");

describe("the generator", () => {
  test("skills/ is what the sources make", () => {
    // On failure: edit tools/build/skill/ and run `bun run build:skill`; skills/ is generated.
    expect(staleSkillFiles()).toEqual([]);
  });

  test("the asking rules are written in the contract's order, at the marker's indent", () => {
    const rendered = renderSource("x.md", "Rules:\n  {{asking-rules}}\nEnd\n");
    expect(rendered).toBe(`Rules:\n${askingRulesMarkdown("  ")}\nEnd\n`);
    const order = ASKING_RULES.map((rule) => rendered.indexOf(`- \`${rule}\`:`));
    expect(
      order.every((at, index) => at > 0 && (index === 0 || at > (order[index - 1] ?? 0))),
    ).toBe(true);
    expect(skill).toContain(askingRulesMarkdown("  "));
  });

  test("an unknown marker fails, and a file that is not Markdown is copied as it is", () => {
    expect(() => renderSource("x.md", "{{limits}}\n")).toThrow("unknown marker {{limits}}");
    expect(renderSource("x.json", "{{asking-rules}}")).toBe("{{asking-rules}}");
  });

  test("writing replaces the folder, and a stale or extra file is found", () => {
    const sources = mkdtempSync(join(tmpdir(), "askstage-skill-src-"));
    const out = mkdtempSync(join(tmpdir(), "askstage-skill-out-"));
    try {
      writeFileSync(join(sources, "SKILL.md"), "Rules:\n{{asking-rules}}\n");
      writeFileSync(join(out, "extra.md"), "old\n");
      expect(staleSkillFiles(out, sources)).toEqual(["SKILL.md", "extra.md"]);
      expect(writeSkills(out, sources)).toEqual(["SKILL.md"]);
      expect(readdirSync(out)).toEqual(["SKILL.md"]);
      expect(staleSkillFiles(out, sources)).toEqual([]);
      writeFileSync(join(out, "SKILL.md"), "edited by hand\n");
      expect(staleSkillFiles(out, sources)).toEqual(["SKILL.md"]);
      expect(staleSkillFiles(join(out, "missing"), sources)).toEqual(["SKILL.md"]);
    } finally {
      rmSync(sources, { recursive: true, force: true });
      rmSync(out, { recursive: true, force: true });
    }
  });

  test("the size estimate rounds characters over four up to the next ten", () => {
    expect(estimatedTokens("x".repeat(41))).toBe(20);
    expect(estimatedTokens("")).toBe(0);
  });
});

describe("the skill", () => {
  test("its front matter names it, says what it is for and is started by the user only", () => {
    const block = /^---\n([\s\S]*?)\n---\n/.exec(skill)?.[1] ?? "";
    // A real YAML parser: an unquoted description holding ": " is refused by it.
    const front = Bun.YAML.parse(block) as Record<string, unknown>;
    expect(front.name).toBe("askstage");
    expect(typeof front.description).toBe("string");
    expect(String(front.description)).toStartWith("Starts an AskStage session");
    expect(String(front.description).length).toBeLessThanOrEqual(1024);
    expect(front["disable-model-invocation"]).toBe(true);
    expect(front["argument-hint"]).toBe("[deep] [what to decide or review]");
    // The placeholder hands the skill what the user typed after /askstage.
    expect(skill).toContain("$ARGUMENTS");
  });

  test("it stays cheap to load: the main file under 2,500 estimated tokens", () => {
    expect(estimatedTokens(skill)).toBeLessThanOrEqual(2500);
  });

  test("every link between its files resolves", () => {
    for (const [path, text] of skills) {
      for (const [, target] of text.matchAll(/\]\(([^)#]+\.md)\)/g)) {
        expect(skills.has(join(dirname(path), target ?? ""))).toBe(true);
      }
    }
  });

  test("it is self-contained: no path or ID of this repository's documents", () => {
    for (const [path, text] of skills) {
      const leak =
        /\b(?:docs|drafts|spike)\/|\b(?:FR|NFR|AD)-\d|\[[A-E]\d+\]|page-contract|threat-model/.exec(
          text,
        );
      expect(leak ? `${path}: ${leak[0]}` : null).toBeNull();
    }
  });

  test("its table of examples lists exactly the pages under examples/", () => {
    const listed = [...skill.matchAll(/^\s*\| `([a-z0-9-]+\.html)` \|/gm)]
      .map((match) => match[1])
      .sort();
    const present = readdirSync(EXAMPLES)
      .filter((file) => file.endsWith(".html"))
      .sort();
    expect(listed).toEqual(present);
  });

  test("it states the contract's limits", () => {
    for (const limit of [
      "100 / 50",
      "200 / 80",
      "12,000 characters",
      "4,000 characters",
      "20 options",
      "2 MiB",
      "255 characters",
      "32 levels",
      "one line of 200",
      "2,000 / 120 / 500",
    ]) {
      expect(skill).toContain(limit);
    }
  });

  test("it carries the rules the threat model asks of it, and acting on value", () => {
    expect(skill).toContain('exact version, with `integrity` and `crossorigin="anonymous"`');
    expect(skill).toContain("Prefer no library");
    expect(skill).toContain("Act on `value`, never on `summary`");
    expect(skill).toContain('then `update` with `{ "action": "page"');
    expect(pages).toContain("can send it out");
    expect(skill).toContain("confirm it with the user in words");
    expect(skill).toContain("**Stay on the board.**");
    expect(skill).toContain("with your file-reading tool");
  });
});

test("the levels of detail: deep has its own guide, and doubt is asked before the board", () => {
  for (const level of ["essential", "standard", "deep"]) expect(skill).toContain(`- **${level}**:`);
  expect(skill).toContain("](references/deep.md)");
  expect(skill).toContain("In doubt, ask before you build the board");
  expect(skill).toContain("with a `page` action for each page in the same `update`");
});

test("the feedback guide hands the draft over with the feedback action, never as an address", () => {
  const feedback = skills.get("askstage/references/feedback.md") ?? "";
  expect(feedback).toContain('`update` with `{ "action": "feedback"');
  expect(feedback).toContain("8,000 characters");
  expect(feedback).toContain("Session: counts only.");
  expect(feedback).not.toContain("issues/new");
  expect(feedback).not.toContain("encodeURIComponent");
});

describe("the bridge", () => {
  const trimmed = (text: string): string[] =>
    text
      .split("\n")
      .map((line) => line.trim())
      .filter(Boolean);
  const block =
    /```js\n([\s\S]*?)\n```/.exec(pages.slice(pages.indexOf("## The bridge")))?.[1] ?? "";
  const bridge = trimmed(block.slice(0, block.indexOf("// …")));

  test("the skill's bridge is the one every example carries", () => {
    expect(bridge.length).toBeGreaterThan(10);
    for (const page of readdirSync(EXAMPLES).filter((file) => file.endsWith(".html"))) {
      const html = readFileSync(join(EXAMPLES, page), "utf8");
      const start = html.indexOf("// ---- The bridge to the shell");
      const end = html.indexOf("// ---- The page", start);
      expect(start > 0 && end > start ? page : `${page}: no bridge section`).toBe(page);
      const carried = trimmed(html.slice(html.indexOf("\n", start), end));
      expect({ page, bridge: carried }).toEqual({ page, bridge });
    }
  });
});
