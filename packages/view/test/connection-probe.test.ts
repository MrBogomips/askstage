import { describe, expect, test } from "bun:test";
import { BOARD_PROTOCOL_VERSION, type RefusedMessage } from "@askstage/contract";
import {
  BoardConnection,
  type ConnectionEvents,
  type SocketLike,
} from "../src/shell/connection.ts";

// A socket that closes without ever having opened is what a refused upgrade looks like to a
// browser (close 1006, no status). The connection then asks the host about the board's own link,
// once per run of failures (Issue #9): when the host says the link is not this session's, it ends
// with the refusal for the token, as a refused `connect` does; a network error keeps the retry.

const version = BOARD_PROTOCOL_VERSION;

const rig = (probe: () => Promise<boolean>) => {
  const sockets: { listeners: Record<string, (event: never) => void> }[] = [];
  const refused: RefusedMessage[] = [];
  const lives: boolean[] = [];
  const waits: (() => void)[] = [];
  const events: ConnectionEvents = {
    board: () => undefined,
    state: () => undefined,
    closed: () => undefined,
    discarded: () => undefined,
    moved: () => undefined,
    refused: (message) => refused.push(message),
    live: (live) => lives.push(live),
  };
  let probes = 0;
  new BoardConnection({
    url: "ws://x",
    token: "t",
    events,
    probe: () => {
      probes += 1;
      return probe();
    },
    open: () => {
      const made: (typeof sockets)[number] = { listeners: {} };
      sockets.push(made);
      return {
        send: () => undefined,
        close: () => undefined,
        addEventListener: (type, listener) => {
          made.listeners[type] = listener;
        },
      } satisfies SocketLike;
    },
    timers: { set: (run) => waits.push(run) },
  });
  const last = () => sockets[sockets.length - 1];
  const failToOpen = async () => {
    last()?.listeners.close?.({ code: 1006 } as never);
    await Bun.sleep(0);
  };
  const retry = () => waits.shift()?.();
  return { sockets, refused, lives, waits, failToOpen, retry, probes: () => probes, last };
};

describe("a socket that closes without ever having opened", () => {
  test("ends with the token's refusal when the host says the link is not this session's, and opens no further socket", async () => {
    const run = rig(async () => true);
    await run.failToOpen();
    expect(run.refused).toMatchObject([{ version, type: "refused", reason: "token" }]);
    run.retry();
    expect(run.sockets).toHaveLength(1);
  });

  test("keeps retrying when the host cannot be reached, and asks again at the next failure", async () => {
    const run = rig(async () => {
      throw new Error("network");
    });
    await run.failToOpen();
    expect(run.refused).toEqual([]);
    run.retry();
    expect(run.sockets).toHaveLength(2);
    await run.failToOpen();
    expect(run.probes()).toBe(2);
    expect(run.refused).toEqual([]);
    run.retry();
    expect(run.sockets).toHaveLength(3);
  });

  test("asks once per run of failures when the host answers that the link is this session's", async () => {
    const run = rig(async () => false);
    for (let tries = 0; tries < 4; tries += 1) {
      await run.failToOpen();
      run.retry();
    }
    expect(run.probes()).toBe(1);
    expect(run.refused).toEqual([]);
    expect(run.sockets).toHaveLength(5);
  });

  test("asks again after a socket has opened and then a new run of failures starts", async () => {
    const run = rig(async () => false);
    await run.failToOpen();
    run.retry();
    run.last()?.listeners.open?.({} as never);
    run.last()?.listeners.close?.({ code: 1006 } as never);
    await Bun.sleep(0);
    expect(run.probes()).toBe(1);
    run.retry();
    await run.failToOpen();
    expect(run.probes()).toBe(2);
  });

  test("a socket that had opened and closed asks nothing", async () => {
    const run = rig(async () => true);
    run.last()?.listeners.open?.({} as never);
    run.last()?.listeners.close?.({ code: 1006 } as never);
    await Bun.sleep(0);
    expect(run.probes()).toBe(0);
    expect(run.refused).toEqual([]);
  });
});
