// The design tokens a page receives in `state.theme` (page contract, section 5.3; DESIGN.md, section
// 3): read from the shell's own CSS custom properties, so whatever theme the look applies reaches the
// page unchanged.

import type { PageTheme } from "./model.ts";

/** The colour tokens, by name, as DESIGN.md lists them. */
export const THEME_TOKENS = [
  "ground",
  "surface",
  "line",
  "edge",
  "text",
  "body",
  "muted",
  "warn",
  "ink-1",
  "on-ink",
] as const;

/** The theme as the page is told it: the root's `data-mode`, else the system's preference. */
export const themeOf = (root: HTMLElement): PageTheme => {
  const style = getComputedStyle(root);
  const set = root.dataset.mode;
  const mode =
    set === "light" || set === "dark"
      ? set
      : matchMedia("(prefers-color-scheme: light)").matches
        ? "light"
        : "dark";
  const tokens: Record<string, string> = {};
  for (const name of THEME_TOKENS) {
    const value = style.getPropertyValue(`--${name}`).trim();
    if (value !== "") tokens[name] = value;
  }
  return { mode, tokens };
};
