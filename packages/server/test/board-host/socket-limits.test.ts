import { describe, expect, test } from "bun:test";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  BOARD_CLOSE_CODES,
  FEEDBACK_LIMITS,
  LINK_PICTURE_BYTES,
  LINK_VIEW_BYTES,
  NAME_MAX_CHARS,
  originMessage,
  PAGE_LIMITS,
  THREAD_WINDOW,
} from "@askstage/contract";
import { validateOrigin } from "@askstage/contract/validate";
import {
  LINK_PICTURE_MESSAGE_MAX_BYTES,
  LINK_TEXT_MESSAGE_MAX_BYTES,
  LOOK_OPENING_MAX_BYTES,
  MESSAGE_MAX_BYTES,
  OPENING_MAX_BYTES,
  SEND_BUFFER_MAX_BYTES,
} from "../../src/board-host/boards.ts";
import { createBoardHost, type HostCore } from "../../src/board-host/index.ts";
import {
  boardMessage,
  documentMessage,
  pictureMessage,
  stateMessage,
} from "../../src/board-host/messages.ts";
import { agentMessage } from "../../src/board-host/who-and-where.ts";
import { fakeHostCore } from "./fake-core.ts";
import {
  answerOnBoard,
  connectBoard,
  freeRange,
  openSocket,
  PLAIN,
  request,
  silentSocket,
  startHost,
  version,
} from "./helpers.ts";
import { TEST_SHELL } from "./test-shell.ts";

// How the host holds its sockets: closing the host, a failure inside it, a peer that sends without
// reading, and the sockets that do not send their first message.

const { askId, token } = PLAIN;

describe("closing the host", () => {
  test("closes every socket, accepted or not, and refuses new ones", async () => {
    const fixture = startHost({ ports: await freeRange(1), tokens: [token] });
    const { port } = await fixture.ask(askId);
    const liveTab = await connectBoard(port, askId, token);
    const waiting = await openSocket(port, askId);
    await fixture.host.close();
    expect(await liveTab.closed()).toBe(1001);
    expect(await waiting.closed()).toBe(1001);
    await expect(openSocket(port, askId)).rejects.toThrow();
  });

  test("ends sockets that do not answer the close within its bound", async () => {
    const fixture = startHost({ ports: await freeRange(1), tokens: [token] });
    const { port } = await fixture.ask(askId);
    const silent = await silentSocket(port, askId);
    const started = Date.now();
    await fixture.host.close();
    expect(Date.now() - started).toBeLessThan(1_000);
    silent.destroy();
  });
});

describe("a failure inside board-host", () => {
  test("is reported, answered with 500 over HTTP, and sends nothing over a socket", async () => {
    const failure = new Error("the core failed");
    const core: HostCore = {
      ...fakeHostCore().core,
      board: () => {
        throw failure;
      },
    };
    const reported: unknown[] = [];
    const host = createBoardHost({
      core: () => core,
      shell: TEST_SHELL,
      report: (error) => reported.push(error),
      ports: await freeRange(1),
      token: () => token,
    });
    try {
      const link = new URL(await host.address.link(askId));
      const port = Number(link.port);
      const page = await request(port, `${link.pathname}${link.search}`);
      expect(page.status).toBe(500);
      expect(page.body).not.toContain("the core failed");
      const socket = await openSocket(port, askId);
      await socket.send({ version, type: "connect", token });
      await Bun.sleep(50);
      expect(socket.pending).toEqual([]);
      expect(reported).toEqual([failure, failure]);
    } finally {
      await host.close();
    }
  });
});

describe("a peer that sends without reading", () => {
  // A masked text frame, as a client sends it; payloads under 126 bytes only.
  const frame = (text: string) => {
    const payload = Buffer.from(text);
    const mask = Buffer.from([1, 2, 3, 4]);
    const masked = payload.map((byte, at) => byte ^ (mask[at % 4] ?? 0));
    return Buffer.concat([Buffer.from([0x81, 0x80 | payload.length]), mask, masked]);
  };

  test("is ended once its socket holds too much unsent, and the host keeps serving", async () => {
    const fixture = startHost({
      ports: await freeRange(1),
      tokens: [token],
      limits: { sendBufferMaxBytes: 1024 * 1024 },
    });
    try {
      const { port } = await fixture.ask(askId);
      const peer = await silentSocket(port, askId);
      let ended = false;
      peer.on("close", () => {
        ended = true;
      });
      peer.on("error", () => undefined);
      peer.pause();
      peer.write(frame(JSON.stringify({ version, type: "connect", token })));
      const refused = frame("x");
      for (let sent = 0; sent < 40_000 && !ended; sent += 1) {
        if (!peer.write(refused)) await Bun.sleep(1);
      }
      // Reading again drains what reached the peer: an ended socket then closes, an open one stays.
      await Bun.sleep(100);
      peer.resume();
      for (let tries = 0; tries < 200 && !ended; tries += 1) await Bun.sleep(10);
      expect(ended).toBe(true);
      expect(fixture.reported.map(String)).toContainEqual(
        expect.stringContaining(`ended the board socket of ${askId}`),
      );
      const tab = await openSocket(port, askId);
      await tab.send({ version, type: "connect", token });
      expect(await tab.next()).toMatchObject({ type: "board" });
    } finally {
      await fixture.host.close();
    }
  });
});

// The characters that take the most bytes: three-byte ones where a bound counts UTF-16 units or
// must show, escaped control characters (six bytes) where it counts characters: an agent's reply may
// hold them, a user's message may not (Issue #233).
const WIDE = "\u0800";
const ESCAPED = "\u0001";

type Fixture = ReturnType<typeof startHost>;

/**
 * Fills an ask to every bound it can reach at once: its questions, answer values, summaries, the
 * answerer's name, the thread's window, the activity line and the agent's drafted Issue, and returns
 * its ID, port and token. It declares no page: a question a page lists has no plain form, so each
 * page would take a full declaration out of the opening for a file name of at most 255 characters.
 */
const largestAsk = async (fixture: Fixture) => {
  const questions = Array.from({ length: PAGE_LIMITS.questions }, (_, at) => {
    const id = `question-${String(at).padStart(3, "0")}`;
    const option = (n: number, description: string) => ({
      id: `o${n}`,
      label: WIDE.repeat(PAGE_LIMITS.optionChars),
      description,
    });
    const bare = {
      id,
      title: WIDE.repeat(PAGE_LIMITS.titleChars),
      topic: WIDE.repeat(PAGE_LIMITS.topicChars),
      plain: {
        text: WIDE.repeat(PAGE_LIMITS.plainTextChars),
        options: [option(1, ""), option(2, "")],
      },
    };
    const room = PAGE_LIMITS.questionChars - JSON.stringify(bare).length;
    const first = Math.min(room, PAGE_LIMITS.plainTextChars);
    return {
      ...bare,
      plain: {
        ...bare.plain,
        options: [option(1, WIDE.repeat(first)), option(2, WIDE.repeat(room - first))],
      },
    };
  });
  const big = "largest-board-q4m2";
  const asked = {
    askId: big,
    title: WIDE.repeat(PAGE_LIMITS.titleChars),
    expectedUser: WIDE.repeat(NAME_MAX_CHARS),
    // The ask's links at their bounds: a name of three-byte characters (a name holds no control character), the
    // longest address. A question's links are inside its declaration, which the 12,000 characters bound.
    links: Array.from({ length: PAGE_LIMITS.askLinks }, (_, at) => ({
      name: WIDE.repeat(PAGE_LIMITS.linkNameChars),
      url: `https://example.com/${String(at).padStart(3, "0")}${"a".repeat(PAGE_LIMITS.linkUrlChars - 23)}`,
    })),
    questions,
  };
  const { port, token: bigToken } = await fixture.ask(big, asked);
  const text = WIDE.repeat(
    PAGE_LIMITS.valueChars - JSON.stringify({ options: [], text: "" }).length,
  );
  for (const { id } of questions) {
    const drafted = fixture.core.shellCommand(big, {
      kind: "draft",
      questionId: id,
      wording: 1,
      value: { options: [], text },
      summary: WIDE.repeat(PAGE_LIMITS.summaryChars),
    });
    expect(drafted.ok).toBe(true);
  }
  const view = fixture.core.board(big);
  const drafts = view?.state === "discarded" ? [] : (view?.status.questions ?? []);
  const sent = fixture.core.shellCommand(big, {
    kind: "send",
    answers: drafts.map(({ id, draft }) => ({ questionId: id, draft: draft?.number ?? 0 })),
  });
  expect(sent.ok).toBe(true);
  for (let at = 0; at < THREAD_WINDOW; at += 1) {
    // The agent's replies fill the thread at the worst case; a user's message cannot (it holds no
    // control character), so the window is filled with replies.
    const reply = { action: "reply", text: ESCAPED.repeat(PAGE_LIMITS.chatChars) };
    expect(fixture.core.update({ askId: big, actions: [reply] }).kind).toBe("updated");
  }
  const activity = { action: "activity", text: WIDE.repeat(PAGE_LIMITS.activityChars) };
  // The drafted Issue in letters: under the bound on the address that opens it, one byte of JSON
  // for each character of the address is the most any character gives.
  const letters = (n: number) => "a".repeat(n);
  const issue = {
    action: "feedback",
    kind: "bug",
    title: letters(FEEDBACK_LIMITS.titleChars),
    environment: letters(FEEDBACK_LIMITS.environmentChars),
    happened: letters(FEEDBACK_LIMITS.sectionChars),
    expected: letters(FEEDBACK_LIMITS.sectionChars),
    steps: letters(FEEDBACK_LIMITS.sectionChars),
  };
  expect(fixture.core.update({ askId: big, actions: [activity, issue] }).kind).toBe("updated");
  return { big, port, bigToken };
};

const bytesOf = (message: unknown): number => Buffer.byteLength(JSON.stringify(message), "utf8");

describe("the largest board", () => {
  test("its opening's messages, built at the bounds an ask reaches at once, fit the send buffer with a message to spare (#10)", async () => {
    const projectDir = await mkdtemp(join(tmpdir(), "askstage-largest-"));
    const fixture = startHost({ ports: await freeRange(1), projectDir });
    try {
      const { big } = await largestAsk(fixture);
      const view = fixture.core.board(big);
      if (view === undefined || view.state === "discarded") throw new Error("no open board");
      // Who asked and where, every field the origin message bounds at its bound.
      const origin = originMessage(`/${WIDE.repeat(255)}`, {
        origin: {
          label: WIDE.repeat(512),
          ordinal: Number.MAX_SAFE_INTEGER,
          directory: WIDE.repeat(4_096),
          branch: WIDE.repeat(1_024),
          worktree: WIDE.repeat(255),
        },
        // The agent's name at the 80 characters `origin.json` takes.
        agentName: WIDE.repeat(80),
        forUser: WIDE.repeat(NAME_MAX_CHARS),
      });
      expect(validateOrigin(origin).ok).toBe(true);
      const opening = [boardMessage(view), stateMessage(view), origin, agentMessage("working")];
      const bytes = opening.reduce((sum, message) => sum + bytesOf(message), 0);
      // Each message is checked against the buffer before it is sent, so the opening, then the
      // look (sent last, counted at the budget's own bound for it) and one more message must fit
      // while nothing has drained: a budget below what an ask can reach fails here. The budget also
      // counts what no ask holds at once (for each question an answer and a draft, a decline's
      // reason, and page files beside a plain form), about 4.3 MB this opening cannot fill.
      // A Markdown file read at the largest size the view reads, every byte a control character
      // that JSON escapes to six, can follow the opening before the peer has read any of it.
      // From minor 1.4 the answer names the file it read, a path of the most characters a link's
      // file takes, each one JSON escapes to six.
      const document = bytesOf(
        documentMessage(
          1,
          1,
          "\u0001".repeat(LINK_VIEW_BYTES),
          "\u0001".repeat(PAGE_LIMITS.linkFileChars),
        ),
      );
      expect(document).toBeLessThanOrEqual(LINK_TEXT_MESSAGE_MAX_BYTES);
      // A picture of the most bytes the view reads, in base64 (which JSON escapes nothing of), can
      // follow it before the peer has read either: the shell asks for a document's pictures while
      // the document is drawn.
      const picture = bytesOf(
        pictureMessage(
          1,
          1,
          "image/png",
          Buffer.alloc(LINK_PICTURE_BYTES, 7).toString("base64"),
          8192,
          8192,
        ),
      );
      expect(picture).toBeLessThanOrEqual(LINK_PICTURE_MESSAGE_MAX_BYTES);
      expect(
        bytes + LOOK_OPENING_MAX_BYTES + MESSAGE_MAX_BYTES + document + picture,
      ).toBeLessThanOrEqual(SEND_BUFFER_MAX_BYTES);
    } finally {
      await fixture.host.close();
      await rm(projectDir, { recursive: true, force: true });
    }
  }, 60_000);

  test("the buffer's budget is the largest opening, a message of the board's own, and a read and a picture in flight", () => {
    // What the opening built above leaves unused would hide a term dropped from the sum.
    expect(SEND_BUFFER_MAX_BYTES).toBe(
      OPENING_MAX_BYTES +
        MESSAGE_MAX_BYTES +
        LINK_TEXT_MESSAGE_MAX_BYTES +
        LINK_PICTURE_MESSAGE_MAX_BYTES,
    );
    expect(LINK_PICTURE_MESSAGE_MAX_BYTES).toBeGreaterThan(2_796_204);
  });

  test("opens whole with the default limits: its document and state fit the send buffer", async () => {
    // A project folder makes the host send the agent's status after the state, so the buffer is
    // checked with the whole opening in it. It fails well below the budget, not at its exact edge:
    // the kernel takes part of the opening before the next check; the test above pins the budget.
    const projectDir = await mkdtemp(join(tmpdir(), "askstage-largest-"));
    const fixture = startHost({ ports: await freeRange(1), projectDir });
    try {
      const { big, port, bigToken } = await largestAsk(fixture);
      const tab = await openSocket(port, big, { token: bigToken });
      await tab.send({ version, type: "connect", token: bigToken });
      expect(await tab.next()).toMatchObject({ type: "board" });
      expect(await tab.next()).toMatchObject({ type: "state" });
      await Bun.sleep(200);
      expect(fixture.reported).toEqual([]);
      expect(tab.socket.readyState).toBe(WebSocket.OPEN);
    } finally {
      await fixture.host.close();
      await rm(projectDir, { recursive: true, force: true });
    }
  }, 60_000);
});

describe("sockets that do not send their first message", () => {
  test("are refused with reason token and closed with 4403 once the connect timeout passes", async () => {
    const fixture = startHost({
      ports: await freeRange(1),
      tokens: [token],
      limits: { connectTimeoutMs: 100 },
    });
    try {
      const { port } = await fixture.ask(askId);
      const silent = await openSocket(port, askId);
      expect(await silent.next()).toEqual({
        version,
        type: "refused",
        reason: "token",
        detail: "the first message on a board's socket is connect with its token",
      });
      expect(await silent.closed()).toBe(BOARD_CLOSE_CODES.refused);
      expect(fixture.core.board(askId)?.state).toBe("waiting");
    } finally {
      await fixture.host.close();
    }
  });

  test("a socket that connects in time is left alone by the timer", async () => {
    const fixture = startHost({
      ports: await freeRange(1),
      tokens: [token],
      limits: { connectTimeoutMs: 100 },
    });
    try {
      const { port } = await fixture.ask(askId);
      const tab = await connectBoard(port, askId, token);
      await Bun.sleep(250);
      expect(tab.pending).toEqual([]);
      const { state } = await answerOnBoard(tab);
      expect(state).toMatchObject({ type: "state", state: "answered" });
    } finally {
      await fixture.host.close();
    }
  });

  test("beyond the cap, a new socket is closed with 1013, and is taken again once one connects", async () => {
    const fixture = startHost({
      ports: await freeRange(1),
      tokens: [token],
      limits: { waitingMax: 2 },
    });
    try {
      const { port } = await fixture.ask(askId);
      const first = await openSocket(port, askId);
      await openSocket(port, askId);
      const third = await openSocket(port, askId);
      // RFC 6455's "try again later": the board page reconnects with backoff after it.
      expect(await third.closed()).toBe(1013);
      expect(third.pending).toEqual([]);
      await first.send({ version, type: "connect", token });
      expect(await first.next()).toMatchObject({ type: "board" });
      await first.next();
      const fourth = await openSocket(port, askId);
      await fourth.send({ version, type: "connect", token });
      expect(await fourth.next()).toMatchObject({ type: "board" });
    } finally {
      await fixture.host.close();
    }
  });

  test("a waiting socket that closes frees its place", async () => {
    const fixture = startHost({
      ports: await freeRange(1),
      tokens: [token],
      limits: { waitingMax: 1 },
    });
    try {
      const { port } = await fixture.ask(askId);
      const leaving = await openSocket(port, askId);
      leaving.socket.close();
      await leaving.closed();
      await Bun.sleep(20);
      const next = await openSocket(port, askId);
      await next.send({ version, type: "connect", token });
      expect(await next.next()).toMatchObject({ type: "board" });
    } finally {
      await fixture.host.close();
    }
  });
});
