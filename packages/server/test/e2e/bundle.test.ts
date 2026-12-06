// End to end through the built bundle and the plugin's start script: a throwaway plugin tree holds
// `scripts/askstage` and a fresh `dist/askstage.mjs`, an MCP client speaks to it over stdio, and the
// board it opens is probed over HTTP and WebSocket for its security envelope.

import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import {
  chmodSync,
  cpSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { request } from "node:http";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { BOARD_PROTOCOL_VERSION, TOOL_DEFINITIONS } from "@askstage/contract";
import { Client } from "@modelcontextprotocol/client";
import { StdioClientTransport } from "@modelcontextprotocol/client/stdio";
import WebSocket from "ws";

const ROOT = join(import.meta.dir, "..", "..", "..", "..");
const ASK_ID = "e2e-ask-k3v9";

// The real Node binary's folder, first on PATH: the session's home is a throwaway folder, where a
// version manager's shim finds no Node, and the start script needs Node 24.22.1 or later.
const NODE_FOLDER = dirname(
  Bun.spawnSync(["node", "-p", "process.execPath"], { cwd: ROOT, stderr: "pipe" })
    .stdout.toString()
    .trim(),
);

let scratch = "";
let client: Client | undefined;
let board: URL | undefined;

type Answer = {
  readonly status: number;
  readonly headers: Record<string, unknown>;
  readonly body: string;
};

const get = (url: URL, headers: Record<string, string> = {}): Promise<Answer> =>
  new Promise((resolve, reject) => {
    const req = request(url, { method: "GET", headers }, (res) => {
      let body = "";
      res.setEncoding("utf8");
      res.on("data", (chunk) => {
        body += chunk;
      });
      res.on("end", () => resolve({ status: res.statusCode ?? 0, headers: res.headers, body }));
    });
    req.on("error", reject);
    req.end();
  });

const boardUrl = (): URL => {
  if (board === undefined) throw new Error("no board link: the ask was not created");
  return board;
};

const resultOf = (result: unknown): Record<string, unknown> => {
  const content = (result as { content?: { type: string; text: string }[] }).content ?? [];
  const text = content.find((part) => part.type === "text")?.text ?? "{}";
  return JSON.parse(text);
};

beforeAll(async () => {
  scratch = mkdtempSync(join(tmpdir(), "askstage-e2e-"));
  const plugin = join(scratch, "plugin");
  const project = join(scratch, "project");
  const home = join(scratch, "home");
  for (const folder of [plugin, project, home, join(plugin, "scripts"), join(plugin, "dist")]) {
    mkdirSync(folder, { recursive: true });
  }
  cpSync(join(ROOT, "scripts", "askstage"), join(plugin, "scripts", "askstage"));
  cpSync(join(ROOT, ".claude-plugin"), join(plugin, ".claude-plugin"), { recursive: true });
  const build = Bun.spawnSync(
    [
      process.execPath,
      "build",
      join(ROOT, "packages/server/src/main.ts"),
      "--target=node",
      "--format=esm",
      `--outfile=${join(plugin, "dist", "askstage.mjs")}`,
    ],
    { cwd: ROOT, stderr: "pipe", stdout: "pipe" },
  );
  if (build.exitCode !== 0) throw new Error(`bundle build failed: ${build.stderr.toString()}`);
  // A recorder as BROWSER: the board is "opened" by writing its link to a file.
  const opener = join(scratch, "open.sh");
  writeFileSync(opener, `#!/bin/sh\nprintf '%s\\n' "$1" >> "${join(scratch, "opened.txt")}"\n`);
  chmodSync(opener, 0o755);
  client = new Client({ name: "askstage-e2e", version: "0.0.0" });
  await client.connect(
    new StdioClientTransport({
      command: "sh",
      args: [join(plugin, "scripts", "askstage")],
      cwd: project,
      env: {
        PATH: `${NODE_FOLDER}:${process.env.PATH ?? ""}`,
        HOME: home,
        CLAUDE_PROJECT_DIR: project,
        BROWSER: opener,
      },
      stderr: "pipe",
    }),
  );
}, 60_000);

afterAll(async () => {
  await client?.close();
  if (scratch !== "") rmSync(scratch, { recursive: true, force: true });
});

describe("the built bundle, through the start script", () => {
  test("lists the five tools", async () => {
    const { tools } = await (client as Client).listTools();
    const names = tools.map(({ name }) => name).sort();
    expect(names).toEqual(TOOL_DEFINITIONS.map(({ name }) => name).sort());
    expect(names).toEqual(["ask", "collect", "fetch", "snapshot", "update"]);
  });

  test("accepts an ask of opaque items and returns its board link on loopback", async () => {
    const result = await (client as Client).callTool({
      name: "ask",
      arguments: { askId: ASK_ID, items: [{ id: "q1", text: "Pick one", options: ["a", "b"] }] },
    });
    expect((result as { isError?: boolean }).isError ?? false).toBe(false);
    const value = resultOf(result);
    expect(value).toMatchObject({ askId: ASK_ID, state: "waiting" });
    board = new URL(String(value.board));
    expect(board.hostname).toBe("127.0.0.1");
    expect(board.pathname).toBe(`/b/${ASK_ID}`);
    expect(board.searchParams.get("t")).toBeTruthy();
  });

  test("serves the board page with the token, under a strict policy", async () => {
    const answer = await get(boardUrl());
    expect(answer.status).toBe(200);
    expect(String(answer.headers["content-type"])).toContain("text/html");
    const policy = String(answer.headers["content-security-policy"]);
    expect(policy).toContain("default-src 'none'");
    expect(policy).not.toContain("unsafe-inline");
    expect(answer.headers["referrer-policy"]).toBe("no-referrer");
    expect(answer.headers["x-content-type-options"]).toBe("nosniff");
    expect(String(answer.headers["cache-control"])).toContain("no-store");
  });

  test("refuses the board page without the token or with a wrong one", async () => {
    const url = boardUrl();
    const bare = new URL(url.pathname, url.origin);
    expect((await get(bare)).status).toBeGreaterThanOrEqual(400);
    const wrong = new URL(url);
    wrong.searchParams.set("t", "not-the-token");
    expect((await get(wrong)).status).toBeGreaterThanOrEqual(400);
  });

  test("refuses a request with a foreign Host or Origin before any route", async () => {
    const url = boardUrl();
    expect((await get(url, { Host: "evil.example" })).status).toBeGreaterThanOrEqual(400);
    expect((await get(url, { Host: `evil.example:${url.port}` })).status).toBeGreaterThanOrEqual(
      400,
    );
    expect((await get(url, { Origin: "http://evil.example" })).status).toBeGreaterThanOrEqual(400);
  });

  test("refuses a socket from a foreign origin, and takes the token in the first message", async () => {
    const url = boardUrl();
    const socketUrl = `ws://${url.host}/ws/${ASK_ID}`;
    const refused = await new Promise<number>((resolve) => {
      const socket = new WebSocket(socketUrl, { headers: { Origin: "http://evil.example" } });
      socket.on("unexpected-response", (_req, res) => resolve(res.statusCode ?? 0));
      socket.on("open", () => {
        socket.close();
        resolve(101);
      });
      socket.on("error", () => resolve(-1));
    });
    expect(refused).toBeGreaterThanOrEqual(400);

    const first = await new Promise<Record<string, unknown>>((resolve, reject) => {
      const socket = new WebSocket(socketUrl, { headers: { Origin: url.origin } });
      socket.on("open", () =>
        socket.send(
          JSON.stringify({
            version: BOARD_PROTOCOL_VERSION,
            type: "connect",
            token: url.searchParams.get("t"),
          }),
        ),
      );
      socket.on("message", (data) => {
        socket.close();
        resolve(JSON.parse(String(data)));
      });
      socket.on("error", reject);
    });
    expect(first).toMatchObject({ type: "board" });
  });

  test("opened the board with the BROWSER the environment names, through a launch link", async () => {
    const opened = join(scratch, "opened.txt");
    const deadline = Date.now() + 5_000;
    let text = "";
    while (Date.now() < deadline) {
      try {
        text = readFileSync(opened, "utf8");
        if (text !== "") break;
      } catch {
        // Not written yet.
      }
      await Bun.sleep(50);
    }
    // The opener received a single-use launch link, never the board's token.
    const url = boardUrl();
    const launch = new URL(text.trim());
    expect(launch.origin).toBe(url.origin);
    expect(launch.pathname).toMatch(/^\/o\/[A-Za-z0-9_-]{22}$/);
    expect(text).not.toContain(url.searchParams.get("t") ?? "no token");
    expect(text).not.toContain("t=");
    // It redirects once to the board's link, then is spent.
    const first = await get(launch);
    expect(first.status).toBe(303);
    expect(first.headers.location).toBe(`${url.pathname}${url.search}`);
    expect((await get(launch)).status).toBe(410);
  });
});
