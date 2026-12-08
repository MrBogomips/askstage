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
      /(?:^|[\s;{])(color|background|border(?:-[a-z]+)*)\s*:\s*([^;]+);/g,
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

  test("the head's rungs name the bar and the number of digits is allowed for", () => {
    expect(SHEET).toContain("@container bar");
    expect(SHEET).toContain(".as-links-word");
  });
});
