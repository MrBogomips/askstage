import { describe, expect, test } from "bun:test";
import { applyLook } from "./apply.ts";
import { fakeRoot } from "./testing/fake.ts";
import { DEFAULT_LOOK, type Look, PRESETS, type Theme } from "./tokens.ts";

const amber: Theme = {
  id: "x-amber",
  name: "Amber",
  preset: false,
  dark: { "ink-1": "#F5B942", "on-ink": "#0B0D14" },
  light: { "ink-1": "#8A5A00", "on-ink": "#FFFFFF" },
};

describe("applying a look to the root element", () => {
  test("a preset with no file sets the attributes and no property: the style sheet has it all", () => {
    const root = fakeRoot();
    applyLook(root, DEFAULT_LOOK, { theme: "violet", mode: "light" });
    expect(Object.fromEntries(root.attributes)).toEqual({
      "data-theme": "violet",
      "data-mode": "light",
    });
    expect(root.properties.size).toBe(0);
  });

  test("an unknown theme falls back to Neutral", () => {
    const root = fakeRoot();
    applyLook(root, DEFAULT_LOOK, { theme: "gone", mode: "dark" });
    expect(root.attributes.get("data-theme")).toBe("neutral");
  });

  test("animation off is an attribute, and on takes it away again", () => {
    const root = fakeRoot();
    applyLook(root, { ...DEFAULT_LOOK, animation: false }, { theme: "neutral", mode: "dark" });
    expect(root.attributes.get("data-animation")).toBe("off");
    applyLook(root, DEFAULT_LOOK, { theme: "neutral", mode: "dark" });
    expect(root.attributes.has("data-animation")).toBe(false);
  });

  test("what the files changed is set as properties, and only that", () => {
    const look: Look = {
      ...DEFAULT_LOOK,
      colours: { dark: { muted: "#B4B4BD" }, light: {} },
      scalars: { "radius-control": "4px" },
    };
    const root = fakeRoot();
    applyLook(root, look, { theme: "blue", mode: "dark" });
    expect(Object.fromEntries(root.properties)).toEqual({
      "--muted": "#B4B4BD",
      "--radius-control": "4px",
    });
  });

  test("a theme a file added is set whole, over the neutral sheet", () => {
    const look: Look = { ...DEFAULT_LOOK, themes: [...PRESETS, amber] };
    const root = fakeRoot();
    applyLook(root, look, { theme: "x-amber", mode: "light" });
    expect(root.attributes.get("data-theme")).toBe("x-amber");
    expect(Object.fromEntries(root.properties)).toEqual({
      "--ink-1": "#8A5A00",
      "--on-ink": "#FFFFFF",
    });
  });

  test("switching away clears what the last choice set", () => {
    const look: Look = { ...DEFAULT_LOOK, themes: [...PRESETS, amber] };
    const root = fakeRoot();
    applyLook(root, look, { theme: "x-amber", mode: "dark" });
    applyLook(root, look, { theme: "rose", mode: "dark" });
    expect(root.properties.size).toBe(0);
    expect(root.attributes.get("data-theme")).toBe("rose");
  });
});
