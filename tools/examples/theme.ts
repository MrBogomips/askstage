// The themes the example checker sends a page in `state.theme` (docs/page-contract.md, section
// 5.3), built with the shell's own `pageTokensOf` over its default look, so they cannot drift from
// what a page receives: the default values, and the bounds a token file may set.

import { DEFAULT_LOOK, type Token, tokensOf } from "../../packages/view/src/look/tokens.ts";
import { pageTokensOf } from "../../packages/view/src/shell/tokens.ts";

type PageTokens = Record<string, string>;
export type Theme = { mode: "dark" | "light"; tokens: PageTokens };

const defaults = tokensOf(DEFAULT_LOOK, "neutral", "dark");

/** The tokens as the shell sends them over the default look, `overrides` read in place of its values. */
const tokensWith = (overrides: Record<string, string> = {}): PageTokens =>
  pageTokensOf((name) => overrides[name] ?? defaults[name as Token]);

/** The default look, dark, as the shell sends it. */
export const THEME: Theme = { mode: "dark", tokens: tokensWith() };

/** The token the bounds run leaves out: a page falls back to the default in its CSS. */
export const LEFT_OUT = "space-4";

/** The extreme valid values: spaces at 0px, radii at 24px, a font of one family, one token left out. */
export const BOUNDS_THEME: Theme = (() => {
  const overrides: Record<string, string> = {
    "radius-control": "24px",
    "radius-panel": "24px",
    "font-sans": "Georgia",
  };
  for (let n = 1; n <= 6; n++) overrides[`space-${n}`] = "0px";
  const { [LEFT_OUT]: _left, ...tokens } = tokensWith(overrides);
  return { mode: "dark", tokens };
})();
