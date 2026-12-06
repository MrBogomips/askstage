// The settings in effect: each key from the project file, else the user file, else its default,
// with the lines the session says once on stderr about what it did not apply.

import {
  CONFIGURATION_DEFAULTS,
  type ConfigurationValues,
  escapeFileText,
  type FileProblem,
  quoteFileText,
} from "@askstage/contract";
import type { FileState } from "./file.ts";
import type { Config } from "./ports.ts";
import { keptFolder } from "./rules.ts";

export type SettingsInEffect = {
  readonly values: ConfigurationValues;
  /** What the session says once on stderr: files not applied, unknown keys, dropped values. */
  readonly diagnostics: readonly string[];
};

/** Both files as read, with their paths for the diagnostics. */
export type FileStates = {
  readonly user: FileState;
  readonly project: FileState;
  readonly paths: Config["paths"];
};

const FILE_NAMES = { user: "the user file", project: "the project file" } as const;
type FileName = keyof typeof FILE_NAMES;

// A path comes from `XDG_CONFIG_HOME`, `HOME` or the project: escaped, so a line feed in it cannot
// split a line.
const where = (name: FileName, paths: Config["paths"]): string => {
  const path = paths[name];
  return path === undefined ? FILE_NAMES[name] : escapeFileText(path);
};

const problemText = ({ code, pointer, keyword, error }: FileProblem): string =>
  [
    code,
    pointer && `at ${quoteFileText(pointer)}`,
    keyword && `(${keyword})`,
    error && `(${error})`,
  ]
    .filter(Boolean)
    .join(" ");

// One file's values with the rule applied, and what it says.
const screened = (
  name: FileName,
  state: FileState,
  paths: Config["paths"],
): { readonly values: Partial<ConfigurationValues>; readonly lines: readonly string[] } => {
  const at = where(name, paths);
  if (state.status === "absent") return { values: {}, lines: [] };
  if (state.status === "not-applied") {
    return {
      values: {},
      lines: [
        `Askstage: ${at} is not applied: ${problemText(state.problem)}; none of its keys count.`,
      ],
    };
  }
  const lines = state.unknown.map(
    (key) => `Askstage: ${at} holds the unknown key ${quoteFileText(key)}, which is ignored.`,
  );
  const { snapshotFolder, ...rest } = state.values;
  if (snapshotFolder === undefined) return { values: rest, lines };
  const kept = keptFolder(snapshotFolder);
  if (kept !== undefined) return { values: { ...rest, snapshotFolder: kept }, lines };
  const replaced = `Askstage: ${at} sets snapshotFolder to ${quoteFileText(snapshotFolder)}, which leaves the project: the default is used instead.`;
  return { values: rest, lines: [...lines, replaced] };
};

/** The settings in effect from both files' states. */
export const mergeSettings = ({ user, project, paths }: FileStates): SettingsInEffect => {
  const fromProject = screened("project", project, paths);
  const fromUser = screened("user", user, paths);
  return {
    values: { ...CONFIGURATION_DEFAULTS, ...fromUser.values, ...fromProject.values },
    diagnostics: [...fromUser.lines, ...fromProject.lines],
  };
};
