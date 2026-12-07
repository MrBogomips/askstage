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
  PLAIN_QUESTION,
  plainValue,
  request,
  startHost,
  version,
} from "./helpers.ts";
import { TEST_SHELL } from "./test-shell.ts";

// What the agent's changes, the ask's closing and its discard do to the live board: the core's
// events reach it as the board, the state, the close and the discard, and a closed ask's board
// opens locked.

const { askId, token, questionId } = PLAIN;
const when = "2026-10-31T14:05:12Z";

const connected = async (fake: FakeHostCore) => {
  const host = createBoardHost({
    core: () => fake.core,
    shell: TEST_SHELL,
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
        status: {
          ...plainView.status,
          state: "closed",
          closed: { by: "agent", reason: "Settled.", discardedDrafts: 0 },
        },
      };
      fake.view = closed;
      fake.emit({ type: "document", askId });
      fake.emit({ type: "state", askId });
      fake.emit({ type: "closed", askId, reason: "agent" });
      expect(await tab.next()).toEqual({ version, type: "board", document: closed.document });
      expect(await tab.next()).toMatchObject({ type: "state", state: "closed" });
      expect(await tab.next()).toEqual({
        version,
        type: "closed",
        by: "agent",
        reason: "Settled.",
      });
      fake.emit({ type: "document", askId: "another-ask" });
      await Bun.sleep(30);
      expect(tab.pending).toEqual([]);
    } finally {
      await host.close();
    }
  });

  test("a closed owner's ask is told as closed by askstage", async () => {
    const fake = fakeHostCore();
    const { host, tab } = await connected(fake);
    try {
      fake.emit({ type: "closed", askId, reason: "agent-finished" });
      expect(await tab.next()).toEqual({ version, type: "closed", by: "askstage" });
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
        value: plainValue("sqlite"),
        summary: "SQLite",
        source: "plain",
        delivered: false,
      } as const;
      const answered: OpenView = {
        ...plainView,
        state: "answered",
        status: {
          ...plainView.status,
          state: "answered",
          questions: [{ id: questionId, status: "answered", answer }],
          thread: [
            { from: "user", text: "Why?", when, questionId, cursor: "k3x9.2", read: true },
            { from: "agent", text: "It is embedded.", when, to: "k3x9.2" },
          ],
          activity: "",
        },
      };
      fake.view = answered;
      fake.emit({ type: "state", askId });
      const state = await tab.next();
      expect(state).toEqual({ version, type: "state", ...answered.status });
      expect(validateBoardMessage("toPage", state).ok).toBe(true);
      // The answer's receipt follows once `received` passes it.
      fake.view = {
        ...answered,
        status: {
          ...answered.status,
          questions: [
            { id: questionId, status: "answered", answer: { ...answer, delivered: true } },
          ],
        },
      };
      fake.emit({ type: "received", askId, cursor: "k3x9.3" });
      expect(await tab.next()).toMatchObject({
        type: "state",
        questions: [{ answer: { delivered: true } }],
      });
    } finally {
      await host.close();
    }
  });
});

describe("agent changes around the real ask-core", () => {
  test("an added question reaches the board as its new document; a deleted one leaves it", async () => {
    const fixture = startHost({ ports: await freeRange(1), tokens: [token] });
    try {
      const { port } = await fixture.ask(askId);
      const tab = await connectBoard(port, askId, token);
      const region = { id: "region", title: "Which region?", plain: { text: "Which region?" } };
      const added = fixture.core.update({ askId, actions: [{ action: "add", question: region }] });
      expect(added).toMatchObject({ kind: "updated" });
      const document = await tab.next();
      expect(validateBoardMessage("toPage", document).ok).toBe(true);
      expect(document).toMatchObject({
        type: "board",
        document: { questions: [{ id: questionId }, { id: "region", wording: 1 }] },
      });
      expect(await tab.next()).toMatchObject({
        type: "state",
        questions: [{ id: questionId }, { id: "region", status: "open" }],
      });
      fixture.core.update({ askId, actions: [{ action: "delete", questionId: "region" }] });
      expect(await tab.next()).toMatchObject({
        type: "board",
        document: { questions: [{ id: questionId }] },
      });
      const state = (await tab.next()) as { type: string; questions: unknown[] };
      expect(state).toMatchObject({ type: "state", questions: [{ id: questionId }] });
      expect(state.questions).toHaveLength(1);
    } finally {
      await fixture.host.close();
    }
  });

  test("a changed question reaches the board at its next wording", async () => {
    const fixture = startHost({ ports: await freeRange(1), tokens: [token] });
    try {
      const { port } = await fixture.ask(askId);
      const tab = await connectBoard(port, askId, token);
      fixture.core.update({
        askId,
        actions: [{ action: "change", questionId, title: "Which engine?" }],
      });
      expect(await tab.next()).toMatchObject({
        type: "board",
        document: { questions: [{ id: questionId, wording: 2, title: "Which engine?" }] },
      });
    } finally {
      await fixture.host.close();
    }
  });

  test("an agent's close reaches the board as closed by the agent, with its reason", async () => {
    const fixture = startHost({ ports: await freeRange(1), tokens: [token] });
    try {
      const { port } = await fixture.ask(askId);
      const tab = await connectBoard(port, askId, token);
      const outcome = fixture.core.update({
        askId,
        actions: [{ action: "close", reason: "Settled elsewhere." }],
      });
      expect(outcome).toMatchObject({ kind: "updated", state: "closed" });
      const messages = [await tab.next(), await tab.next()];
      expect(messages.at(-1)).toEqual({
        version,
        type: "closed",
        by: "agent",
        reason: "Settled elsewhere.",
      });
      expect(messages[0]).toMatchObject({
        type: "state",
        state: "closed",
        closed: { by: "agent", reason: "Settled elsewhere." },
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
      const close = { action: "close", reason: "Settled elsewhere." } as const;
      expect(fixture.core.update({ askId, actions: [close] })).toMatchObject({
        kind: "updated",
        state: "closed",
      });
      const page = await request(port, link.slice(link.indexOf("/b/")));
      expect(page.status).toBe(BOARD_RESPONSES.boardPage.status);
      const tab = await openSocket(port, askId);
      await tab.send({ version, type: "connect", token });
      expect(await tab.next()).toMatchObject({
        version,
        type: "board",
        document: {
          askId,
          title: "Order database",
          questions: [{ ...PLAIN_QUESTION, wording: 1 }],
          pages: [],
        },
      });
      expect(await tab.next()).toMatchObject({ type: "state", state: "closed" });
      expect(await tab.next()).toEqual({
        version,
        type: "closed",
        by: "agent",
        reason: "Settled elsewhere.",
      });
      const requests = [
        { type: "postpone", questionId },
        { type: "decline", questionId },
        { type: "draft", questionId, wording: 1, value: plainValue("sqlite"), summary: "SQLite" },
        { type: "send", answers: [{ questionId, draft: 1 }] },
        { type: "chat", text: "Still there?" },
        { type: "close" },
      ];
      for (const [at, shellRequest] of requests.entries()) {
        await tab.send({ version, id: at + 1, ...shellRequest });
        expect(await tab.next()).toMatchObject({ type: "refused", id: at + 1, reason: "closed" });
        expect(await tab.next()).toMatchObject({ type: "state", state: "closed" });
      }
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
      expect(await tab.next()).toEqual({ version, type: "closed", by: "askstage" });
    } finally {
      await fixture.host.close();
    }
  });
});
