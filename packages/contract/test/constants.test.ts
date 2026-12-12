import { describe, expect, test } from "bun:test";
import {
  BOARD_CLOSE_CODES,
  BOARD_HOST,
  BOARD_MESSAGE_MAX_BYTES,
  BOARD_PORT_RANGE,
  BOARD_RESPONSES,
  BOARD_ROUTES,
  BOARD_TOKEN_BYTES,
  BOARD_TOKEN_MAX_CHARS,
  BOARD_TOKEN_MIN_BITS,
  BOARD_TOKEN_PATTERN,
  BOARD_TOKEN_QUERY,
  boardLink,
  boardPath,
  COLLECT_ASKS_MAX,
  COLLECT_MAX_WAIT_MS,
  COLLECT_PROGRESS_INTERVAL_MS,
  CURSOR_PATTERN,
  cspHashSource,
  EPOCH_PATTERN,
  ERROR_TEXT_MAX_CHARS,
  GRACE_PERIOD_MS,
  ID_PATTERN,
  LAUNCH_TICKET_LIFETIME_MS,
  LAUNCH_TICKET_PATTERN,
  launchLink,
  NAME_MAX_CHARS,
  PAGE_LIMITS,
  PICTURE_TOKEN_HEADER,
  pagePath,
  parseBoardRoute,
  picturePath,
  REFUSAL_DETAIL_MAX_CHARS,
  RESULT_MAX_CHARS,
  socketPath,
  THREAD_WINDOW,
  TITLE_MAX_CHARS,
  UTC_TIME_PATTERN,
} from "../src/index.ts";
import recordsRequest from "../src/push/local-api/records-request.json";
import connect from "../src/schemas/board-protocol/connect.json";
import refused from "../src/schemas/board-protocol/refused.json";
import boardState from "../src/schemas/board-protocol/state.json";
import ask from "../src/schemas/input/ask.json";
import id from "../src/schemas/input/id.json";
import question from "../src/schemas/input/question.json";
import update from "../src/schemas/input/update.json";
import answerEvent from "../src/schemas/output/answer-event.json";
import chatEvent from "../src/schemas/output/chat-event.json";
import noteEvent from "../src/schemas/output/note-event.json";
import cursor from "../src/schemas/output/cursor.json";
import declinedEvent from "../src/schemas/output/declined-event.json";
import epoch from "../src/schemas/output/epoch.json";
import time from "../src/schemas/output/time.json";
import collectRequest from "../src/schemas/tool-envelopes/collect-request.json";

const EXAMPLE_LINK = "http://127.0.0.1:47213/b/order-db-choice-x7k2?t=pV3xK9qLmT2wR7nB4cYh8A";
const EMPTY_SHA256 = "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855";

describe("shared constants", () => {
  test("collect waits at most 20 minutes and sends progress every 60 s", () => {
    expect(COLLECT_MAX_WAIT_MS).toBe(20 * 60 * 1000);
    expect(COLLECT_PROGRESS_INTERVAL_MS).toBe(60 * 1000);
  });

  test("results stay within 30,000 characters and error texts within 4,000", () => {
    expect(RESULT_MAX_CHARS).toBe(30_000);
    expect(ERROR_TEXT_MAX_CHARS).toBe(4_000);
  });

  test("a derived title is cut at 80 characters, an ask's own title may hold 200", () => {
    expect(TITLE_MAX_CHARS).toBe(80);
    expect(PAGE_LIMITS.titleChars).toBe(200);
    expect(PAGE_LIMITS.titleChars).toBeGreaterThanOrEqual(TITLE_MAX_CHARS);
  });

  test("an ask holds at most 100 questions of 12,000 characters and 50 pages; values nest 32 levels", () => {
    expect(PAGE_LIMITS.questions).toBe(100);
    expect(PAGE_LIMITS.questionChars).toBe(12_000);
    expect(PAGE_LIMITS.pages).toBe(50);
    expect(PAGE_LIMITS.valueDepth).toBe(32);
  });

  test("an update takes at most 50 actions, a collect at most 40 asks", () => {
    expect(PAGE_LIMITS.actions).toBe(50);
    expect(COLLECT_ASKS_MAX).toBe(40);
  });

  test("E6: a question and its answer, with names and a summary, fit one result", () => {
    expect(PAGE_LIMITS.valueChars).toBe(12_000);
    // A fetch result holds a question and its answer together.
    expect(
      PAGE_LIMITS.questionChars +
        PAGE_LIMITS.valueChars +
        2 * NAME_MAX_CHARS +
        PAGE_LIMITS.summaryChars,
    ).toBeLessThan(RESULT_MAX_CHARS);
    expect(PAGE_LIMITS.questions * PAGE_LIMITS.questionChars).toBeGreaterThan(RESULT_MAX_CHARS);
    expect(PAGE_LIMITS.valueChars + 2 * NAME_MAX_CHARS + PAGE_LIMITS.summaryChars).toBeLessThan(
      RESULT_MAX_CHARS,
    );
  });

  test("the text limits: a name 256, a summary 200, a chat message 2,000, a reason 500", () => {
    expect(NAME_MAX_CHARS).toBe(256);
    expect(PAGE_LIMITS.summaryChars).toBe(200);
    expect(PAGE_LIMITS.chatChars).toBe(2_000);
    expect(PAGE_LIMITS.reasonChars).toBe(500);
  });

  test("a board page's message is at most 64 KiB, and an ask waits 120 s for a board to return", () => {
    expect(BOARD_MESSAGE_MAX_BYTES).toBe(64 * 1024);
    expect(GRACE_PERIOD_MS).toBe(120_000);
    expect(GRACE_PERIOD_MS).toBeGreaterThan(90_000);
  });

  test("the default port range is 47300 to 47399, on the loopback interface", () => {
    expect(BOARD_PORT_RANGE).toEqual({ first: 47300, last: 47399 });
    expect(BOARD_HOST).toBe("127.0.0.1");
  });

  test("a token draws at least 128 bits, as 22 base64url characters", () => {
    expect(BOARD_TOKEN_MIN_BITS).toBe(128);
    expect(BOARD_TOKEN_BYTES * 8).toBeGreaterThanOrEqual(BOARD_TOKEN_MIN_BITS);
    const drawn = Buffer.from(new Uint8Array(BOARD_TOKEN_BYTES).fill(255)).toString("base64url");
    expect(drawn).toHaveLength(22);
    expect(new RegExp(BOARD_TOKEN_PATTERN).test(drawn)).toBe(true);
    expect(new RegExp(BOARD_TOKEN_PATTERN).test("pV3xK9qLmT2wR7nB4cYh8A")).toBe(true);
    expect(new RegExp(BOARD_TOKEN_PATTERN).test("pV3xK9qLmT2wR7nB4cYh8")).toBe(false);
    expect(new RegExp(BOARD_TOKEN_PATTERN).test("pV3xK9qLmT2wR7nB4cYh8=")).toBe(false);
  });

  test("a token is at most 256 characters and a refusal's detail 1,000", () => {
    expect(BOARD_TOKEN_MAX_CHARS).toBe(256);
    expect(REFUSAL_DETAIL_MAX_CHARS).toBe(1_000);
  });

  test("the schemas use the constants' patterns and limits", () => {
    expect(id.pattern).toBe(ID_PATTERN);
    expect(epoch.pattern).toBe(EPOCH_PATTERN);
    expect(cursor.pattern).toBe(CURSOR_PATTERN);
    expect(time.pattern).toBe(UTC_TIME_PATTERN);
    expect(connect.properties.token.maxLength).toBe(BOARD_TOKEN_MAX_CHARS);
    expect(refused.properties.detail.maxLength).toBe(REFUSAL_DETAIL_MAX_CHARS);
    expect(ask.properties.title.maxLength).toBe(PAGE_LIMITS.titleChars);
    expect(ask.properties.agentName.maxLength).toBe(PAGE_LIMITS.topicChars);
    expect(ask.properties.expectedUser.maxLength).toBe(NAME_MAX_CHARS);
    expect(ask.properties.questions.maxItems).toBe(PAGE_LIMITS.questions);
    expect(ask.properties.pages.maxItems).toBe(PAGE_LIMITS.pages);
    expect(question.properties.title.maxLength).toBe(PAGE_LIMITS.titleChars);
    expect(question.properties.topic.maxLength).toBe(PAGE_LIMITS.topicChars);
    expect(update.properties.actions.maxItems).toBe(PAGE_LIMITS.actions);
    expect(answerEvent.properties.who.maxLength).toBe(NAME_MAX_CHARS);
    expect(answerEvent.properties.summary.maxLength).toBe(PAGE_LIMITS.summaryChars);
    expect(declinedEvent.properties.reason.maxLength).toBe(PAGE_LIMITS.reasonChars);
    expect(chatEvent.properties.text.maxLength).toBe(PAGE_LIMITS.chatChars);
    expect(noteEvent.properties.text.maxLength).toBe(PAGE_LIMITS.noteChars);
    expect(PAGE_LIMITS.noteChars).toBe(2_000);
    const thread = boardState.properties.thread;
    expect(thread.maxItems).toBe(THREAD_WINDOW);
    expect(thread.items.properties.text.maxLength).toBe(PAGE_LIMITS.chatChars);
    expect(recordsRequest.properties.askIds.maxItems).toBe(COLLECT_ASKS_MAX);
    expect(collectRequest.properties.asks.items.properties.after.maxLength).toBeGreaterThan(0);
  });

  test("an ID is 1 to 64 characters from A-Z, a-z, 0-9, _ and -", () => {
    const pattern = new RegExp(ID_PATTERN);
    for (const good of ["a", "order-db-choice-x7k2", "Q_1", "x".repeat(64)]) {
      expect(pattern.test(good)).toBe(true);
    }
    for (const bad of ["", "a b", "a.b", "a/b", "é", "x".repeat(65), "a\n"]) {
      expect(pattern.test(bad)).toBe(false);
    }
  });

  test("an epoch is 4 to 16 lowercase letters or digits, and a cursor is <epoch>.<seq>", () => {
    const epochPattern = new RegExp(EPOCH_PATTERN);
    expect(epochPattern.test("k3x9")).toBe(true);
    for (const bad of ["k3x", "K3X9", "k3x9-", "a".repeat(17)]) {
      expect(epochPattern.test(bad)).toBe(false);
    }
    const cursorPattern = new RegExp(CURSOR_PATTERN);
    for (const good of ["k3x9.0", "k3x9.12", `k3x9.${"9".repeat(16)}`]) {
      expect(cursorPattern.test(good)).toBe(true);
    }
    for (const bad of ["k3x9", "k3x9.", "k3x9.01", "K3X9.1", "k3x9.-1", `k3x9.${"9".repeat(17)}`]) {
      expect(cursorPattern.test(bad)).toBe(false);
    }
  });

  test("a UTC time is RFC 3339 with Z, each field within its range", () => {
    const utc = new RegExp(UTC_TIME_PATTERN);
    for (const good of [
      "2026-10-29T09:41:27Z",
      "2026-10-29T09:41:27.123Z",
      "2026-01-01T00:00:00Z",
      "2026-12-31T23:59:59.999999999Z",
      new Date(0).toISOString(),
    ]) {
      expect({ good, ok: utc.test(good) }).toEqual({ good, ok: true });
    }
    for (const bad of [
      "2026-10-29T11:41:27+02:00",
      "2026-10-29 09:41:27Z",
      "2026-10-29t09:41:27z",
      "2026-00-29T09:41:27Z",
      "2026-13-29T09:41:27Z",
      "2026-10-00T09:41:27Z",
      "2026-10-32T09:41:27Z",
      "2026-10-29T24:00:00Z",
      "2026-10-29T09:60:27Z",
      "2026-10-29T09:41:60Z",
      "2026-10-29T09:41:27.Z",
      "2026-10-29T09:41:27.1234567890Z",
      "2026-10-29",
    ]) {
      expect({ bad, ok: utc.test(bad) }).toEqual({ bad, ok: false });
    }
  });
});

describe("board routes and the token's place", () => {
  test("the routes and the token's query parameter", () => {
    expect(BOARD_ROUTES).toEqual({
      board: "/b/",
      socket: "/ws/",
      launch: "/o/",
      pages: "/p/",
      pictures: "/m/",
    });
    expect(pagePath("Qw8nZ2kLpR5tV7xB3cYh9A")).toBe("/p/Qw8nZ2kLpR5tV7xB3cYh9A");
    expect(picturePath("order-db-choice-x7k2")).toBe("/m/order-db-choice-x7k2");
    expect(PICTURE_TOKEN_HEADER).toBe("X-AskStage-Token");
    expect(BOARD_TOKEN_QUERY).toBe("t");
    expect(boardPath("order-db-choice-x7k2")).toBe("/b/order-db-choice-x7k2");
    expect(socketPath("order-db-choice-x7k2")).toBe("/ws/order-db-choice-x7k2");
  });

  test("the board link is host, port, path and token", () => {
    const link = boardLink({
      port: 47213,
      askId: "order-db-choice-x7k2",
      token: "pV3xK9qLmT2wR7nB4cYh8A",
    });
    expect(link).toBe(EXAMPLE_LINK);
    expect(47213).toBeGreaterThanOrEqual(BOARD_PORT_RANGE.first - 100);
  });

  test("the launch link is host, port and a ticket, with no token, and lives a minute", () => {
    const ticket = "Qw8nZ2kLpR5tV7xB3cYh9A";
    expect(launchLink({ port: 47213, ticket })).toBe(`http://127.0.0.1:47213/o/${ticket}`);
    expect(new RegExp(LAUNCH_TICKET_PATTERN).test(ticket)).toBe(true);
    expect(LAUNCH_TICKET_LIFETIME_MS).toBe(60_000);
  });

  test("a request path names its route, or none", () => {
    expect(parseBoardRoute("/b/order-db-choice-x7k2")).toEqual({
      kind: "board",
      askId: "order-db-choice-x7k2",
    });
    expect(parseBoardRoute("/ws/order-db-choice-x7k2")).toEqual({
      kind: "socket",
      askId: "order-db-choice-x7k2",
    });
    expect(parseBoardRoute("/o/Qw8nZ2kLpR5tV7xB3cYh9A")).toEqual({
      kind: "launch",
      ticket: "Qw8nZ2kLpR5tV7xB3cYh9A",
    });
    expect(parseBoardRoute("/p/Qw8nZ2kLpR5tV7xB3cYh9A")).toEqual({
      kind: "page",
      ticket: "Qw8nZ2kLpR5tV7xB3cYh9A",
    });
    expect(parseBoardRoute("/m/order-db-choice-x7k2")).toEqual({
      kind: "picture",
      askId: "order-db-choice-x7k2",
    });
    for (const path of [
      "/m/",
      "/m/order db",
      "/m/a/b",
      "/m/order-db-choice-x7k2/",
      "/p/",
      "/p/short",
      `/p/${"A".repeat(23)}`,
      "/p/Qw8nZ2kLpR5tV7xB3cYh9A/",
      "/p/Qw8nZ2kLpR5tV7x.3cYh9A",
      "/o/",
      "/o/short",
      `/o/${"A".repeat(23)}`,
      "/o/Qw8nZ2kLpR5tV7xB3cYh9A/",
      "/o/Qw8nZ2kLpR5tV7x.3cYh9A",
      "/",
      "/m",
      "/c/abc",
      "/s/order-db-choice-x7k2",
      "/b/",
      "/ws/",
      "/b/order db",
      `/b/${"x".repeat(65)}`,
      "/b/a/b",
      "/ws/../b/x",
      "/x/order-db-choice-x7k2",
      "/b/order-db-choice-x7k2?t=x",
      "/b/order-db-choice-x7k2/",
    ]) {
      expect({ path, route: parseBoardRoute(path) }).toEqual({ path, route: undefined });
    }
  });
});

describe("what each HTTP route answers", () => {
  const html = "text/html; charset=utf-8";
  const text = "text/plain; charset=utf-8";

  test("the board page, the invalid-link page and a discarded ask's link", () => {
    expect(BOARD_RESPONSES.boardPage).toEqual({ status: 200, contentType: html });
    expect(BOARD_RESPONSES.invalidLink).toEqual({ status: 403, contentType: html });
    expect(BOARD_RESPONSES.discardedLink).toEqual({ status: 410, contentType: html });
  });

  test("a launch link redirects once, then answers the spent-link page", () => {
    expect(BOARD_RESPONSES.launched).toEqual({ status: 303, contentType: text });
    expect(BOARD_RESPONSES.spentLaunch).toEqual({ status: 410, contentType: html });
  });

  test("a page ticket serves its revision once; every other ticket gets one refusal", () => {
    expect(BOARD_RESPONSES.page).toEqual({ status: 200, contentType: html });
    expect(BOARD_RESPONSES.spentPage).toEqual({ status: 404, contentType: text });
  });

  test("a session picture is saved once, as JSON naming its file, or refused for what is wrong", () => {
    expect(BOARD_RESPONSES.pictureSaved).toEqual({
      status: 201,
      contentType: "application/json; charset=utf-8",
    });
    expect(BOARD_RESPONSES.pictureRefused).toEqual({ status: 415, contentType: text });
    expect(BOARD_RESPONSES.pictureTooLarge).toEqual({ status: 413, contentType: text });
    expect(BOARD_RESPONSES.picturesSpent).toEqual({ status: 429, contentType: text });
    expect(BOARD_RESPONSES.pictureNotSaved).toEqual({ status: 500, contentType: text });
  });

  test("a path that names no route, and a request the Host or Origin check refuses", () => {
    expect(BOARD_RESPONSES.notFound).toEqual({ status: 404, contentType: text });
    expect(BOARD_RESPONSES.refused).toEqual({ status: 403, contentType: text });
  });
});

describe("WebSocket close codes", () => {
  test("board-host closes after a refusal before connect, after moved and after discarded", () => {
    expect(BOARD_CLOSE_CODES).toEqual({ refused: 4403, moved: 4409, discarded: 4410 });
  });

  test("each is an application code, 4000 plus the HTTP status that says the same", () => {
    for (const code of Object.values(BOARD_CLOSE_CODES)) {
      expect(code).toBeGreaterThanOrEqual(4000);
      expect(code).toBeLessThanOrEqual(4999);
    }
    expect(BOARD_CLOSE_CODES.refused - 4000).toBe(BOARD_RESPONSES.refused.status);
    expect(BOARD_CLOSE_CODES.discarded - 4000).toBe(BOARD_RESPONSES.discardedLink.status);
  });
});

describe("CSP hash sources from hex digests", () => {
  test("a digest becomes its base64 hash source", () => {
    expect(cspHashSource(EMPTY_SHA256)).toBe(
      "'sha256-47DEQpj8HBSa+/TImW+5JCeuQeRkm5NMpJWZG3hSuFU='",
    );
    for (const source of ["console.log(1)", "a", "ab", "abc"]) {
      const digest = new Bun.CryptoHasher("sha256").update(source).digest();
      const expected = `'sha256-${Buffer.from(digest).toString("base64")}'`;
      expect(cspHashSource(Buffer.from(digest).toString("hex"))).toBe(expected);
    }
  });

  test("anything but 64 lowercase hex digits is refused", () => {
    for (const bad of ["", "abc", EMPTY_SHA256.toUpperCase(), `${EMPTY_SHA256}0`]) {
      expect(() => cspHashSource(bad)).toThrow("SHA-256");
    }
  });
});
