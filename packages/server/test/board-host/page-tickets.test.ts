import { describe, expect, test } from "bun:test";
import { PAGE_TICKET_LIFETIME_MS, PAGE_TICKET_PATTERN } from "@askstage/contract";
import { PAGE_TICKETS_PER_ASK, PageTickets } from "../../src/board-host/page-tickets.ts";
import { TicketStore } from "../../src/board-host/ticket-store.ts";
import { LaunchTickets } from "../../src/board-host/tickets.ts";

// Page tickets (page contract, section 4.2): one revision of one page, once, within a minute.

const ticketsWith = (made: readonly string[] = [], perAsk?: number) => {
  const queue = [...made];
  let now = 1_000;
  let count = 0;
  const tickets = new PageTickets({
    make: () => {
      const queued = queue.shift();
      if (queued !== undefined) return queued;
      count += 1;
      return `T${String(count).padStart(21, "0")}`;
    },
    now: () => now,
    ...(perAsk === undefined ? {} : { perAsk }),
  });
  return { tickets, advance: (ms: number) => (now += ms) };
};

const A = "Qw8nZ2kLpR5tV7xB3cYh9A";
const B = "Lm3pX9qRtV2wN7bK4cZh8D";
const PAGE = { askId: "order-db-x7k2", file: "plan.html", rev: 2 };

describe("A4: a page ticket", () => {
  test("opens its page's revision once; a second presentation opens nothing", () => {
    const { tickets } = ticketsWith([A]);
    expect(tickets.mint(PAGE)).toBe(A);
    expect(tickets.redeem(A)).toEqual(PAGE);
    expect(tickets.redeem(A)).toBeUndefined();
  });

  test("opens nothing once its lifetime is over, and is forgotten", () => {
    const { tickets, advance } = ticketsWith([A, B]);
    tickets.mint(PAGE);
    tickets.mint(PAGE);
    advance(PAGE_TICKET_LIFETIME_MS);
    expect(tickets.redeem(B)).toEqual(PAGE);
    advance(1);
    expect(tickets.redeem(A)).toBeUndefined();
    expect(tickets.size).toBe(0);
  });

  test("an unknown ticket opens nothing and spends no live one", () => {
    const { tickets } = ticketsWith([A]);
    tickets.mint(PAGE);
    expect(tickets.redeem(B)).toBeUndefined();
    expect(tickets.redeem(`${A.slice(0, 21)}B`)).toBeUndefined();
    expect(tickets.redeem(A)).toEqual(PAGE);
  });

  test("each ticket is its own: two for the same page open it once each", () => {
    const { tickets } = ticketsWith([A, B]);
    tickets.mint(PAGE);
    tickets.mint({ ...PAGE, rev: 3 });
    expect(tickets.redeem(B)).toEqual({ ...PAGE, rev: 3 });
    expect(tickets.redeem(A)).toEqual(PAGE);
  });

  test("an ask holds at most its share of live tickets; a spent or expired one frees a place", () => {
    const { tickets, advance } = ticketsWith([], 2);
    const first = tickets.mint(PAGE) as string;
    tickets.mint(PAGE);
    expect(tickets.mint(PAGE)).toBeUndefined();
    // Another ask's share is its own.
    expect(tickets.mint({ ...PAGE, askId: "other-ask-x1" })).toBeString();
    tickets.redeem(first);
    expect(tickets.mint(PAGE)).toBeString();
    expect(tickets.mint(PAGE)).toBeUndefined();
    advance(PAGE_TICKET_LIFETIME_MS + 1);
    expect(tickets.mint(PAGE)).toBeString();
  });

  test("forgetting an ask drops its tickets only", () => {
    const { tickets } = ticketsWith([A, B]);
    tickets.mint(PAGE);
    tickets.mint({ ...PAGE, askId: "other-ask-x1" });
    tickets.forget(PAGE.askId);
    expect(tickets.redeem(A)).toBeUndefined();
    expect(tickets.redeem(B)).toEqual({ ...PAGE, askId: "other-ask-x1" });
  });

  test("by default, 128 random bits in the contract's pattern, and a share of 100", () => {
    const tickets = new PageTickets({ now: () => 0 });
    const made = new Set<string>();
    for (let at = 0; at < PAGE_TICKETS_PER_ASK; at += 1) {
      const ticket = tickets.mint(PAGE) as string;
      expect(new RegExp(PAGE_TICKET_PATTERN).test(ticket)).toBe(true);
      made.add(ticket);
    }
    expect(made.size).toBe(PAGE_TICKETS_PER_ASK);
    expect(tickets.mint(PAGE)).toBeUndefined();
    expect(PAGE_TICKETS_PER_ASK).toBe(100);
  });
});

describe("T-15: launch links and page tickets share one store, each kind its own", () => {
  test("a page ticket presented as a launch link is refused and stays valid, and the reverse", () => {
    const made = [A, B];
    const store = new TicketStore({ make: () => made.shift() ?? "none-left", now: () => 0 });
    const launch = new LaunchTickets({ store, now: store.now });
    const pages = new PageTickets({ store, now: store.now });
    expect(pages.mint(PAGE)).toBe(A);
    expect(launch.issue(PAGE.askId)).toBe(B);
    expect(launch.redeem(A)).toEqual({ kind: "unknown" });
    expect(pages.redeem(B)).toBeUndefined();
    expect(pages.redeem(A)).toEqual(PAGE);
    expect(launch.redeem(B)).toEqual({ kind: "opened", askId: PAGE.askId });
  });

  test("issuing a launch link leaves the ask's page tickets alone", () => {
    const made = [A, B];
    const store = new TicketStore({ make: () => made.shift() ?? "none-left", now: () => 0 });
    const launch = new LaunchTickets({ store, now: store.now });
    const pages = new PageTickets({ store, now: store.now });
    pages.mint(PAGE);
    launch.issue(PAGE.askId);
    expect(pages.redeem(A)).toEqual(PAGE);
  });
});
