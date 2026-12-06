import { describe, expect, test } from "bun:test";
import { BOARD_CLOSE_CODES, ITEM_MAX_CHARS, ITEMS_MAX } from "@askstage/contract";
import { createBoardHost, type HostCore } from "../../src/board-host/index.ts";
import { fakeHostCore } from "./fake-core.ts";
import {
  connectBoard,
  freeRange,
  openSocket,
  PLAIN,
  request,
  silentSocket,
  startHost,
  version,
} from "./helpers.ts";

// How the host holds its sockets: closing the host, a failure inside it, a peer that sends without
// reading, and the sockets that do not send their first message.

const { askId, token } = PLAIN;
const answer = { version, type: "answer", itemId: PLAIN.itemId, rev: 1, value: "PostgreSQL" };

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

describe("the largest board", () => {
  test("opens whole with the default limits: its document and state fit the send buffer", async () => {
    const fixture = startHost({ ports: await freeRange(1) });
    try {
      // Items near the size bound, of two-byte characters, as many as an ask holds.
      const text = "é".repeat(ITEM_MAX_CHARS - 100);
      const items = Array.from({ length: ITEMS_MAX }, (_, at) => ({ id: `item-${at}`, text }));
      const big = "largest-board-q4m2";
      const { port, token: bigToken } = await fixture.ask(big, { askId: big, items });
      const tab = await openSocket(port, big);
      await tab.send({ version, type: "connect", token: bigToken });
      expect(await tab.next()).toMatchObject({ type: "board" });
      expect(await tab.next()).toMatchObject({ type: "state" });
      expect(fixture.reported).toEqual([]);
    } finally {
      await fixture.host.close();
    }
  }, 30_000);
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
      await tab.send(answer);
      expect(await tab.next()).toMatchObject({ type: "state", state: "answered" });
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
