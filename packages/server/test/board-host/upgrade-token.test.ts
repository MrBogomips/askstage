import { describe, expect, test } from "bun:test";
import { BOARD_SOCKET_PROTOCOL, boardSocketProtocols } from "@askstage/contract";
import { WAITING_SOCKETS_MAX } from "../../src/board-host/boards.ts";
import {
  connectBoard,
  freeRange,
  openSocket,
  PLAIN,
  request,
  silentSocket,
  startHost,
} from "./helpers.ts";

// A WebSocket upgrade carries the board's token as a subprotocol value and is refused without it
// before a socket is held (NFR-2, AD-6, Issue #9).

const { askId, token } = PLAIN;

const started = async () => {
  const fixture = startHost({ ports: await freeRange(1), tokens: [token] });
  const { port } = await fixture.ask(askId);
  return { fixture, port };
};

describe("the upgrade's token", () => {
  test("a socket that offers the token opens, and the host selects the fixed protocol", async () => {
    const { fixture, port } = await started();
    try {
      const board = await openSocket(port, askId);
      expect(board.socket.protocol).toBe(BOARD_SOCKET_PROTOCOL);
      board.socket.close();
    } finally {
      await fixture.host.close();
    }
  });

  test("a missing, wrong, other-ask or fixed-only offer is refused with 403 and no socket", async () => {
    const { fixture, port } = await started();
    try {
      await expect(openSocket(port, askId, { token: null })).rejects.toThrow("403");
      await expect(openSocket(port, askId, { token: "not-the-token" })).rejects.toThrow("403");
      await expect(openSocket(port, "other-ask-aa11", { token })).rejects.toThrow("403");
      await expect(openSocket(port, askId, { protocols: ["askstage"] })).rejects.toThrow("403");
      // The token's value without the fixed protocol: a browser would not accept the answer.
      await expect(
        openSocket(port, askId, { protocols: [boardSocketProtocols(token)[1] ?? ""] }),
      ).rejects.toThrow("403");
      expect(fixture.reported).toEqual([]);
    } finally {
      await fixture.host.close();
    }
  });

  test("a refused upgrade still passes the Host and Origin checks first", async () => {
    const { fixture, port } = await started();
    try {
      await expect(openSocket(port, askId, { origin: "http://evil.example" })).rejects.toThrow(
        "403",
      );
      await expect(openSocket(port, askId, { origin: null })).rejects.toThrow("403");
    } finally {
      await fixture.host.close();
    }
  });

  test("token-less upgrades cannot fill the waiting sockets: a board with its token still opens", async () => {
    const { fixture, port } = await started();
    try {
      const refusals = await Promise.all(
        Array.from({ length: WAITING_SOCKETS_MAX + 5 }, () =>
          silentSocket(port, askId, null).then(
            () => "open",
            (error: Error) => error.message,
          ),
        ),
      );
      expect(new Set(refusals)).toEqual(new Set(["HTTP/1.1 403 Forbidden"]));
      const board = await connectBoard(port, askId, token);
      board.socket.close();
    } finally {
      await fixture.host.close();
    }
  });

  test("the shell's question about its own link: a HEAD of the board link says 403 for a token the host does not know, 200 for its own", async () => {
    const { fixture, port } = await started();
    try {
      const own = await request(port, `/b/${askId}?t=${token}`, { method: "HEAD" });
      expect(own.status).toBe(200);
      const stale = await request(port, `/b/${askId}?t=unknownTokenxxxxxxxxx`, { method: "HEAD" });
      expect(stale.status).toBe(403);
      expect(stale.body).toBe("");
    } finally {
      await fixture.host.close();
    }
  });
});
