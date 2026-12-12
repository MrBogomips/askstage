// The agent's side of a browser test: a real session process (the real entry point with a stand-in
// document opener that starts nothing, `packages/server/test/browser-session-main.ts`, run by Bun,
// the shell it serves built by the macro) over stdio, an MCP client that speaks as the agent
// does (ask, update, collect, fetch), and a throwaway project holding the page files. The process is
// started as a child because `view` may import only `contract` (docs/spine.md, AD-17): the browser
// tests of the shell sit in `view` and reach the server through the process the user's agent starts.

import {
  chmodSync,
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  realpathSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { request as httpRequest } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  LOCAL_API_HOST,
  LOCAL_API_ROUTES,
  LOCAL_API_VERSION,
  SESSION_TOKEN_HEADER,
} from "@askstage/contract";
import { Client } from "@modelcontextprotocol/client";
import { StdioClientTransport } from "@modelcontextprotocol/client/stdio";

const ROOT = join(import.meta.dir, "..", "..", "..", "..");
const ENTRY = join(ROOT, "packages", "server", "test", "browser-session-main.ts");

/** The folder the agent's page files live in, under the project. */
export const PAGES_FOLDER = ".askstage/pages";

/** What the agent receives of a tool call: the JSON of its text part. */
// biome-ignore lint/suspicious/noExplicitAny: a tool's result, read field by field
export type ToolResult = Record<string, any>;

export type TestAsk = {
  readonly askId: string;
  /** The board link, as `ask` returns it: `/b/<askId>?t=<token>` on loopback. */
  readonly board: string;
  readonly token: string;
  readonly cursor: string;
};

/** One question as the agent declares it. */
export type QuestionDeclaration = Record<string, unknown> & { id: string; title: string };

/** A subagent of the agent, as the hooks name it. */
export type Subagent = { readonly agent_id: string; readonly agent_type: string };

export type Session = {
  /** The project folder: page files go under `.askstage/pages/`. */
  readonly project: string;
  readonly call: (name: string, args: Record<string, unknown>) => Promise<ToolResult>;
  readonly ask: (args: Record<string, unknown>) => Promise<TestAsk>;
  readonly update: (
    askId: string,
    actions: readonly Record<string, unknown>[],
  ) => Promise<ToolResult>;
  /** What the user did on the ask after `after`, the ask's first cursor unless given. */
  readonly collect: (ask: TestAsk, after?: string) => Promise<ToolResult>;
  readonly fetchQuestion: (askId: string, questionId: string) => Promise<ToolResult>;
  /**
   * An ask made as a subagent of the agent would make it: the hook's record is posted to the local
   * API first, and the call carries the tool use ID that binds it.
   */
  readonly askAsSubagent: (args: Record<string, unknown>, agent: Subagent) => Promise<TestAsk>;
  /**
   * The subagent finishes, as the stop hook tells the local API: each open ask it owns closes by
   * `askstage` (the reason `agent-finished`).
   */
  readonly subagentFinishes: (agent: Subagent) => Promise<void>;
  /** The files the session's stand-in document opener was asked to open, in order. */
  readonly opened: () => string[];
  /**
   * How the stand-in opener shows a saved session picture from now on: `file` (Finder), `folder`
   * (a Linux desktop) or `none` (not offered, as under WSL); `outcome` `failed` makes a showing fail.
   */
  readonly revealing: (as: "file" | "folder" | "none", outcome?: "asked" | "failed") => void;
  /** The picture files the stand-in opener was asked to show, in order. */
  readonly revealed: () => string[];
  /** Writes a page file under `.askstage/pages/`. */
  readonly writePage: (name: string, html: string) => string;
  /** Keeps (or stops keeping) the activation state between asks from now on. */
  readonly keepActivation: (keep: boolean) => void;
  /** Removes the activation state now: the next board is the first of the day. */
  readonly forgetActivation: () => void;
  /** Copies a file in as a page. */
  readonly copyPage: (name: string, from: string) => string;
  readonly stop: () => Promise<void>;
};

const NOOP = "#!/bin/sh\nexit 0\n";

/** A stand-in for a program of the machine that must not run: notifications and the browser. */
const stub = (path: string): void => {
  writeFileSync(path, NOOP);
  chmodSync(path, 0o755);
};

export type SessionOptions = {
  /**
   * The user's configuration folder (`XDG_CONFIG_HOME`), kept by the test: a session that starts
   * with the same folder finds the preferences an earlier one wrote. Without it, the session's
   * `HOME` in the scratch folder holds them, and `stop` removes them.
   */
  readonly configHome?: string;
  /**
   * Keep the session's activation state (`state.json`, the once-a-day rule) between boards. By
   * default it is removed before each ask, so every board of a test shows the activation screen.
   */
  readonly keepActivation?: boolean;
};

// The session's local API: its socket and token are in the session file the process writes in the
// runtime folder at its first request other than discovery.
const localApi = (runtime: string) => {
  const sessionFile = (): { apiAddress: string; sessionToken: string } | undefined => {
    const folders = existsSync(runtime) ? readdirSync(runtime) : [];
    for (const folder of folders) {
      const inside = join(runtime, folder);
      for (const name of readdirSync(inside).filter((entry) => entry.endsWith(".json"))) {
        try {
          const found = JSON.parse(readFileSync(join(inside, name), "utf8"));
          if (typeof found.apiAddress === "string") return found;
        } catch {}
      }
    }
    return undefined;
  };
  const post = async (path: string, body: unknown): Promise<unknown> => {
    let found = sessionFile();
    for (let tries = 0; found === undefined && tries < 200; tries += 1) {
      await new Promise((done) => setTimeout(done, 25));
      found = sessionFile();
    }
    if (found === undefined) throw new Error("the session wrote no session file");
    const raw = JSON.stringify(body);
    return new Promise((resolve, reject) => {
      const sent = httpRequest(
        {
          socketPath: found.apiAddress,
          path,
          method: "POST",
          headers: {
            Host: LOCAL_API_HOST,
            [SESSION_TOKEN_HEADER]: found.sessionToken,
            "Content-Length": String(Buffer.byteLength(raw)),
          },
        },
        (response) => {
          const chunks: Buffer[] = [];
          response.on("data", (chunk: Buffer) => chunks.push(chunk));
          response.on("end", () => {
            const text = Buffer.concat(chunks).toString("utf8");
            if (response.statusCode !== 200)
              reject(new Error(`${path}: ${response.statusCode} ${text}`));
            else resolve(JSON.parse(text));
          });
        },
      );
      sent.on("error", reject);
      sent.end(raw);
    });
  };
  return { post };
};

export async function startSession(options: SessionOptions = {}): Promise<Session> {
  // A short runtime folder: the session's socket paths must fit the platform's limit.
  const scratch = realpathSync(mkdtempSync(join(tmpdir(), "askstage-browser-")));
  const project = join(scratch, "project");
  const home = join(scratch, "home");
  const stubs = join(scratch, "stubs");
  const openedLog = join(scratch, "opened.log");
  const revealControl = join(scratch, "reveal.json");
  const revealedLog = join(scratch, "revealed.log");
  const runtime = mkdtempSync("/tmp/abs-");
  for (const folder of [join(project, PAGES_FOLDER), home, stubs]) {
    mkdirSync(folder, { recursive: true });
  }
  // The session shows a notification and opens the board in the user's browser: neither may happen.
  for (const name of ["osascript", "notify-send", "open", "xdg-open", "browser"]) {
    stub(join(stubs, name));
  }
  // The move after an answer (FR-25, Issue #230) is on by default, and takes the page or the focus
  // away 400 ms after an answer: a board of these tests starts with it off, and a test about the move
  // turns it on (`Board.open`'s `advance`). A test that keeps its own configuration folder is left alone.
  if (options.configHome === undefined) {
    const folder = join(home, ".config", "askstage");
    mkdirSync(folder, { recursive: true, mode: 0o700 });
    writeFileSync(join(folder, "preferences.json"), '{"version":"1.0","advance":"off"}\n', {
      mode: 0o600,
    });
  }
  const client = new Client({ name: "askstage-browser-test", version: "0.0.0" });
  const transport = new StdioClientTransport({
    command: process.execPath,
    args: [ENTRY],
    cwd: project,
    env: {
      PATH: `${stubs}:${process.env.PATH ?? ""}`,
      HOME: home,
      XDG_RUNTIME_DIR: runtime,
      CLAUDE_PROJECT_DIR: project,
      BROWSER: join(stubs, "browser"),
      ASKSTAGE_TEST_OPENED: openedLog,
      ASKSTAGE_TEST_REVEAL: revealControl,
      ASKSTAGE_TEST_REVEALED: revealedLog,
      ...(options.configHome === undefined ? {} : { XDG_CONFIG_HOME: options.configHome }),
    },
    stderr: "pipe",
  });
  // What the process writes to stderr, for the error of a session that does not start.
  const stderr: string[] = [];
  transport.stderr?.on("data", (chunk) => stderr.push(String(chunk)));
  try {
    await client.connect(transport);
  } catch (error) {
    rmSync(scratch, { recursive: true, force: true });
    rmSync(runtime, { recursive: true, force: true });
    const why = error instanceof Error ? error.message : String(error);
    throw new Error(`the session process did not start: ${why}\n${stderr.join("")}`);
  }
  const call = async (
    name: string,
    args: Record<string, unknown>,
    meta?: Record<string, unknown>,
  ): Promise<ToolResult> => {
    const result = await client.callTool({
      name,
      arguments: args,
      ...(meta === undefined ? {} : { _meta: meta }),
    });
    const [content] = result.content as { text: string }[];
    const text = content?.text ?? "{}";
    try {
      return JSON.parse(text);
    } catch {
      // A refusal is words, not JSON: the test reads what the agent would.
      return { isError: result.isError === true, text };
    }
  };
  let keepActivation = options.keepActivation ?? false;
  const stateFile = join(options.configHome ?? join(home, ".config"), "askstage", "state.json");
  const forgetActivation = () => rmSync(stateFile, { force: true });
  const ask = async (args: Record<string, unknown>, meta?: Record<string, unknown>) => {
    // Every board of a test is the first of the day, unless the test keeps the state.
    if (!keepActivation) forgetActivation();
    const result = await call("ask", args, meta);
    if (typeof result.board !== "string") throw new Error(`ask failed: ${JSON.stringify(result)}`);
    const token = new URL(result.board).searchParams.get("t") ?? "";
    return {
      askId: String(result.askId),
      board: result.board,
      token,
      cursor: String(result.cursor),
    };
  };
  const api = localApi(runtime);
  let toolUses = 0;
  return {
    project,
    keepActivation: (keep) => {
      keepActivation = keep;
    },
    forgetActivation,
    call,
    ask,
    askAsSubagent: async (args, agent) => {
      toolUses += 1;
      const toolUseId = `toolu_subagent_${toolUses}`;
      await api.post(LOCAL_API_ROUTES.records.path, {
        version: LOCAL_API_VERSION,
        ...agent,
        cwd: project,
        tool_use_id: toolUseId,
        tool_name: "mcp__plugin_askstage_askstage__ask",
        askIds: [args.askId],
        timestamp: new Date().toISOString().replace(/\.\d+Z$/, "Z"),
      });
      return ask(args, { "claudecode/toolUseId": toolUseId });
    },
    subagentFinishes: async (agent) => {
      const answered = (await api.post(LOCAL_API_ROUTES.stop.path, {
        version: LOCAL_API_VERSION,
        ...agent,
        stop_hook_active: false,
      })) as { decision?: string };
      if (answered.decision !== "allow") {
        throw new Error(`the stop was not allowed: ${JSON.stringify(answered)}`);
      }
    },
    update: (askId, actions) => call("update", { askId, actions }),
    collect: async (target, after = target.cursor) => {
      const result = await call("collect", { asks: [{ askId: target.askId, after }] });
      return result.asks[0];
    },
    fetchQuestion: (askId, questionId) => call("fetch", { askId, questionId }),
    opened: () =>
      existsSync(openedLog) ? readFileSync(openedLog, "utf8").split("\n").filter(Boolean) : [],
    revealing: (as, outcome = "asked") =>
      writeFileSync(revealControl, JSON.stringify({ as, outcome })),
    revealed: () =>
      existsSync(revealedLog) ? readFileSync(revealedLog, "utf8").split("\n").filter(Boolean) : [],
    writePage: (name, html) => {
      const path = join(project, PAGES_FOLDER, name);
      mkdirSync(join(path, ".."), { recursive: true });
      writeFileSync(path, html);
      return `${PAGES_FOLDER}/${name}`;
    },
    copyPage: (name, from) => {
      cpSync(from, join(project, PAGES_FOLDER, name));
      return `${PAGES_FOLDER}/${name}`;
    },
    stop: async () => {
      await client.close();
      rmSync(scratch, { recursive: true, force: true });
      rmSync(runtime, { recursive: true, force: true });
    },
  };
}
