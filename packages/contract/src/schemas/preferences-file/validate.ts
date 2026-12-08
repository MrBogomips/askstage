// Reads a preferences file: the envelope by its schema, then each key by the board protocol's
// schema for that value. `src/validate.ts` re-exports this module, which imports from it: the cycle
// is safe because neither module makes a call at its top level.

import { schemaErrors } from "../../compiled.ts";
import type { PreferencePatch } from "../../preferences.ts";
import { SCHEMA_IDS } from "../../sets.ts";
import { validateVersioned } from "../../validate.ts";
import { PREFERENCE_SCHEMA_IDS } from "../board-protocol/index.ts";
import { preferencesFileSet } from "./index.ts";

/** A file as the session reads it: not applied at all, or the keys that passed and the ones that did not. */
export type PreferencesFileReading =
  | { readonly applies: false; readonly reason: "version" | "schema" }
  | {
      readonly applies: true;
      /** The keys that passed their checks, and only those. */
      readonly values: PreferencePatch;
      /** The keys that failed, in the file's order: `theme`, `widths.rail`, `widths` for a non-object. */
      readonly ignored: readonly string[];
    };

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const passes = (key: keyof typeof PREFERENCE_SCHEMA_IDS, value: unknown): boolean =>
  schemaErrors(PREFERENCE_SCHEMA_IDS[key], value).length === 0;

const WIDTHS = ["rail", "chat"] as const;
const FLAT = ["theme", "mode", "list", "animation", "advance"] as const;

/**
 * Reads a parsed `preferences.json`: another major, or no object with a version, is not applied;
 * otherwise every key that fails its own check is left out and named, and the rest applies. A key
 * this version does not define is left alone and not named.
 */
export const readPreferencesFile = (value: unknown): PreferencesFileReading => {
  const checked = validateVersioned(preferencesFileSet, SCHEMA_IDS.preferencesFile, value);
  if (!checked.ok) return { applies: false, reason: checked.reason };
  const file = value as Record<string, unknown>;
  const values: Record<string, unknown> = {};
  const ignored: string[] = [];
  for (const key of Object.keys(file)) {
    if ((FLAT as readonly string[]).includes(key)) {
      if (passes(key as (typeof FLAT)[number], file[key])) values[key] = file[key];
      else ignored.push(key);
    } else if (key === "widths") {
      if (!isRecord(file.widths)) {
        ignored.push("widths");
        continue;
      }
      const widths: Record<string, unknown> = {};
      for (const name of WIDTHS) {
        if (!(name in file.widths)) continue;
        if (passes(`widths.${name}`, file.widths[name])) widths[name] = file.widths[name];
        else ignored.push(`widths.${name}`);
      }
      if (Object.keys(widths).length > 0) values.widths = widths;
    }
  }
  return { applies: true, values: values as PreferencePatch, ignored };
};
