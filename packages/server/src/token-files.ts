// The token override files' adapter of the session process: file I/O only (docs/DESIGN.md section 3;
// threat model T-14). The per-user file sits beside the configuration file, `tokens.json` in the
// user's `askstage` folder, and the project's in `.askstage/` under the real path of
// `CLAUDE_PROJECT_DIR`. A file is read at each connect, at most 64 KiB, and only its text goes to
// the look's own check; a file that cannot be used is named, never its content or its path.
// Nothing here writes a file or creates a folder, and nothing throws.
//
// The check itself is the look's `lookFrom`, which the entry point hands in: no unit of the server
// imports `@askstage/view`.

import { join } from "node:path";
import type { LookMessage } from "@askstage/contract";
import {
  ASKSTAGE_FOLDER,
  type LookChecked,
  type LookDiagnostic,
  lookMessage,
} from "@askstage/contract";
import { type ConfigIo, projectRootOf, readConfigFile, userConfigPath } from "./config-files.ts";
import type { Environment } from "./notifier/index.ts";

const TOKEN_FILE = "tokens.json";

/** The most a token file may hold, in bytes: a larger one is not read into the check. */
export const MAX_TOKEN_FILE_BYTES = 65_536;

/** The absolute path of each file, for the ones the environment names. */
export type TokenPaths = { readonly user?: string; readonly project?: string };

/**
 * Both files' paths, from the environment alone: the per-user file as the configuration's is
 * placed, and the project file under the real path of `CLAUDE_PROJECT_DIR`, none without it or
 * with a relative one.
 */
export const resolveTokenPaths = async (env: Environment): Promise<TokenPaths> => {
  const user = userConfigPath(env, TOKEN_FILE);
  const projectRoot = await projectRootOf(env);
  const project =
    projectRoot === undefined ? undefined : join(projectRoot, ASKSTAGE_FOLDER, TOKEN_FILE);
  return {
    ...(user === undefined ? {} : { user }),
    ...(project === undefined ? {} : { project }),
  };
};

/** The text of the files that may be checked, and what is said of those that may not. */
export type TokenTexts = {
  readonly user?: string;
  readonly project?: string;
  readonly problems: readonly Problem[];
};

type Source = LookDiagnostic["source"];

/** A diagnostic as the look's own are shaped: the value was dropped. */
export type Problem = LookDiagnostic & { readonly level: "ignored" };

const WHOLE = "so all of it was ignored.";
const TOO_LARGE = `The file is larger than 64 KiB, ${WHOLE}`;
const NOT_A_FILE = `This is not a regular file, ${WHOLE}`;
const UNREADABLE = `The file could not be read, ${WHOLE}`;
const WRITABLE = `Other users of this machine can write this file or its folder, ${WHOLE}`;

// Why a file that could not be read is ignored: its size, its kind, or nothing more to say.
const unreadableMessage = (code: string): string => {
  if (code === "EFBIG") return TOO_LARGE;
  return code === "EISDIR" || code === "ENOTFILE" ? NOT_A_FILE : UNREADABLE;
};

type One = { readonly text?: string; readonly problem?: Problem };

const ignored = (source: Source, message: string): Problem => ({
  level: "ignored",
  source,
  path: "",
  message,
});

const readOne = async (source: Source, path: string | undefined, io: ConfigIo): Promise<One> => {
  try {
    const read = await readConfigFile(path, io, MAX_TOKEN_FILE_BYTES);
    if (read.kind === "absent") return {};
    if (read.kind === "unreadable")
      return { problem: ignored(source, unreadableMessage(read.code)) };
    if (read.othersCanWrite) return { problem: ignored(source, WRITABLE) };
    return { text: read.text };
  } catch {
    return { problem: ignored(source, UNREADABLE) };
  }
};

/**
 * Reads both files. An absent file is nothing; one that is unreadable, is not a regular file, is
 * over 64 KiB or that others can write is ignored whole, with a diagnostic, the user's file's
 * first. Never throws.
 */
export const readTokenFiles = async (paths: TokenPaths, io: ConfigIo = {}): Promise<TokenTexts> => {
  const [user, project] = await Promise.all([
    readOne("user", paths.user, io),
    readOne("project", paths.project, io),
  ]);
  return {
    ...(user.text === undefined ? {} : { user: user.text }),
    ...(project.text === undefined ? {} : { project: project.text }),
    problems: [user.problem, project.problem].filter(
      (problem): problem is Problem => problem !== undefined,
    ),
  };
};

/** The look's check, as the entry point hands it in: `lookFrom` of `@askstage/view/look`. */
export type CheckTokens = (files: { user?: string; project?: string }) => LookChecked;

/**
 * What a board's connect asks for: the files read again, checked, and built into the message. The
 * paths are worked out at each call too, so a project folder made since the last connect counts.
 */
export const tokenLook =
  (env: Environment, check: CheckTokens, io: ConfigIo = {}) =>
  async (): Promise<LookMessage> => {
    const texts = await readTokenFiles(await resolveTokenPaths(env), io);
    const files = {
      ...(texts.user === undefined ? {} : { user: texts.user }),
      ...(texts.project === undefined ? {} : { project: texts.project }),
    };
    return lookMessage(check(files), texts.problems);
  };
