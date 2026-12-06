import { describe, expect, test } from "bun:test";
import {
  BOARD_HOST,
  BOARD_RESPONSES,
  PAGE_HEADERS,
  PAGE_POLICY,
  PAGE_TICKET_LIFETIME_MS,
  PAGE_TICKET_PATTERN,
} from "@askstage/contract";
import { validateBoardMessage } from "@askstage/contract/validate";
import { PAGE_TICKETS_PER_ASK } from "../../src/board-host/page-tickets.ts";
import {
  type Answer,
  type BoardSocket,
  connectBoard,
  freeRange,
  newTicket,
  PAGE_FILE,
  PAGE_HTML,
  PLAIN,
  pagedAsk,
  request,
  startHost,
  version,
} from "./helpers.ts";

// A page reaches its frame (page contract, section 4.2): the shell asks for a ticket over its live
// socket, and the frame, which holds no token, loads the page's current revision once at
// `/p/<ticket>`. Every ticket that opens nothing gets one and the same refusal [A4].

const { askId, token } = PLAIN;
const TICKET = new RegExp(PAGE_TICKET_PATTERN);

/** A host holding the paged ask, its board connected, and a clock the test may move. */
const pagedBoard = async () => {
  const time = { now: Date.parse("2026-10-31T14:00:00Z") };
  const fixture = startHost({ ports: await freeRange(1), tokens: [token], now: () => time.now });
  const { port } = await fixture.ask(askId, pagedAsk());
  const board = await connectBoard(port, askId, token);
  return { fixture, board, port, time };
};

/** Asks for a ticket for `file` with request `id`; returns the one message that answers it. */
const ticketFor = async (board: BoardSocket, id: number, file = PAGE_FILE) => {
  await board.send({ version, type: "ticket", id, file });
  const reply = await board.next();
  expect(validateBoardMessage("toPage", reply).ok).toBe(true);
  return reply as { type: string; id?: number; rev?: number; path: string; reason?: string };
};

/** The path of a fresh ticket for the page. */
const pathFor = async (board: BoardSocket, id: number) => {
  const issued = await ticketFor(board, id);
  if (issued.type !== "issued") throw new Error(`no ticket: ${JSON.stringify(issued)}`);
  return issued.path;
};

/** What a refusal shows: status, headers but the date, and body. */
const shown = (answer: Answer) => {
  const { date: _date, ...headers } = answer.headers;
  return { status: answer.status, headers, body: answer.body };
};

describe("a ticket request on the live board (A4)", () => {
  test("for a page the ask shows is issued at the page's current revision, with a /p/ path in the contract's pattern, and nothing follows", async () => {
    const { fixture, board } = await pagedBoard();
    try {
      const issued = await ticketFor(board, 1);
      expect(issued).toMatchObject({ version, type: "issued", id: 1, file: PAGE_FILE, rev: 1 });
      expect(issued.path.startsWith("/p/")).toBe(true);
      expect(TICKET.test(issued.path.slice("/p/".length))).toBe(true);
      expect((await ticketFor(board, 2)).path).not.toBe(issued.path);
      await Bun.sleep(30);
      expect(board.pending).toEqual([]);
    } finally {
      await fixture.host.close();
    }
  });

  test("for a file the ask does not show is refused as an unknown page, naming its id", async () => {
    const { fixture, board } = await pagedBoard();
    try {
      for (const file of [".askstage/pages/other.html", "plain", "../delivery.html"]) {
        expect(await ticketFor(board, 7, file)).toMatchObject({
          type: "refused",
          id: 7,
          reason: "unknown-page",
        });
      }
      await Bun.sleep(30);
      expect(board.pending).toEqual([]);
    } finally {
      await fixture.host.close();
    }
  });

  test("past 100 live tickets for one ask is refused as too many, naming its id; a spent one frees a place", async () => {
    const { fixture, board, port } = await pagedBoard();
    try {
      expect(PAGE_TICKETS_PER_ASK).toBe(100);
      const paths: string[] = [];
      for (let id = 1; id <= PAGE_TICKETS_PER_ASK; id += 1) paths.push(await pathFor(board, id));
      expect(await ticketFor(board, 101)).toMatchObject({
        type: "refused",
        id: 101,
        reason: "too-many-tickets",
      });
      expect((await request(port, paths[0] ?? "")).status).toBe(200);
      expect(await ticketFor(board, 102)).toMatchObject({ type: "issued", id: 102 });
    } finally {
      await fixture.host.close();
    }
  });
});

describe("the page route (A4)", () => {
  test("A4, A5, A6, A8: GET serves the page's exact bytes once, with every header of the page policy", async () => {
    const { fixture, board, port } = await pagedBoard();
    try {
      const path = await pathFor(board, 1);
      const page = await request(port, path);
      expect(page.status).toBe(BOARD_RESPONSES.page.status);
      expect(page.body).toBe(PAGE_HTML);
      expect(page.headers["content-length"]).toBe(String(Buffer.byteLength(PAGE_HTML)));
      for (const [name, value] of Object.entries(PAGE_HEADERS)) {
        expect(page.headers[name.toLowerCase()]).toBe(value);
      }
      expect(page.headers["content-type"]).toBe("text/html; charset=utf-8");
      expect(page.headers["content-security-policy"]).toBe(PAGE_POLICY);
      expect(page.headers["x-content-type-options"]).toBe("nosniff");
      expect(page.headers["referrer-policy"]).toBe("no-referrer");
      expect(page.headers["cache-control"]).toBe("no-store");
      const again = await request(port, path);
      expect(again.status).toBe(BOARD_RESPONSES.spentPage.status);
      expect(again.body).not.toContain("Delivery");
    } finally {
      await fixture.host.close();
    }
  });

  test("A4: a used, an unknown, an expired and a replaced revision's ticket all get the identical refusal", async () => {
    const { fixture, board, port, time } = await pagedBoard();
    try {
      // Each ticket has one fault only: the used and the replaced one are of revision 1, the
      // expired one of the current revision 2.
      const used = await pathFor(board, 1);
      expect((await request(port, used)).status).toBe(200);
      const usedAgain = await request(port, used);
      const replaced = await pathFor(board, 2);
      fixture.pages.write(PAGE_FILE, "<!DOCTYPE html><p>Delivery, revision B</p>");
      const redeclared = fixture.core.update({
        askId,
        actions: [{ action: "page", file: PAGE_FILE, questions: ["guarantee"] }],
      });
      expect(redeclared).toMatchObject({ kind: "updated" });
      expect(fixture.core.page(askId, PAGE_FILE)?.rev).toBe(2);
      expect(await board.next()).toMatchObject({ type: "board" });
      expect(await board.next()).toMatchObject({ type: "state" });
      const expired = await pathFor(board, 3);
      const live = await pathFor(board, 4);
      const refusals = [
        usedAgain,
        await request(port, `/p/${newTicket()}`),
        await request(port, replaced),
      ];
      // A ticket within its lifetime still serves: the host's clock reaches page tickets.
      time.now += PAGE_TICKET_LIFETIME_MS - 1;
      expect((await request(port, live)).status).toBe(200);
      time.now += 2;
      refusals.push(await request(port, expired));
      const [first, ...rest] = refusals.map(shown);
      expect(first?.status).toBe(BOARD_RESPONSES.spentPage.status);
      expect(first?.headers["content-type"]).toContain(BOARD_RESPONSES.spentPage.contentType);
      expect(rest).toHaveLength(3);
      for (const other of rest) expect(other).toEqual(first as ReturnType<typeof shown>);
    } finally {
      await fixture.host.close();
    }
  });

  test("A4: a live launch ticket opens no page, and a live page ticket opens no board; each stays valid", async () => {
    const { fixture, board, port } = await pagedBoard();
    try {
      const { link } = await fixture.ask("second-ask-q2", pagedAsk("second-ask-q2"));
      const launch = new URL(fixture.host.launch(link) ?? "").pathname;
      const launchTicket = launch.slice(launch.lastIndexOf("/") + 1);
      const asPage = await request(port, `/p/${launchTicket}`);
      expect(asPage.status).toBe(BOARD_RESPONSES.spentPage.status);
      const path = await pathFor(board, 1);
      const pageTicket = path.slice("/p/".length);
      const asLaunch = await request(
        port,
        `${launch.slice(0, launch.lastIndexOf("/") + 1)}${pageTicket}`,
      );
      expect(asLaunch.status).toBe(BOARD_RESPONSES.spentLaunch.status);
      expect(asLaunch.headers.location).toBeUndefined();
      expect((await request(port, launch)).status).toBe(BOARD_RESPONSES.launched.status);
      expect((await request(port, path)).body).toBe(PAGE_HTML);
    } finally {
      await fixture.host.close();
    }
  });

  test("D5: after a page is declared again, a fresh ticket is issued at the new revision and serves the new bytes", async () => {
    const { fixture, board, port } = await pagedBoard();
    try {
      const html = "<!DOCTYPE html><p>Delivery, revision B</p>";
      fixture.pages.write(PAGE_FILE, html);
      fixture.core.update({
        askId,
        actions: [{ action: "page", file: PAGE_FILE, questions: ["guarantee"] }],
      });
      expect(await board.next()).toMatchObject({ type: "board" });
      await board.next();
      const issued = await ticketFor(board, 1);
      expect(issued).toMatchObject({ type: "issued", file: PAGE_FILE, rev: 2 });
      expect((await request(port, issued.path)).body).toBe(html);
    } finally {
      await fixture.host.close();
    }
  });

  test("A4: HEAD spends nothing: it is refused as not found, and the ticket still opens its page", async () => {
    const { fixture, board, port } = await pagedBoard();
    try {
      const path = await pathFor(board, 1);
      const head = await request(port, path, { method: "HEAD" });
      expect(head.status).toBe(BOARD_RESPONSES.notFound.status);
      const page = await request(port, path);
      expect(page.status).toBe(200);
      expect(page.body).toBe(PAGE_HTML);
    } finally {
      await fixture.host.close();
    }
  });

  test("a discarded ask's tickets open nothing", async () => {
    const { fixture, board, port } = await pagedBoard();
    try {
      const path = await pathFor(board, 1);
      fixture.core.discardAll("session-exit");
      expect(await board.next()).toMatchObject({ type: "discarded" });
      expect((await request(port, path)).status).toBe(BOARD_RESPONSES.spentPage.status);
    } finally {
      await fixture.host.close();
    }
  });
});

describe("the page route behind the gate (C3)", () => {
  test("a Host that is not loopback or a foreign Origin is refused with 403, no Host is refused, and none spends the ticket", async () => {
    const { fixture, board, port } = await pagedBoard();
    try {
      const path = await pathFor(board, 1);
      const refused = [
        await request(port, path, { host: `attacker.example:${port}` }),
        await request(port, path, { host: "127.0.0.1.attacker.example" }),
        await request(port, path, { headers: { Origin: "http://attacker.example" } }),
      ];
      for (const answer of refused) {
        expect(answer.status).toBe(BOARD_RESPONSES.refused.status);
        expect(answer.body).not.toContain("Delivery");
      }
      // Without Host the request never reaches the gate: the HTTP parser refuses it first.
      const hostless = await request(port, path, { host: null });
      expect(hostless.status).not.toBe(200);
      expect(hostless.body).not.toContain("Delivery");
      const page = await request(port, path, { host: `${BOARD_HOST}:${port}` });
      expect(page.status).toBe(200);
      expect(page.body).toBe(PAGE_HTML);
    } finally {
      await fixture.host.close();
    }
  });
});
