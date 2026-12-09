import { afterAll, describe, expect, test } from "bun:test";
import {
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  realpathSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { basename, dirname, join, relative } from "node:path";
import {
  BOARD_CLOSE_CODES,
  BOARD_PORT_RANGE,
  BOARD_PROTOCOL_VERSION,
  BOARD_RESPONSES,
  GRACE_PERIOD_MS,
  SNAPSHOT_NAME_PATTERN,
} from "@askstage/contract";
import { sessionProjectRoot } from "../src/push-composition.ts";
import { manualClock, openSocket, request } from "./board-host/helpers.ts";
import {
  answerOnSocket,
  boardTarget,
  CLAUDE_CODE,
  composedAsk,
  composedQuestion,
  composedSessions,
  launchedBoard,
  plainValue,
  QUESTION_TEXT,
  waitForFile,
} from "./composed-session.ts";

// The session process as the entry point composes it: ask-core with board-host's address, the
// notifier's showing and the system identity, served by mcp-tools. Driven in process over an
// in-memory transport, with a recorder script as BROWSER.

const version = BOARD_PROTOCOL_VERSION;
const { project, recorder, start, remove } = composedSessions();
afterAll(remove);

/**
 * Nothing of this session answers on its board's port any more (#37). The request is refused; or,
 * when another process took the freed port since (a second checkout running this suite), whatever
 * answers is not this session: it neither opens the board's link (200) nor knows its ask was
 * discarded (410), as this session would.
 */
const expectNoListener = async (link: URL): Promise<void> => {
  const answer = await request(Number(link.port), `${link.pathname}${link.search}`).catch(
    () => undefined,
  );
  if (answer === undefined) return;
  expect(answer.status).not.toBe(BOARD_RESPONSES.boardPage.status);
  expect(answer.status).not.toBe(BOARD_RESPONSES.discardedLink.status);
};

describe("the composed session process", () => {
  test("serves an ask from the tool call to the board and back, then ends cleanly", async () => {
    const { script, record } = recorder("browser");
    const run = await start({ BROWSER: script });
    const { tools } = await run.client.listTools();
    expect(tools.map((tool) => tool.name)).toEqual([
      "ask",
      "update",
      "collect",
      "fetch",
      "snapshot",
    ]);

    const asked = await run.call("ask", composedAsk("order-db-choice-x7k2"));
    const link = new URL(asked.board);
    const token = link.searchParams.get("t") ?? "";
    const port = Number(link.port);
    expect(link.hostname).toBe("127.0.0.1");
    expect(port).toBeGreaterThanOrEqual(BOARD_PORT_RANGE.first);
    expect(port).toBeLessThanOrEqual(BOARD_PORT_RANGE.last);
    expect(await launchedBoard(await waitForFile(record), String(asked.board))).toBe(
      boardTarget(String(asked.board)),
    );

    const page = await request(port, `${link.pathname}${link.search}`);
    expect(page.status).toBe(BOARD_RESPONSES.boardPage.status);

    const board = await openSocket(port, asked.askId, { token });
    board.send({ version, type: "connect", token });
    expect(await board.next()).toMatchObject({
      type: "board",
      document: { askId: asked.askId, title: "Order database" },
    });
    expect(await board.next()).toMatchObject({ type: "state", state: "waiting" });
    expect(await answerOnSocket(board, "database")).toMatchObject({
      type: "state",
      state: "answered",
      questions: [{ id: "database", status: "answered", answer: { delivered: false } }],
    });

    const collected = await run.call("collect", {
      asks: [{ askId: asked.askId, after: asked.cursor }],
    });
    expect(collected.asks[0].events[0]).toMatchObject({
      type: "answer",
      questionId: "database",
      value: plainValue(["postgresql"]),
      summary: "PostgreSQL",
      source: "plain",
      who: "Paola Greco",
      when: expect.any(String),
    });
    // The board learns that the agent has the answer.
    expect(await board.next()).toMatchObject({
      type: "state",
      state: "answered",
      questions: [{ id: "database", answer: { delivered: true } }],
    });

    // stdin's end: the board hears the discard, the listener closes, the process exits 0.
    await run.client.close();
    expect(await run.session.ended).toBe(0);
    expect(await board.next()).toEqual({ version, type: "discarded", reason: "session-exit" });
    expect(await board.closed()).toBe(BOARD_CLOSE_CODES.discarded);
    expect(run.exits).toEqual([0]);
    await expectNoListener(link);
    const stderr = run.stderr.join("\n");
    expect(stderr).not.toContain(token);
    expect(stderr).not.toContain(QUESTION_TEXT);
  });

  test("SIGINT with a board connected tells the board, closes the listener and exits 0", async () => {
    const { script } = recorder("sigint");
    const run = await start({ BROWSER: script });
    const asked = await run.call("ask", composedAsk("sigint-board"));
    const link = new URL(asked.board);
    const port = Number(link.port);
    const board = await openSocket(port, asked.askId, { token: link.searchParams.get("t") });
    board.send({ version, type: "connect", token: link.searchParams.get("t") });
    await board.next();
    await board.next();
    run.emit("SIGINT");
    expect(await run.session.ended).toBe(0);
    expect(await board.next()).toEqual({ version, type: "discarded", reason: "session-exit" });
    expect(await board.closed()).toBe(BOARD_CLOSE_CODES.discarded);
    expect(run.exits).toEqual([0]);
    await expectNoListener(link);
    expect(run.stderr).toEqual(["askstage: session ending (SIGINT): 1 open ask discarded"]);
  });

  test("reports a browser that cannot start on stderr, with neither the link nor its token", async () => {
    const run = await start({ BROWSER: join(project, "no-such-browser") });
    const asked = await run.call("ask", composedAsk("browser-missing"));
    const token = new URL(asked.board).searchParams.get("t") ?? "";
    for (let tries = 0; tries < 200 && run.stderr.length === 0; tries += 1) await Bun.sleep(10);
    expect(run.stderr).toEqual(["askstage: opening the board failed: Error (ENOENT)"]);
    expect(run.stderr.join("\n")).not.toContain(token);
    run.emit("SIGTERM");
    expect(await run.session.ended).toBe(0);
  });

  test("answers unavailable inside a container, opening no port", async () => {
    const run = await start({ DEVCONTAINER: "true" });
    const asked = await run.call("ask", composedAsk("in-a-container"));
    expect(asked).toMatchObject({ outcome: "unavailable", reason: "container" });
    expect(asked.message).toContain("DEVCONTAINER");
    run.emit("SIGINT");
    expect(await run.session.ended).toBe(0);
    expect(run.stderr.filter((line) => !line.startsWith("askstage: session ending"))).toEqual([]);
  });

  test("an ask the contract refuses reaches no board, and stderr stays empty of its content", async () => {
    const { script, record } = recorder("refused-ask");
    const run = await start({ BROWSER: script });
    const refused = await run.callRaw("ask", {
      askId: "refused-ask",
      questions: [
        { id: "q1", title: "First" },
        { id: "q1", title: "Second" },
      ],
    });
    expect(refused.isError).toBe(true);
    await Bun.sleep(50);
    expect(existsSync(record)).toBe(false);
    run.emit("SIGTERM");
    expect(await run.session.ended).toBe(0);
    expect(run.stderr.filter((line) => !line.startsWith("askstage: session ending"))).toEqual([]);
  });
});

// The entry point's wiring of the Clock and the subscriptions, with the real units and a clock
// the test moves, so the grace period passes without a real wait.

const threeQuestions = (askId: string) => ({
  askId,
  questions: [
    composedQuestion("database"),
    composedQuestion("cache", "Which cache?"),
    composedQuestion("queue", "Which queue?"),
  ],
});

const until = async (done: () => boolean) => {
  for (let tries = 0; tries < 200 && !done(); tries += 1) await Bun.sleep(10);
  expect(done()).toBe(true);
};

describe("the ask lifecycle in the composed session process", () => {
  test("a board closed past the grace period ends a waiting collect with the answer, then the discard", async () => {
    const { script } = recorder("grace");
    const time = manualClock();
    const run = await start({ BROWSER: script }, CLAUDE_CODE, time.clock);
    const asked = await run.call("ask", threeQuestions("grace-board-k4p2"));
    const link = new URL(asked.board);
    const board = await openSocket(Number(link.port), asked.askId, {
      token: link.searchParams.get("t"),
    });
    board.send({ version, type: "connect", token: link.searchParams.get("t") });
    expect(await board.next()).toMatchObject({ type: "board" });
    expect(await board.next()).toMatchObject({ type: "state", state: "waiting" });

    // A first answer makes the ask partly answered, and the agent collects it.
    expect(await answerOnSocket(board, "database")).toMatchObject({
      type: "state",
      state: "partly-answered",
    });
    const before = await run.call("collect", {
      asks: [{ askId: asked.askId, after: asked.cursor }],
    });
    const cursor = before.asks[0].cursor;
    expect(cursor).toBe(`${asked.epoch}.1`);
    expect(await board.next()).toMatchObject({
      type: "state",
      questions: [
        { id: "database", answer: { delivered: true } },
        expect.anything(),
        expect.anything(),
      ],
    });

    // The agent waits on queue; an answer to cache leaves the ask partly answered, so the wait
    // goes on.
    let returned = false;
    const waiting = run
      .call("collect", {
        asks: [{ askId: asked.askId, after: cursor }],
        wait: { askId: asked.askId, questionId: "queue" },
      })
      .finally(() => {
        returned = true;
      });
    const redis = plainValue([], "Redis");
    // The wait makes the agent waiting, which the board's state says.
    expect(await board.next()).toMatchObject({ type: "state", agent: "waiting" });
    expect(await answerOnSocket(board, "cache", redis, "Redis")).toMatchObject({
      type: "state",
      state: "partly-answered",
    });
    await Bun.sleep(30);
    expect(returned).toBe(false);

    board.socket.close();
    await board.closed();
    await until(() => time.delays.includes(GRACE_PERIOD_MS));
    time.advance(GRACE_PERIOD_MS - 1);
    await Bun.sleep(30);
    expect(returned).toBe(false);
    time.advance(1);
    const collected = await waiting;
    expect(collected.asks).toEqual([
      {
        askId: asked.askId,
        state: "discarded",
        cursor: `${asked.epoch}.3`,
        events: [
          expect.objectContaining({ type: "answer", questionId: "cache", value: redis }),
          { cursor: `${asked.epoch}.3`, type: "discarded", reason: "board-closed" },
        ],
        unchecked: true,
      },
    ]);
    expect(collected.outcome).toBeUndefined();
    const page = await request(Number(link.port), `${link.pathname}${link.search}`);
    expect(page.status).toBe(BOARD_RESPONSES.discardedLink.status);
    run.emit("SIGTERM");
    expect(await run.session.ended).toBe(0);
  });

  test("fetch of a question the agent deleted from an ask later discarded answers discarded, not deleted", async () => {
    const { script } = recorder("deleted-then-discarded");
    const time = manualClock();
    const run = await start({ BROWSER: script }, CLAUDE_CODE, time.clock);
    const asked = await run.call("ask", threeQuestions("gone-discard-k4p2"));
    const link = new URL(asked.board);
    const board = await openSocket(Number(link.port), asked.askId, {
      token: link.searchParams.get("t"),
    });
    board.send({ version, type: "connect", token: link.searchParams.get("t") });
    expect(await board.next()).toMatchObject({ type: "board" });
    expect(await board.next()).toMatchObject({ type: "state" });

    await run.call("update", {
      askId: asked.askId,
      actions: [{ action: "delete", questionId: "queue" }],
    });
    const before = await run.call("fetch", { askId: asked.askId, questionId: "queue" });
    expect(before).toMatchObject({ askId: asked.askId, questionId: "queue", outcome: "deleted" });

    board.socket.close();
    await board.closed();
    await until(() => time.delays.includes(GRACE_PERIOD_MS));
    time.advance(GRACE_PERIOD_MS);
    // The discard is the ask's, whatever it held: the typed result names no question.
    await Bun.sleep(30);
    for (const questionId of ["queue", "database"]) {
      const after = await run.call("fetch", { askId: asked.askId, questionId });
      expect(after).toEqual({
        versions: expect.anything(),
        epoch: asked.epoch,
        askId: asked.askId,
        outcome: "discarded",
      });
    }
    run.emit("SIGTERM");
    expect(await run.session.ended).toBe(0);
  });

  test("no environment variable changes the grace period, and the entry point gives no clock", async () => {
    const { script } = recorder("no-override");
    const time = manualClock();
    const overrides = {
      ASKSTAGE_GRACE_PERIOD_MS: "1",
      ASKSTAGE_GRACE_MS: "1",
      ASKSTAGE_GRACE: "1",
      GRACE_PERIOD_MS: "1",
    };
    const run = await start({ BROWSER: script, ...overrides }, CLAUDE_CODE, time.clock);
    const asked = await run.call("ask", composedAsk("no-override-board"));
    const link = new URL(asked.board);
    const board = await openSocket(Number(link.port), asked.askId, {
      token: link.searchParams.get("t"),
    });
    board.send({ version, type: "connect", token: link.searchParams.get("t") });
    await board.next();
    await board.next();
    board.socket.close();
    await board.closed();
    await until(() => time.delays.length > 0);
    expect(time.delays).toEqual([GRACE_PERIOD_MS]);
    run.emit("SIGTERM");
    expect(await run.session.ended).toBe(0);
    // The shipped bundle's entry point passes no clock: the system clock and the contract's grace
    // period run, and nothing it reads names a grace period.
    const entry = readFileSync(join(import.meta.dir, "..", "src", "main.ts"), "utf8");
    expect(entry).not.toMatch(/clock|grace/i);
    const composition = readFileSync(
      join(import.meta.dir, "..", "src", "session-process.ts"),
      "utf8",
    );
    expect(composition).not.toMatch(/GRACE|env\.[A-Z_]*GRACE/);
  });
});

// Page contract 6.6: the user's chat and change requests reach a waiting `collect` at once, whatever
// question it waits on (#50). The Help menu's bug report and feedback are chat messages in fixed
// words, as the shell sends them (packages/view/src/shell/feedback/help.ts).
describe("a waiting collect and the chat", () => {
  test.each([
    ["a chat message bound to no question", { text: "What does the second option cost?" }],
    [
      "a change request on another question",
      { text: "Add a third option.", questionId: "cache", change: true },
    ],
    ["the Help menu's bug report", { text: "I want to report a bug in AskStage." }],
    ["the Help menu's feedback", { text: "I want to give feedback on AskStage." }],
  ])("returns at once on %s", async (_, chat) => {
    const { script } = recorder("chat-wake");
    const run = await start({ BROWSER: script });
    const asked = await run.call("ask", threeQuestions("chat-wake-q7v3"));
    const link = new URL(asked.board);
    const board = await openSocket(Number(link.port), asked.askId, {
      token: link.searchParams.get("t"),
    });
    board.send({ version, type: "connect", token: link.searchParams.get("t") });
    expect(await board.next()).toMatchObject({ type: "board" });
    expect(await board.next()).toMatchObject({ type: "state", state: "waiting" });

    const waiting = run.call("collect", {
      asks: [{ askId: asked.askId, after: asked.cursor }],
      wait: { askId: asked.askId, questionId: "database" },
    });
    expect(await board.next()).toMatchObject({ type: "state", agent: "waiting" });
    await board.send({ version, id: 1, type: "chat", ...chat });
    expect(await board.next()).toEqual({ version, type: "done", id: 1 });

    const collected = await waiting;
    expect(collected.outcome).toBeUndefined();
    expect(collected.asks).toEqual([
      expect.objectContaining({
        askId: asked.askId,
        state: "waiting",
        events: [expect.objectContaining({ type: "chat", ...chat })],
      }),
    ]);
    run.emit("SIGTERM");
    expect(await run.session.ended).toBe(0);
  });
});

describe("the session project root", () => {
  test("is the real path of CLAUDE_PROJECT_DIR", () => {
    const linked = join(dirname(project), "linked-project");
    symlinkSync(project, linked);
    expect(sessionProjectRoot({ CLAUDE_PROJECT_DIR: linked })).toBe(realpathSync(project));
    expect(sessionProjectRoot({ CLAUDE_PROJECT_DIR: project })).toBe(realpathSync(project));
  });

  test("is absent when the variable is not set, is empty or names no folder", () => {
    expect(sessionProjectRoot({})).toBeUndefined();
    expect(sessionProjectRoot({ CLAUDE_PROJECT_DIR: "" })).toBeUndefined();
    const gone = join(dirname(project), "removed-project");
    mkdirSync(gone);
    expect(sessionProjectRoot({ CLAUDE_PROJECT_DIR: join(gone, "not-there") })).toBeUndefined();
  });

  // A relative path would resolve against the working folder, which never stands in.
  test("is absent for a relative path, even one naming the project from the working folder", () => {
    const named = relative(process.cwd(), project);
    expect(realpathSync(named)).toBe(realpathSync(project));
    expect(sessionProjectRoot({ CLAUDE_PROJECT_DIR: named })).toBeUndefined();
    expect(sessionProjectRoot({ CLAUDE_PROJECT_DIR: "." })).toBeUndefined();
  });

  test("is absent when the path, or the one its link points to, names a file", () => {
    const file = join(dirname(project), "project-file.txt");
    writeFileSync(file, "not a folder");
    const linked = join(dirname(project), "linked-file");
    symlinkSync(file, linked);
    expect(sessionProjectRoot({ CLAUDE_PROJECT_DIR: file })).toBeUndefined();
    expect(sessionProjectRoot({ CLAUDE_PROJECT_DIR: linked })).toBeUndefined();
  });
});

// The Snapshot writer the entry point composes beside push delivery's ports, with the session
// project root as its root, reached through the snapshot tool.

const snapshotsOf = (folder: string): string[] => {
  const snapshots = join(folder, ".askstage", "snapshots");
  return existsSync(snapshots) ? readdirSync(snapshots).sort() : [];
};

describe("Snapshots in the composed session process", () => {
  test("an ask answered on the board and the snapshot tool's Snapshot leave one file, which outlives the session", async () => {
    const { script } = recorder("snapshot");
    const run = await start({ BROWSER: script });
    const asked = await run.call("ask", composedAsk("snapshot-board-r7t2"));
    const link = new URL(asked.board);
    const token = link.searchParams.get("t") ?? "";
    const board = await openSocket(Number(link.port), asked.askId, { token });
    board.send({ version, type: "connect", token });
    expect(await board.next()).toMatchObject({ type: "board" });
    expect(await board.next()).toMatchObject({ type: "state", state: "waiting" });
    expect(await answerOnSocket(board, "database")).toMatchObject({
      type: "state",
      state: "answered",
    });

    const before = snapshotsOf(project);
    const taken = await run.call("snapshot", { askId: asked.askId });
    expect(taken).toMatchObject({ askId: asked.askId, state: "answered", unchecked: true });
    expect(dirname(taken.path)).toBe(join(realpathSync(project), ".askstage", "snapshots"));
    expect(basename(taken.path)).toMatch(new RegExp(SNAPSHOT_NAME_PATTERN));
    expect(snapshotsOf(project)).toEqual([...before, basename(taken.path)].sort());

    const text = readFileSync(taken.path, "utf8");
    const data = JSON.parse(text);
    expect(data).toMatchObject({
      version: expect.any(String),
      epoch: asked.epoch,
      takenAt: expect.any(String),
      ask: {
        askId: asked.askId,
        state: "answered",
        document: { askId: asked.askId, title: "Order database" },
        status: { questions: [{ id: "database", status: "answered" }] },
      },
    });
    expect(data.log).toEqual([
      expect.objectContaining({
        type: "answer",
        value: plainValue(["postgresql"]),
        who: "Paola Greco",
      }),
    ]);
    const session = JSON.parse(await waitForFile(run.sessionFile)) as { sessionToken: string };
    expect(text).not.toContain(token);
    expect(text).not.toContain(session.sessionToken);

    // stdin's end discards the ask; the Snapshot stays as it was.
    await run.client.close();
    expect(await run.session.ended).toBe(0);
    expect(readFileSync(taken.path, "utf8")).toBe(text);
    expect(snapshotsOf(project)).toContain(basename(taken.path));
  });

  test("without CLAUDE_PROJECT_DIR, a Snapshot is refused naming the variable, creating nothing", async () => {
    const { script, record } = recorder("snapshot-no-root");
    const run = await start({ BROWSER: script, CLAUDE_PROJECT_DIR: undefined });
    const asked = await run.call("ask", composedAsk("snapshot-no-root-b4n8"));
    expect(await launchedBoard(await waitForFile(record), String(asked.board))).toBe(
      boardTarget(String(asked.board)),
    );
    // The session's working folder, which stands in for the project in its display only.
    const working = dirname(project);
    const before = readdirSync(working).sort();
    const refused = await run.callRaw("snapshot", { askId: asked.askId });
    expect(refused.isError).toBe(true);
    const [content] = refused.content as { text: string }[];
    expect(content?.text).toStartWith(
      `No Snapshot was taken of the ask "${asked.askId}": CLAUDE_PROJECT_DIR is not set`,
    );
    expect(existsSync(join(working, ".askstage", "snapshots"))).toBe(false);
    expect(readdirSync(working).sort()).toEqual(before);
    expect(run.stderr).toContain(
      "askstage: no Snapshot without a session project root: CLAUDE_PROJECT_DIR is not set",
    );
    run.emit("SIGTERM");
    expect(await run.session.ended).toBe(0);
  });
});
