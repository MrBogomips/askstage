import { describe, expect, test } from "bun:test";
import { BOARD_CLOSE_CODES, BOARD_RESPONSES } from "@askstage/contract";
import { validateBoardMessage } from "@askstage/contract/validate";
import { createBoardHost } from "../../src/board-host/index.ts";
import { type FakeHostCore, fakeHostCore, type OpenView, plainView } from "./fake-core.ts";
import {
  connectBoard,
  freeRange,
  openSocket,
  PLAIN,
  plainChoiceAsk,
  request,
  startHost,
  version,
} from "./helpers.ts";

// What the agent's changes, the ask's closing and its discard do to the live board: the core's
// events reach it as the board, the state, the close and the discard, and a closed ask's board
// opens locked.

const { askId, token, itemId } = PLAIN;
const when = "2026-10-31T14:05:12Z";

const connected = async (fake: FakeHostCore) => {
  const host = createBoardHost({
    core: () => fake.core,
    report: () => undefined,
    ports: await freeRange(1),
    token: () => token,
  });
  const port = Number(new URL(await host.address.link(askId)).port);
  const tab = await connectBoard(port, askId, token);
  return { host, tab };
};

describe("agent changes reach the live board", () => {
  test("a new board after a document change, the state after a state change, closed on close", async () => {
    const fake = fakeHostCore();
    const { host, tab } = await connected(fake);
    try {
      const closed: OpenView = {
        ...plainView,
        state: "closed",
        closed: "agent",
        document: { ...plainView.document, title: "Reworded" },
      };
      fake.view = closed;
      fake.emit({ type: "document", askId });
      fake.emit({ type: "state", askId });
      fake.emit({ type: "closed", askId, reason: "agent" });
      expect(await tab.next()).toEqual({ version, type: "board", document: closed.document });
      expect(await tab.next()).toMatchObject({ type: "state", state: "closed" });
      expect(await tab.next()).toEqual({ version, type: "closed", reason: "agent" });
      fake.emit({ type: "document", askId: "another-ask" });
      await Bun.sleep(30);
      expect(tab.pending).toEqual([]);
    } finally {
      await host.close();
    }
  });

  test("a closed owner's ask is told with its reason", async () => {
    const fake = fakeHostCore();
    const { host, tab } = await connected(fake);
    try {
      fake.emit({ type: "closed", askId, reason: "agent-finished" });
      expect(await tab.next()).toEqual({ version, type: "closed", reason: "agent-finished" });
    } finally {
      await host.close();
    }
  });

  test("a discard past the grace period is told with its reason, and the socket closed with 4410", async () => {
    const fake = fakeHostCore();
    const { host, tab } = await connected(fake);
    try {
      fake.emit({ type: "discarded", askId, reason: "board-closed" });
      expect(await tab.next()).toEqual({ version, type: "discarded", reason: "board-closed" });
      expect(await tab.closed()).toBe(BOARD_CLOSE_CODES.discarded);
      expect(BOARD_CLOSE_CODES.discarded).toBe(4410);
      // The discard is the core's own: the host reports no board closing for it.
      await Bun.sleep(20);
      expect(fake.reports()).toEqual(["connected"]);
    } finally {
      await host.close();
    }
  });

  test("a discarded ask's view sends no state: the board hears the discard instead", async () => {
    const fake = fakeHostCore();
    const { host, tab } = await connected(fake);
    try {
      fake.view = { askId, state: "discarded" };
      fake.emit({ type: "state", askId });
      fake.emit({ type: "document", askId });
      await Bun.sleep(30);
      expect(tab.pending).toEqual([]);
    } finally {
      await host.close();
    }
  });
});

describe("the state shows answers with their receipts and the agent's replies", () => {
  test("an answer is sent, then delivered once received passes it", async () => {
    const fake = fakeHostCore();
    const { host, tab } = await connected(fake);
    try {
      const answer = {
        cursor: "k3x9.3",
        type: "answer",
        itemId,
        rev: 2,
        who: "Sara Conti",
        when,
        value: { choice: "SQLite" },
        summary: "SQLite",
      } as const;
      const answered: OpenView = {
        ...plainView,
        state: "answered",
        items: [
          {
            itemId,
            rev: 2,
            state: "answered",
            answer,
            delivered: false,
            replies: [{ followUp: "k3x9.2", text: "It is embedded." }],
          },
        ],
      };
      fake.view = answered;
      fake.emit({ type: "state", askId });
      const state = await tab.next();
      expect(state).toEqual({ version, type: "state", state: "answered", items: answered.items });
      expect(validateBoardMessage("toPage", state).ok).toBe(true);
      // The answer's receipt follows once `received` passes it.
      fake.view = {
        ...answered,
        items: answered.items.map((item) => ({ ...item, delivered: true })),
      };
      fake.emit({ type: "received", askId, cursor: "k3x9.3" });
      expect(await tab.next()).toMatchObject({ type: "state", items: [{ delivered: true }] });
    } finally {
      await host.close();
    }
  });
});

describe("agent changes around the real ask-core", () => {
  test("an added item reaches the board as its new document; a deleted one leaves it", async () => {
    const fixture = startHost({ ports: await freeRange(1), tokens: [token] });
    try {
      const { port } = await fixture.ask(askId);
      const tab = await connectBoard(port, askId, token);
      const added = fixture.core.update({
        askId,
        actions: [{ action: "add", item: { id: "region", text: "Which region?" } }],
      });
      expect(added).toMatchObject({ kind: "updated" });
      const document = await tab.next();
      expect(validateBoardMessage("toPage", document).ok).toBe(true);
      expect(document).toMatchObject({
        type: "board",
        document: { items: [{ content: { id: itemId } }, { rev: 1, content: { id: "region" } }] },
      });
      fixture.core.update({ askId, actions: [{ action: "delete", itemId: "region" }] });
      expect(await tab.next()).toMatchObject({
        type: "board",
        document: { items: [{ content: { id: itemId } }] },
      });
      expect(await tab.next()).toMatchObject({ type: "state", items: [{ itemId }] });
    } finally {
      await fixture.host.close();
    }
  });

  test("a changed item reaches the board at its next revision", async () => {
    const fixture = startHost({ ports: await freeRange(1), tokens: [token] });
    try {
      const { port } = await fixture.ask(askId);
      const tab = await connectBoard(port, askId, token);
      fixture.core.update({
        askId,
        actions: [{ action: "change", item: { id: itemId, text: "Which engine?" } }],
      });
      expect(await tab.next()).toMatchObject({
        type: "board",
        document: { items: [{ rev: 2, content: { id: itemId, text: "Which engine?" } }] },
      });
    } finally {
      await fixture.host.close();
    }
  });

  test("a discard at the session's exit reaches the open board before the process ends", async () => {
    const fixture = startHost({ ports: await freeRange(1), tokens: [token] });
    try {
      const { port, link } = await fixture.ask(askId);
      const tab = await connectBoard(port, askId, token);
      expect(fixture.core.discardAll("session-exit")).toBe(1);
      expect(await tab.next()).toEqual({ version, type: "discarded", reason: "session-exit" });
      expect(await tab.closed()).toBe(BOARD_CLOSE_CODES.discarded);
      const page = await request(port, link.slice(link.indexOf("/b/")));
      expect(page.status).toBe(BOARD_RESPONSES.discardedLink.status);
    } finally {
      await fixture.host.close();
    }
  });
});

describe("a closed ask's board", () => {
  test("its link serves the page; its socket opens locked, refusing every command", async () => {
    const fixture = startHost({ ports: await freeRange(1), tokens: [token] });
    try {
      const { port, link } = await fixture.ask(askId);
      expect(fixture.core.update({ askId, actions: [{ action: "close" }] })).toMatchObject({
        kind: "updated",
        state: "closed",
      });
      const page = await request(port, link.slice(link.indexOf("/b/")));
      expect(page.status).toBe(BOARD_RESPONSES.boardPage.status);
      const tab = await openSocket(port, askId);
      await tab.send({ version, type: "connect", token });
      expect(await tab.next()).toEqual({
        version,
        type: "board",
        document: {
          askId,
          title: "Order database",
          items: [{ rev: 1, content: plainChoiceAsk().items[0] }],
        },
      });
      expect(await tab.next()).toMatchObject({ type: "state", state: "closed" });
      expect(await tab.next()).toEqual({ version, type: "closed", reason: "agent" });
      await tab.send({ version, type: "act", act: "postpone", itemId, rev: 1 });
      expect(await tab.next()).toMatchObject({ type: "refused", reason: "not-open" });
      expect(await tab.next()).toMatchObject({ type: "state", state: "closed" });
      await tab.send({ version, type: "answer", itemId, rev: 1, value: "SQLite" });
      expect(await tab.next()).toMatchObject({ type: "refused", reason: "not-open" });
      expect(await tab.next()).toMatchObject({ type: "state", state: "closed" });
      const read = fixture.core.read(askId, `${fixture.core.epoch}.0`);
      expect(read.kind === "events" && read.events).toEqual([]);
    } finally {
      await fixture.host.close();
    }
  });

  test("a subagent's finishing closes its asks, which the board is told", async () => {
    const fixture = startHost({
      ports: await freeRange(1),
      tokens: [token],
      push: {
        records: {
          bind: async () => ({ ownerKey: "owner-1", origin: { label: "Subagent x", cwd: "/p" } }),
        },
      },
    });
    try {
      const { port } = await fixture.ask(askId, undefined, { tool: "ask", askIds: [askId] });
      const tab = await connectBoard(port, askId, token);
      fixture.core.agentFinished("owner-1");
      expect(await tab.next()).toMatchObject({ type: "state", state: "closed" });
      expect(await tab.next()).toEqual({ version, type: "closed", reason: "agent-finished" });
    } finally {
      await fixture.host.close();
    }
  });
});
