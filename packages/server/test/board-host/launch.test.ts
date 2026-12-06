import { describe, expect, test } from "bun:test";
import { BOARD_RESPONSES, LAUNCH_TICKET_LIFETIME_MS } from "@askstage/contract";
import { freeRange, request, startHost } from "./helpers.ts";

// The launch link: what the system opener receives in place of the board's link. It names a
// single-use ticket, never the token, and redirects once to the board's link.

const TICKETS = ["Qw8nZ2kLpR5tV7xB3cYh9A", "Lm3pX9qRtV2wN7bK4cZh8D"] as const;

const hosted = async () => {
  let now = 5_000;
  const fixture = startHost({
    ports: await freeRange(1),
    tickets: [...TICKETS],
    now: () => now,
  });
  const asked = await fixture.ask();
  return { ...fixture, ...asked, advance: (ms: number) => (now += ms) };
};

const pathOf = (link: string) => new URL(link).pathname;

describe("the launch link", () => {
  test("names the board's port and a ticket, and holds no token", async () => {
    const t = await hosted();
    try {
      const launch = t.host.launch(t.link);
      expect(launch).toBe(`http://127.0.0.1:${t.port}/o/${TICKETS[0]}`);
      expect(launch).not.toContain(t.token);
      expect(launch).not.toContain("t=");
    } finally {
      await t.host.close();
    }
  });

  test("redirects once to the board's link; presented again, it answers the replayed-link page and tells the host", async () => {
    const t = await hosted();
    try {
      const path = pathOf(t.host.launch(t.link) ?? "");
      const first = await request(t.port, path);
      expect(first.status).toBe(BOARD_RESPONSES.launched.status);
      expect(first.headers.location).toBe(`/b/${t.askId}?t=${t.token}`);
      expect(first.headers["cache-control"]).toBe("no-store");
      expect(first.headers["referrer-policy"]).toBe("no-referrer");
      expect(first.body).not.toContain(t.token);
      const board = await request(t.port, first.headers.location ?? "");
      expect(board.status).toBe(BOARD_RESPONSES.boardPage.status);
      const again = await request(t.port, path);
      expect(again.status).toBe(BOARD_RESPONSES.spentLaunch.status);
      expect(again.headers.location).toBeUndefined();
      expect(again.body).not.toContain(t.token);
      expect(again.body).toContain("already used");
      expect(again.body).toContain("Tell the agent");
      expect(t.replayed).toEqual([t.askId]);
      expect(t.reported).toEqual([]);
    } finally {
      await t.host.close();
    }
  });

  test("a used launch link presented many times is told once", async () => {
    const t = await hosted();
    try {
      const path = pathOf(t.host.launch(t.link) ?? "");
      expect((await request(t.port, path)).status).toBe(BOARD_RESPONSES.launched.status);
      for (let at = 0; at < 20; at += 1) {
        expect((await request(t.port, path)).status).toBe(BOARD_RESPONSES.spentLaunch.status);
      }
      expect(t.replayed).toEqual([t.askId]);
    } finally {
      await t.host.close();
    }
  });

  test("a used launch link presented after a fresh one replaced it is still told", async () => {
    const t = await hosted();
    try {
      const stolen = pathOf(t.host.launch(t.link) ?? "");
      expect((await request(t.port, stolen)).status).toBe(BOARD_RESPONSES.launched.status);
      t.host.launch(t.link);
      expect((await request(t.port, stolen)).status).toBe(BOARD_RESPONSES.spentLaunch.status);
      expect(t.replayed).toEqual([t.askId]);
    } finally {
      await t.host.close();
    }
  });

  test("past its lifetime it answers the spent-link page, and tells nothing", async () => {
    const t = await hosted();
    try {
      const path = pathOf(t.host.launch(t.link) ?? "");
      t.advance(LAUNCH_TICKET_LIFETIME_MS + 1);
      const late = await request(t.port, path);
      expect(late.status).toBe(BOARD_RESPONSES.spentLaunch.status);
      expect(late.headers.location).toBeUndefined();
      expect(late.body).not.toContain("already used");
      expect(t.replayed).toEqual([]);
      expect(t.reported).toEqual([]);
    } finally {
      await t.host.close();
    }
  });

  test("a fresh launch link replaces the earlier one", async () => {
    const t = await hosted();
    try {
      const earlier = pathOf(t.host.launch(t.link) ?? "");
      const later = pathOf(t.host.launch(t.link) ?? "");
      expect((await request(t.port, earlier)).status).toBe(BOARD_RESPONSES.spentLaunch.status);
      expect((await request(t.port, later)).status).toBe(BOARD_RESPONSES.launched.status);
    } finally {
      await t.host.close();
    }
  });

  test("an unknown ticket gets the same spent-link page", async () => {
    const t = await hosted();
    try {
      const unknown = await request(t.port, `/o/${TICKETS[1]}`);
      expect(unknown.status).toBe(BOARD_RESPONSES.spentLaunch.status);
      expect(unknown.headers.location).toBeUndefined();
    } finally {
      await t.host.close();
    }
  });

  test("a HEAD request, another method, a foreign Host or Origin spend no ticket", async () => {
    const t = await hosted();
    try {
      const path = pathOf(t.host.launch(t.link) ?? "");
      expect((await request(t.port, path, { method: "HEAD" })).status).toBe(404);
      expect((await request(t.port, path, { method: "POST" })).status).toBe(403);
      expect(
        (
          await request(t.port, path, {
            method: "POST",
            headers: { Origin: `http://127.0.0.1:${t.port}` },
          })
        ).status,
      ).toBe(404);
      expect((await request(t.port, path, { host: "evil.example" })).status).toBe(403);
      expect(
        (await request(t.port, path, { headers: { Origin: "http://evil.example" } })).status,
      ).toBe(403);
      expect((await request(t.port, path)).status).toBe(BOARD_RESPONSES.launched.status);
    } finally {
      await t.host.close();
    }
  });

  test("a link the host did not make, or a wrong token, gets no launch link", async () => {
    const t = await hosted();
    try {
      const wrong = new URL(t.link);
      wrong.searchParams.set("t", "AAAAAAAAAAAAAAAAAAAAAA");
      const otherPort = new URL(t.link);
      otherPort.port = String(t.port + 1);
      const otherHost = new URL(t.link);
      otherHost.hostname = "localhost";
      for (const link of [
        wrong.href,
        otherPort.href,
        otherHost.href,
        `http://127.0.0.1:${t.port}/ws/${t.askId}?t=${t.token}`,
        "not a link",
      ]) {
        expect({ link, launch: t.host.launch(link) }).toEqual({ link, launch: undefined });
      }
    } finally {
      await t.host.close();
    }
  });

  test("before the listener runs, there is no launch link", async () => {
    const t = startHost({ ports: await freeRange(1) });
    try {
      expect(t.host.launch("http://127.0.0.1:47300/b/order-db-choice-x7k2?t=x")).toBeUndefined();
    } finally {
      await t.host.close();
    }
  });
});
