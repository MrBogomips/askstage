import { describe, expect, test } from "bun:test";
import { BOARD_CLOSE_CODES, BOARD_RESPONSES, GRACE_PERIOD_MS } from "@askstage/contract";
import { createBoardHost } from "../../src/board-host/index.ts";
import { type FakeHostCore, fakeHostCore, plainView } from "./fake-core.ts";
import {
  answerOnBoard,
  freeRange,
  manualClock,
  openSocket,
  PLAIN,
  plainValue,
  request,
  startHost,
  version,
} from "./helpers.ts";
import { TEST_SHELL } from "./test-shell.ts";

// Connections reported to the core and one live board per ask: what board-host reports to ask-core,
// the takeover that moves the board from one tab to another, and a board gone past the grace
// period.

const { token } = PLAIN;
const plainAsk = plainView.askId;

const hostOf = async (fake: FakeHostCore) => {
  const host = createBoardHost({
    core: () => fake.core,
    shell: TEST_SHELL,
    report: () => undefined,
    ports: await freeRange(1),
    token: () => token,
  });
  const link = new URL(await host.address.link(plainAsk));
  const port = Number(link.port);
  const open = async () => {
    const socket = await openSocket(port, plainAsk);
    await socket.send({ version, type: "connect", token });
    return socket;
  };
  return { host, open, port };
};

const types = async (socket: { next(): Promise<unknown> }, count: number) => {
  const seen: string[] = [];
  for (let n = 0; n < count; n += 1) seen.push(((await socket.next()) as { type: string }).type);
  return seen;
};

describe("connections reported to the core", () => {
  test("an accepted board is one connection, and its close one disconnection", async () => {
    const fake = fakeHostCore();
    const { host, open } = await hostOf(fake);
    try {
      const tab = await open();
      await types(tab, 2);
      expect(fake.reports()).toEqual(["connected"]);
      tab.socket.close();
      await tab.closed();
      await Bun.sleep(20);
      expect(fake.reports()).toEqual(["connected", "disconnected"]);
    } finally {
      await host.close();
    }
  });

  test("a takeover is no disconnection: ask-core hears one connection, and the live tab's close", async () => {
    const fake = fakeHostCore();
    const { host, open } = await hostOf(fake);
    try {
      const first = await open();
      await types(first, 2);
      const second = await open();
      expect(await first.next()).toEqual({ version, type: "moved" });
      expect(await first.closed()).toBe(BOARD_CLOSE_CODES.moved);
      expect(await types(second, 2)).toEqual(["board", "state"]);
      await Bun.sleep(20);
      expect(fake.reports()).toEqual(["connected"]);
      second.socket.close();
      await second.closed();
      await Bun.sleep(20);
      expect(fake.reports()).toEqual(["connected", "disconnected"]);
    } finally {
      await host.close();
    }
  });

  test("a refused connect, a socket that never connects and the host's own close report nothing", async () => {
    const fake = fakeHostCore();
    const { host, port, open } = await hostOf(fake);
    const refused = await openSocket(port, plainAsk);
    await refused.send({ version, type: "connect", token: "wrong-token-xxxxxxxxxx" });
    expect(await refused.closed()).toBe(BOARD_CLOSE_CODES.refused);
    const silent = await openSocket(port, plainAsk);
    silent.socket.close();
    await silent.closed();
    const live = await open();
    await types(live, 2);
    await host.close();
    expect(await live.closed()).toBe(1001);
    await Bun.sleep(20);
    expect(fake.reports()).toEqual(["connected"]);
  });
});

describe("one live board per ask", () => {
  test("a takeover tells the older tab it moved, then closes it with the moved code", async () => {
    const fake = fakeHostCore();
    const { host, open } = await hostOf(fake);
    try {
      const first = await open();
      await types(first, 2);
      const second = await open();
      expect(await first.next()).toEqual({ version, type: "moved" });
      expect(await first.closed()).toBe(BOARD_CLOSE_CODES.moved);
      expect(BOARD_CLOSE_CODES.moved).toBe(4409);
      expect(await types(second, 2)).toEqual(["board", "state"]);
      expect(first.pending).toEqual([]);
    } finally {
      await host.close();
    }
  });

  test("the moved tab's commands go nowhere; the live tab's reach the core", async () => {
    const fake = fakeHostCore();
    const { host, open } = await hostOf(fake);
    try {
      const first = await open();
      await types(first, 2);
      const second = await open();
      await first.closed();
      await types(second, 2);
      const act = { version, type: "postpone", id: 1, questionId: PLAIN.questionId };
      try {
        await first.send(act);
      } catch {
        // The socket is closed: the command cannot even be sent.
      }
      await Bun.sleep(30);
      expect(fake.commands()).toEqual([]);
      await second.send(act);
      await types(second, 2);
      expect(fake.commands()).toEqual([{ kind: "postpone", questionId: PLAIN.questionId }]);
    } finally {
      await host.close();
    }
  });

  test("a third tab takes the board from the second, and the first stays closed", async () => {
    const fake = fakeHostCore();
    const { host, open } = await hostOf(fake);
    try {
      const first = await open();
      await types(first, 2);
      const second = await open();
      await types(second, 2);
      const third = await open();
      expect(await second.next()).toEqual({ version, type: "moved" });
      expect(await second.closed()).toBe(BOARD_CLOSE_CODES.moved);
      expect(await first.closed()).toBe(BOARD_CLOSE_CODES.moved);
      expect(await types(third, 2)).toEqual(["board", "state"]);
      expect(fake.reports()).toEqual(["connected"]);
    } finally {
      await host.close();
    }
  });

  test("the live tab alone hears the core's events", async () => {
    const fake = fakeHostCore();
    const { host, open } = await hostOf(fake);
    try {
      const first = await open();
      await types(first, 2);
      const second = await open();
      await types(second, 2);
      expect(await first.next()).toMatchObject({ type: "moved" });
      await first.closed();
      fake.emit({ type: "state", askId: plainAsk });
      expect(await second.next()).toMatchObject({ type: "state" });
      expect(first.pending).toEqual([]);
    } finally {
      await host.close();
    }
  });
});

describe("a board gone past the grace period", () => {
  test("is discarded: its link opens the discarded page and its token stops working", async () => {
    const time = manualClock();
    const fixture = startHost({ ports: await freeRange(1), tokens: [token], clock: time.clock });
    try {
      const { port, link, askId } = await fixture.ask();
      const tab = await openSocket(port, askId);
      await tab.send({ version, type: "connect", token });
      await types(tab, 2);
      tab.socket.close();
      await tab.closed();
      await Bun.sleep(20);
      expect(time.delays).toEqual([GRACE_PERIOD_MS]);
      time.advance(GRACE_PERIOD_MS);
      const read = fixture.core.read(askId, `${fixture.core.epoch}.0`);
      expect(read.kind === "events" && read.events).toEqual([
        { cursor: `${fixture.core.epoch}.1`, type: "discarded", reason: "board-closed" },
      ]);
      const page = await request(port, link.slice(link.indexOf("/b/")));
      expect(page.status).toBe(BOARD_RESPONSES.discardedLink.status);
      const again = await openSocket(port, askId);
      await again.send({ version, type: "connect", token });
      expect(await again.next()).toMatchObject({ type: "refused", reason: "token" });
      expect(await again.closed()).toBe(BOARD_CLOSE_CODES.refused);
    } finally {
      await fixture.host.close();
    }
  });

  test("a reload within the grace period keeps the ask and its answers", async () => {
    const time = manualClock();
    const fixture = startHost({ ports: await freeRange(1), tokens: [token], clock: time.clock });
    try {
      const { port, askId } = await fixture.ask();
      const tab = await openSocket(port, askId);
      await tab.send({ version, type: "connect", token });
      await types(tab, 2);
      await answerOnBoard(tab);
      tab.socket.close();
      await tab.closed();
      await Bun.sleep(20);
      time.advance(GRACE_PERIOD_MS - 1);
      const back = await openSocket(port, askId);
      await back.send({ version, type: "connect", token });
      expect(await types(back, 1)).toEqual(["board"]);
      expect(await back.next()).toMatchObject({
        type: "state",
        state: "answered",
        questions: [
          { id: PLAIN.questionId, status: "answered", answer: { value: plainValue("sqlite") } },
        ],
      });
      time.advance(GRACE_PERIOD_MS);
      expect(time.pending()).toBe(0);
      expect(fixture.core.board(askId)?.state).toBe("answered");
    } finally {
      await fixture.host.close();
    }
  });

  test("a takeover starts no grace timer", async () => {
    const time = manualClock();
    const fixture = startHost({ ports: await freeRange(1), tokens: [token], clock: time.clock });
    try {
      const { port, askId } = await fixture.ask();
      const first = await openSocket(port, askId);
      await first.send({ version, type: "connect", token });
      await types(first, 2);
      const second = await openSocket(port, askId);
      await second.send({ version, type: "connect", token });
      expect(await first.next()).toMatchObject({ type: "moved" });
      expect(await first.closed()).toBe(BOARD_CLOSE_CODES.moved);
      await types(second, 2);
      expect(time.delays).toEqual([]);
      second.socket.close();
      await second.closed();
      await Bun.sleep(20);
      expect(time.delays).toEqual([GRACE_PERIOD_MS]);
    } finally {
      await fixture.host.close();
    }
  });
});
