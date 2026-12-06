import { describe, expect, test } from "bun:test";
import { BOARD_CLOSE_CODES, PAGE_LIMITS } from "@askstage/contract";
import {
  CLOSE_GRACE_MS,
  MESSAGE_MAX_BYTES,
  PRE_CONNECT_MAX_BYTES,
} from "../../src/board-host/boards.ts";
import {
  clientFrame,
  connectBoard,
  firstQuestionState,
  freeRange,
  openSocket,
  PLAIN,
  rawUpgrade,
  startHost,
  version,
} from "./helpers.ts";

// A socket that does not start with its token: until its `connect` is accepted, a socket costs the
// host little. A first message that is not `connect` with the board's token is refused before the
// schema validator reads it, a socket may send far less before `connect` than a live board may, and
// a refused socket that never answers the close is ended.

const { askId, token, questionId } = PLAIN;

// A draft request of the plain question, carrying `value`.
const draftOf = (value: unknown) => ({
  version,
  type: "draft",
  id: 1,
  questionId,
  wording: 1,
  value,
});

// An object whose members name nothing the schema allows: the validator reports each one.
const manyKeys = (count: number): Record<string, unknown> =>
  Object.fromEntries(Array.from({ length: count }, (_, n) => [`q${n}`, { rev: 0 }]));

describe("a first message that is not connect with the board's token", () => {
  test("a connect with a wrong token is refused for the token, not for what else is wrong with it", async () => {
    const fixture = startHost({
      ports: await freeRange(1),
      tokens: [token],
      limits: { preConnectMaxBytes: MESSAGE_MAX_BYTES },
    });
    try {
      const { port } = await fixture.ask(askId);
      const socket = await openSocket(port, askId);
      // Schema-invalid as well: the token is looked at first, so this is the token's refusal.
      await socket.send({ version, type: "connect", token: "wrong", ...manyKeys(3_000) });
      const refused = (await socket.next()) as { reason: string; detail: string };
      expect(refused.reason).toBe("token");
      expect(refused.detail).toContain("does not open a board");
      expect(await socket.closed()).toBe(BOARD_CLOSE_CODES.refused);
      expect(socket.pending).toEqual([]);
    } finally {
      await fixture.host.close();
    }
  });

  test("a draft with thousands of entries is refused at once, before any schema check", async () => {
    const fixture = startHost({
      ports: await freeRange(1),
      tokens: [token],
      limits: { preConnectMaxBytes: MESSAGE_MAX_BYTES },
    });
    try {
      const { port } = await fixture.ask(askId);
      const socket = await openSocket(port, askId);
      await socket.send(draftOf(manyKeys(3_000)));
      const refused = (await socket.next()) as { reason: string; detail: string };
      expect(refused.reason).toBe("token");
      expect(refused.detail).toContain("the first message");
      expect(await socket.closed()).toBe(BOARD_CLOSE_CODES.refused);
      expect(socket.pending).toEqual([]);
      expect(firstQuestionState(fixture.core, askId)).toBe("open");
    } finally {
      await fixture.host.close();
    }
  });
});

describe("what a socket may send before connect", () => {
  test("the bound sits far below a live board's and far above a connect", () => {
    expect(PRE_CONNECT_MAX_BYTES).toBe(8 * 1024);
    expect(PRE_CONNECT_MAX_BYTES).toBeLessThan(MESSAGE_MAX_BYTES / 4);
    expect(PRE_CONNECT_MAX_BYTES).toBeGreaterThan(
      JSON.stringify({ version, type: "connect", token: "t".repeat(256) }).length * 10,
    );
  });

  test("a first message over the bound is cut off unanswered, even within a live board's limit", async () => {
    const fixture = startHost({ ports: await freeRange(1), tokens: [token] });
    try {
      const { port } = await fixture.ask(askId);
      const socket = await openSocket(port, askId);
      const value = "x".repeat(PRE_CONNECT_MAX_BYTES * 2);
      expect(value.length).toBeLessThan(MESSAGE_MAX_BYTES);
      await socket.send(draftOf(value));
      expect(await socket.closed()).toBe(1006);
      expect(socket.pending).toEqual([]);
    } finally {
      await fixture.host.close();
    }
  });

  test("a first message of 1 MB is cut off unanswered, and the host keeps serving", async () => {
    const fixture = startHost({ ports: await freeRange(1), tokens: [token] });
    try {
      const { port } = await fixture.ask(askId);
      const socket = await openSocket(port, askId);
      await socket.send(draftOf("x".repeat(1024 * 1024)));
      expect([1006, 1009]).toContain(await socket.closed());
      expect(socket.pending).toEqual([]);
      const tab = await openSocket(port, askId);
      await tab.send({ version, type: "connect", token });
      expect(await tab.next()).toMatchObject({ type: "board" });
    } finally {
      await fixture.host.close();
    }
  });

  test("is counted as it arrives: a frame announced within the live limit is cut off before the rest is sent", async () => {
    const fixture = startHost({
      ports: await freeRange(1),
      tokens: [token],
      limits: { connectTimeoutMs: 60_000 },
    });
    try {
      const { port } = await fixture.ask(askId);
      const announced = clientFrame(
        JSON.stringify({ version, type: "draft", junk: "x".repeat(MESSAGE_MAX_BYTES - 1024) }),
      );
      // Under the live limit, so the frame's header is accepted; only the count of what arrives
      // before `connect` can end the socket, with most of the frame still unsent.
      expect(announced.length).toBeLessThan(MESSAGE_MAX_BYTES);
      const peer = await rawUpgrade(port, askId, announced.subarray(0, PRE_CONNECT_MAX_BYTES * 2));
      expect(await peer.endedWithin(2_000)).toBe(true);
      peer.socket.destroy();
      expect(fixture.reported).toEqual([]);
    } finally {
      await fixture.host.close();
    }
  });

  test("a peer that stays within the bound is not cut off by the count", async () => {
    const fixture = startHost({
      ports: await freeRange(1),
      tokens: [token],
      limits: { connectTimeoutMs: 60_000 },
    });
    try {
      const { port } = await fixture.ask(askId);
      const announced = clientFrame(
        JSON.stringify({ version, type: "draft", junk: "x".repeat(MESSAGE_MAX_BYTES - 1024) }),
      );
      const peer = await rawUpgrade(port, askId, announced.subarray(0, PRE_CONNECT_MAX_BYTES / 2));
      expect(await peer.endedWithin(300)).toBe(false);
      peer.socket.destroy();
    } finally {
      await fixture.host.close();
    }
  });

  test("a connected board still sends a draft near the value limit, taken whole", async () => {
    const fixture = startHost({ ports: await freeRange(1), tokens: [token] });
    try {
      const { port } = await fixture.ask(askId);
      const tab = await connectBoard(port, askId, token);
      const value = { options: [], text: "€".repeat(PAGE_LIMITS.valueChars - 100) };
      const message = JSON.stringify({ ...draftOf(value), summary: "A long answer" });
      expect(Buffer.byteLength(message)).toBeGreaterThan(PRE_CONNECT_MAX_BYTES * 4);
      expect(Buffer.byteLength(message)).toBeLessThanOrEqual(MESSAGE_MAX_BYTES);
      tab.socket.send(message);
      expect(await tab.next()).toEqual({ version, type: "done", id: 1 });
      expect(await tab.next()).toMatchObject({
        type: "state",
        questions: [{ id: questionId, status: "open", draft: { value } }],
      });
      expect(tab.pending).toEqual([]);
    } finally {
      await fixture.host.close();
    }
  });
});

describe("a socket refused before connect", () => {
  test("that never answers the close is ended within the close bound", async () => {
    const fixture = startHost({ ports: await freeRange(1), tokens: [token] });
    try {
      const { port } = await fixture.ask(askId);
      const peer = await rawUpgrade(port, askId);
      peer.socket.write(clientFrame(JSON.stringify({ version, type: "draft" })));
      expect(await peer.endedWithin(CLOSE_GRACE_MS + 1_500)).toBe(true);
      peer.socket.destroy();
    } finally {
      await fixture.host.close();
    }
  });
});
