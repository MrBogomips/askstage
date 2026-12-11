import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { lookCss } from "../build/look-css.ts";

// The style sheet of the links (DESIGN.md, sections 1 and 6, "Links"): joined to the look, tokens
// only, no colour of its own, and no collision with the closing screen's `as-links`.

const SHEET = readFileSync(new URL("../src/look/css/links.css", import.meta.url), "utf8");

describe("links.css", () => {
  test("is joined to the look, after the legend's rules", () => {
    const css = lookCss();
    expect(css).toContain(".as-link-target {");
    expect(css.indexOf(".as-legend-foot")).toBeLessThan(css.indexOf(".as-link-target {"));
  });

  test("takes every colour from a token: no hex, rgb, hsl or named colour of its own", () => {
    expect(SHEET).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
    expect(SHEET).not.toMatch(/\b(rgb|rgba|hsl|hsla|oklch|oklab|color-mix)\(/);
    for (const property of SHEET.matchAll(
      /(?:^|[\s;{])(color|background|border(?:-(?!collapse)[a-z]+)*)\s*:\s*([^;]+);/g,
    )) {
      expect(property[2]).toMatch(/var\(--|transparent|none|currentColor|\d+px|0/);
    }
  });

  test("brings no address and no style of the document's", () => {
    expect(SHEET).not.toMatch(/url\(|@import|@font-face/);
  });

  test("styles every class the dialog and the head's control emit", () => {
    for (const name of [
      "as-links-open",
      "as-links-count",
      "as-links-word",
      "as-links-groups",
      "as-links-group",
      "as-links-changed",
      "as-links-note",
      "as-link",
      "as-link-name",
      "as-link-kind",
      "as-link-target",
      "as-link-actions",
      "as-link-outcome",
      "as-link-word",
      "as-cite-kind",
      "as-cite-out",
      "as-cite-tip",
    ]) {
      expect(SHEET).toContain(`.${name}`);
    }
  });

  test("the outcome is `warn` when nothing opened and `muted` when the system was asked", () => {
    expect(SHEET).toMatch(/\.as-link-outcome\s*{[^}]*color:\s*var\(--muted\)/);
    expect(SHEET).toMatch(
      /\.as-link-outcome\[data-outcome="refused"\]\s*{[^}]*color:\s*var\(--warn\)/,
    );
  });

  test("the closing screen's own `as-links` is scoped to the brand, so it never reaches the dialog", () => {
    const css = lookCss();
    expect(css).toContain(".as-brand .as-links {");
    expect(css).not.toMatch(/(^|\n)\.as-links \{\n {2}display: flex/);
  });

  test("styles every class the Markdown view emits", () => {
    for (const name of [
      "as-doc",
      "as-doc-head",
      "as-doc-title",
      "as-doc-file",
      "as-doc-actions",
      "as-doc-body",
      "as-doc-trouble",
      "as-doc-link",
      "as-doc-picture",
      "as-doc-task",
      "as-doc-bar",
      "as-doc-address",
      "as-doc-bar-actions",
    ]) {
      expect(SHEET).toContain(`.${name}`);
    }
    for (const alignment of ["left", "center", "right"]) {
      expect(SHEET).toContain(`[data-align="${alignment}"]`);
    }
  });

  test("the view's display rules cannot show a closed dialog or defeat `hidden` on the bar", () => {
    expect(SHEET).toMatch(/\.as-doc\[open\]\s*{[^}]*display:\s*flex/);
    expect(SHEET).toMatch(/\.as-doc-bar:not\(\[hidden\]\)\s*{[^}]*display:\s*flex/);
    expect(SHEET).not.toMatch(/\.as-doc\s*{[^}]*display:/);
    expect(SHEET).not.toMatch(/\.as-doc-bar\s*{[^}]*display:/);
  });

  test("the document is the one thing in the view that scrolls, and a code block scrolls sideways", () => {
    expect(SHEET).toMatch(/\.as-doc\s*{[^}]*overflow:\s*hidden/);
    expect(SHEET).toMatch(/\.as-doc-body\s*{[^}]*overflow:\s*auto/);
    expect(SHEET).toMatch(/\.as-doc-body pre\s*{[^}]*white-space:\s*pre/);
  });

  test("the view's text is only on the surfaces whose contrast the look tests in every theme", () => {
    const view = SHEET.slice(SHEET.indexOf("/* The Markdown view"));
    const used = (property: string) =>
      new Set(
        [
          ...view.matchAll(
            new RegExp(`(?:^|[\\s;{])${property}\\s*:\\s*var\\(--([a-z0-9-]+)\\)`, "g"),
          ),
        ].map((found) => found[1] ?? ""),
      );
    // PAIRS (look/contrast.ts): these colours on `ground` and `surface`, and `on-ink` on `ink-1`.
    for (const colour of used("color")) expect(["text", "body", "muted"]).toContain(colour);
    for (const colour of used("background"))
      expect(["ground", "surface", "ink-1"]).toContain(colour);
  });

  test("a picture of the project is never wider than the document, and keeps its proportions", () => {
    expect(SHEET).toMatch(/\.as-doc-img\s*{[^}]*max-width:\s*100%/);
    expect(SHEET).toMatch(/\.as-doc-img\s*{[^}]*height:\s*auto/);
  });

  test("the head's rungs name the bar and the number of digits is allowed for", () => {
    expect(SHEET).toContain("@container bar");
    expect(SHEET).toContain(".as-links-word");
  });
});
