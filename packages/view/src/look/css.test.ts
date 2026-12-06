import { describe, expect, test } from "bun:test";
import { readdir } from "node:fs/promises";
import { join } from "node:path";
import { motionCss, tokensCss } from "./css.ts";
import { ACTIVATION, BOARD_ENTRANCE, CLOSING } from "./schedule.ts";
import { BRAND, coloursOf, DEFAULT_LOOK, FIXED, MODES, PRESETS, SCALARS } from "./tokens.ts";

const folder = join(import.meta.dir, "css");
const GENERATED = { "tokens.css": tokensCss(), "motion.css": motionCss() };

// `LOOK_WRITE=1 bun test packages/view/src/look/css.test.ts` writes the generated files.
if (process.env.LOOK_WRITE === "1") {
  for (const [name, text] of Object.entries(GENERATED)) await Bun.write(join(folder, name), text);
}

const read = (name: string): Promise<string> => Bun.file(join(folder, name)).text();

// The declarations of the last rule with exactly that selector, as `name: value` lines.
const blockOf = (css: string, selector: string): string[] => {
  const start = css.lastIndexOf(`\n${selector} {\n`);
  if (start === -1) return [];
  const body = css.slice(start + selector.length + 4, css.indexOf("}", start));
  return body
    .split(";")
    .map((line) => line.trim())
    .filter((line) => line !== "");
};

describe("the generated style sheets", () => {
  test.each(Object.entries(GENERATED))("css/%s is what the tables give", async (name, text) => {
    expect(await read(name)).toBe(text);
  });

  test("the look's entry sheet imports every sheet of the folder, the tokens first", async () => {
    const entry = await read("look.css");
    const imported = [...entry.matchAll(/@import "\.\/([a-z-]+\.css)";/g)].map((m) => m[1]);
    const files = (await readdir(folder)).filter((name) => name !== "look.css").sort();
    expect([...imported].sort()).toEqual(files);
    expect(imported[0]).toBe("tokens.css");
  });
});

describe("the brand screens' sheet", () => {
  test("it reads none of the board's tokens: only its own values and the easing curve", async () => {
    const used = new Set(
      [...(await read("brand.css")).matchAll(/var\(--([a-z0-9-]+)/g)].map((m) => m[1]),
    );
    const own = Object.keys(BRAND).map((name) => `b-${name}`);
    expect([...used].filter((name) => !own.includes(name as string))).toEqual(["ease"]);
  });

  test("the shell's element rules weigh nothing, so no class of the screens loses to them", async () => {
    const base = await read("base.css");
    expect(base).not.toMatch(/^\.as-shell :is\((?:button|h1)/m);
    expect(base).toContain(":where(.as-shell) :where(h1, h2, h3, strong) {");
  });
});

describe("the tokens' sheet", () => {
  const css = tokensCss();
  const lower = (value: string): string => value.toLowerCase();

  test("the root holds the dark neutrals, the scalars and the fixed properties", () => {
    const root = blockOf(css, ":root");
    for (const [name, value] of Object.entries(coloursOf(DEFAULT_LOOK, "neutral", "dark"))) {
      expect(root).toContain(`--${name}: ${lower(value)}`);
    }
    for (const [name, value] of Object.entries({ ...SCALARS, ...FIXED })) {
      expect(root).toContain(`--${name}: ${value}`);
    }
    expect(root).toContain("color-scheme: dark");
  });

  test("light is stated by attribute and, with no attribute, by the system's preference", () => {
    const light = Object.entries(coloursOf(DEFAULT_LOOK, "neutral", "light"));
    const byAttribute = blockOf(css, ':root[data-mode="light"]');
    for (const [name, value] of light) expect(byAttribute).toContain(`--${name}: ${lower(value)}`);
    expect(byAttribute).toContain("color-scheme: light");
    expect(css).toContain("@media (prefers-color-scheme: light) {\n  :root:not([data-mode]) {");
  });

  const coloured = PRESETS.filter((theme) => theme.id !== "neutral");
  const cases = coloured.flatMap((theme) => MODES.map((mode) => [theme.id, mode] as const));

  test.each(cases)("%s %s sets its ink and the text on it", (id, mode) => {
    const colours = coloursOf(DEFAULT_LOOK, id, mode);
    const selector = `:root[data-theme="${id}"]${mode === "light" ? '[data-mode="light"]' : ""}`;
    expect(blockOf(css, selector)).toEqual([
      `--ink-1: ${lower(colours["ink-1"])}`,
      `--on-ink: ${lower(colours["on-ink"])}`,
    ]);
    if (mode === "light") {
      expect(css).toContain(
        `  :root[data-theme="${id}"]:not([data-mode]) {\n    --ink-1: ${lower(colours["ink-1"])};`,
      );
    }
  });

  test("the brand screens get the brand's values under names of their own", () => {
    const block = blockOf(css, ".as-brand");
    expect(block).toEqual(
      Object.entries(BRAND).map(([name, value]) => `--b-${name}: ${lower(value)}`),
    );
  });
});

describe("the motion's sheet", () => {
  const css = motionCss();

  test("every step of the tables is an animation with its delay and duration", () => {
    const all = [...ACTIVATION.steps, ...CLOSING.steps, ...BOARD_ENTRANCE];
    for (const step of all) {
      expect(css).toContain(
        `animation: ${step.keyframes} ${step.duration}ms var(--ease) ${step.delay}ms both;`,
      );
    }
    expect(css.match(/var\(--ease\) \d+ms both;/g)).toHaveLength(all.length);
  });

  test("the screens animate only while they run, and the lift takes its time from the table", () => {
    expect(css).toContain('.as-brand[data-screen="activation"][data-phase="run"] .as-display {');
    expect(css).toContain('.as-brand[data-screen="closing"][data-phase="run"] {');
    expect(blockOf(css, '.as-brand[data-phase="lift"]')).toContain(
      `transition: transform ${ACTIVATION.lift}ms var(--ease)`,
    );
  });

  test("animation off and reduced motion stop every animation and transition", () => {
    const still = ["animation: none !important", "transition: none !important"];
    expect(blockOf(css, ':root[data-animation="off"] *::after')).toEqual(still);
    expect(css).toContain(
      "@media (prefers-reduced-motion: reduce) {\n  :root *,\n  :root *::before,",
    );
    expect(css.match(/animation: none !important;/g)).toHaveLength(2);
  });

  test("one loop only: the status dot", () => {
    expect(css.match(/infinite/g)).toHaveLength(1);
    expect(css).toContain("animation: as-pulse 1600ms ease-in-out infinite;");
  });
});
