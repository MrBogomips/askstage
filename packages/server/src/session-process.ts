// The session process as the entry point composes it: ask-core, holding board-host's address, the
// notifier's showing, this machine's identity and the system clock, served over stdio by
// mcp-tools, whose shutdown closes the board host. Building it touches nothing: the board listener
// opens at the first ask. board-host and mcp-tools each hear ask-core's events through its one
// subscription. Push delivery joins through `composePush`: its ports, the session project for
// board-host's context header, the local API started at the first request other than
// `server/discover`, and its close beside the board host's. The configuration joins as ask-core's
// `Config` port over the two files; the local API starts once ask-core has read them, so that its
// first `/v1/rule` answers the rule in effect. The user's board preferences join as its
// `PreferenceStorage` port over `preferences.json` beside the user file. Snapshots join through `composeSnapshots`. The token
// files join as the board host's look: read at each connect and checked by the function the entry
// point hands in.

import { randomBytes } from "node:crypto";
import { dirname, join } from "node:path";
import { sessionFolder } from "@askstage/contract";
import type { Transport } from "@modelcontextprotocol/server";
import { activationRule } from "./activation-state.ts";
import { createAgentHost, createBellFiles, createCodexQueue, hostOf } from "./agent-hosts/index.ts";
import type { ParentArgv } from "./board-host/index.ts";
import { type BoardShell, createBoardHost } from "./board-host/index.ts";
import { isAlive, prepareFolder } from "./board-host/local-api/session-file.ts";
import { systemClock } from "./clock.ts";
import { configFiles } from "./config-files.ts";
import { AskCore, type Clock } from "./core/index.ts";
import { systemIdentity } from "./identity.ts";
import { installedUpdate } from "./installed-versions.ts";
import { linkFilesOf } from "./link-files.ts";
import {
  type FirstRequest,
  failure,
  note,
  type Session,
  type SessionProcess,
  serveSession,
  systemTimers,
} from "./mcp-tools/index.ts";
import {
  createDocumentOpener,
  createNotifier,
  type DocumentOpener,
  type Environment,
  type NotifierOptions,
} from "./notifier/index.ts";
import { pageFilesOf } from "./page-files.ts";
import { preferenceStorage } from "./preferences-file.ts";
import { composePush } from "./push-composition.ts";
import { composePictures, composeSnapshots } from "./snapshot-composition.ts";
import { type CheckTokens, tokenLook } from "./token-files.ts";

export type SessionProcessOptions = {
  readonly env: Environment;
  /** `process.platform`. */
  readonly platform: string;
  /** `os.release()`: WSL's kernel names Microsoft, which is how WSL is known with no variable set. */
  readonly release?: string;
  /** The working folder, the project when `CLAUDE_PROJECT_DIR` is not set. */
  readonly cwd: string;
  readonly version: string;
  /**
   * The running bundle's own path, which the entry point reads from the bundle's `import.meta.url`:
   * where the plugin's other versions are looked for (`installed-versions.ts`). Never an environment
   * variable or an argument (threat model, T-16). Without it, no update state is told.
   */
  readonly bundlePath?: string;
  readonly process: SessionProcess;
  /** Writes one diagnostics line to stderr. */
  readonly stderr: (line: string) => void;
  /** The shell document the board link serves: the entry point gives the one `@askstage/view` built. */
  readonly shell: BoardShell;
  /**
   * Checks the token files' text: the look's `lookFrom`, which the entry point gives. Without it, no
   * board is sent a look: no unit of the server imports `@askstage/view`.
   */
  readonly checkTokens?: CheckTokens;
  /** The transport to serve on; the process's stdio by default. */
  readonly transport?: Transport;
  /**
   * ask-core's clock, which runs its grace timer and the agent status's background threshold: the
   * system clock by default. Only tests give another; the entry point gives none, so nothing it
   * reads changes the grace period.
   */
  readonly clock?: Clock;
  /** This process's PID, which the session file names. */
  readonly pid: number;
  /** The parent's PID: the Claude Code process, which keys the session file. */
  readonly parentPid: number;
  /** The user's ID, which names the session folder outside `XDG_RUNTIME_DIR`. */
  readonly uid: number;
  /**
   * Reads the parent's argument vector, for the teammate label: the system's by default. Only tests
   * give another; the entry point gives none.
   */
  readonly parentArgv?: ParentArgv;
  /**
   * What opens a linked file in the system's application: the platform's own by default. Only tests
   * give another; the entry point gives none.
   */
  readonly documentOpener?: DocumentOpener;
  /**
   * The files the board opener looks at and the start it makes: the system's by default. Only tests
   * give others; the entry point gives none.
   */
  readonly notifier?: Pick<NotifierOptions, "exists" | "spawn">;
};

const reporting = ({ stderr }: SessionProcessOptions) => {
  const diagnostics = { write: stderr };
  // A failure no caller can take: only its class and code reach stderr.
  const reportAs = (what: string) => (error: unknown) => diagnostics.write(failure(what, error));
  return { diagnostics, reportAs };
};

/** Issue #14: the line a replayed launch link writes, in words that say what to do. */
export const REPLAYED_LINE =
  "a board's launch link was used twice: something other than the user's browser may have opened the board first. The agent is told in its next AskStage result; close that ask and ask again.";

// The units over one environment. Building them touches nothing, so a session whose project is told
// only by its first call is composed again over it, and what was built before is let go.
const compose = (options: SessionProcessOptions, anyClient = false) => {
  const { diagnostics, reportAs } = reporting(options);
  let core: AskCore | undefined;
  const coreOf = () => {
    if (core === undefined) throw new Error("ask-core is not built yet");
    return core;
  };
  const push = composePush(options, {
    core: coreOf,
    // The board host is made below; a notification's action reaches it only after an ask.
    launch: (link) => host.launch(link),
    diagnostics,
    reportAs,
    rule: () => coreOf().askingRule(),
  });
  const projectDir = options.env.CLAUDE_PROJECT_DIR || options.cwd;
  const clock = options.clock ?? systemClock;
  // Linked files: looked at when a link is declared, read and opened only on the user's request.
  const links = linkFilesOf(projectDir);
  const preferences = preferenceStorage({ env: options.env });
  const snapshots = composeSnapshots(options, () => coreOf().snapshotFolder());
  const host = createBoardHost({
    core: coreOf,
    report: reportAs("the board host failed"),
    // LAN access: one fixed line, naming the address and that the traffic is unencrypted.
    notice: (line) => diagnostics.write(note(line)),
    shell: options.shell,
    // Issue #14: a fixed line on standard error, and a notice in the agent's next tool result.
    replayed: (askId) => {
      diagnostics.write(note(REPLAYED_LINE));
      coreOf().launchReplayed(askId);
    },
    projectDir: push.projectDir,
    // The activation screen shows at the first board of each local day (Issue #171).
    activation: activationRule({
      env: options.env,
      clock,
      report: reportAs("keeping the activation state failed"),
    }),
    // Whether a newer version of the plugin is already on this machine: names only, no request (Issue #229).
    ...(options.bundlePath === undefined
      ? {}
      : { update: () => installedUpdate(options.bundlePath as string, options.version) }),
    ...(options.checkTokens ? { look: tokenLook(options.env, options.checkTokens) } : {}),
    pictures: composePictures(options),
    links,
    opener:
      options.documentOpener ??
      createDocumentOpener({
        platform: options.platform,
        env: options.env,
        report: reportAs("opening a linked file failed"),
        reportReveal: reportAs("showing a saved picture failed"),
        clock,
        projectRoot: projectDir,
        ...(options.release === undefined ? {} : { release: options.release }),
      }),
  });
  core = new AskCore({
    address: host.address,
    showing: createNotifier({
      platform: options.platform,
      env: options.env,
      ...options.notifier,
      projectRoot: projectDir,
      ...(options.release === undefined ? {} : { release: options.release }),
      report: reportAs("opening the board failed"),
      launch: host.launch,
    }),
    identity: systemIdentity({ projectDir, env: options.env }),
    // Page files are read once, when `ask` or `update` declares them, under the project's pages folder.
    pages: pageFilesOf(projectDir),
    links,
    randomness: { bytes: (count) => randomBytes(count) },
    report: reportAs("ask-core failed"),
    clock,
    ...push.ports,
    anyClient,
    config: configFiles({ env: options.env }),
    // The user's board preferences: a file beside the configuration file, or memory with no folder.
    ...(preferences === undefined ? {} : { preferences }),
    ...snapshots,
  });
  return { core, host, push };
};

/** The session file's folder as the bells use it, and the script their waiting command runs. */
const bellFilesOf = (options: SessionProcessOptions) => {
  const folder = sessionFolder({ env: options.env, uid: options.uid });
  return createBellFiles({
    folder,
    pid: options.pid,
    prepare: () => prepareFolder(folder, options.uid),
    alive: isAlive,
  });
};

const startScriptOf = (bundlePath: string | undefined): string | undefined =>
  bundlePath === undefined ? undefined : join(dirname(dirname(bundlePath)), "scripts", "askstage");

export const startSessionProcess = (options: SessionProcessOptions): Session => {
  const { diagnostics, reportAs } = reporting(options);
  let current = compose(options);
  const readSettings = () =>
    current.core.settings().catch(reportAs("reading the configuration failed"));
  const agentHost = createAgentHost({
    // The project's folder as the host told it stands where Claude Code's variable does.
    bind: async (projectRoot) => {
      const env = { ...options.env, CLAUDE_PROJECT_DIR: projectRoot };
      current = compose({ ...options, env }, true);
      await readSettings();
      return {
        core: current.core,
        queue: createCodexQueue({ env: options.env, projectRoot }),
        bells: bellFilesOf(options),
      };
    },
    startScript: startScriptOf(options.bundlePath),
    report: reportAs("waking the agent failed"),
  });
  // The first request other than `server/discover` reads the configuration, then starts the local
  // API, whatever the read gives: a file not applied still lets it start, with the defaults. Codex
  // and Antigravity run none of the hooks that use it, and their first call composes the session.
  const firstRequest = ({ params }: FirstRequest) => {
    if (hostOf(clientNameIn(params)) !== undefined) return;
    const { push } = current;
    void readSettings().finally(push.firstRequest);
  };
  return serveSession({
    deps: {
      get core() {
        return current.core;
      },
      get mainConversation() {
        return current.push.deps.mainConversation;
      },
      timers: systemTimers,
      diagnostics,
      host: agentHost,
    },
    process: options.process,
    firstRequest,
    beforeExit: async () => {
      agentHost.close();
      const { core, host, push } = current;
      // A preference still inside its write window is written before the exit (AD-11).
      await Promise.all([host.close(), push.close(), core.flushPreferences()]);
    },
    version: options.version,
    ...(options.transport ? { transport: options.transport } : {}),
  });
};

// The client's name in a request's parameters: `initialize`'s own, or the envelope's.
const clientNameIn = (params: unknown): unknown => {
  const given = params as
    | { clientInfo?: { name?: unknown }; _meta?: Record<string, { name?: unknown } | undefined> }
    | undefined;
  return (given?.clientInfo ?? given?._meta?.["io.modelcontextprotocol/clientInfo"])?.name;
};
