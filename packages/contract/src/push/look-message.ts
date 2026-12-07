// The look message: the token files' checked result as the board protocol's `look` message, built
// by the session process from the look's result and checked by the shell before use. Pure, with no
// Node or browser API and no schema compiler, so that the shell can load it: its policy admits no
// `eval`, which compiling a schema needs, and so the shell's check reads its patterns and limits
// from `look.json` itself and walks the message by hand. The schema (`validateLook`) stays the
// check of the session process and of the tests; the two are tested to agree.

import { BOARD_PROTOCOL_VERSION } from "../schemas/board-protocol/index.ts";
import { majorOf } from "../versions.ts";
import look from "./look.json" with { type: "json" };
import type { LookDiagnostic, LookMessage, LookTheme } from "./messages.ts";

const { $defs: defs, properties } = look;

/** The message's limits, as `look.json` states them. */
export const LOOK_LIMITS = {
  /** The most themes the files add in all. */
  themes: properties.themes.maxItems,
  diagnostics: properties.diagnostics.maxItems,
  /** The longest diagnostic path and message, in characters. */
  pathChars: defs.diagnostic.properties.path.maxLength,
  messageChars: defs.diagnostic.properties.message.maxLength,
} as const;

// --- Building ---------------------------------------------------------------------------------

/** What `lookFrom` of `@askstage/view/look` returns, as far as the message reads it. */
export type LookChecked = {
  readonly look: {
    readonly themes: readonly {
      readonly id: string;
      readonly name: string;
      readonly preset: boolean;
      readonly dark: Readonly<Record<string, string>>;
      readonly light: Readonly<Record<string, string>>;
    }[];
    readonly colours: {
      readonly dark: Readonly<Record<string, string>>;
      readonly light: Readonly<Record<string, string>>;
    };
    readonly scalars: Readonly<Partial<Record<string, string>>>;
    readonly animation: boolean;
  };
  /** A diagnostic of the look's own carries a `level` too, which the message leaves out. */
  readonly diagnostics: readonly (LookDiagnostic & { readonly level?: string })[];
};

const scalarsOf = (scalars: Readonly<Partial<Record<string, string>>>): Record<string, string> =>
  Object.fromEntries(
    Object.entries(scalars).filter((entry): entry is [string, string] => entry[1] !== undefined),
  );

/**
 * The message for a checked look, with the diagnostics of files that could not be checked, if any,
 * before the look's own. It is built field by field and shares no object with its input: the
 * presets are left out, a theme's `preset` and a diagnostic's `level` are not sent.
 */
export const lookMessage = (
  checked: LookChecked,
  problems: readonly (LookDiagnostic & { readonly level?: string })[] = [],
): LookMessage => {
  const { look: result } = checked;
  const themes: LookTheme[] = result.themes
    .filter((theme) => !theme.preset)
    .map(({ id, name, dark, light }) => ({ id, name, dark: { ...dark }, light: { ...light } }));
  return {
    version: BOARD_PROTOCOL_VERSION,
    type: "look",
    themes,
    colours: { dark: { ...result.colours.dark }, light: { ...result.colours.light } },
    scalars: scalarsOf(result.scalars),
    animation: result.animation,
    diagnostics: [...problems, ...checked.diagnostics].map(({ source, path, message }) => ({
      source,
      path,
      message,
    })),
  };
};

// --- Checking ---------------------------------------------------------------------------------

type Def = { readonly pattern: string };
const pattern = (def: Def): RegExp => new RegExp(def.pattern, "u");

const COLOUR = pattern(defs.colour);
const THEME_ID = pattern(defs.theme.properties.id);
const THEME_NAME = pattern(defs.theme.properties.name);
const COLOUR_KEYS = new RegExp(Object.keys(defs.colours.patternProperties)[0] as string, "u");

// The rule of each scalar key: the pattern the key's `$ref` names.
const SCALAR_RULES: readonly (readonly [RegExp, RegExp, number])[] = Object.entries(
  properties.scalars.patternProperties,
).map(([keys, { $ref }]) => {
  const def = defs[$ref.slice("#/$defs/".length) as "pixels" | "fontList"];
  const max = "maxLength" in def ? def.maxLength : Number.POSITIVE_INFINITY;
  return [new RegExp(keys, "u"), pattern(def), max] as const;
});

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const only = (value: Record<string, unknown>, keys: readonly string[]): boolean =>
  Object.keys(value).every((key) => keys.includes(key));

const has = (value: Record<string, unknown>, keys: readonly string[]): boolean =>
  keys.every((key) => Object.hasOwn(value, key));

const shaped = (value: unknown, keys: readonly string[]): value is Record<string, unknown> =>
  isRecord(value) && only(value, keys) && has(value, keys);

const chars = (text: string): number => Array.from(text).length;

const coloursOk = (value: unknown): boolean =>
  isRecord(value) &&
  Object.entries(value).every(
    ([key, colour]) => COLOUR_KEYS.test(key) && typeof colour === "string" && COLOUR.test(colour),
  );

const themeOk = (value: unknown): boolean =>
  shaped(value, ["id", "name", "dark", "light"]) &&
  typeof value.id === "string" &&
  THEME_ID.test(value.id) &&
  typeof value.name === "string" &&
  THEME_NAME.test(value.name) &&
  coloursOk(value.dark) &&
  coloursOk(value.light);

const scalarOk = (key: string, value: unknown): boolean => {
  const rule = SCALAR_RULES.find(([keys]) => keys.test(key));
  return (
    rule !== undefined &&
    typeof value === "string" &&
    value.length <= rule[2] &&
    rule[1].test(value)
  );
};

const diagnosticOk = (value: unknown): boolean =>
  shaped(value, ["source", "path", "message"]) &&
  (value.source === "user" || value.source === "project") &&
  typeof value.path === "string" &&
  chars(value.path) <= LOOK_LIMITS.pathChars &&
  typeof value.message === "string" &&
  chars(value.message) <= LOOK_LIMITS.messageChars;

const listOk = (value: unknown, max: number, each: (item: unknown) => boolean): boolean =>
  Array.isArray(value) && value.length <= max && value.every(each);

const messageOk = (value: unknown): value is LookMessage =>
  shaped(value, ["version", "type", "themes", "colours", "scalars", "animation", "diagnostics"]) &&
  majorOf(value.version) === majorOf(BOARD_PROTOCOL_VERSION) &&
  value.type === "look" &&
  listOk(value.themes, LOOK_LIMITS.themes, themeOk) &&
  shaped(value.colours, ["dark", "light"]) &&
  coloursOk(value.colours.dark) &&
  coloursOk(value.colours.light) &&
  isRecord(value.scalars) &&
  Object.entries(value.scalars).every(([key, each]) => scalarOk(key, each)) &&
  typeof value.animation === "boolean" &&
  listOk(value.diagnostics, LOOK_LIMITS.diagnostics, diagnosticOk);

/**
 * The message when it satisfies `look.json` and names a supported major, else nothing. It never
 * throws and never reads a field the schema does not name: for the shell, which cannot compile the
 * schema.
 */
export const lookMessageFrom = (value: unknown): LookMessage | undefined => {
  try {
    return messageOk(value) ? value : undefined;
  } catch {
    return undefined;
  }
};
