// The configuration's port: the session process's adapter reads the two files' bytes, and ask-core
// parses, validates, merges and applies every rule, calling no Node API.

/** One configuration file, as the adapter found it. */
export type FileRead =
  | { readonly kind: "absent" }
  | { readonly kind: "read"; readonly text: string }
  /** `code` is the system's error code, such as `EACCES` or `EISDIR`. */
  | { readonly kind: "unreadable"; readonly code: string };

export type FolderResult =
  /** What this call created, relative to the project root. */
  | { readonly kind: "ready"; readonly created: readonly string[] }
  /** No session project root: nothing is created. */
  | { readonly kind: "no-project" }
  | { readonly kind: "failed"; readonly path: string; readonly code: string };

export type Config = {
  /** The user file, read now. */
  userFile(): Promise<FileRead>;
  /** The project file, read now; absent without a session project root. */
  projectFile(): Promise<FileRead>;
  /** Creates `.askstage/` under the session project root, at the first accepted ask. */
  ensureProjectFolders(): Promise<FolderResult>;
  /** The files' paths, for diagnostics. */
  readonly paths: { readonly user?: string; readonly project?: string };
};
