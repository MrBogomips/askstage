// Opening a linked file in the application the system has for it (page contract, section 3.1;
// threat model T-16). The opener is the platform's own (`detectDocumentOpener`), never `BROWSER`,
// and it is started by an absolute file, never by a bare name through `PATH`; it starts with an
// argument vector holding one absolute path and no shell, so the name reaches it as one argument
// whatever it holds, and an absolute path never reads as an option; its environment is the
// session's without `BROWSER`, which `xdg-open` would hand the file to, and with a `PATH` of only
// the absolute folders outside the project, and the working folder `/`, since `xdg-open` and
// `wslview` are scripts that start helpers by bare name. Under WSL, whichever opener
// is found (`wslview` is a script that turns the path into a Windows one and gives it to
// PowerShell, and `xdg-open` there may do the like), a Windows program reads the name and some of
// its characters: the opener is handed only a path of letters, marks, digits, spaces, dots,
// hyphens, underscores and slashes, and a path with another character is refused before anything
// starts. One opening is in
// progress at a time and the next waits a second after the last, whoever asks: the excess is
// refused, never queued. An opener that fails within two seconds is a failure the user is told of;
// one still running then has been asked, and what the application does is the system's.
//
// Showing a saved session picture (Issue #92; threat model, T-14) is the same opener with other
// arguments, under every rule above and the same one-at-a-time and one-second count as the links'
// openings: on macOS `-R` and the picture's absolute path, which selects it in Finder and runs
// nothing; on Linux the picture's folder, never the picture, so that no viewer is chosen for it.
// Under WSL and where no opener is found it is not offered (`revealAs` is undefined) and refused.

import { spawn as spawnProcess } from "node:child_process";
import { statSync } from "node:fs";
import { dirname, isAbsolute } from "node:path";
import type { RevealAs } from "@askstage/contract";
import type { Clock } from "../core/index.ts";
import {
  type DocumentDetection,
  type DocumentDetectionInput,
  detectDocumentOpener,
  type Environment,
  isWsl,
} from "./detect.ts";
import { childPathOf, locateOnPath } from "./on-path.ts";

/** How an opening ended, for the user's board. */
export type DocumentOpening =
  /** The system was asked: the opener exited well, or was still running after two seconds. */
  | "asked"
  /** The opener could not be started, or exited with a failure within two seconds. */
  | "failed"
  /** Nothing on this machine can open a file for AskStage. */
  | "no-opener"
  /** Another opening is in progress, or came less than a second ago. */
  | "busy"
  /** The path is not absolute: nothing starts. */
  | "not-absolute"
  /** The opener cannot be handed a character of the path (under WSL): nothing starts. */
  | "link-name";

/** The part of a started process the opener uses. */
export type DocumentStarted = {
  on(event: "error", listener: (error: Error) => void): unknown;
  on(event: "exit", listener: (code: number | null, signal: string | null) => void): unknown;
  unref(): unknown;
};

/** `child_process.spawn`, narrowed to what the opener passes. */
export type DocumentSpawn = (
  command: string,
  args: readonly string[],
  options: {
    shell: false;
    detached: true;
    stdio: "ignore";
    env: Readonly<Record<string, string>>;
    cwd: string;
  },
) => DocumentStarted;

export type DocumentOpener = {
  /** Asks the system to open the file at an absolute path; never throws. */
  open(path: string): Promise<DocumentOpening>;
  /**
   * How a saved picture is shown on this machine, or undefined where it is not offered: `file`
   * selects it in Finder (macOS), `folder` opens its folder (Linux with a desktop opener); never
   * under WSL. Read each time, like the opener itself.
   */
  revealAs(): RevealAs | undefined;
  /**
   * Shows the picture at an absolute path in the file manager, in the way `revealAs` says; never
   * throws. Refused as `no-opener` where `revealAs` is undefined. Shares `open`'s one opening at a
   * time and its second between openings.
   */
  reveal(path: string): Promise<DocumentOpening>;
};

export type DocumentOpenerOptions = {
  /** `process.platform`. */
  readonly platform: string;
  readonly env: Environment;
  /** Where a failed start goes. */
  readonly report: (error: unknown) => void;
  /** Where a failed showing of a saved picture goes (Issue #92); `report` when not given. */
  readonly reportReveal?: (error: unknown) => void;
  /** The core's clock: the two seconds an opener is watched and the second between openings. */
  readonly clock: Clock;
  readonly exists?: DocumentDetectionInput["exists"];
  /** The absolute file of a command on `PATH`'s absolute folders; the session's own by default. */
  readonly locate?: DocumentDetectionInput["locate"];
  /** The project's folder: no program inside it, a symbolic link into it included, is the opener. */
  readonly projectRoot?: string;
  /** The kernel's release (`os.release()`): WSL's names Microsoft. None reads as not WSL's. */
  readonly release?: string;
  readonly spawn?: DocumentSpawn;
};

/** How long a started opener is watched for a failure. */
export const OPENER_WATCH_MS = 2_000;

/** How long after the last opening the next is admitted. */
export const OPENING_GAP_MS = 1_000;

const fileExists = (path: string): boolean => {
  try {
    statSync(path);
    return true;
  } catch {
    return false;
  }
};

// What `wslview` is handed: letters, marks and digits of any script, a space, `.`, `_`, `-` and `/`.
// PowerShell reads `$`, a backtick and typographic quotation marks inside a quoted name, and an
// older `wslview` went through `cmd.exe`, which reads `%`, `^` and `&`: none of them is let by.
const WSLVIEW_PATH = /^[\p{L}\p{M}\p{N} ._\-/]+$/u;

/**
 * The session's environment for the opener's child: every variable that is set, but `BROWSER`, with
 * a `PATH` of only the absolute folders outside the project (`childPathOf`).
 */
const childEnvironment = (env: Environment, projectRoot: string | undefined) => {
  const kept: Record<string, string> = {};
  for (const [name, value] of Object.entries(env)) {
    if (name !== "BROWSER" && value !== undefined) kept[name] = value;
  }
  kept.PATH = childPathOf(env, projectRoot);
  return kept;
};

/** The child's working folder: never the project, where a bare name or `.` could be the agent's. */
const CHILD_CWD = "/";

/** The opener's failure, for the diagnostics: its exit, with no path in it. */
class OpenerFailedError extends Error {
  override readonly name = "OpenerFailedError";
  readonly code = "OPENER_FAILED";
}

// Node's `spawn`, narrowed to the opener's use (see the browser opener, `index.ts`).
const systemSpawn = spawnProcess as unknown as DocumentSpawn;

/** The system's opener over this machine's environment. */
export const createDocumentOpener = (options: DocumentOpenerOptions): DocumentOpener => {
  const { clock } = options;
  const run = options.spawn ?? systemSpawn;
  let busy = false;
  let free = Number.NEGATIVE_INFINITY;
  const detection = (): DocumentDetection =>
    detectDocumentOpener({
      platform: options.platform,
      env: options.env,
      exists: options.exists ?? fileExists,
      locate: options.locate ?? locateOnPath(options.env, options.projectRoot),
      ...(options.release === undefined ? {} : { release: options.release }),
    });

  // One opening, watched for two seconds. It settles once: a late exit of an opener that was
  // already answered for, or of an earlier opening, changes nothing.
  const start = (
    command: string,
    args: readonly string[],
    report: (error: unknown) => void,
  ): Promise<DocumentOpening> =>
    new Promise<DocumentOpening>((resolve) => {
      let settled = false;
      let cancel = () => {};
      const finish = (outcome: DocumentOpening, error?: unknown) => {
        if (settled) return;
        settled = true;
        busy = false;
        free = clock.now() + OPENING_GAP_MS;
        cancel();
        if (error !== undefined) report(error);
        resolve(outcome);
      };
      try {
        const started = run(command, args, {
          shell: false,
          detached: true,
          stdio: "ignore",
          env: childEnvironment(options.env, options.projectRoot),
          cwd: CHILD_CWD,
        });
        started.on("error", (error) => finish("failed", error));
        started.on("exit", (code, signal) =>
          code === 0
            ? finish("asked")
            : finish("failed", new OpenerFailedError(`the opener exited with ${code ?? signal}`)),
        );
        started.unref();
        if (!settled) cancel = clock.after(OPENER_WATCH_MS, () => finish("asked"));
      } catch (error) {
        finish("failed", error);
      }
    });

  // How a picture is shown with what the detection found; WSL's openers read a Windows name.
  const revealing = (): { readonly opener: string; readonly as: RevealAs } | undefined => {
    const found = detection();
    if (!found.showable || isWsl(options.env, options.platform, options.release)) return undefined;
    if (found.kind === "open") return { opener: found.opener, as: "file" };
    return found.kind === "xdg-open" ? { opener: found.opener, as: "folder" } : undefined;
  };

  return {
    revealAs: () => revealing()?.as,
    reveal: async (path) => {
      if (!isAbsolute(path)) return "not-absolute";
      const plan = revealing();
      if (plan === undefined) return "no-opener";
      if (busy || clock.now() < free) return "busy";
      busy = true;
      return start(
        plan.opener,
        plan.as === "file" ? ["-R", path] : [dirname(path)],
        options.reportReveal ?? options.report,
      );
    },
    open: async (path) => {
      if (!isAbsolute(path)) return "not-absolute";
      const found = detection();
      if (!found.showable) return "no-opener";
      // Under WSL `xdg-open` too may hand the name to a Windows program.
      if (
        (found.kind === "wslview" || isWsl(options.env, options.platform, options.release)) &&
        !WSLVIEW_PATH.test(path)
      ) {
        return "link-name";
      }
      if (busy || clock.now() < free) return "busy";
      busy = true;
      return start(found.opener, [path], options.report);
    },
  };
};
