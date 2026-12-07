// What a value of a token file may be (docs/DESIGN.md section 3; threat model T-14), one rule per
// kind. A rule returns the value to store or `undefined`: a font list is built here from the names
// it holds, never passed through; a colour or a pixel size is checked whole and kept as written.

import {
  COLOUR_TOKENS,
  type ColourToken,
  FONT_TOKENS,
  PRESETS,
  RADIUS_TOKENS,
  SCALARS,
  SPACE_TOKENS,
} from "./tokens.ts";

export const COLOUR_MESSAGE =
  "Expected a colour written as #RGB or #RRGGBB, so the value was ignored.";
export const ANIMATION_MESSAGE = 'Expected "on" or "off", so the value was ignored.';
export const UNKNOWN_MESSAGE = "This is not a name the look accepts here, so it was ignored.";
export const NOT_OBJECT_MESSAGE = "Expected an object here, so it was ignored.";

export const isColourToken = (key: string): key is ColourToken =>
  (COLOUR_TOKENS as readonly string[]).includes(key);

// --- Fonts -----------------------------------------------------------------------------------

const GENERIC_FAMILIES = new Set([
  "serif",
  "sans-serif",
  "monospace",
  "system-ui",
  "ui-serif",
  "ui-sans-serif",
  "ui-monospace",
  "ui-rounded",
  "cursive",
  "fantasy",
  "emoji",
  "math",
  "fangsong",
  "-apple-system",
]);
const FAMILY = /^[A-Za-z][A-Za-z0-9 _-]{0,63}$/;
const MAX_FAMILIES = 8;
const MAX_FONT_TEXT = 1000;

const trimSpaces = (text: string): string => {
  let start = 0;
  let end = text.length;
  while (start < end && text[start] === " ") start++;
  while (end > start && text[end - 1] === " ") end--;
  return text.slice(start, end);
};

/** One family name, normalised: a generic keyword bare and in lower case, any other name quoted. */
const familyOf = (part: string): string | undefined => {
  let name = trimSpaces(part);
  const quote = name[0];
  if ((quote === '"' || quote === "'") && name.length >= 2 && name.endsWith(quote)) {
    name = name.slice(1, -1);
  }
  const lower = name.toLowerCase();
  if (GENERIC_FAMILIES.has(lower)) return lower;
  return FAMILY.test(name) ? `"${name}"` : undefined;
};

const fontOf = (value: unknown): string | undefined => {
  if (typeof value !== "string" || value.length > MAX_FONT_TEXT) return undefined;
  const parts = value.split(",");
  if (parts.length > MAX_FAMILIES) return undefined;
  const names: string[] = [];
  for (const part of parts) {
    const name = familyOf(part);
    if (name === undefined) return undefined;
    names.push(name);
  }
  return names.join(", ");
};

// --- Sizes and the scalar tokens -------------------------------------------------------------

const PIXELS = /^(\d{1,2})(\.\d{1,2})?px$/;
const pixelsUpTo =
  (max: number) =>
  (value: unknown): string | undefined =>
    typeof value === "string" && PIXELS.test(value) && Number.parseFloat(value) <= max
      ? value
      : undefined;

/** How far a file may grow a space token, as a factor of its default. */
export const SPACE_GROWTH = 1.5;

export type Rule = { check: (value: unknown) => string | undefined; message: string };

const scalarRule = (check: Rule["check"], expected: string): Rule => ({
  check,
  message: `Expected ${expected}, so the value was ignored.`,
});

/** The rule of each scalar token of `tokens`; `animation` is read by the caller. */
export const SCALAR_RULES: ReadonlyMap<string, Rule> = new Map([
  ...FONT_TOKENS.map(
    (t) => [t, scalarRule(fontOf, "up to 8 font family names separated by commas")] as const,
  ),
  ...RADIUS_TOKENS.map((t) => [t, scalarRule(pixelsUpTo(24), "a size from 0px to 24px")] as const),
  // A space may grow to one and a half times its default and no further: the board's layout keeps
  // the answers' controls and rows in view up to there (threat model, T-4), and a project's file
  // is not the user's choice.
  ...SPACE_TOKENS.map((t) => {
    const max = Number.parseFloat(SCALARS[t]) * SPACE_GROWTH;
    return [t, scalarRule(pixelsUpTo(max), `a size from 0px to ${max}px`)] as const;
  }),
]);

// --- Theme names -----------------------------------------------------------------------------

// A name starts with a letter: a JSON object lists keys that are whole numbers first, so a name
// such as "7" would move ahead of the themes written before it.
// It holds what the kept preference holds (preference-theme.json): the header's selector sends the
// name as a preference, and a name the preference refuses could be listed and not chosen (Issue #44).
const THEME_NAME = /^[A-Za-z](?:[A-Za-z0-9 -]{0,22}[A-Za-z0-9-])?$/;
const BARE_KEYS = new Set(["__proto__", "constructor", "prototype"]);
const PRESET_NAMES = new Set(PRESETS.map((preset) => preset.name.toLowerCase()));

/** `form`: not a name the look accepts; `preset`: the name of a preset; `ok` otherwise. */
export const themeNameCheck = (name: string): "ok" | "form" | "preset" => {
  if (!THEME_NAME.test(name) || BARE_KEYS.has(name)) return "form";
  return PRESET_NAMES.has(name.toLowerCase()) ? "preset" : "ok";
};

/** The `data-theme` value of a theme a file added. */
export const themeId = (name: string): string => `x-${name.toLowerCase().replaceAll(" ", "-")}`;
