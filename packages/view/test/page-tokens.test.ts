import { afterEach, describe, expect, test } from "bun:test";
import { SCALAR_RULES } from "../src/look/token-values.ts";
import {
  COLOUR_TOKENS,
  DEFAULT_LOOK,
  FIXED,
  NEUTRALS,
  SCALAR_TOKENS,
  SCALARS,
  tokensOf,
} from "../src/look/tokens.ts";
import { pageTokensOf, THEME_TOKENS, themeOf } from "../src/shell/tokens.ts";

// The tokens a page receives in `state.theme.tokens` (page contract, section 5.3; DESIGN.md, section 3;
// threat model, T-14): the colours, the fonts, the radii and the spaces, each checked by shape.

/** A reader of custom properties from a table, as `getComputedStyle` hands them (padded, maybe empty). */
const reading =
  (table: Record<string, string>) =>
  (name: string): string =>
    ` ${table[name] ?? ""} `;

const defaults = (): Record<string, string> => ({ ...tokensOf(DEFAULT_LOOK, "neutral", "dark") });

/** What the shell's own rules make of a value, as a page is told it. */
const rebuilt = (name: string, value: string): string | undefined =>
  SCALAR_RULES.get(name)?.check(value);

describe("the list of tokens a page receives", () => {
  test("is the colours, the fonts, the radii and the spaces of DESIGN.md, and nothing fixed", () => {
    expect([...THEME_TOKENS]).toEqual([...COLOUR_TOKENS, ...SCALAR_TOKENS]);
    expect(THEME_TOKENS).toContain("font-sans");
    expect(THEME_TOKENS).toContain("font-mono");
    expect(THEME_TOKENS).toContain("font-brand");
    expect(THEME_TOKENS).toContain("radius-control");
    expect(THEME_TOKENS).toContain("radius-panel");
    for (let n = 1; n <= 6; n++) expect(THEME_TOKENS).toContain(`space-${n}`);
    expect(THEME_TOKENS).not.toContain("animation");
    for (const fixed of Object.keys(FIXED)) expect(THEME_TOKENS).not.toContain(fixed as never);
  });
});

describe("pageTokensOf", () => {
  test("hands a page the colours and the scalars of the shell's defaults, all of them", () => {
    const tokens = pageTokensOf(reading(defaults()));
    expect(Object.keys(tokens).sort()).toEqual([...THEME_TOKENS].sort());
    for (const name of COLOUR_TOKENS) expect(tokens[name]).toBe(NEUTRALS.dark[name]);
    for (const name of SCALAR_TOKENS) expect(tokens[name]).toBe(rebuilt(name, SCALARS[name]));
    expect(tokens["radius-control"]).toBe("6px");
    expect(tokens["space-3"]).toBe("12px");
    expect(tokens["font-sans"]).toContain("system-ui");
  });

  test("does not hand over a property the shell keeps fixed, or one it does not list", () => {
    const table = { ...defaults(), ...FIXED, animation: "off", other: "1px" };
    const tokens = pageTokensOf(reading(table));
    for (const name of [...Object.keys(FIXED), "animation", "other"]) {
      expect(tokens).not.toHaveProperty(name);
    }
  });

  test("leaves out a token the root does not have", () => {
    const table = defaults();
    delete table["radius-panel"];
    table["space-2"] = "";
    const tokens = pageTokensOf(reading(table));
    expect(tokens).not.toHaveProperty("radius-panel");
    expect(tokens).not.toHaveProperty("space-2");
    expect(tokens["radius-control"]).toBe("6px");
  });

  test("the widest values a token file may hold are handed over", () => {
    const eight = Array.from({ length: 8 }, (_, i) => `Family ${"x".repeat(50)}${i}`).join(", ");
    const table = {
      ...defaults(),
      "radius-control": "24px",
      "radius-panel": "0px",
      "space-1": "6px",
      "space-2": "12px",
      "space-3": "18px",
      "space-4": "24px",
      "space-5": "30px",
      "space-6": "36px",
      "font-sans": eight,
      "font-mono": "Verdana",
      "font-brand": "'Hanken Grotesk', monospace",
    };
    const tokens = pageTokensOf(reading(table));
    expect(tokens["radius-control"]).toBe("24px");
    expect(tokens["radius-panel"]).toBe("0px");
    expect(tokens["space-1"]).toBe("6px");
    expect(tokens["space-6"]).toBe("36px");
    expect(tokens["font-sans"]?.split(", ")).toHaveLength(8);
    expect(tokens["font-mono"]).toBe('"Verdana"');
    expect(tokens["font-brand"]).toBe('"Hanken Grotesk", monospace');
  });

  test("a font is handed over rebuilt from its names, never as written", () => {
    const tokens = pageTokensOf(
      reading({ ...defaults(), "font-sans": "  Verdana ,  'Segoe UI' " }),
    );
    expect(tokens["font-sans"]).toBe('"Verdana", "Segoe UI"');
  });

  const refused: [string, string, string][] = [
    ["a function", "radius-control", "calc(4px)"],
    ["a function in a font", "font-sans", "Verdana, var(--x)"],
    ["a URL in a font", "font-sans", "url(https://example.test/f.woff2)"],
    ["a URL in a radius", "radius-panel", "url(x)"],
    ["a semicolon", "space-1", "4px; color: red"],
    ["a semicolon in a font", "font-mono", "Verdana; color: red"],
    ["braces", "space-2", "8px } body { x: 1"],
    ["braces in a font", "font-brand", "Verdana } a { b"],
    ["a radius over 24px", "radius-control", "25px"],
    ["a radius in other units", "radius-panel", "1em"],
    ["a space over one and a half times its default", "space-1", "6.5px"],
    ["a space token over its own bound", "space-6", "37px"],
    ["a space in rem", "space-3", "1rem"],
    ["a space with no unit", "space-3", "12"],
    ["a negative space", "space-3", "-4px"],
    ["a space in percent", "space-3", "10%"],
    ["a font with a bad character", "font-sans", "Ver!dana"],
    ["a font with nine names", "font-sans", "a, b, c, d, e, f, g, h, i"],
    ["an empty family", "font-sans", "Verdana, , Arial"],
    ["an @-rule in a font", "font-sans", "@font-face"],
    ["a font name over 64 characters", "font-sans", `V${"x".repeat(64)}`],
  ];
  test.each(refused)("leaves out %s", (_what, name, value) => {
    const tokens = pageTokensOf(reading({ ...defaults(), [name]: value }));
    expect(tokens).not.toHaveProperty(name);
    // The rest is still handed over.
    expect(Object.keys(tokens)).toHaveLength(THEME_TOKENS.length - 1);
  });

  test("a colour that is not #RGB or #RRGGBB is left out; a short one passes", () => {
    const tokens = pageTokensOf(
      reading({ ...defaults(), ground: "url(https://example.test/x)", text: "#fff", warn: "red" }),
    );
    expect(tokens).not.toHaveProperty("ground");
    expect(tokens).not.toHaveProperty("warn");
    expect(tokens.text).toBe("#fff");
  });
});

describe("themeOf", () => {
  const scope = globalThis as unknown as Record<string, unknown>;
  const saved = { getComputedStyle: scope.getComputedStyle, matchMedia: scope.matchMedia };
  afterEach(() => {
    scope.getComputedStyle = saved.getComputedStyle;
    scope.matchMedia = saved.matchMedia;
  });

  /** A root with the custom properties of a table, and a system that prefers light or not. */
  const root = (table: Record<string, string>, mode?: string, systemLight = false) => {
    scope.getComputedStyle = () => ({
      getPropertyValue: (property: string) => table[property.replace(/^--/, "")] ?? "",
    });
    scope.matchMedia = () => ({ matches: systemLight });
    return { dataset: mode === undefined ? {} : { mode } } as unknown as HTMLElement;
  };

  test("reads the checked tokens from the root's custom properties, with the mode the root says", () => {
    const theme = themeOf(
      root({ ...defaults(), "radius-control": "4px", "space-2": "x" }, "light"),
    );
    expect(theme.mode).toBe("light");
    expect(theme.tokens["radius-control"]).toBe("4px");
    expect(theme.tokens).not.toHaveProperty("space-2");
    expect(theme.tokens.ground).toBe(NEUTRALS.dark.ground);
  });

  test("takes the mode from the system's preference when the root says none", () => {
    expect(themeOf(root(defaults(), undefined, true)).mode).toBe("light");
    expect(themeOf(root(defaults(), undefined, false)).mode).toBe("dark");
    expect(themeOf(root(defaults(), "dark", true)).mode).toBe("dark");
  });
});
