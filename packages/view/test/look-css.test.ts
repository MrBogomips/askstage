import { describe, expect, test } from "bun:test";
import { lookCss } from "../build/look-css.ts";
import { shellAssets } from "../build/shell-bundle.ts";

describe("the look's style sheets, made one for the shell's document", () => {
  const css = lookCss();

  test("every import is resolved, in the order look.css names them", () => {
    expect(css).not.toContain("@import");
    const order = [
      "--ground:",
      "@font-face",
      ".as-shell {",
      ".as-btn {",
      ".as-brand-link {",
      "@keyframes",
    ];
    const found = order.map((mark) => css.indexOf(mark));
    expect(found.every((at) => at >= 0)).toBe(true);
    expect([...found].sort((a, b) => a - b)).toEqual(found);
  });

  test("the three fonts are inline: the sheet names no address at all", () => {
    const urls = [...css.matchAll(/url\(([^)]*)\)/g)].map((match) => match[1] as string);
    expect(urls).toHaveLength(3);
    for (const url of urls) expect(url).toMatch(/^"data:font\/woff2;base64,[A-Za-z0-9+/=]+"$/);
    expect(css).not.toMatch(/https?:/);
  });

  test("no rule is left for a class the shell no longer emits (DESIGN.md, section 6)", () => {
    for (const gone of ["as-main-head", "as-title", "as-keep"]) {
      expect(css).not.toMatch(new RegExp(`\\.${gone}(?![\\w-])`));
    }
  });

  test("it cannot close the style element it is inlined in", () => {
    expect(css).not.toMatch(/<\/style/i);
  });
});

describe("the shell's document", () => {
  test("carries the shell's layout first, then the look, each admitted by its hash", () => {
    const assets = shellAssets();
    expect(assets.styles).toHaveLength(2);
    const styles = [...assets.html.matchAll(/<style>([\s\S]*?)<\/style>/g)].map(
      (m) => m[1] as string,
    );
    expect(styles).toHaveLength(2);
    expect(styles[0]).toContain('[data-shell="main"]');
    expect(styles[1]).toBe(lookCss());
  });
});
