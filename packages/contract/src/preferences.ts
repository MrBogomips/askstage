// The user's board preferences (docs/shell-seams.md, section 7): the six keys, their defaults and
// limits, and the pure rules that apply and merge a change. The schemas that check a value are in
// `schemas/board-protocol/`; a test holds `PREFERENCE_LIMITS` to them. No validator is loaded here:
// the shell imports this module.

export type Preferences = {
  readonly theme: string;
  readonly mode: "dark" | "light" | "system";
  readonly list: "rail" | "strip" | "auto";
  readonly widths: { readonly rail: number; readonly chat: number };
  readonly animation: "on" | "off";
  /** Next question after an answer (FR-25; Issue #230): on unless the user chose off. */
  readonly advance: "on" | "off";
};

/** Any subset of the six keys; `widths` any subset of its two. */
export type PreferencePatch = Partial<Omit<Preferences, "widths">> & {
  readonly widths?: Partial<Preferences["widths"]>;
};

/** Section 7.1's defaults. */
export const DEFAULT_PREFERENCES: Preferences = Object.freeze({
  theme: "Neutral",
  mode: "system",
  list: "auto",
  widths: Object.freeze({ rail: 280, chat: 330 }),
  animation: "on",
  advance: "on",
});

/** Section 7.1's ranges, in pixels for the widths. */
export const PREFERENCE_LIMITS = Object.freeze({
  theme: Object.freeze({ minChars: 1, maxChars: 40 }),
  mode: Object.freeze(["dark", "light", "system"] as const),
  list: Object.freeze(["rail", "strip", "auto"] as const),
  widths: Object.freeze({
    rail: Object.freeze({ min: 190, max: 480 }),
    chat: Object.freeze({ min: 230, max: 560 }),
  }),
  animation: Object.freeze(["on", "off"] as const),
  advance: Object.freeze(["on", "off"] as const),
});

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

/** `base` with the keys of `patch` replaced, `widths` key by key; a new object. */
export const applyPreferencePatch = (base: Preferences, patch: PreferencePatch): Preferences => ({
  ...base,
  ...patch,
  widths: { ...base.widths, ...patch.widths },
});

/** Two patches as one: each key takes the later patch's value when it names it. */
export const mergePreferencePatches = (
  earlier: PreferencePatch,
  later: PreferencePatch,
): PreferencePatch => {
  const widths = { ...earlier.widths, ...later.widths };
  return {
    ...earlier,
    ...later,
    ...(Object.keys(widths).length === 0 ? {} : { widths }),
  };
};

const FILE_VERSION = "1.0";
const FILE_MAJOR = /^1\.(0|[1-9][0-9]*)$/;

/**
 * The file's content after a change: what the file held now, every other key kept (the ones this
 * version does not define too), with the patch's keys replaced and `widths` merged key by key. A
 * file that holds no object, or names no version of major 1, is not this version's: it is replaced
 * by the patch alone. The version it names is kept; it names 1.0 when it names none.
 */
export const mergePreferenceFile = (
  existing: unknown,
  patch: PreferencePatch,
): Record<string, unknown> => {
  const ours =
    isRecord(existing) && typeof existing.version === "string" && FILE_MAJOR.test(existing.version);
  const held: Record<string, unknown> = ours ? existing : {};
  const { widths, ...keys } = patch;
  const merged: Record<string, unknown> = { ...held, ...keys };
  if (widths !== undefined) {
    merged.widths = { ...(isRecord(held.widths) ? held.widths : {}), ...widths };
  }
  return { ...merged, version: ours ? held.version : FILE_VERSION };
};
