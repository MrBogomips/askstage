// The agent's side of a browser test: a real session process (`packages/server/src/main.ts`, run by
// Bun, the shell it serves built by the macro) over stdio, an MCP client that speaks as the agent
// does (ask, update, collect, fetch), and a throwaway project holding the page files. The process is
// started as a child because `view` may import only `contract` (docs/spine.md, AD-17): the browser
// tests of the shell sit in `view` and reach the server through the process the user's agent starts.

import {
  chmodSync,
  cpSync,
  mkdirSync,
  mkdtempSync,
  realpathSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Client } from "@modelcontextprotocol/client";
import { StdioClientTransport } from "@modelcontextprotocol/client/stdio";

const ROOT = join(import.meta.dir, "..", "..", "..", "..");
const ENTRY = join(ROOT, "packages", "server", "src", "main.ts");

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
  /** Writes a page file under `.askstage/pages/`. */
  readonly writePage: (name: string, html: string) => string;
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
};

export async function startSession(options: SessionOptions = {}): Promise<Session> {
  // A short runtime folder: the session's socket paths must fit the platform's limit.
  const scratch = realpathSync(mkdtempSync(join(tmpdir(), "askstage-browser-")));
  const project = join(scratch, "project");
  const home = join(scratch, "home");
  const stubs = join(scratch, "stubs");
  const runtime = mkdtempSync("/tmp/abs-");
  for (const folder of [join(project, PAGES_FOLDER), home, stubs]) {
    mkdirSync(folder, { recursive: true });
  }
  // The session shows a notification and opens the board in the user's browser: neither may happen.
  for (const name of ["osascript", "notify-send", "open", "xdg-open", "browser"]) {
    stub(join(stubs, name));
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
  const call = async (name: string, args: Record<string, unknown>): Promise<ToolResult> => {
    const result = await client.callTool({ name, arguments: args });
    const [content] = result.content as { text: string }[];
    const text = content?.text ?? "{}";
    try {
      return JSON.parse(text);
    } catch {
      // A refusal is words, not JSON: the test reads what the agent would.
      return { isError: result.isError === true, text };
    }
  };
  const ask = async (args: Record<string, unknown>): Promise<TestAsk> => {
    const result = await call("ask", args);
    if (typeof result.board !== "string") throw new Error(`ask failed: ${JSON.stringify(result)}`);
    const token = new URL(result.board).searchParams.get("t") ?? "";
    return {
      askId: String(result.askId),
      board: result.board,
      token,
      cursor: String(result.cursor),
    };
  };
  return {
    project,
    call,
    ask,
    update: (askId, actions) => call("update", { askId, actions }),
    collect: async (target, after = target.cursor) => {
      const result = await call("collect", { asks: [{ askId: target.askId, after }] });
      return result.asks[0];
    },
    fetchQuestion: (askId, questionId) => call("fetch", { askId, questionId }),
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
