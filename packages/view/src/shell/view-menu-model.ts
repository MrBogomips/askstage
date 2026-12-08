// What the View menu says, from the kept preferences and the look (EXPERIENCE.md, section 1,
// "View"). Pure: the menu itself is in `view-menu.ts`.

import { coloursOf, type Look, type Mode } from "../look/index.ts";
import type { ListForm } from "./list-form.ts";
import { themeNamed } from "./look-of.ts";
import type { Preferences } from "./preferences.ts";

/** The View button's accessible name: the theme and the mode the user kept. */
export const viewLabel = (theme: string, mode: Preferences["mode"]): string =>
  `View: ${theme} theme, ${mode} mode`;

const AUTO_RULE = "Auto: on top for a short list, at the side for a long one.";

/** The line under "Question list": what Auto does, and the form it took while Auto is kept. */
export const listNote = (kept: Preferences["list"], now: ListForm | undefined): string => {
  if (kept !== "auto" || now === undefined) return AUTO_RULE;
  return `${AUTO_RULE} Now ${now === "strip" ? "on top" : "at the side"}.`;
};

/** The ink of a theme's dot in the mode shown: a colour the look validated, never a file's text. */
export const swatchInk = (look: Look, themeName: string, mode: Mode): string =>
  coloursOf(look, themeNamed(look, themeName).id, mode)["ink-1"];
