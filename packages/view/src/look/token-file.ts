// The token override files: the per-user file and the project file, from JSON text to a validated
// `Look` (docs/DESIGN.md section 3; threat model T-14). Pure functions: reading the files from disk
// is the caller's. Every value is checked on its own and an invalid one is dropped and named in the
// diagnostics, the rest still applies. A value that is kept is either stored as written (a colour,
// a pixel size) or built here (a font list), never passed through, because it reaches every page
// through `state`. No message, and no path made from a key that is not plainly safe, echoes input.

import { findings, isHexColour } from "./contrast.ts";
import {
  COLOUR_TOKENS,
  type ColourToken,
  coloursOf,
  FONT_TOKENS,
  type Look,
  MODES,
  type Mode,
  PRESETS,
  RADIUS_TOKENS,
  type Scalars,
  type SomeColours,
  SPACE_TOKENS,
  type Theme,
} from "./tokens.ts";

export type Diagnostic = {
  /** `ignored`: the value was dropped; `warning`: applied, but the user should know. */
  level: "ignored" | "warning";
  source: "user" | "project";
  /** Where, such as `tokens.radius-control` or `themes.Amber.light.on-ink`; empty for the whole file. */
  path: string;
  /** One plain sentence. It never holds the rejected value. */
  message: string;
};

/** The text of the files; `undefined` is no file. */
export type TokenFiles = { user?: string; project?: string };

const MAX_BYTES = 64 * 1024;
const MAX_THEMES = 8;
const MAX_DIAGNOSTICS = 50;
const MAX_WARNINGS = 20;
const NOT_LISTED = "Further problems were not listed.";

type Source = Diagnostic["source"];
type Report = {
  add: (level: Diagnostic["level"], path: string, message: string) => void;
  done: () => Diagnostic[];
};

/** Collects diagnostics up to a cap, then notes that more were left out. */
const collector = (source: Source, cap: number, noteLevel: Diagnostic["level"]): Report => {
  const list: Diagnostic[] = [];
  let more = false;
  return {
    add: (level, path, message) => {
      if (list.length < cap) list.push({ level, source, path, message });
      else more = true;
    },
    done: () =>
      more ? [...list, { level: noteLevel, source, path: "", message: NOT_LISTED }] : list,
  };
};

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

/** The UTF-8 length of a text, counted by code point. */
const utf8Length = (text: string): number => {
  if (text.length > MAX_BYTES) return text.length; // a UTF-16 unit is at least one byte
  let bytes = 0;
  for (const char of text) {
    const code = char.codePointAt(0) as number;
    bytes += code < 0x80 ? 1 : code < 0x800 ? 2 : code < 0x10000 ? 3 : 4;
  }
  return bytes;
};

// --- Values ----------------------------------------------------------------------------------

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

const PIXELS = /^(\d{1,2})(\.\d{1,2})?px$/;
const pixelsUpTo =
  (max: number) =>
  (value: unknown): string | undefined =>
    typeof value === "string" && PIXELS.test(value) && Number.parseFloat(value) <= max
      ? value
      : undefined;

type Rule = { check: (value: unknown) => string | undefined; message: string };

const scalarRule = (check: Rule["check"], expected: string): Rule => ({
  check,
  message: `Expected ${expected}, so the value was ignored.`,
});

const SCALAR_RULES: ReadonlyMap<string, Rule> = new Map([
  ...FONT_TOKENS.map(
    (t) => [t, scalarRule(fontOf, "up to 8 font family names separated by commas")] as const,
  ),
  ...RADIUS_TOKENS.map((t) => [t, scalarRule(pixelsUpTo(24), "a size from 0px to 24px")] as const),
  ...SPACE_TOKENS.map((t) => [t, scalarRule(pixelsUpTo(64), "a size from 0px to 64px")] as const),
]);

const COLOUR_MESSAGE = "Expected a colour written as #RGB or #RRGGBB, so the value was ignored.";
const ANIMATION_MESSAGE = 'Expected "on" or "off", so the value was ignored.';
const UNKNOWN_MESSAGE = "This is not a name the look accepts here, so it was ignored.";
const NOT_OBJECT_MESSAGE = "Expected an object here, so it was ignored.";

const isColourToken = (key: string): key is ColourToken =>
  (COLOUR_TOKENS as readonly string[]).includes(key);

// --- Reading a file --------------------------------------------------------------------------

type Parsed = {
  scalars: Partial<Record<keyof Scalars, string>>;
  animation?: boolean;
  colours: Record<Mode, SomeColours>;
  themes: Theme[];
};

const SAFE_KEY = /^[A-Za-z0-9 _-]{1,24}$/;
/** A path below `parent`; a key that is not plainly safe shows as its position. */
const at = (parent: string, key: string, index: number): string => {
  const part = SAFE_KEY.test(key) ? key : `#${index}`;
  return parent === "" ? part : `${parent}.${part}`;
};

/** The own members of an object; anything else is reported and has none. */
const membersOf = (raw: unknown, path: string, report: Report): [string, unknown][] => {
  if (isRecord(raw)) return Object.entries(raw);
  report.add("ignored", path, NOT_OBJECT_MESSAGE);
  return [];
};

const parseColours = (raw: unknown, path: string, report: Report): SomeColours => {
  const colours: Partial<Record<ColourToken, string>> = {};
  membersOf(raw, path, report).forEach(([key, value], index) => {
    if (!isColourToken(key)) report.add("ignored", at(path, key, index), UNKNOWN_MESSAGE);
    else if (isHexColour(value)) colours[key] = value;
    else report.add("ignored", at(path, key, index), COLOUR_MESSAGE);
  });
  return Object.freeze(colours);
};

const parseTokens = (raw: unknown, into: Parsed, report: Report): void => {
  membersOf(raw, "tokens", report).forEach(([key, value], index) => {
    const path = at("tokens", key, index);
    const rule = SCALAR_RULES.get(key);
    if (key === "animation") {
      if (value === "on" || value === "off") into.animation = value === "on";
      else report.add("ignored", path, ANIMATION_MESSAGE);
    } else if (rule === undefined) {
      report.add("ignored", path, UNKNOWN_MESSAGE);
    } else {
      const checked = rule.check(value);
      if (checked === undefined) report.add("ignored", path, rule.message);
      else into.scalars[key as keyof Scalars] = checked;
    }
  });
};

const THEME_NAME = /^[A-Za-z0-9](?:[A-Za-z0-9 _-]{0,22}[A-Za-z0-9_-])?$/;
const BARE_KEYS = new Set(["__proto__", "constructor", "prototype"]);
const PRESET_NAMES = new Set(PRESETS.map((preset) => preset.name.toLowerCase()));

const themeId = (name: string): string => `x-${name.toLowerCase().replaceAll(" ", "-")}`;

const parseTheme = (name: string, raw: Record<string, unknown>, report: Report): Theme => {
  const path = `themes.${name}`;
  const modes: Record<Mode, SomeColours> = { dark: {}, light: {} };
  Object.entries(raw).forEach(([key, value], index) => {
    if (key === "dark" || key === "light")
      modes[key] = parseColours(value, `${path}.${key}`, report);
    else report.add("ignored", at(path, key, index), UNKNOWN_MESSAGE);
  });
  return Object.freeze({
    id: themeId(name),
    name,
    preset: false,
    dark: modes.dark,
    light: modes.light,
  });
};

const parseThemes = (raw: unknown, report: Report): Theme[] => {
  const themes: Theme[] = [];
  membersOf(raw, "themes", report).forEach(([name, value], index) => {
    if (!THEME_NAME.test(name) || BARE_KEYS.has(name)) {
      report.add(
        "ignored",
        `themes.#${index}`,
        "Expected a theme name of 1 to 24 letters, digits, spaces, - and _, so the theme was ignored.",
      );
    } else if (PRESET_NAMES.has(name.toLowerCase())) {
      report.add(
        "ignored",
        `themes.${name}`,
        "This is the name of a preset, so the theme was ignored.",
      );
    } else if (!isRecord(value)) {
      report.add("ignored", `themes.${name}`, NOT_OBJECT_MESSAGE);
    } else if (themes.some((theme) => theme.id === themeId(name))) {
      report.add(
        "ignored",
        `themes.${name}`,
        "An earlier theme of this file has the same ID, so this one was ignored.",
      );
    } else {
      themes.push(parseTheme(name, value, report));
    }
  });
  return themes;
};

const parseFile = (text: string, report: Report): Parsed | undefined => {
  if (utf8Length(text) > MAX_BYTES) {
    report.add("ignored", "", "The file is larger than 64 KiB, so all of it was ignored.");
    return undefined;
  }
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch {
    report.add("ignored", "", "The file is not valid JSON, so all of it was ignored.");
    return undefined;
  }
  if (!isRecord(json)) {
    report.add("ignored", "", "The file is not a JSON object, so all of it was ignored.");
    return undefined;
  }
  const parsed: Parsed = { scalars: {}, colours: { dark: {}, light: {} }, themes: [] };
  Object.entries(json).forEach(([key, value], index) => {
    if (key === "tokens") parseTokens(value, parsed, report);
    else if (key === "dark" || key === "light")
      parsed.colours[key] = parseColours(value, key, report);
    else if (key === "themes") parsed.themes = parseThemes(value, report);
    else report.add("ignored", at("", key, index), UNKNOWN_MESSAGE);
  });
  return parsed;
};

// --- Merging ---------------------------------------------------------------------------------

type Input = { source: Source; report: Report; parsed: Parsed | undefined };

/** The defaults, then each file in turn: a value of a later file wins, key by key. */
const merge = (inputs: readonly Input[]): Look => {
  let scalars: Partial<Record<keyof Scalars, string>> = {};
  let dark: SomeColours = {};
  let light: SomeColours = {};
  let animation = true;
  const added: Theme[] = [];
  for (const { parsed, report } of inputs) {
    if (parsed === undefined) continue;
    scalars = { ...scalars, ...parsed.scalars };
    dark = { ...dark, ...parsed.colours.dark };
    light = { ...light, ...parsed.colours.light };
    animation = parsed.animation ?? animation;
    for (const theme of parsed.themes) {
      const position = added.findIndex((other) => other.id === theme.id);
      if (position >= 0) added[position] = theme;
      else if (added.length < MAX_THEMES) added.push(theme);
      else
        report.add(
          "ignored",
          `themes.${theme.name}`,
          "At most 8 themes can be added in all, so this one was ignored.",
        );
    }
  }
  return Object.freeze({
    themes: Object.freeze([...PRESETS, ...added]),
    colours: Object.freeze({ dark: Object.freeze(dark), light: Object.freeze(light) }),
    scalars: Object.freeze(scalars),
    animation,
  });
};

// --- Contrast --------------------------------------------------------------------------------

/** A ratio cut to two decimals, never rounded up: a pair under its limit never reads as at it. */
const shown = (ratio: number): string => (Math.floor(ratio * 100) / 100).toFixed(2);

const contrastWarnings = (look: Look, source: Source): Diagnostic[] => {
  const report = collector(source, MAX_WARNINGS, "warning");
  for (const theme of look.themes) {
    for (const mode of MODES) {
      const path = theme.preset ? mode : `themes.${theme.name}.${mode}`;
      for (const found of findings(coloursOf(look, theme.id, mode))) {
        report.add(
          "warning",
          path,
          `${found.fore} on ${found.back} is ${shown(found.ratio)}:1 in the ${theme.name} theme (${mode}), under ${found.limit}:1.`,
        );
      }
    }
  }
  return report.done();
};

/** The shell's defaults, then the per-user file, then the project file. */
export const lookFrom = (files: TokenFiles): { look: Look; diagnostics: Diagnostic[] } => {
  const inputs: Input[] = [];
  for (const source of ["user", "project"] as const) {
    const text = files[source];
    if (text === undefined) continue;
    const report = collector(source, MAX_DIAGNOSTICS, "ignored");
    inputs.push({ source, report, parsed: parseFile(text, report) });
  }
  const look = merge(inputs);
  const valid = inputs.filter((input) => input.parsed !== undefined);
  const source = valid.some((input) => input.source === "project") ? "project" : "user";
  return {
    look,
    diagnostics: [
      ...inputs.flatMap((input) => input.report.done()),
      ...contrastWarnings(look, source),
    ],
  };
};
