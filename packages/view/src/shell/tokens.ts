// The design tokens a page receives in `state.theme` (page contract, section 5.3; DESIGN.md, section
// 3): read from the shell's own CSS custom properties, so whatever theme, mode and token
// files the look applies reach the page. A page gets the colours, the fonts, the radii and the
// spaces; the type sizes, the line height, the tracking, the easing, the durations, the target, the
// shadow and `animation` stay the shell's.
//
// Every value is checked by shape before it is sent (threat model, T-14: a value reaches every page
// through `state`), with the look's own rules where it has one: a colour is `#RGB` or `#RRGGBB`; a
// font is rebuilt from the family names it holds, and a page is handed that, never the text that was
// read; a radius and a space are a bounded number of pixels, each token to its own bound. A value
// that fails is left out, never passed through.

import { isHexColour } from "../look/contrast.ts";
import { SCALAR_RULES } from "../look/token-values.ts";
import { COLOUR_TOKENS, SCALAR_TOKENS } from "../look/tokens.ts";
import type { PageTheme } from "./model.ts";

/** The tokens a page receives, by name: the colours, then the fonts, the radii and the spaces. */
export const THEME_TOKENS: readonly string[] = [...COLOUR_TOKENS, ...SCALAR_TOKENS];

/** What a page may be told of a token, or `undefined` when the value is not one the look accepts. */
const checked = (name: string, raw: string): string | undefined => {
  const value = raw.trim();
  if (value === "") return undefined;
  const rule = SCALAR_RULES.get(name);
  if (rule !== undefined) return rule.check(value);
  return isHexColour(value) ? value : undefined;
};

/** The tokens a page receives, from a reader of the root's custom properties by name. */
export const pageTokensOf = (read: (name: string) => string): Record<string, string> => {
  const tokens: Record<string, string> = {};
  for (const name of THEME_TOKENS) {
    const value = checked(name, read(name));
    if (value !== undefined) tokens[name] = value;
  }
  return tokens;
};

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
  return { mode, tokens: pageTokensOf((name) => style.getPropertyValue(`--${name}`)) };
};
