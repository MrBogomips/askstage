// End to end through the built bundle and the plugin's start script: a throwaway plugin tree holds
// `scripts/askstage` and a fresh `dist/askstage.mjs`, an MCP client speaks to it over stdio, and the
// board it opens is probed over HTTP and WebSocket for its security envelope. Production runs on
// Node: this is where the shell the macro inlined, the page tickets and the page-file reader's
// refusal of a symbolic link are seen on it.

import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { createHash } from "node:crypto";
import {
  chmodSync,
  cpSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { request } from "node:http";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { BOARD_PROTOCOL_VERSION, boardSocketProtocols, TOOL_DEFINITIONS } from "@askstage/contract";
import { Client } from "@modelcontextprotocol/client";
import { StdioClientTransport } from "@modelcontextprotocol/client/stdio";
import WebSocket from "ws";

const ROOT = join(import.meta.dir, "..", "..", "..", "..");
const ASK_ID = "e2e-ask-k3v9";
const PAGE_FILE = ".askstage/pages/e2e.html";
const PAGE_BYTES = '<!doctype html><meta charset="utf-8"><title>e2e</title><p>An e2e page.</p>\n';
const LINKED_FILE = ".askstage/pages/linked.html";

const plainQuestion = (id: string) => ({
  id,
  title: "Pick one",
  plain: {
    text: "Pick one",
    options: [
      { id: "a", label: "A" },
      { id: "b", label: "B" },
    ],
  },
});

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
  // A page, and a symbolic link to a file outside the pages folder that an ask must not reach.
  mkdirSync(join(project, ".askstage", "pages"), { recursive: true });
  writeFileSync(join(project, PAGE_FILE), PAGE_BYTES);
  writeFileSync(join(scratch, "outside.html"), "<p>outside</p>");
  symlinkSync(join(scratch, "outside.html"), join(project, LINKED_FILE));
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

  test("refuses an ask that names a symbolically linked page file (D5, on Node)", async () => {
    const result = await (client as Client).callTool({
      name: "ask",
      arguments: {
        askId: "e2e-linked-p4w8",
        title: "Linked",
        questions: [{ id: "q1", title: "Pick one" }],
        pages: [{ file: LINKED_FILE, questions: ["q1"] }],
      },
    });
    expect((result as { isError?: boolean }).isError).toBe(true);
    expect(JSON.stringify(result)).not.toContain("outside");
  });

  test("accepts an ask of a page and a plain question, and returns its board link on loopback", async () => {
    const result = await (client as Client).callTool({
      name: "ask",
      arguments: {
        askId: ASK_ID,
        title: "End to end",
        questions: [{ id: "q1", title: "On the page" }, plainQuestion("q2")],
        pages: [{ file: PAGE_FILE, questions: ["q1"] }],
      },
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

  test("serves the shell the macro inlined, as plain strings admitted by the policy's hashes", async () => {
    const url = boardUrl();
    const answer = await get(url);
    expect(answer.body).toContain('data-shell="page-tools"');
    expect(answer.body).toContain('data-shell="chat"');
    const policy = String(answer.headers["content-security-policy"]);
    const hashOf = (text: string) =>
      `'sha256-${createHash("sha256").update(text, "utf8").digest("base64")}'`;
    const script = /<script>([\s\S]*?)<\/script>/.exec(answer.body)?.[1] ?? "";
    const style = /<style>([\s\S]*?)<\/style>/.exec(answer.body)?.[1] ?? "";
    expect(script.length).toBeGreaterThan(1_000);
    expect(policy).toContain(`script-src ${hashOf(script)}`);
    expect(policy).toContain(`style-src ${hashOf(style)}`);
    expect(policy).toContain(`frame-src ${url.origin}/p/`);
    // No Bun API was left in the bundle: it runs on Node, which this answer came from.
    expect(readFileSync(join(scratch, "plugin", "dist", "askstage.mjs"), "utf8")).not.toContain(
      "Bun.spawnSync",
    );
  });

  test("serves a page once, at the ticket the board asked for (A4), with the page headers", async () => {
    const url = boardUrl();
    const issued = await new Promise<Record<string, unknown>>((resolve, reject) => {
      const socket = new WebSocket(
        `ws://${url.host}/ws/${ASK_ID}`,
        [...boardSocketProtocols(url.searchParams.get("t") ?? "")],
        { headers: { Origin: url.origin } },
      );
      const version = BOARD_PROTOCOL_VERSION;
      socket.on("open", () => {
        socket.send(JSON.stringify({ version, type: "connect", token: url.searchParams.get("t") }));
        socket.send(JSON.stringify({ version, type: "ticket", id: 1, file: PAGE_FILE }));
      });
      socket.on("message", (data) => {
        const message = JSON.parse(String(data));
        if (message.type !== "issued" && message.type !== "refused") return;
        socket.close();
        resolve(message);
      });
      socket.on("error", reject);
    });
    expect(issued).toMatchObject({ type: "issued", id: 1, file: PAGE_FILE, rev: 1 });
    const page = new URL(String(issued.path), url.origin);
    const first = await get(page);
    expect(first.status).toBe(200);
    expect(first.body).toBe(PAGE_BYTES);
    expect(String(first.headers["content-security-policy"])).toContain("sandbox allow-scripts");
    const again = await get(page);
    expect(again.status).toBe(404);
    expect(again.body).not.toContain("e2e page");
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

  test("refuses a socket from a foreign origin or without the token, and takes the token in the first message too", async () => {
    const url = boardUrl();
    const socketUrl = `ws://${url.host}/ws/${ASK_ID}`;
    const tokenless = await new Promise<number>((resolve) => {
      const socket = new WebSocket(socketUrl, { headers: { Origin: url.origin } });
      socket.on("unexpected-response", (_req, res) => resolve(res.statusCode ?? 0));
      socket.on("open", () => {
        socket.close();
        resolve(101);
      });
      socket.on("error", () => resolve(-1));
    });
    expect(tokenless).toBe(403);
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
      const socket = new WebSocket(
        socketUrl,
        [...boardSocketProtocols(url.searchParams.get("t") ?? "")],
        {
          headers: { Origin: url.origin },
        },
      );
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
