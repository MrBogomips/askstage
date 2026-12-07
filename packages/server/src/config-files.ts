// The configuration files' adapter of the session process entry point: file I/O only, for the
// `Config` port that ask-core declares.
// ask-core parses, validates, merges and applies every rule. It reads only the environment it is
// given, never `process.env`.

import { constants } from "node:fs";
import { open, realpath, stat } from "node:fs/promises";
import { dirname, isAbsolute, join, normalize, relative, resolve, sep } from "node:path";
import { ASKSTAGE_FOLDER } from "@askstage/contract";
import { errorCode } from "./file-errors.ts";
import type { Environment } from "./notifier/index.ts";
import { ensureProjectFolders, type FolderResult } from "./project-folders.ts";

/** The file's name, in the user's `askstage` folder and in the project's `.askstage/`. */
const CONFIG_FILE = "config.json";
const USER_FOLDER = "askstage";

/** The project file, relative to the session project root, as the panel shows it. */
export const PROJECT_CONFIG_FILE = `${ASKSTAGE_FOLDER}/${CONFIG_FILE}`;

export type ConfigPaths = {
  readonly user?: string;
  /** The real path of `CLAUDE_PROJECT_DIR`. */
  readonly projectRoot?: string;
  readonly project?: string;
};

const absolute = (value: string | undefined): string | undefined =>
  value !== undefined && isAbsolute(value) ? normalize(value) : undefined;

const mapDefined = (folder: string | undefined, child: string): string | undefined =>
  folder === undefined ? undefined : join(folder, child);

/**
 * The user file, from the environment alone: under `XDG_CONFIG_HOME` when it is absolute, else
 * under `$HOME/.config` when HOME is absolute, else none. A relative `XDG_CONFIG_HOME` is ignored,
 * as the XDG Base Directory specification says.
 */
export const userConfigPath = (
  env: Environment,
  file: string = CONFIG_FILE,
): string | undefined => {
  const base = absolute(env.XDG_CONFIG_HOME) ?? mapDefined(absolute(env.HOME), ".config");
  return base === undefined ? undefined : join(base, USER_FOLDER, file);
};

/**
 * The real path of `CLAUDE_PROJECT_DIR`, none without it or with a relative one. A folder that
 * cannot be resolved keeps its absolute path, so a file under it reads as absent.
 */
export const projectRootOf = async (env: Environment): Promise<string | undefined> => {
  const named = env.CLAUDE_PROJECT_DIR;
  if (named === undefined || !isAbsolute(named)) return undefined;
  return realpath(named).catch(() => resolve(named));
};

/**
 * Both files: the user file, and the project file under the real path of `CLAUDE_PROJECT_DIR`,
 * none without it or with a relative one. A project folder that cannot be resolved keeps its
 * absolute path, so its file reads as absent and creating its folders fails.
 */
export const resolveConfigPaths = async (env: Environment): Promise<ConfigPaths> => {
  const user = userConfigPath(env);
  const projectRoot = await projectRootOf(env);
  if (projectRoot === undefined) return user === undefined ? {} : { user };
  const project = join(projectRoot, PROJECT_CONFIG_FILE);
  return user === undefined ? { projectRoot, project } : { user, projectRoot, project };
};

/** The paths as the panel shows them: the user file with `~` for HOME, the project file relative. */
export const displayPaths = (env: Environment): { user?: string; project?: string } => {
  const user = userConfigPath(env);
  const home = absolute(env.HOME);
  const below = home === undefined || user === undefined ? undefined : relative(home, user);
  const shown =
    below !== undefined && !below.startsWith("..") && !isAbsolute(below) ? `~${sep}${below}` : user;
  const project = env.CLAUDE_PROJECT_DIR ? PROJECT_CONFIG_FILE : undefined;
  return {
    ...(shown === undefined ? {} : { user: shown }),
    ...(project === undefined ? {} : { project }),
  };
};

/** A file as read now: the shape of ask-core's `FileRead`. */
export type FileRead =
  | { readonly kind: "absent" }
  | { readonly kind: "read"; readonly text: string; readonly othersCanWrite: boolean }
  | { readonly kind: "unreadable"; readonly code: string };

/** What the reads take from a file's status. */
export type FileStatus = {
  readonly mode: number;
  readonly uid: number;
  readonly size: number;
  isFile(): boolean;
  isDirectory(): boolean;
};

/**
 * A file opened once. Everything the read learns about the file, its kind, size, owner and mode,
 * comes from this descriptor, never from its name: a name can be swapped between a check and the
 * open.
 */
export type OpenedFile = {
  /** The descriptor's own status (`fstat`). */
  stat(): Promise<FileStatus>;
  /** At most `limit` bytes from the start; fewer at the end of the file. */
  read(limit: number): Promise<Uint8Array>;
  close(): Promise<void>;
};

/** The file-system calls the adapter makes, injected in tests. */
export type ConfigFileSystem = {
  /** Follows symbolic links. Used for the folders, never for the file read. */
  readonly stat: (path: string) => Promise<FileStatus>;
  /** Opens for reading without ever blocking, so a named pipe or a device cannot stall the process. */
  readonly open: (path: string) => Promise<OpenedFile>;
  readonly realpath: (path: string) => Promise<string>;
};

/** The calls to replace, and the user's own ID, which `process.getuid` gives by default. */
export type ConfigIo = Partial<ConfigFileSystem> & { readonly uid?: number };

const CHUNK_BYTES = 65_536;

/**
 * Opens `path` read-only and non-blocking: with O_NONBLOCK, opening a FIFO returns at once instead
 * of waiting for a writer. The caller checks the kind on the descriptor before reading and closes it.
 */
export const openConfigFile = async (path: string): Promise<OpenedFile> => {
  const handle = await open(path, constants.O_RDONLY | constants.O_NONBLOCK);
  return {
    stat: () => handle.stat(),
    read: async (limit) => {
      const chunks: Buffer[] = [];
      let total = 0;
      while (total < limit) {
        const buffer = Buffer.allocUnsafe(Math.min(CHUNK_BYTES, limit - total));
        const { bytesRead } = await handle.read(buffer, 0, buffer.length, total);
        if (bytesRead === 0) break;
        chunks.push(buffer.subarray(0, bytesRead));
        total += bytesRead;
      }
      return Buffer.concat(chunks, total);
    },
    close: () => handle.close(),
  };
};

const NODE_FILE_SYSTEM: ConfigFileSystem = {
  stat,
  open: openConfigFile,
  realpath,
};

/** A configuration file is a few keys: anything larger is refused before it is read. */
export const MAX_CONFIG_BYTES = 1_048_576;

/** Group and world write. */
const WRITABLE_BY_OTHERS = 0o022;

const fileSystemOf = (io: ConfigIo): ConfigFileSystem => ({ ...NODE_FILE_SYSTEM, ...io });

/**
 * Whether another user can change the file: it, taken from its opened descriptor, or a folder
 * holding it is group- or world-writable, or another user owns either. For a symbolic link, the
 * link's folder and the target's count too. A status that cannot be read counts as writable, so an
 * `editor` from it is ignored (B4).
 */
const writableByOthers = async (
  path: string,
  opened: FileStatus,
  fs: ConfigFileSystem,
  uid: number,
): Promise<boolean> => {
  const others = (status: FileStatus): boolean =>
    (status.mode & WRITABLE_BY_OTHERS) !== 0 || status.uid !== uid;
  if (others(opened)) return true;
  try {
    const real = await fs.realpath(path);
    const folders = [...new Set([dirname(real), dirname(path)])];
    const statuses = await Promise.all(folders.map((each) => fs.stat(each)));
    return statuses.some(others);
  } catch {
    return true;
  }
};

const DECODER = new TextDecoder("utf-8", { ignoreBOM: true });

/**
 * Reads one configuration file, following a symbolic link: absent when nothing is there, the text
 * with whether others can write it, or unreadable with the error's code (T-14).
 * The file is opened once, without blocking, and every check is made on the opened descriptor: a
 * directory or any other non-file is unreadable (`EISDIR`, `ENOTFILE`) and is never read, and so is
 * one over `maxBytes` (`EFBIG`), by its size or by a read that finds more than `maxBytes`. At most
 * `maxBytes + 1` bytes are read, whatever the file becomes meanwhile. The descriptor is always
 * closed.
 */
export const readConfigFile = async (
  path: string | undefined,
  io: ConfigIo = {},
  maxBytes: number = MAX_CONFIG_BYTES,
): Promise<FileRead> => {
  if (path === undefined) return { kind: "absent" };
  const fs = fileSystemOf(io);
  try {
    const file = await fs.open(path);
    try {
      const status = await file.stat();
      if (status.isDirectory()) return { kind: "unreadable", code: "EISDIR" };
      if (!status.isFile()) return { kind: "unreadable", code: "ENOTFILE" };
      if (status.size > maxBytes) return { kind: "unreadable", code: "EFBIG" };
      const bytes = await file.read(maxBytes + 1);
      if (bytes.length > maxBytes) return { kind: "unreadable", code: "EFBIG" };
      const uid = io.uid ?? process.getuid?.() ?? -1;
      const othersCanWrite = await writableByOthers(path, status, fs, uid);
      return { kind: "read", text: DECODER.decode(bytes), othersCanWrite };
    } finally {
      await file.close().catch(() => undefined);
    }
  } catch (error) {
    const code = errorCode(error);
    return code === "ENOENT" ? { kind: "absent" } : { kind: "unreadable", code };
  }
};

export type ConfigFilesOptions = {
  readonly env: Environment;
  readonly fs?: ConfigIo;
};

/**
 * The adapter: both files' reads and the project folders, at paths resolved once.
 */
export type ConfigFiles = {
  userFile(): Promise<FileRead>;
  projectFile(): Promise<FileRead>;
  /** Creates `.askstage/` under the session project root, at the first accepted ask. */
  ensureProjectFolders(): Promise<FolderResult>;
  /** As the panel shows them. */
  readonly paths: { readonly user?: string; readonly project?: string };
};

export const configFiles = ({ env, fs = {} }: ConfigFilesOptions): ConfigFiles => {
  let resolved: Promise<ConfigPaths> | undefined;
  const paths = () => {
    resolved ??= resolveConfigPaths(env);
    return resolved;
  };
  return {
    userFile: async () => readConfigFile((await paths()).user, fs),
    projectFile: async () => readConfigFile((await paths()).project, fs),
    ensureProjectFolders: async () => ensureProjectFolders((await paths()).projectRoot),
    paths: displayPaths(env),
  };
};
