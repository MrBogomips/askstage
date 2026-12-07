import { describe, expect, test } from "bun:test";
import { readdir } from "node:fs/promises";
import { join } from "node:path";
import { motionCss, tokensCss } from "./css.ts";
import { ACTIVATION, BOARD_ENTRANCE, CLOSING, HOVER_MS } from "./schedule.ts";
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
    // Focus and selection of the brand screens weigh the same as the board's: the later sheet wins.
    expect(imported.indexOf("brand.css")).toBeGreaterThan(imported.indexOf("board.css"));
    expect(imported.indexOf("board.css")).toBeGreaterThan(imported.indexOf("base.css"));
  });
});

describe("the brand screens' sheet", () => {
  test("it reads none of the board's tokens: only its own values and the easing curve", async () => {
    const used = new Set(
      [...(await read("brand.css")).matchAll(/var\(--([a-z0-9-]+)/g)].map((m) => m[1]),
    );
    const own = Object.keys(BRAND).map((name) => `b-${name}`);
    expect([...used].filter((name) => !own.includes(name as string)).sort()).toEqual([
      "ease",
      "time-hover",
    ]);
  });

  test("the shell's element rules weigh nothing, so no class of the screens loses to them", async () => {
    // A rule such as `.as-shell h1` would outweigh `.as-display` and darken the headline in light mode.
    const element =
      /\.as-shell\s+(?::is\(\s*)?(?:h[1-6]|p|a|b|i|button|input|textarea|select|strong|span|div|dl|dt|dd|svg)\b/;
    for (const name of ["base.css", "board.css"]) expect(await read(name)).not.toMatch(element);
    expect(".as-shell h1 {").toMatch(element);
    expect(".as-shell :is(button, input) {").toMatch(element);
    expect(await read("base.css")).toContain(":where(.as-shell) :where(h1, h2, h3, strong) {");
  });
});

describe("the hand-written sheets", () => {
  const HAND = ["base.css", "board.css", "brand.css"];

  test("every transition takes its time from the table, and nothing loops or defines keyframes", async () => {
    for (const name of HAND) {
      const css = await read(name);
      expect(css).not.toMatch(/@keyframes|infinite|\banimation(?:-[a-z]+)?:/);
      // A duration written by hand (150ms, 3s) would escape the timing tests.
      expect(css).not.toMatch(/(?<![\w.#-])\d*\.?\d+m?s\b/);
      const transitions = [...css.matchAll(/transition:([^;]+);/g)].map((m) => m[1] as string);
      for (const value of transitions) {
        for (const part of value.split(","))
          expect(part).toContain("var(--time-hover) var(--ease)");
      }
    }
    expect(FIXED["time-hover"]).toBe(`${HOVER_MS}ms`);
    expect(HOVER_MS).toBeLessThan(1000);
  });

  test("hover never lowers a control's opacity: text keeps its contrast in every state (NFR-10)", async () => {
    const board = await read("board.css");
    const hover = [...board.matchAll(/([^{}]*:hover[^{}]*)\{([^}]*)\}/g)];
    expect(hover.length).toBeGreaterThan(5);
    for (const [, , body] of hover) expect(body).not.toContain("opacity");
  });

  test("each label class is mono by itself, with no helper beside it", async () => {
    const base = await read("base.css");
    const rule = base.slice(
      base.indexOf(".as-label,"),
      base.indexOf("font-family: var(--font-mono)"),
    );
    for (const name of [
      "topic",
      "frame-head",
      "tag",
      "mark",
      "chat-head",
      "msg-author",
      "menu-note",
      "countdown",
    ]) {
      expect(rule).toContain(`.as-${name}`);
    }
    expect(rule).not.toContain("}");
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

describe("the shell's layout rule (threat model, T-4; shell-seams.md)", () => {
  const ruleOf = (css: string, selector: string): string => {
    const start = css.indexOf(`\n${selector} {`);
    expect(start).toBeGreaterThan(-1);
    return css.slice(start, css.indexOf("}", start));
  };

  test("the main area does not scroll and the page has no minimum height of the look's", async () => {
    const board = await read("board.css");
    expect(ruleOf(board, ".as-main")).toContain("overflow: hidden");
    // The page prefers the shell's size for it and has no floor of the look's.
    const frame = ruleOf(board, ".as-frame");
    expect(frame).toContain("flex: 1 1 min(120px, 20vh)");
    expect(frame.match(/min-height: [^;]+/g)).toEqual(["min-height: 0"]);
    // No rule of the main area itself, in any query, makes it scroll; its notices scroll in their own box.
    expect(board).not.toMatch(/\.as-main\s*\{[^}]*overflow(?:-y)?:\s*(?:auto|scroll)/);
  });

  test("no label sizes a control of the answers' controls, and the bar gives way", async () => {
    const board = await read("board.css");
    // The controls are a grid of two rows whose second column takes what is left: it does not wrap,
    // and nothing in it has a width that a label gives it.
    const actions = ruleOf(board, ".as-actions");
    expect(actions).toContain("display: grid");
    expect(actions).toContain("grid-template-columns: auto minmax(0, 1fr)");
    expect(actions).not.toContain("flex-wrap");
    expect(actions).not.toContain("margin-left");
    expect(ruleOf(board, ".as-actions > .as-field")).toContain("min-width: 0");
    const send = ruleOf(board, '.as-actions > .as-btn[data-variant="primary"]');
    expect(send).toContain("min-width: 0");
    expect(send).not.toMatch(/\d(?:ch|px)/);
    expect(ruleOf(board, ".as-answers")).toContain("flex: 0 1 auto");
    // A notice gives way before the rows of what Send sends, and the rows before the page.
    expect(ruleOf(board, ".as-notice")).toContain("flex: 0 1000000 auto");
    expect(ruleOf(board, ".as-main > .as-warn")).toContain("flex: 0 1000000 auto");
    expect(ruleOf(board, ".as-main > .as-answers")).toContain("flex: 0 10000 auto");
    // The strip keeps to two rows of steps and scrolls past them.
    expect(ruleOf(board, ".as-strip")).toContain("max-height: 136px");
    expect(ruleOf(board, ".as-strip")).toContain("overflow-y: auto");
  });

  test("the header wraps at every width, the same on this machine and over the network", async () => {
    const board = await read("board.css");
    const header = ruleOf(board, ".as-header");
    expect(header).toContain("flex-wrap: wrap");
    expect(header).toContain("justify-content: flex-end");
    expect(header).toContain("align-content: flex-start");
    // One rule: no width of the window and no network mark makes the header wrap, or not.
    const wraps = [...board.matchAll(/@media \(([^)]*)\) \{\s*\.as-header \{[^}]*flex-wrap/g)];
    expect(wraps).toEqual([]);
    expect(board).not.toContain("[data-network");
    // The parts that say something start from no width and have no minimum: no text decides where
    // a row breaks. The controls and the wordmark are `flex: none`.
    expect(ruleOf(board, ".as-header > *")).toContain("flex: none");
    const text = ruleOf(board, ".as-header > :is(.as-session-title, .as-progress, .as-grow)");
    expect(text).toMatch(/flex: 1 1 0;/);
    expect(text).toContain("min-width: 0");
    expect(text).not.toContain("flex: none");
    expect(text).toContain("text-overflow: ellipsis");
    // The connection's words and the network notice each have a row of their own, whole.
    const net = ruleOf(board, ".as-header > .as-net");
    expect(net).toContain("flex: 0 0 100%");
    expect(net).toContain("order: 9");
    expect(net).toContain("white-space: normal");
    expect(net).not.toContain("overflow");
    expect(ruleOf(board, ".as-header > .as-select")).toContain("max-width: 120px");
    // Under 900 px what only informs goes, and the status has a row of its own.
    expect(board).toMatch(
      /@media \(max-width: 900px\) \{\s*\.as-header > :is\(\.as-wordmark, \.as-session-title, \.as-progress\) \{\s*display: none/,
    );
    expect(board).toMatch(
      /@media \(max-width: 900px\) \{[^@]*\.as-header > \.as-grow \{\s*flex: 0 0 100%;\s*order: 9/,
    );
  });
});
