import { describe, expect, test } from "bun:test";
import { LAUNCH_TICKET_LIFETIME_MS } from "@askstage/contract";
import { LaunchTickets } from "../../src/board-host/tickets.ts";

// Launch tickets: one live per ask, random, used once, and only within their lifetime.

const ticketsWith = (made: readonly string[]) => {
  const queue = [...made];
  let now = 1_000;
  const tickets = new LaunchTickets({
    make: () => queue.shift() ?? "none-left",
    now: () => now,
  });
  return { tickets, advance: (ms: number) => (now += ms) };
};

const A = "Qw8nZ2kLpR5tV7xB3cYh9A";
const B = "Lm3pX9qRtV2wN7bK4cZh8D";

describe("a launch ticket", () => {
  test("opens its ask once, then reads as used, first once and then as used again", () => {
    const { tickets } = ticketsWith([A]);
    expect(tickets.issue("order-db-x7k2")).toBe(A);
    expect(tickets.redeem(A)).toEqual({ kind: "opened", askId: "order-db-x7k2" });
    expect(tickets.redeem(A)).toEqual({ kind: "used", askId: "order-db-x7k2", first: true });
    for (let at = 0; at < 50; at += 1) {
      expect(tickets.redeem(A)).toEqual({ kind: "used", askId: "order-db-x7k2", first: false });
    }
  });

  test("a used ticket stays known as used after a new one replaces it, until it expires", () => {
    const { tickets, advance } = ticketsWith([A, B]);
    tickets.issue("order-db-x7k2");
    expect(tickets.redeem(A)).toEqual({ kind: "opened", askId: "order-db-x7k2" });
    tickets.issue("order-db-x7k2");
    expect(tickets.redeem(A)).toEqual({ kind: "used", askId: "order-db-x7k2", first: true });
    expect(tickets.redeem(B)).toEqual({ kind: "opened", askId: "order-db-x7k2" });
    advance(LAUNCH_TICKET_LIFETIME_MS + 1);
    tickets.issue("order-db-x7k2");
    expect(tickets.redeem(A)).toEqual({ kind: "unknown" });
  });

  test("opens within its lifetime, and reads as expired after it, unspent", () => {
    const live = ticketsWith([A]);
    live.tickets.issue("order-db-x7k2");
    live.advance(LAUNCH_TICKET_LIFETIME_MS);
    expect(live.tickets.redeem(A)).toEqual({ kind: "opened", askId: "order-db-x7k2" });
    const late = ticketsWith([A]);
    late.tickets.issue("order-db-x7k2");
    late.advance(LAUNCH_TICKET_LIFETIME_MS + 1);
    expect(late.tickets.redeem(A)).toEqual({ kind: "expired", askId: "order-db-x7k2" });
  });

  test("a new ticket for the same ask replaces the earlier one, which opens nothing", () => {
    const { tickets } = ticketsWith([A, B]);
    tickets.issue("order-db-x7k2");
    tickets.issue("order-db-x7k2");
    expect(tickets.redeem(A)).toEqual({ kind: "unknown" });
    expect(tickets.redeem(B)).toEqual({ kind: "opened", askId: "order-db-x7k2" });
  });

  test("each ask has its own ticket", () => {
    const { tickets } = ticketsWith([A, B]);
    tickets.issue("order-db-x7k2");
    tickets.issue("region-p8r3");
    expect(tickets.redeem(B)).toEqual({ kind: "opened", askId: "region-p8r3" });
    expect(tickets.redeem(A)).toEqual({ kind: "opened", askId: "order-db-x7k2" });
  });

  test("a ticket never issued, or of another length, is unknown", () => {
    const { tickets } = ticketsWith([A]);
    tickets.issue("order-db-x7k2");
    for (const presented of [B, `${A}x`, A.slice(1), ""]) {
      expect(tickets.redeem(presented)).toEqual({ kind: "unknown" });
    }
  });

  test("by default a ticket is 22 base64url characters, drawn afresh each time", () => {
    const tickets = new LaunchTickets({ now: () => 0 });
    const first = tickets.issue("order-db-x7k2");
    const second = tickets.issue("order-db-x7k2");
    expect(first).toMatch(/^[A-Za-z0-9_-]{22}$/);
    expect(second).not.toBe(first);
  });
});
