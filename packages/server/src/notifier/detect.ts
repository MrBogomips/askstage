// The board-detection rule as a pure function: whether a board can be shown on this machine and
// with which opener, in the rule's order. A remote host, then a container, then CI without
// `BROWSER` are unshowable; otherwise the first opener found: `BROWSER`, `open` on macOS, `wslview`
// or `explorer.exe` under WSL, `xdg-open` on Linux with a display. There is no container opt-in, so
// a container never shows a board. A detail names only variables, files and opener commands, never
// a value: it reaches the agent.

import type { UnavailableReason } from "@askstage/contract";

export type Environment = Readonly<Record<string, string | undefined>>;

export type DetectionInput = {
  /** `process.platform`. */
  readonly platform: string;
  readonly env: Environment;
  /** Whether a file exists; asked of the container marker files and of macOS's own opener. */
  readonly exists: (path: string) => boolean;
  /** The absolute executable file of a command on `PATH`'s absolute folders, or undefined. */
  readonly locate: (command: string) => string | undefined;
  /** The kernel's release (`os.release()`), read for Microsoft's mark; none reads as not WSL's. */
  readonly release?: string;
};

export type Detection =
  /**
   * `opener` is an absolute file, except an absolute `BROWSER`, which is the user's command as
   * written; a bare `BROWSER` is the absolute file `locate` found, and a relative path is refused.
   */
  | { readonly showable: true; readonly opener: string }
  | { readonly showable: false; readonly reason: UnavailableReason; readonly detail: string };

const REMOTE_VARIABLES = ["SSH_CONNECTION", "SSH_TTY", "CODESPACES"] as const;
const CONTAINER_FILES = ["/.dockerenv", "/run/.containerenv"] as const;
const CONTAINER_VARIABLES = ["REMOTE_CONTAINERS", "DEVCONTAINER"] as const;
const CI_VARIABLES = ["CI", "GITHUB_ACTIONS"] as const;
const WSL_VARIABLES = ["WSL_DISTRO_NAME", "WSL_INTEROP"] as const;
const DISPLAY_VARIABLES = ["DISPLAY", "WAYLAND_DISPLAY"] as const;
const WSL_OPENERS = ["wslview", "explorer.exe"] as const;

/** macOS's own opener, used when it is there whatever `PATH` says. */
export const MACOS_OPENER = "/usr/bin/open";

// An empty variable counts as unset.
const isSet = (env: Environment, name: string) => (env[name] ?? "") !== "";

// The mark WSL's kernel puts in its release (`5.15.167.4-microsoft-standard-WSL2`), whatever the case.
const WSL_KERNEL = /microsoft/i;

/**
 * Whether the machine is WSL's, where Linux runs under Windows: one of WSL's variables is set, or
 * on Linux the kernel's release names Microsoft. The kernel does not depend on the environment, so a
 * session started with a cleaned environment is still known (threat model, T-16).
 */
export const isWsl = (env: Environment, platform: string, release = ""): boolean =>
  WSL_VARIABLES.some((name) => isSet(env, name)) ||
  (platform === "linux" && WSL_KERNEL.test(release));

type Unshowable = Extract<Detection, { readonly showable: false }>;

const unshowable = (reason: UnavailableReason, detail: string): Unshowable => ({
  showable: false,
  reason,
  detail,
});

/**
 * Whether a board can be shown, and with which opener. The opener of the platform is an absolute
 * file, never a bare name (Issue #113, threat model T-15): `/usr/bin/open` on macOS when it exists,
 * else the one `locate` finds. `BROWSER` is the user's own command: that is an absolute path,
 * taken as written; a relative path is refused; a bare name is looked up as the platform's opener is (Issue #140), and a board cannot be
 * shown when it is not found.
 */
export const detect = ({ platform, env, exists, locate, release }: DetectionInput): Detection => {
  const set = (name: string) => isSet(env, name);
  const remote = REMOTE_VARIABLES.find(set);
  if (remote !== undefined) return unshowable("remote-host", `${remote} is set`);
  const marker = CONTAINER_FILES.find((file) => exists(file));
  if (marker !== undefined) return unshowable("container", `${marker} exists`);
  const container = CONTAINER_VARIABLES.find(set);
  if (container !== undefined) return unshowable("container", `${container} is set`);
  const browser = env.BROWSER ?? "";
  const ci = CI_VARIABLES.find(set);
  if (ci !== undefined && browser === "") {
    return unshowable("ci", `${ci} is set and BROWSER is not`);
  }
  // `BROWSER` is one command, never split: a path as written, a bare name as the file found.
  if (browser !== "") {
    if (browser.startsWith("/")) return { showable: true, opener: browser };
    if (browser.includes("/")) {
      // The opener starts in `/`, so a relative path would not mean what the user wrote.
      return unshowable(
        "no-browser",
        "BROWSER names a relative path; give its full path or a name on PATH",
      );
    }
    const file = locate(browser);
    return file === undefined
      ? unshowable("no-browser", "the command BROWSER names is not on PATH")
      : { showable: true, opener: file };
  }
  if (platform === "darwin") {
    const open = exists(MACOS_OPENER) ? MACOS_OPENER : locate("open");
    return open === undefined
      ? unshowable("no-browser", "BROWSER is not set and open is not on PATH")
      : { showable: true, opener: open };
  }
  if (platform !== "linux") {
    return unshowable("no-browser", `BROWSER is not set and ${platform} has no opener`);
  }
  if (isWsl(env, platform, release)) {
    for (const command of WSL_OPENERS) {
      const file = locate(command);
      if (file !== undefined) return { showable: true, opener: file };
    }
  }
  if (!DISPLAY_VARIABLES.some(set)) {
    return unshowable(
      "no-browser",
      "BROWSER is not set, and xdg-open needs DISPLAY or WAYLAND_DISPLAY, neither of which is set",
    );
  }
  const xdg = locate("xdg-open");
  return xdg === undefined
    ? unshowable("no-browser", "BROWSER is not set and xdg-open is not on PATH")
    : { showable: true, opener: xdg };
};

/** What `detectDocumentOpener` reads of the machine. */
export type DocumentDetectionInput = {
  /** `process.platform`. */
  readonly platform: string;
  readonly env: Environment;
  /** Whether a file exists; asked of the container marker files and of macOS's own opener. */
  readonly exists: (path: string) => boolean;
  /** The absolute executable file of a command on `PATH`'s absolute folders, or undefined. */
  readonly locate: (command: string) => string | undefined;
  /** The kernel's release (`os.release()`), read for Microsoft's mark; none reads as not WSL's. */
  readonly release?: string;
};

/** The opener the platform has: the program that starts the application for a file. */
export type DocumentOpenerKind = "open" | "xdg-open" | "wslview";

export type DocumentDetection =
  /** `opener` is an absolute file: the opener is never started by a bare name. */
  | { readonly showable: true; readonly opener: string; readonly kind: DocumentOpenerKind }
  | { readonly showable: false; readonly reason: UnavailableReason; readonly detail: string };

/**
 * Whether the system can open a file for the user, and with which opener (threat model, T-16): the
 * same checks as `detect` for a remote host, a container, CI and a display, but the platform's own
 * opener only (`open` on macOS, `wslview` under WSL, `xdg-open` on Linux with a display), never
 * `BROWSER`, which names a browser and not an application for a file, and never `explorer.exe`.
 * CI has none whatever `BROWSER` says. The opener is an absolute file: `/usr/bin/open` on macOS
 * when it exists, else the one found in an absolute folder of `PATH`; a relative folder of `PATH`
 * is never looked in. A detail names only variables, files and opener commands.
 */
export const detectDocumentOpener = ({
  platform,
  env,
  exists,
  locate,
  release,
}: DocumentDetectionInput): DocumentDetection => {
  const set = (name: string) => isSet(env, name);
  const remote = REMOTE_VARIABLES.find(set);
  if (remote !== undefined) return unshowable("remote-host", `${remote} is set`);
  const marker = CONTAINER_FILES.find((file) => exists(file));
  if (marker !== undefined) return unshowable("container", `${marker} exists`);
  const container = CONTAINER_VARIABLES.find(set);
  if (container !== undefined) return unshowable("container", `${container} is set`);
  const ci = CI_VARIABLES.find(set);
  if (ci !== undefined) return unshowable("ci", `${ci} is set`);
  const found = (command: DocumentOpenerKind, file: string | undefined): DocumentDetection =>
    file === undefined
      ? unshowable("no-browser", `${command} is not on PATH`)
      : { showable: true, opener: file, kind: command };
  if (platform === "darwin") {
    return found("open", exists(MACOS_OPENER) ? MACOS_OPENER : locate("open"));
  }
  if (platform !== "linux") return unshowable("no-browser", `${platform} has no opener`);
  const wslview = isWsl(env, platform, release) ? locate("wslview") : undefined;
  if (wslview !== undefined) return found("wslview", wslview);
  if (!DISPLAY_VARIABLES.some(set)) {
    return unshowable(
      "no-browser",
      "xdg-open needs DISPLAY or WAYLAND_DISPLAY, neither of which is set",
    );
  }
  return found("xdg-open", locate("xdg-open"));
};
