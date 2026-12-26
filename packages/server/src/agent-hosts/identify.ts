// Which agent host started this session process, and what each of its calls says: Codex and
// Antigravity name themselves in the protocol's client information, name the conversation in every
// call's `_meta`, and tell the project's folder, Codex in the call and Antigravity as an MCP root.
// What a call says is data: a field of another shape is read as absent.

import { realpathSync, statSync } from "node:fs";
import { isAbsolute } from "node:path";
import { fileURLToPath } from "node:url";

/** The hosts AskStage wakes by itself. Claude Code has its hooks and its mod. */
export type HostKind = "codex" | "antigravity";

const CLIENT_NAMES: Readonly<Record<string, HostKind>> = {
  "codex-mcp-client": "codex",
  "antigravity-client": "antigravity",
};

export type Meta = Readonly<Record<string, unknown>>;

/** The capability that makes Codex tell the session's working folder with each call. */
export const CODEX_FOLDER_CAPABILITY = "codex/sandbox-state-meta";
const CODEX_LAUNCHER = "codex/sandbox-launcher";
// A thread ID reaches a command line as an argument: only a UUID does.
const UUID = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

const recordOf = (value: unknown): Meta | undefined =>
  typeof value === "object" && value !== null && !Array.isArray(value)
    ? (value as Meta)
    : undefined;

/** The host a client's name says, or undefined for Claude Code and any other client. */
export const hostOf = (clientName: unknown): HostKind | undefined =>
  typeof clientName === "string" && Object.hasOwn(CLIENT_NAMES, clientName)
    ? CLIENT_NAMES[clientName]
    : undefined;

/** The Codex thread a call was made from. */
export const codexThread = (meta: Meta | undefined): string | undefined => {
  const id = meta?.threadId;
  return typeof id === "string" && UUID.test(id) ? id : undefined;
};

/** The Codex program that made the call, as an absolute path. */
export const codexProgram = (meta: Meta | undefined): string | undefined => {
  const path = recordOf(meta?.[CODEX_LAUNCHER])?.codexExecutable;
  return typeof path === "string" && isAbsolute(path) ? path : undefined;
};

/** The real path of the folder a `file:` address names; undefined when it is no folder here. */
export const folderOf = (address: unknown): string | undefined => {
  if (typeof address !== "string" || !address.startsWith("file:")) return undefined;
  try {
    const real = realpathSync(fileURLToPath(address));
    return statSync(real).isDirectory() ? real : undefined;
  } catch {
    return undefined;
  }
};

/** The folder a Codex session works in, as the call says it. */
export const codexFolder = (meta: Meta | undefined): string | undefined =>
  folderOf(recordOf(meta?.[CODEX_FOLDER_CAPABILITY])?.sandboxCwd);

/** The first folder of a `roots/list` answer: the workspace an Antigravity session was opened on. */
export const rootFolder = (answer: unknown): string | undefined => {
  const roots = recordOf(answer)?.roots;
  return Array.isArray(roots) ? folderOf(recordOf(roots[0])?.uri) : undefined;
};
