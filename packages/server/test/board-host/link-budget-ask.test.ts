import { describe, expect, test } from "bun:test";
import { createBoardHost } from "../../src/board-host/index.ts";
import { LINK_BUDGET_CAPACITY } from "../../src/board-host/link-budget.ts";
import { fakeHostCore, plainView } from "./fake-core.ts";
import { freeRange, openSocket, PLAIN, version } from "./helpers.ts";
import { shell } from "./protocol-requests.ts";
import { TEST_SHELL } from "./test-shell.ts";

// The count of linked-file requests belongs to the ask (board protocol 1.4; threat model, T-16, F9):
// every connection of one ask shares it, a connection that takes the board over gets it as it
// stands, so reconnecting refills nothing, another ask has its own, it is gone when the ask is
// discarded, and time refills it. The fake core knows no links, so a request that the count lets
// through is refused `unknown-link`, and one it does not is refused `link-busy`.

const { token } = PLAIN;
const ONE = plainView.askId;
const OTHER = "other-ask-x7k2";

const setup = async () => {
  const fake = fakeHostCore();
  let now = Date.parse("2026-12-08T10:00:00Z");
  const host = createBoardHost({
    core: () => ({
      ...fake.core,
      board: (askId) => (askId === ONE || askId === OTHER ? { ...fake.view, askId } : undefined),
    }),
    shell: TEST_SHELL,
    report: () => undefined,
    ports: await freeRange(1),
    token: () => token,
    now: () => now,
  } as Parameters<typeof createBoardHost>[0]);
  const port = Number(new URL(await host.address.link(ONE)).port);
  const open = async (askId = ONE) => {
    if (askId !== ONE) await host.address.link(askId);
    const socket = await openSocket(port, askId);
    await socket.send({ version, type: "connect", token });
    await socket.next();
    await socket.next();
    return socket;
  };
  let id = 0;
  const reason = async (socket: Awaited<ReturnType<typeof open>>) => {
    id += 1;
    await socket.send(shell("read", id, { key: 1 }));
    return ((await socket.next()) as { reason: string }).reason;
  };
  const spend = async (socket: Awaited<ReturnType<typeof open>>) => {
    for (let at = 0; at < LINK_BUDGET_CAPACITY; at += 1)
      expect(await reason(socket)).toBe("unknown-link");
    expect(await reason(socket)).toBe("link-busy");
  };
  return {
    fake,
    host,
    open,
    reason,
    spend,
    advance: (ms: number) => {
      now += ms;
    },
  };
};

describe("the count of linked-file requests is the ask's", () => {
  test("a connection that takes the board over gets the count as it stands: reconnecting refills nothing", async () => {
    const { host, open, reason, spend } = await setup();
    try {
      const first = await open();
      await spend(first);
      const second = await open();
      expect(await reason(second)).toBe("link-busy");
      const third = await open();
      expect(await reason(third)).toBe("link-busy");
    } finally {
      await host.close();
    }
  });

  test("the connections of one ask draw on one count, and the tab that was moved takes nothing back", async () => {
    const { host, open, reason } = await setup();
    try {
      const first = await open();
      for (let at = 0; at < 40; at += 1) expect(await reason(first)).toBe("unknown-link");
      const second = await open();
      for (let at = 0; at < LINK_BUDGET_CAPACITY - 40; at += 1) {
        expect(await reason(second)).toBe("unknown-link");
      }
      expect(await reason(second)).toBe("link-busy");
    } finally {
      await host.close();
    }
  });

  test("another ask has its own count", async () => {
    const { host, open, reason, spend } = await setup();
    try {
      await spend(await open(ONE));
      const other = await open(OTHER);
      expect(await reason(other)).toBe("unknown-link");
      expect(await reason(await open(ONE))).toBe("link-busy");
    } finally {
      await host.close();
    }
  });

  test("time still refills it: a second gives 32 requests, on the host's clock", async () => {
    const { host, open, reason, spend, advance } = await setup();
    try {
      const board = await open();
      await spend(board);
      advance(1_000);
      const again = await open();
      for (let at = 0; at < 32; at += 1) expect(await reason(again)).toBe("unknown-link");
      expect(await reason(again)).toBe("link-busy");
    } finally {
      await host.close();
    }
  });

  test("a closed ask keeps its count as it stands: link requests are still counted, and a reconnect does not refill it", async () => {
    const { fake, host, open, reason, spend } = await setup();
    try {
      const board = await open();
      for (let at = 0; at < 50; at += 1) expect(await reason(board)).toBe("unknown-link");
      fake.emit({ type: "closed", askId: ONE, reason: "user" });
      expect(((await board.next()) as { type: string }).type).toBe("closed");
      // The ask is closed and still answers link requests: they draw on the same count.
      for (let at = 0; at < LINK_BUDGET_CAPACITY - 50; at += 1) {
        expect(await reason(board)).toBe("unknown-link");
      }
      expect(await reason(board)).toBe("link-busy");
      const again = await open();
      expect(await reason(again)).toBe("link-busy");
    } finally {
      await host.close();
    }
  });

  test("the count is gone when the ask is discarded: the ask's name starts again with a full one", async () => {
    const { fake, host, open, reason, spend } = await setup();
    try {
      const board = await open();
      await spend(board);
      fake.emit({ type: "discarded", askId: ONE, reason: "board-closed" });
      await board.next();
      await board.closed();
      const fresh = await open();
      expect(await reason(fresh)).toBe("unknown-link");
    } finally {
      await host.close();
    }
  });

  test("the count is gone when the ask is discarded with no board open, too", async () => {
    const { fake, host, open, reason, spend } = await setup();
    try {
      const board = await open();
      await spend(board);
      board.socket.close();
      await board.closed();
      fake.emit({ type: "discarded", askId: ONE, reason: "board-closed" });
      const fresh = await open();
      expect(await reason(fresh)).toBe("unknown-link");
    } finally {
      await host.close();
    }
  });
});
