// The configuration: one schema for the user file and the project file. `ask-core` is the one
// reader: it validates each file, merges them key by key and applies the rules a schema cannot say.

import { SNAPSHOT_FOLDER } from "../../folders.ts";
import type { LanAccess } from "../../lan.ts";
import type { AskingRule } from "../../push/asking-rules.ts";
import type { SchemaSet } from "../../versions.ts";
import config from "./config.json" with { type: "json" };

export const CONFIGURATION_VERSION = "1.0";

export const configurationSet: SchemaSet = {
  name: "configuration",
  title: "configuration",
  owner: "ask-core",
  version: CONFIGURATION_VERSION,
  schemas: [config],
};

/** The keys, in the schema's order. */
export const CONFIGURATION_KEYS = ["askingRule", "snapshotFolder", "lan"] as const;

export type ConfigurationKey = (typeof CONFIGURATION_KEYS)[number];

/** Each known key's value. */
export type ConfigurationValues = {
  readonly askingRule: AskingRule;
  /** Relative to the session project root; `ask-core` checks that it stays inside. */
  readonly snapshotFolder: string;
  /**
   * LAN access: only the user file turns it on, `ask-core` checks it, and a session without it
   * listens on `127.0.0.1` alone. It has no default.
   */
  readonly lan?: LanAccess;
};

/**
 * A configuration file that passed its schema: its version and any known key. A key this minor does
 * not define passes too, and the reader warns on it.
 */
export type Configuration = { readonly version: string } & Partial<ConfigurationValues> & {
    readonly [key: string]: unknown;
  };

/** Each key's value when neither file sets it. */
export const CONFIGURATION_DEFAULTS = {
  askingRule: "none",
  snapshotFolder: SNAPSHOT_FOLDER,
} as const satisfies ConfigurationValues;

/** Why a configuration file is not applied. */
export type FileProblemCode = "unreadable" | "not-json" | "version" | "schema";

export type FileProblem = {
  readonly code: FileProblemCode;
  /** The JSON pointer of a schema or version failure. */
  readonly pointer?: string;
  /** Ajv's keyword of a schema failure. */
  readonly keyword?: string;
  /** The system's error code of an unreadable file. */
  readonly error?: string;
};
