// The session process as the entry point composes it, driven in process over an in-memory
// transport, with a recorder script as BROWSER, for session-process.test.ts and the push delivery
// tests beside it. Each test file makes its own throwaway project; each session gets its own
// session folder under a short runtime folder, and a notifier recorder first on PATH, so that an
// ask shows no real notification and the test reads what would have been shown. A test may give
// ask-core's clock, which runs the grace timer, and the parent's argument vector, an ordinary one
// unless given.

import {
  chmodSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import {
  BOARD_PROTOCOL_VERSION,
  CLAUDE_CODE_CLIENT_NAME,
  CLAUDE_CODE_MINIMUM,
  sessionFilePath,
  sessionFolder,
} from "@askstage/contract";
import { Client } from "@modelcontextprotocol/client";
import { InMemoryTransport } from "@modelcontextprotocol/server";
import type { ParentArgv } from "../src/board-host/index.ts";
import type { Clock } from "../src/core/index.ts";
import type { ExitSignal, SessionProcess } from "../src/mcp-tools/index.ts";
import { type SessionProcessOptions, startSessionProcess } from "../src/session-process.ts";
import { TEST_SHELL } from "./board-host/test-shell.ts";
import { notifierRecorders } from "./notifier-recorders.ts";

/** The Claude Code PID the in-process sessions say they run under: it names their session file. */
export const KEY = 48_213;

export type ClientIdentity = {
  readonly name: string;
  readonly version: string;
  readonly negotiation?: "auto" | "legacy";
  /** The workspace folders the client answers `roots/list` with, as Antigravity does. */
  readonly roots?: readonly string[];
};

/**
 * An ordinary Claude Code as the sessions' parent: `KEY` names no process, and reading it would
 * add a note to stderr.
 */
export const ORDINARY_PARENT: ParentArgv = async () => ["claude"];

/** A Claude Code at the minimum version, so no unknown-version diagnostic joins stderr. */
export const CLAUDE_CODE: ClientIdentity = {
  name: CLAUDE_CODE_CLIENT_NAME,
  version: CLAUDE_CODE_MINIMUM,
};

/** The text of the composed asks' question, which stderr and files must never hold unless they should. */
export const QUESTION_TEXT = "Which database should the order service use?";

/** A plain question by ID: a choice between two declared options. */
export const composedQuestion = (id: string, text: string = QUESTION_TEXT) => ({
  id,
  title: text,
  plain: {
    text,
    options: [
      { id: "postgresql", label: "PostgreSQL" },
      { id: "sqlite", label: "SQLite" },
    ],
  },
});

/** An ask of one plain question `database`, under the ID given. */
export const composedAsk = (askId: string, fields: Readonly<Record<string, unknown>> = {}) => ({
  askId,
  title: "Order database",
  questions: [composedQuestion("database")],
  ...fields,
});

/** A plain answer's value: the declared options chosen and the free text. */
export const plainValue = (options: readonly string[] = ["postgresql"], text = "") => ({
  options: [...options],
  text,
});

/** What the answer helpers need of a board socket. */
type ShellSocket = {
  send(message: unknown): Promise<void>;
  next(): Promise<unknown>;
};

let requestIds = 0;

/**
 * The user answers a plain question on a connected board, as the shell does: a draft, then a send
 * that names its number. Each request's `done` and the state after it are read; returns the state
 * after the send. Throws on a refusal.
 */
export const answerOnSocket = async (
  board: ShellSocket,
  questionId: string,
  value: unknown = plainValue(),
  summary = "PostgreSQL",
  wording = 1,
): Promise<Record<string, unknown>> => {
  const version = BOARD_PROTOCOL_VERSION;
  const reply = async (id: number) => {
    const done = (await board.next()) as Record<string, unknown>;
    if (done.type !== "done" || done.id !== id) {
      throw new Error(`request ${id} not done: ${JSON.stringify(done)}`);
    }
    return (await board.next()) as Record<string, unknown>;
  };
  requestIds += 1;
  const draftId = requestIds;
  await board.send({ version, type: "draft", id: draftId, questionId, wording, value, summary });
  const drafted = await reply(draftId);
  const shown = (drafted.questions as { id: string; draft?: { number: number } }[]).find(
    (question) => question.id === questionId,
  );
  if (shown?.draft === undefined) throw new Error(`no draft shown for ${questionId}`);
  requestIds += 1;
  const sendId = requestIds;
  await board.send({
    version,
    type: "send",
    id: sendId,
    answers: [{ questionId, draft: shown.draft.number }],
  });
  return reply(sendId);
};

const uid = process.getuid?.() ?? 0;

/** The file's text, once it exists. */
export const waitForFile = async (path: string) => {
  for (let tries = 0; tries < 200 && !existsSync(path); tries += 1) await Bun.sleep(10);
  return readFileSync(path, "utf8");
};

/**
 * Where the launch link the opener received redirects, once: the board's path and query. The
 * opener's text must name the board's listener and a ticket, and hold no token.
 */
export const launchedBoard = async (opened: string, board: string): Promise<string> => {
  const launch = new URL(opened.trim());
  const boardUrl = new URL(board);
  if (launch.origin !== boardUrl.origin || !/^\/o\/[A-Za-z0-9_-]{22}$/.test(launch.pathname)) {
    throw new Error(`not a launch link of ${boardUrl.origin}: ${opened}`);
  }
  if (opened.includes(boardUrl.searchParams.get("t") ?? "no token")) {
    throw new Error("the opener received the board's token");
  }
  const answer = await fetch(launch, { redirect: "manual" });
  return answer.headers.get("location") ?? `no redirect: ${answer.status}`;
};

/** The board's path and query, as a launch link redirects to it. */
export const boardTarget = (board: string): string => {
  const url = new URL(board);
  return `${url.pathname}${url.search}`;
};

/** A test file's throwaway project, its recorders and its sessions, and their removal. */
export const composedSessions = () => {
  const folder = mkdtempSync(join(tmpdir(), "askstage-session-"));
  const runtimes: string[] = [];
  const project = join(folder, "project");
  Bun.spawnSync(["git", "init", "--quiet", project]);
  Bun.spawnSync(["git", "-C", project, "config", "user.name", "Paola Greco"]);

  /**
   * A script for BROWSER that writes its arguments to `record`. The files live in a folder of
   * their own: a recorder that a test never waits for renames its file late, and the session's
   * working folder, which some tests list before and after, must not see it.
   */
  const recorders = join(folder, "recorders");
  mkdirSync(recorders);
  const recorder = (name: string) => {
    const record = join(recorders, `${name}.txt`);
    const script = join(recorders, `${name}.sh`);
    writeFileSync(
      script,
      `#!/bin/sh\nprintf '%s\\n' "$@" > '${record}.part'\nmv '${record}.part' '${record}'\n`,
    );
    chmodSync(script, 0o755);
    return { script, record };
  };
  /**
   * The BROWSER of a session whose test gives none: without it, an ask on macOS would start the
   * machine's `open`, and so a real browser, which on a CI runner takes the processor from the
   * tests that follow. A test that needs BROWSER unset passes it as undefined.
   */
  const unwatched = recorder("unwatched-browser");

  /** Starts a composed session process and connects a client to it; an undefined variable is unset. */
  const start = async (
    env: Readonly<Record<string, string | undefined>>,
    client: ClientIdentity = CLAUDE_CODE,
    clock?: Clock,
    parentArgv: ParentArgv = ORDINARY_PARENT,
    /** Options the entry point gives and the other tests do not, such as `checkTokens`. */
    extra: Partial<SessionProcessOptions> = {},
  ) => {
    const runtime = mkdtempSync("/tmp/abs-");
    runtimes.push(runtime);
    const notifier = notifierRecorders(join(runtime, "notifier"));
    const handlers = new Map<ExitSignal, () => void>();
    const exits: number[] = [];
    const running: SessionProcess = {
      onSignal: (signal, handler) => handlers.set(signal, handler),
      exit: (code) => exits.push(code),
    };
    const stderr: string[] = [];
    const [clientEnd, serverEnd] = InMemoryTransport.createLinkedPair();
    const session = startSessionProcess({
      shell: TEST_SHELL,
      env: {
        PATH: `${notifier.folder}:${process.env.PATH ?? ""}`,
        CLAUDE_PROJECT_DIR: project,
        XDG_RUNTIME_DIR: runtime,
        BROWSER: unwatched.script,
        ...env,
      },
      platform: process.platform,
      cwd: folder,
      version: "0.0.0-test",
      process: running,
      pid: process.pid,
      parentPid: KEY,
      parentArgv,
      uid,
      stderr: (line) => stderr.push(line),
      transport: serverEnd,
      ...(clock ? { clock } : {}),
      ...extra,
    });
    const connected = new Client(
      { name: client.name, version: client.version },
      {
        versionNegotiation: { mode: client.negotiation ?? "legacy" },
        ...(client.roots === undefined ? {} : { capabilities: { roots: {} } }),
      },
    );
    const { roots } = client;
    if (roots !== undefined) {
      connected.setRequestHandler("roots/list", async () => ({
        roots: roots.map((folder) => ({ uri: pathToFileURL(folder).href })),
      }));
    }
    await connected.connect(clientEnd);
    const callRaw = (name: string, args: Record<string, unknown>, meta?: Record<string, unknown>) =>
      connected.callTool({ name, arguments: args, ...(meta === undefined ? {} : { _meta: meta }) });
    const call = async (
      name: string,
      args: Record<string, unknown>,
      meta?: Record<string, unknown>,
    ) => {
      const result = await callRaw(name, args, meta);
      const [content] = result.content as { text: string }[];
      return JSON.parse(content?.text ?? "{}");
    };
    const sessionFolderOf = sessionFolder({ env: { XDG_RUNTIME_DIR: runtime }, uid });
    return {
      client: connected,
      call,
      callRaw,
      session,
      exits,
      stderr,
      emit: (signal: ExitSignal) => handlers.get(signal)?.(),
      /** Each notification the session showed, through the recorders on PATH. */
      notified: notifier.notified,
      sessionFolder: sessionFolderOf,
      sessionFile: sessionFilePath(sessionFolderOf, KEY),
    };
  };

  /** Removes the project, the recorders and the runtime folders. */
  const remove = (): void => {
    rmSync(folder, { recursive: true, force: true });
    for (const runtime of runtimes.splice(0)) rmSync(runtime, { recursive: true, force: true });
  };

  return { project, recorder, unwatched, start, remove };
};
