// notifier: whether a board can be shown, bringing a new board to the user's browser, and a new
// ask's system notification (`notices.ts`). It imports only ask-core and the contract. The opener
// starts with an argument vector, never through a shell: the link reaches it as one argument,
// whatever it holds. It receives the board's launch link, never the board's link, whose token any
// local account could read in the process's arguments.

import { spawn as spawnProcess } from "node:child_process";
import { statSync } from "node:fs";
import type { BoardShowing } from "../core/index.ts";
import { type Detection, detect, type Environment } from "./detect.ts";
import { childPathOf, locateOnPath } from "./on-path.ts";

export {
  type Detection,
  type DetectionInput,
  type DocumentDetection,
  type DocumentDetectionInput,
  type DocumentOpenerKind,
  detect,
  detectDocumentOpener,
  type Environment,
  MACOS_OPENER,
} from "./detect.ts";
export {
  createDocumentOpener,
  type DocumentOpener,
  type DocumentOpenerOptions,
  type DocumentOpening,
  type DocumentSpawn,
  type DocumentStarted,
  OPENER_WATCH_MS,
  OPENING_GAP_MS,
} from "./document-open.ts";
export { type NoticeText, noticeText } from "./notice-text.ts";
export {
  createNotices,
  type NoticeProcess,
  type NoticeSpawn,
  type NoticesOptions,
  OSASCRIPT_SCRIPT,
  type SystemNotices,
} from "./notices.ts";
export { childPathOf, findOnPath, locateOnPath, programOutside } from "./on-path.ts";

/** The part of a started process the opener uses. */
export type Started = {
  on(event: "error", listener: (error: Error) => void): unknown;
  unref(): unknown;
};

/** `child_process.spawn`, narrowed to what the opener passes. */
export type Spawn = (
  command: string,
  args: readonly string[],
  options: {
    shell: false;
    detached: true;
    stdio: "ignore";
    env: Readonly<Record<string, string>>;
    cwd: string;
  },
) => Started;

export type NotifierOptions = {
  /** `process.platform`. */
  readonly platform: string;
  readonly env: Environment;
  /** Where a failed start goes: the opener never throws. */
  readonly report: (error: unknown) => void;
  /**
   * The launch link for a board's link: what the opener receives in its place, since a process's
   * arguments can be read by other local accounts and the board's link holds its token. None when
   * the board's link names no board, and then nothing starts.
   */
  readonly launch: (link: string) => string | undefined;
  readonly exists?: (path: string) => boolean;
  /** The absolute executable file of a command on `PATH`'s absolute folders; `locateOnPath` by default. */
  readonly locate?: (command: string) => string | undefined;
  /** The project's root: a program of the project is never taken for the opener (T-15, T-16). */
  readonly projectRoot?: string;
  /** The kernel's release (`os.release()`): WSL's names Microsoft. None reads as not WSL's. */
  readonly release?: string;
  readonly spawn?: Spawn;
};

/** No opener could start: no board can be shown at the moment of opening. */
export class NoBoardOpenerError extends Error {
  override readonly name = "NoBoardOpenerError";
  readonly code = "NO_BOARD_OPENER";
}

/** The board host made no launch link for the board's link: nothing starts. */
export class NoLaunchLinkError extends Error {
  override readonly name = "NoLaunchLinkError";
  readonly code = "NO_LAUNCH_LINK";
}

/** The opener's working folder: never the project, where a bare name or `.` could be the agent's. */
const CHILD_CWD = "/";

// The session's environment for the opener's child, with a `PATH` of only the absolute folders
// outside the project: `xdg-open` and `wslview` are scripts that start helpers by bare name (T-15).
const childEnvironment = (env: Environment, projectRoot: string | undefined) => {
  const kept: Record<string, string> = {};
  for (const [name, value] of Object.entries(env)) {
    if (value !== undefined) kept[name] = value;
  }
  kept.PATH = childPathOf(env, projectRoot);
  return kept;
};

const fileExists = (path: string): boolean => {
  try {
    statSync(path);
    return true;
  } catch {
    return false;
  }
};

// Node's `spawn`, narrowed to the opener's use. The assertion is for the test program, which loads
// two versions of Node's types whose merged `ChildProcess` loses its event methods.
const systemSpawn = spawnProcess as unknown as Spawn;

/** The `BoardShowing` port over this machine's environment. */
export const createNotifier = (options: NotifierOptions): BoardShowing => {
  const spawn = options.spawn ?? systemSpawn;
  const detection = (): Detection =>
    detect({
      platform: options.platform,
      env: options.env,
      exists: options.exists ?? fileExists,
      locate: options.locate ?? locateOnPath(options.env, options.projectRoot),
      ...(options.release === undefined ? {} : { release: options.release }),
    });
  return {
    check: async () => {
      const found = detection();
      return found.showable ? { showable: true } : found;
    },
    open: (link) => {
      try {
        const found = detection();
        if (!found.showable) throw new NoBoardOpenerError(found.detail);
        const target = options.launch(link);
        if (target === undefined) throw new NoLaunchLinkError("the board host made no launch link");
        const started = spawn(found.opener, [target], {
          shell: false,
          detached: true,
          stdio: "ignore",
          env: childEnvironment(options.env, options.projectRoot),
          cwd: CHILD_CWD,
        });
        started.on("error", (error) => options.report(error));
        started.unref();
      } catch (error) {
        options.report(error);
      }
    },
  };
};
