// The settings in effect: each key from the project file, else the user file, else its default,
// with the lines the session says once on stderr about what it did not apply.

import {
  CONFIGURATION_DEFAULTS,
  type ConfigurationValues,
  checkLan,
  escapeFileText,
  type FileProblem,
  type LanAccess,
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

// LAN access is the user's alone: a project file can be written by an agent or shipped by a
// repository, so its `lan` never counts. A user value that cannot be one listening address leaves
// LAN access off, and the line names it, quoted.
const lanScreened = (
  name: FileName,
  at: string,
  lan: LanAccess | undefined,
): { readonly values: { readonly lan?: LanAccess }; readonly lines: readonly string[] } => {
  if (lan === undefined) return { values: {}, lines: [] };
  if (name === "project") {
    return {
      values: {},
      lines: [
        `AskStage: ${at} sets lan, which only the user file may set (a project file can be written by an agent or shipped by a repository): it is ignored.`,
      ],
    };
  }
  const checked = checkLan(lan);
  if (checked.ok) return { values: { lan }, lines: [] };
  const shown = quoteFileText(JSON.stringify(lan));
  return {
    values: {},
    lines: [`AskStage: ${at} sets lan to ${shown}, but ${checked.why}: LAN access stays off.`],
  };
};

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
        `AskStage: ${at} is not applied: ${problemText(state.problem)}; none of its keys count.`,
      ],
    };
  }
  const lines = state.unknown.map(
    (key) => `AskStage: ${at} holds the unknown key ${quoteFileText(key)}, which is ignored.`,
  );
  const { snapshotFolder, lan, ...rest } = state.values;
  const asked = lanScreened(name, at, lan);
  const folded = { values: { ...rest, ...asked.values }, lines: [...lines, ...asked.lines] };
  if (snapshotFolder === undefined) return folded;
  const kept = keptFolder(snapshotFolder);
  if (kept !== undefined) {
    return { ...folded, values: { ...folded.values, snapshotFolder: kept } };
  }
  const replaced = `AskStage: ${at} sets snapshotFolder to ${quoteFileText(snapshotFolder)}, which leaves the project: the default is used instead.`;
  return { ...folded, lines: [...folded.lines, replaced] };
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
