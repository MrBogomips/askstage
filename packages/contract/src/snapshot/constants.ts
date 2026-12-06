// The snapshot file's name.

import { ID_PATTERN } from "../constants.ts";

/** The random part of a snapshot's name: 6 characters from `[a-z0-9]`. */
export const SNAPSHOT_RANDOM = {
  length: 6,
  alphabet: "0123456789abcdefghijklmnopqrstuvwxyz",
} as const;

/** How many names a snapshot tries, each with a new random part, before it fails. */
export const SNAPSHOT_NAME_TRIES = 5;

/**
 * A snapshot's file name, `<ask-id>-<YYYYMMDDTHHMMSSZ>-<random>.json`: the basic ISO 8601 form in
 * UTC, with no colon, so the name is valid on macOS and Linux.
 */
export const SNAPSHOT_NAME_PATTERN = `^${ID_PATTERN.slice(1, -1)}-[0-9]{8}T[0-9]{6}Z-[a-z0-9]{${SNAPSHOT_RANDOM.length}}\\.json$`;
