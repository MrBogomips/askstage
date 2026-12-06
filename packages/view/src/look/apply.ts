// Puts a look on the root element (AD-10): the theme and the mode as attributes, and what the
// token files changed as custom properties, one by one. No style sheet is ever written from a
// file's text (threat model, T-14), and setting a property needs no leave of the shell's policy.

import type { Root } from "./dom.ts";
import { DEFAULT_LOOK, DEFAULT_THEME, type Look, type Mode, themeOf, tokensOf } from "./tokens.ts";

export type Choice = { readonly theme: string; readonly mode: Mode };

/** Applies a look, a theme and a mode. Safe to call again on every change of any of them. */
export const applyLook = (root: Root, look: Look, choice: Choice): void => {
  const theme = themeOf(look, choice.theme);
  root.setAttribute("data-theme", theme.id);
  root.setAttribute("data-mode", choice.mode);
  if (look.animation) root.removeAttribute("data-animation");
  else root.setAttribute("data-animation", "off");
  // What the fixed style sheet already says for this choice: a preset's own rules, or Neutral's
  // for a theme the sheet does not know.
  const sheet = tokensOf(DEFAULT_LOOK, theme.preset ? theme.id : DEFAULT_THEME, choice.mode);
  for (const [name, value] of Object.entries(tokensOf(look, theme.id, choice.mode))) {
    if (value === sheet[name as keyof typeof sheet]) root.style.removeProperty(`--${name}`);
    else root.style.setProperty(`--${name}`, value);
  }
};
