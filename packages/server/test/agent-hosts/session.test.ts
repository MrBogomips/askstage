import { afterAll, describe, expect, test } from "bun:test";
import { chmodSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { basename, dirname, join } from "node:path";
import { pathToFileURL } from "node:url";
import { BOARD_PROTOCOL_VERSION } from "@askstage/contract";
import { openSocket } from "../board-host/helpers.ts";
import { answerOnSocket, composedAsk, composedSessions, waitForFile } from "../composed-session.ts";

// Codex and Antigravity on the composed session process: the project's folder comes from the call,
// and what the user does rings the agent with no content in the bell (Issue #281).

const { project, start, remove } = composedSessions();
afterAll(remove);

const THREAD = "01a2b283-c199-7fa2-8854-952210e09364";
const SCRIPT = "/plugin/scripts/askstage";
const extra = { bundlePath: "/plugin/dist/askstage.mjs" };
const bare = { CLAUDE_PROJECT_DIR: undefined };

// A `codex` that records its arguments, one file for each run.
const tools = join(dirname(project), "tools");
mkdirSync(tools);
const recorder = (name: string) => {
  const file = join(tools, `${name}.txt`);
  const program = join(tools, name);
  writeFileSync(program, `#!/bin/sh\nprintf '%s\\n' "$@" "cwd=$PWD" >> '${file}'\n`);
  chmodSync(program, 0o755);
  return { program, file };
};

const codexMeta = (program: string, folder = project) => ({
  threadId: THREAD,
  "codex/sandbox-state-meta": { sandboxCwd: pathToFileURL(folder).href },
  "codex/sandbox-launcher": { codexExecutable: program },
});

const codex = { name: "codex-mcp-client", version: "0.177.4" };

type Content = { content: { text: string }[]; isError?: boolean };
const texts = (result: unknown) => (result as Content).content.map(({ text }) => text);

const connect = async (board: string) => {
  const url = new URL(board);
  const askId = basename(url.pathname);
  const token = url.searchParams.get("t") ?? "";
  const socket = await openSocket(Number(url.port), askId, { token });
  await socket.send({ version: BOARD_PROTOCOL_VERSION, type: "connect", token });
  await socket.next();
  await socket.next();
  return socket;
};

describe("a Codex session", () => {
  test("works in the folder the call tells, and an answer queues one fixed message in its thread", async () => {
    const { program, file } = recorder("codex-answer");
    const run = await start(bare, codex, undefined, undefined, extra);
    const asked = texts(await run.callRaw("ask", composedAsk("codex-answer"), codexMeta(program)));
    const result = JSON.parse(asked[0] as string);
    expect(result.warnings).toBeUndefined();
    expect(asked[1]).toContain("end your turn");
    const socket = await connect(result.board);
    await answerOnSocket(socket, "database");
    const queued = await waitForFile(file);
    expect(queued).toContain(`queue\n--thread\n${THREAD}\n--message\nAskStage: there is news`);
    expect(queued).toContain("codex-answer");
    expect(queued).not.toContain("PostgreSQL");
    expect(queued).toEndWith("cwd=/\n");
    const collected = await run.call(
      "collect",
      { asks: [{ askId: "codex-answer", after: result.cursor }] },
      codexMeta(program),
    );
    expect(collected.asks[0].events[0]).toMatchObject({ type: "answer", questionId: "database" });
    // The snapshot is written in the folder told: every unit has the same project.
    const taken = await run.call("snapshot", { askId: "codex-answer" }, codexMeta(program));
    expect(JSON.stringify(taken)).toContain(".askstage/snapshots/");
    expect(run.stderr).toEqual([]);
  });

  test("two folders on one process are two projects, and a call that tells none does nothing", async () => {
    const { program } = recorder("codex-folder");
    const run = await start(bare, codex, undefined, undefined, extra);
    const none = await run.callRaw("ask", composedAsk("no-folder"), { threadId: THREAD });
    expect((none as Content).isError).toBe(true);
    expect(texts(none)[0]).toContain("cannot tell which project");
    // Codex's background server shares one session process among its sessions.
    const two = [codexMeta(program), codexMeta(program, tools)] as const;
    const made = await Promise.all(
      two.map((meta) => run.callRaw("ask", composedAsk("same"), meta)),
    );
    const [first, second] = made.map((one) => JSON.parse(texts(one)[0] as string));
    expect(first.board).not.toBe(second.board);
    const socket = await connect(first.board);
    await answerOnSocket(socket, "database");
    const read = async (after: string, meta: (typeof two)[number]) =>
      (await run.call("collect", { asks: [{ askId: "same", after }] }, meta)).asks[0];
    expect((await read(first.cursor, two[0])).events).toHaveLength(1);
    expect((await read(second.cursor, two[1])).events).toEqual([]);
  });
});

describe("an Antigravity session", () => {
  test("a client with no roots to tell is refused in AskStage's words", async () => {
    const client = { name: "antigravity-client", version: "v1.0.0" };
    const run = await start(bare, client, undefined, undefined, extra);
    expect(texts(await run.callRaw("ask", composedAsk("no-roots")))[0]).toContain("cannot tell");
  });

  const agy = { name: "antigravity-client", version: "v1.0.0", roots: [project] };

  test("asks the client for its folder, and an answer raises the ask's bell, which holds a number", async () => {
    const run = await start(bare, agy, undefined, undefined, extra);
    const asked = texts(await run.callRaw("ask", composedAsk("agy-answer")));
    const result = JSON.parse(asked[0] as string);
    const command = /^sh '(.+)' wait '(.+)' (\d+)$/m.exec(asked[1] as string);
    expect(command?.[1]).toBe(SCRIPT);
    const bell = command?.[2] as string;
    const seen = Number(command?.[3]);
    expect(dirname(bell)).toBe(run.sessionFolder);
    expect(Number(readFileSync(bell, "utf8"))).toBe(seen);
    const socket = await connect(result.board);
    await answerOnSocket(socket, "database");
    for (let i = 0; i < 100 && Number(readFileSync(bell, "utf8")) === seen; i += 1) {
      await Bun.sleep(10);
    }
    expect(readFileSync(bell, "utf8")).toMatch(/^\d+\n$/);
    expect(Number(readFileSync(bell, "utf8"))).toBeGreaterThan(seen);
    const collected = texts(
      await run.callRaw("collect", { asks: [{ askId: "agy-answer", after: result.cursor }] }),
    );
    expect(collected[0]).toContain('"type":"answer"');
    // The next command starts from what the agent has now received.
    expect(collected[1]).toContain(`wait '${bell}' ${readFileSync(bell, "utf8").trim()}`);
    await run.call("update", {
      askId: "agy-answer",
      actions: [{ action: "close", reason: "Done." }],
    });
    expect(existsSync(bell)).toBe(false);
    expect(run.stderr).toEqual([]);
  });
});
