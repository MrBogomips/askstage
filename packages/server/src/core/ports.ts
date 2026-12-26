// The ports ask-core declares and the adapters implement. ask-core stays runtime-neutral:
// everything that touches the machine comes through these.

import type { UnavailableReason } from "@askstage/contract";
import type { Config } from "./config/ports.ts";
import type { PreferenceStorage } from "./preferences/keeper.ts";
import type { AgentRecords, Diagnose, HeaderPorts, Notices } from "./push/ports.ts";
import type { SnapshotPorts } from "./snapshot/writer.ts";

/**
 * `board-host`: the link of an ask's board, which opens the board listener on first use.
 * It rejects with a `BoardSetupError` when this installation cannot serve a board at all.
 */
export type BoardAddress = {
  link(askId: string): Promise<string>;
};

/**
 * No board can be served until AskStage itself is rebuilt or reinstalled: sending the ask again
 * changes nothing. The adapter that finds it subclasses it; its `code` is for diagnostics, and its
 * message, which may name files, is not.
 */
export class BoardSetupError extends Error {
  override readonly name: string = "BoardSetupError";
  readonly code: string;
  constructor(code: string, message: string, options?: ErrorOptions) {
    super(message, options);
    this.code = code;
  }
}

/** Whether a board can be shown, by the board-detection rule, and why not. */
export type Showing =
  | { readonly showable: true }
  | {
      readonly showable: false;
      readonly reason: UnavailableReason;
      /** What the rule saw, such as "SSH_CONNECTION is set"; names no agent content. */
      readonly detail: string;
    };

/** `notifier`: whether a board can be shown, and opening one in the browser. */
export type BoardShowing = {
  check(): Promise<Showing>;
  /** Starts the browser opener and returns at once; it never throws for a failed start. */
  open(link: string): void;
};

/** The session entry point: who answers when the ask names no expected user. */
export type Identity = {
  /** The git user name of the session project, if it has one. */
  gitUserName(): Promise<string | undefined>;
  /** The operating system's login name. */
  loginName(): Promise<string | undefined>;
};

/** Random bytes, for the epoch. */
export type Randomness = {
  bytes(count: number): Uint8Array;
};

/** Where ask-core reports a failure it cannot hand to a caller, such as a listener that threw. */
export type Report = (error: unknown) => void;

/**
 * The session process's clock: the core's time, which the answers the agent records and its
 * replies carry, the grace timer and, with push delivery, the background threshold of the agent
 * status. The session entry point implements it with `Date` and `setTimeout`, so ask-core stays
 * runtime-neutral.
 */
export type Clock = {
  /** Milliseconds since the Unix epoch. */
  now(): number;
  /** Runs `run` once after `ms` milliseconds; the returned function cancels it. */
  after(ms: number, run: () => void): () => void;
};

/** Why a page file could not be read; the refusal says nothing about what a link points to. */
export type PageFileRefusal =
  | "invalid-path"
  | "not-found"
  | "not-a-file"
  | "too-large"
  | "not-text";

export type PageFileRead =
  | { readonly ok: true; readonly bytes: Uint8Array }
  /**
   * `changing` marks a `not-a-file` that is no problem of links: the file kept changing while it
   * was read, or its change time is ahead of the clock (Issue #128). The reason stays the same.
   */
  | { readonly ok: false; readonly reason: PageFileRefusal; readonly changing?: true };

/**
 * The page files an ask or an update declares, read once, when they are declared, confined to the
 * project's pages folder. The session entry point implements it; ask-core never touches a file.
 * `read` is synchronous so that an update reads and applies with nothing in between; a page that
 * was written a moment ago must be waited for, and that wait is `prepare`'s, made before.
 */
export type PageFiles = {
  read(file: string): PageFileRead;
  /**
   * The same files for one call of `ask` or `update`: `prepare` reads the files the call names and
   * waits, without stopping the process, for a page that was written a moment ago (one wait for
   * the call; no other call's reads take part), and the call's `read` then answers from what it
   * read. Without it, the port's own `read` is used, which never waits.
   */
  forCall?(): PageFiles;
  prepare?(files: readonly string[]): Promise<void>;
};

/**
 * Why the file a link names cannot be taken, for the declaration or for a request of the shell. A
 * refusal says nothing about what a symbolic link on the path points to: a link, a folder, a second
 * name and anything the open refuses are all `not-a-file`.
 */
export type LinkFileRefusal = "invalid-path" | "not-found" | "not-a-file";

/** What the declaration's look at a link's file saw: nothing of it is read. */
export type LinkFileCheck =
  | { readonly ok: true }
  | { readonly ok: false; readonly reason: LinkFileRefusal };

/**
 * The link files' check, which ask-core runs when an `ask` or an `update` declares a link to a file:
 * the project's file, opened with no symbolic link followed at any position, a regular file with
 * one name. Synchronous, as `PageFiles` is, so that an update checks and applies with nothing in
 * between. The session entry point implements it; ask-core never touches a file.
 */
export type LinkChecks = {
  check(file: string): LinkFileCheck;
};

/** Why the text of a linked file cannot be read: the check's reasons, and the two of its size and type. */
export type LinkReadRefusal = LinkFileRefusal | "too-large" | "not-text";

/**
 * The file's text as it is now, read through the same open as the check, and the bytes it took, or
 * why not.
 */
export type LinkFileRead =
  | { readonly ok: true; readonly text: string; readonly bytes: number }
  /** `changing`: the file kept changing while it was read, as `PageFileRead`'s. */
  | { readonly ok: false; readonly reason: LinkReadRefusal; readonly changing?: true };

/** The bytes of a linked file as they are now, for a picture; no check that they are text. */
export type LinkFileBytes =
  | { readonly ok: true; readonly bytes: Uint8Array }
  | {
      readonly ok: false;
      readonly reason: LinkFileRefusal | "too-large";
      readonly changing?: true;
    };

/**
 * The absolute path the system's opener is given, after the check made again, or why not. A file of
 * an Apple iWork type is also held to be one: it starts with the ZIP signature, else `not-iwork`
 * (Issue #196).
 */
export type LinkFilePath =
  | { readonly ok: true; readonly path: string }
  | { readonly ok: false; readonly reason: LinkFileRefusal | "not-iwork" };

/**
 * What the board host asks of the link files when the user acts on a link: the text for the
 * Markdown view, the bytes of a picture and the path for the opener. Both look at the file again at that moment.
 */
export type LinkFileAccess = {
  /**
   * Asynchronous: a file changed a moment ago is waited for, without stopping the process (Issue
   * #127).
   */
  read(file: string): Promise<LinkFileRead>;
  /**
   * The file's bytes as they are now, at most `limit`, by the same rules and the same open as
   * `read` but with no check that they are UTF-8 (board protocol 1.4: a picture).
   */
  readBytes(file: string, limit: number): Promise<LinkFileBytes>;
  absolutePath(file: string): LinkFilePath;
  /**
   * The same files for one request of the shell: the reads of the request (the documents on its
   * walk, then the picture) share one wait for a file changed a moment ago, and no other request's
   * reads take part. Without it, each read has a wait of its own.
   */
  forRequest?(): LinkFileAccess;
};

/** All three: what the entry point makes, and hands to ask-core and to board-host in their parts. */
export type LinkFiles = LinkChecks & LinkFileAccess;

export type CorePorts = {
  readonly address: BoardAddress;
  /** The page files' reader. */
  readonly pages: PageFiles;
  /** The link files' check; without it (no project root), a link to a file is refused. */
  readonly links?: LinkChecks;
  readonly showing: BoardShowing;
  readonly identity: Identity;
  readonly randomness: Randomness;
  readonly report: Report;
  /** The core's time and the grace timer. */
  readonly clock: Clock;
  /** Push delivery's record table and notifier; without them every ask is unchecked. */
  readonly records?: AgentRecords;
  readonly notices?: Notices;
  /** Push delivery's diagnostics that are not failures; without it, none is written. */
  readonly diagnose?: Diagnose;
  /** The client is known not to be Claude Code, whose version is then no concern. */
  readonly anyClient?: boolean;
  /** The context header's threshold, run on `clock`. */
  readonly header?: HeaderPorts;

  /**
   * The Snapshot writer and the origin row's project folder;
   * without them no Snapshot is written, as in a session without a project root.
   */
  readonly snapshots?: SnapshotPorts;
  /** The configuration files; without it every key takes its default. */
  readonly config?: Config;
  /** The preferences file; without it the preferences live in memory for the session. */
  readonly preferences?: PreferenceStorage;
};
