// The token override files: the per-user file and the project file, from JSON text to a validated
// `Look` (docs/DESIGN.md section 3; threat model T-14). Pure functions: reading the files from disk
// is the caller's. Every value is checked on its own and an invalid one is dropped and named in the
// diagnostics, the rest still applies. Colours are then checked together: a block of colours that
// would bring a pair of the board under its contrast limit is dropped whole, whichever file it is
// in, because the shell's own marks and notices are drawn in these colours (threat model, T-4, T-8)
// and a project file is not the user's choice. A value that is kept is either stored as written (a colour,
// a pixel size) or built here (a font list), never passed through, because it reaches every page
// through `state`. No message, and no path made from a key that is not plainly safe, echoes input.

import { findings, isHexColour } from "./contrast.ts";
import {
  ANIMATION_MESSAGE,
  COLOUR_MESSAGE,
  isColourToken,
  NOT_OBJECT_MESSAGE,
  SCALAR_RULES,
  themeId,
  themeNameCheck,
  UNKNOWN_MESSAGE,
} from "./token-values.ts";
import {
  type ColourToken,
  coloursOf,
  type Look,
  MODES,
  type Mode,
  PRESETS,
  type Scalars,
  type SomeColours,
  type Theme,
} from "./tokens.ts";

export type Diagnostic = {
  /** The value was dropped. */
  level: "ignored";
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
const NOT_LISTED = "Further problems were not listed.";
const BAD_THEME_NAME_MESSAGE =
  "Expected a theme name of 1 to 24 letters, digits, spaces, - and _ that starts with a letter, so the theme was ignored.";
const PRESET_THEME_MESSAGE = "This is the name of a preset, so the theme was ignored.";
const SAME_ID_MESSAGE = "An earlier theme of this file has the same ID, so this one was ignored.";
const TOO_MANY_THEMES_MESSAGE = "At most 8 themes can be added in all, so this one was ignored.";

type Source = Diagnostic["source"];
type Report = {
  add: (level: "ignored", path: string, message: string) => void;
  done: () => Diagnostic[];
};

/** Collects diagnostics up to a cap, then notes that more were left out. */
const collector = (source: Source, cap: number): Report => {
  const list: Diagnostic[] = [];
  let more = false;
  return {
    add: (level, path, message) => {
      if (list.length < cap) list.push({ level, source, path, message });
      else more = true;
    },
    done: () =>
      more ? [...list, { level: "ignored" as const, source, path: "", message: NOT_LISTED }] : list,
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
  const seen = new Set<string>();
  membersOf(raw, "themes", report).forEach(([name, value], index) => {
    const check = themeNameCheck(name);
    if (check === "form") {
      report.add("ignored", `themes.#${index}`, BAD_THEME_NAME_MESSAGE);
    } else if (check === "preset") {
      report.add("ignored", `themes.${name}`, PRESET_THEME_MESSAGE);
    } else if (!isRecord(value)) {
      report.add("ignored", `themes.${name}`, NOT_OBJECT_MESSAGE);
    } else if (seen.has(themeId(name))) {
      report.add("ignored", `themes.${name}`, SAME_ID_MESSAGE);
    } else {
      seen.add(themeId(name));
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
type State = {
  scalars: Partial<Record<keyof Scalars, string>>;
  colours: Record<Mode, SomeColours>;
  animation: boolean;
  added: readonly Theme[];
};

const lookOf = (state: State): Look =>
  Object.freeze({
    themes: Object.freeze([...PRESETS, ...state.added]),
    colours: Object.freeze({ ...state.colours }),
    scalars: Object.freeze({ ...state.scalars }),
    animation: state.animation,
  });

/** A ratio cut to two decimals, never rounded up: a pair under its limit never reads as at it. */
const shown = (ratio: number): string => (Math.floor(ratio * 100) / 100).toFixed(2);

/** Why a state cannot stand in a mode: the first pair under its limit, in the themes given. */
const failure = (state: State, mode: Mode, themes: readonly Theme[]): string | undefined => {
  const look = lookOf(state);
  for (const theme of themes) {
    const [found] = findings(coloursOf(look, theme.id, mode));
    if (found === undefined) continue;
    return `${found.fore} on ${found.back} would be ${shown(found.ratio)}:1 in the ${theme.name} theme, under ${found.limit}:1, so these colours were ignored.`;
  }
  return undefined;
};

// A file's colours for a mode stand only if every theme known so far keeps every pair.
const withColours = (state: State, parsed: Parsed, report: Report): State => {
  let next = state;
  for (const mode of MODES) {
    if (Object.keys(parsed.colours[mode]).length === 0) continue;
    const merged = Object.freeze({ ...next.colours[mode], ...parsed.colours[mode] });
    const candidate = { ...next, colours: { ...next.colours, [mode]: merged } };
    const why = failure(candidate, mode, lookOf(candidate).themes);
    if (why === undefined) next = candidate;
    else report.add("ignored", mode, why);
  }
  return next;
};

// A theme's colours for a mode stand only if the theme keeps every pair with them; without them
// the theme shows that mode in the greys and ink every theme shares.
const checkedTheme = (state: State, theme: Theme, report: Report): Theme => {
  let checked = theme;
  for (const mode of MODES) {
    const candidate = { ...state, added: [checked] };
    const why = failure(candidate, mode, [checked]);
    if (why === undefined) continue;
    report.add("ignored", `themes.${theme.name}.${mode}`, why);
    checked = Object.freeze({ ...checked, [mode]: Object.freeze({}) });
  }
  return checked;
};

const withThemes = (state: State, parsed: Parsed, report: Report): State => {
  const added = [...state.added];
  for (const theme of parsed.themes) {
    const position = added.findIndex((other) => other.id === theme.id);
    if (position === -1 && added.length >= MAX_THEMES) {
      report.add("ignored", `themes.${theme.name}`, TOO_MANY_THEMES_MESSAGE);
      continue;
    }
    const checked = checkedTheme(state, theme, report);
    if (position >= 0) added[position] = checked;
    else added.push(checked);
  }
  return { ...state, added };
};

/** The defaults, then each file in turn: a value of a later file wins, key by key. */
const merge = (inputs: readonly Input[]): Look => {
  let state: State = { scalars: {}, colours: { dark: {}, light: {} }, animation: true, added: [] };
  for (const { parsed, report } of inputs) {
    if (parsed === undefined) continue;
    state = {
      ...state,
      scalars: { ...state.scalars, ...parsed.scalars },
      animation: parsed.animation ?? state.animation,
    };
    state = withThemes(withColours(state, parsed, report), parsed, report);
  }
  return lookOf(state);
};

/** The shell's defaults, then the per-user file, then the project file. */
export const lookFrom = (files: TokenFiles): { look: Look; diagnostics: Diagnostic[] } => {
  const inputs: Input[] = [];
  for (const source of ["user", "project"] as const) {
    const text = files[source];
    if (text === undefined) continue;
    const report = collector(source, MAX_DIAGNOSTICS);
    inputs.push({ source, report, parsed: parseFile(text, report) });
  }
  const look = merge(inputs);
  return { look, diagnostics: inputs.flatMap((input) => input.report.done()) };
};
