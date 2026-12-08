import { describe, expect, test } from "bun:test";
import { DEFAULT_LOOK, type Look } from "../src/look/index.ts";
import { listNote, swatchInk, viewLabel } from "../src/shell/view-menu-model.ts";

// What the View menu says (EXPERIENCE.md, section 1, "View"), from the kept preferences and the look.

describe("the View button's name", () => {
  test("says the theme and the mode the user kept", () => {
    expect(viewLabel("Neutral", "system")).toBe("View: Neutral theme, system mode");
    expect(viewLabel("Violet", "dark")).toBe("View: Violet theme, dark mode");
  });
});

describe("the note under the question list", () => {
  const RULE = "Auto: on top for a short list, at the side for a long one.";

  test("says what Auto does, and which form it took while Auto is kept", () => {
    expect(listNote("auto", "strip")).toBe(`${RULE} Now on top.`);
    expect(listNote("auto", "rail")).toBe(`${RULE} Now at the side.`);
  });

  test("says what Auto does and no more while the user chose a form", () => {
    expect(listNote("rail", "rail")).toBe(RULE);
    expect(listNote("strip", "strip")).toBe(RULE);
  });

  test("before the board is drawn there is no form to name", () => {
    expect(listNote("auto", undefined)).toBe(RULE);
  });
});

describe("a theme's dot", () => {
  test("is the theme's ink in the mode shown", () => {
    expect(swatchInk(DEFAULT_LOOK, "Violet", "dark")).toBe("#A78BFA");
    expect(swatchInk(DEFAULT_LOOK, "Violet", "light")).toBe("#6D28D9");
    expect(swatchInk(DEFAULT_LOOK, "Neutral", "dark")).toBe("#FAFAFA");
    expect(swatchInk(DEFAULT_LOOK, "Neutral", "light")).toBe("#18181B");
  });

  test("a theme a token file added has its own ink, and the file's colours for every theme show in the presets", () => {
    const look: Look = {
      ...DEFAULT_LOOK,
      themes: [
        ...DEFAULT_LOOK.themes,
        {
          id: "amber",
          name: "Amber",
          preset: false,
          dark: { "ink-1": "#F5B942" },
          light: { "ink-1": "#8A5A00" },
        },
      ],
      colours: { dark: { "ink-1": "#F59E0B" }, light: {} },
    };
    expect(swatchInk(look, "Amber", "dark")).toBe("#F5B942");
    expect(swatchInk(look, "Violet", "dark")).toBe("#F59E0B");
    expect(swatchInk(look, "Violet", "light")).toBe("#6D28D9");
  });
});
