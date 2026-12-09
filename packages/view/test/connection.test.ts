import { describe, expect, test } from "bun:test";
import { BOARD_PROTOCOL_VERSION, type LookMessage } from "@askstage/contract";
import {
  BoardConnection,
  type ConnectionEvents,
  type SocketLike,
} from "../src/shell/connection.ts";

// The shell's connection hears the look message and hands it on as an event, once the contract's
// own check accepts it; anything else of that type is dropped, and the rest of the board's
// messages go on as before.

const version = BOARD_PROTOCOL_VERSION;

const look: LookMessage = {
  version,
  type: "look",
  themes: [{ id: "x-amber", name: "Amber", dark: { "ink-1": "#F5B942" }, light: {} }],
  colours: { dark: { "ink-1": "#FFC107" }, light: {} },
  scalars: { "radius-control": "4px", "font-sans": '"Inter", sans-serif' },
  animation: false,
  diagnostics: [{ source: "project", path: "tokens.space-1", message: "Expected a size." }],
};

const harness = (withLook = true) => {
  const heard: { look: LookMessage[]; state: unknown[]; refused: unknown[] } = {
    look: [],
    state: [],
    refused: [],
  };
  const listeners: Record<string, (event: never) => void> = {};
  const socket: SocketLike = {
    send: () => undefined,
    close: () => undefined,
    addEventListener: (type, listener) => {
      listeners[type] = listener;
    },
  };
  const events: ConnectionEvents = {
    board: () => undefined,
    state: (state) => heard.state.push(state),
    closed: () => undefined,
    discarded: () => undefined,
    moved: () => undefined,
    refused: (message) => heard.refused.push(message),
    live: () => undefined,
    ...(withLook ? { look: (message) => heard.look.push(message) } : {}),
  };
  new BoardConnection({ url: "ws://x", token: "t", events, open: () => socket });
  const receive = (message: unknown) =>
    listeners.message?.({
      data: typeof message === "string" ? message : JSON.stringify(message),
    } as never);
  return { heard, receive };
};

describe("the look message", () => {
  test("is handed on as the look event", () => {
    const { heard, receive } = harness();
    receive(look);
    expect(heard.look).toEqual([look]);
  });

  test("is heard again at each connect: each message is its own event", () => {
    const { heard, receive } = harness();
    receive(look);
    receive({ ...look, animation: true });
    expect(heard.look.map((message) => message.animation)).toEqual([false, true]);
  });

  test.each([
    ["an unknown field", { ...look, cwd: "/x" }],
    ["a colour that is a word", { ...look, colours: { dark: { text: "red" }, light: {} } }],
    ["a scalar that closes the declaration", { ...look, scalars: { "radius-control": "4px;}" } }],
    ["a font that holds url(", { ...look, scalars: { "font-sans": "url(//x.example/f)" } }],
    ["another major", { ...look, version: "2.0" }],
    ["no diagnostics", { ...look, diagnostics: undefined }],
  ])("with %s is dropped", (_case, message) => {
    const { heard, receive } = harness();
    receive(message);
    expect(heard.look).toEqual([]);
    expect(heard.refused).toEqual([]);
  });

  test("with a text that is not JSON is dropped, and the connection hears the next message", () => {
    const { heard, receive } = harness();
    receive("{not json");
    receive(look);
    expect(heard.look).toEqual([look]);
  });

  test("is ignored where the caller listens for no look", () => {
    const { heard, receive } = harness(false);
    receive(look);
    expect(heard.look).toEqual([]);
  });

  test("leaves the other messages as they were", () => {
    const { heard, receive } = harness();
    receive({ version, type: "state", state: "waiting", questions: [], thread: [], activity: "" });
    expect(heard.state).toHaveLength(1);
  });
});

// The rest of the connection, on a fake socket: the opening `connect`, the numbered requests and
// how each settles, the events of the board's own messages, and the reopening after a close.

const wired = () => {
  const sockets: {
    sent: unknown[];
    protocols: readonly string[];
    listeners: Record<string, (event: never) => void>;
  }[] = [];
  const heard: { name: string; args: unknown[] }[] = [];
  const waits: { run: () => void; ms: number }[] = [];
  const note =
    (name: string) =>
    (...args: unknown[]) => {
      heard.push({ name, args });
    };
  const events: ConnectionEvents = {
    board: note("board"),
    state: note("state"),
    closed: note("closed"),
    discarded: note("discarded"),
    moved: note("moved"),
    refused: note("refused"),
    live: note("live"),
  };
  const connection = new BoardConnection({
    url: "ws://x",
    token: "the-token",
    events,
    open: (_url, protocols) => {
      const made: (typeof sockets)[number] = { sent: [], protocols, listeners: {} };
      sockets.push(made);
      return {
        send: (text) => made.sent.push(JSON.parse(text)),
        close: () => undefined,
        addEventListener: (type, listener) => {
          made.listeners[type] = listener;
        },
      };
    },
    timers: { set: (run, ms) => waits.push({ run, ms }) },
  });
  const at = (index: number) => {
    const socket = sockets[index];
    if (socket === undefined) throw new Error(`no socket ${index}`);
    return socket;
  };
  const open = (index = sockets.length - 1) => at(index).listeners.open?.({} as never);
  const close = (code: number, index = sockets.length - 1) =>
    at(index).listeners.close?.({ code } as never);
  const receive = (message: unknown, index = sockets.length - 1) =>
    at(index).listeners.message?.({ data: JSON.stringify(message) } as never);
  const names = () => heard.map((event) => event.name);
  return { connection, sockets, heard, waits, at, open, close, receive, names };
};

describe("the connection", () => {
  test("opens its socket offering the fixed protocol and the token's, again at each reopening", () => {
    const { at, sockets, close, waits } = wired();
    expect(at(0).protocols).toEqual(["askstage", "askstage.t.the-token"]);
    close(1006);
    waits[0]?.run();
    expect(sockets).toHaveLength(2);
    expect(at(1).protocols).toEqual(["askstage", "askstage.t.the-token"]);
  });

  test("says connect with the token as soon as the socket opens, and is live", () => {
    const { at, open, heard } = wired();
    open();
    expect(at(0).sent).toEqual([{ version, type: "connect", token: "the-token" }]);
    expect(heard).toEqual([{ name: "live", args: [true] }]);
  });

  test("a request before the socket is open settles offline, with its number", async () => {
    const { connection, at } = wired();
    expect(await connection.request({ type: "close" } as never)).toEqual({
      type: "offline",
      id: 1,
    });
    expect(at(0).sent).toEqual([]);
  });

  test("numbers each request and settles it with the done or issued that names it", async () => {
    const { connection, at, open, receive } = wired();
    open();
    const first = connection.request({ type: "close" } as never);
    const second = connection.request({ type: "close" } as never);
    expect(at(0).sent.slice(1)).toEqual([
      { version, id: 1, type: "close" },
      { version, id: 2, type: "close" },
    ]);
    receive({ version, type: "issued", id: 2, url: "/p" });
    receive({ version, type: "done", id: 1 });
    expect((await first).type).toBe("done");
    expect(await second).toMatchObject({ type: "issued", id: 2 });
  });

  test("a read is settled by the document that names it, with the key and the text", async () => {
    const { connection, at, open, receive, names } = wired();
    open();
    const reply = connection.request({ type: "read", key: 2 });
    expect(at(0).sent.slice(1)).toEqual([{ version, id: 1, type: "read", key: 2 }]);
    receive({ version, type: "document", id: 1, key: 2, text: "# Hi" });
    expect(await reply).toMatchObject({ type: "document", key: 2, text: "# Hi" });
    expect(names()).toEqual(["live"]);
  });

  test("a read with via and a picture are sent as given, and a picture is settled by the message that names it", async () => {
    const { connection, at, open, receive, names } = wired();
    open();
    const read = connection.request({ type: "read", key: 2, via: ["a.md", "b/c.md"] });
    const picture = connection.request({ type: "picture", key: 2, via: ["a.md"], target: "x.png" });
    expect(at(0).sent.slice(1)).toEqual([
      { version, id: 1, type: "read", key: 2, via: ["a.md", "b/c.md"] },
      { version, id: 2, type: "picture", key: 2, via: ["a.md"], target: "x.png" },
    ]);
    receive({
      version,
      type: "picture",
      id: 2,
      key: 2,
      mime: "image/png",
      data: "AAAA",
      width: 3,
      height: 2,
    });
    receive({ version, type: "document", id: 1, key: 2, text: "t", file: "b/c.md" });
    expect(await picture).toMatchObject({
      type: "picture",
      key: 2,
      mime: "image/png",
      data: "AAAA",
    });
    expect(await read).toMatchObject({ type: "document", file: "b/c.md" });
    expect(names()).toEqual(["live"]);
  });

  test("a refusal that names a waiting request settles it and is no event", async () => {
    const { connection, open, receive, names } = wired();
    open();
    const reply = connection.request({ type: "close" } as never);
    receive({ version, type: "refused", id: 1, reason: "state" });
    expect(await reply).toMatchObject({ type: "refused", reason: "state" });
    expect(names()).toEqual(["live"]);
  });

  test("a refusal that names no waiting request is the refused event", () => {
    const { open, receive, heard } = wired();
    open();
    receive({ version, type: "refused", id: 9, reason: "state" });
    expect(heard.at(-1)).toMatchObject({ name: "refused" });
  });

  test("an answer that names no waiting request is dropped", () => {
    const { open, receive, names } = wired();
    open();
    receive({ version, type: "done", id: 7 });
    expect(names()).toEqual(["live"]);
  });

  test("hands on the board, the state without its envelope, and the closing", () => {
    const { open, receive, heard } = wired();
    open();
    receive({ version, type: "board", document: { title: "T" } });
    receive({ version, type: "state", state: "waiting", questions: [] });
    receive({ version, type: "closed", by: "agent", reason: "done" });
    expect(heard.slice(1)).toEqual([
      { name: "board", args: [{ title: "T" }] },
      { name: "state", args: [{ state: "waiting", questions: [] }] },
      { name: "closed", args: ["agent", "done"] },
    ]);
  });

  test("a close settles what waits as offline and opens again, each wait twice the last", async () => {
    const { connection, sockets, waits, open, close, names } = wired();
    open();
    const reply = connection.request({ type: "close" } as never);
    close(1006);
    expect(await reply).toEqual({ type: "offline", id: 1 });
    expect(names()).toEqual(["live", "live"]);
    expect(waits.map((wait) => wait.ms)).toEqual([500]);
    waits[0]?.run();
    expect(sockets).toHaveLength(2);
    close(1006);
    expect(waits.map((wait) => wait.ms)).toEqual([500, 1000]);
    waits[1]?.run();
    open();
    close(1006);
    expect(waits.map((wait) => wait.ms)).toEqual([500, 1000, 500]);
  });

  test("the wait never grows past ten seconds", () => {
    const { waits, close } = wired();
    for (let turn = 0; turn < 8; turn += 1) {
      close(1006);
      waits.at(-1)?.run();
    }
    expect(Math.max(...waits.map((wait) => wait.ms))).toBe(10_000);
  });

  test("a request after the close settles offline: the old socket is not used", async () => {
    const { connection, at, open, close } = wired();
    open();
    close(1006);
    expect((await connection.request({ type: "close" } as never)).type).toBe("offline");
    expect(at(0).sent).toHaveLength(1);
  });

  test.each([
    ["moved", 4409],
    ["discarded", 4410],
    ["refused", 4403],
  ])("a close with the %s code is final: no reopening", (_name, code) => {
    const { waits, open, close, names } = wired();
    open();
    close(code);
    expect(waits).toEqual([]);
    expect(names()).toEqual(["live"]);
  });

  test.each([
    ["moved", { type: "moved" }, []],
    ["discarded", { type: "discarded", reason: "epoch" }, ["epoch"]],
    ["refused", { type: "refused", reason: "token" }, undefined],
  ])("after the %s message, a close of any code opens nothing", (name, message, args) => {
    const { waits, open, close, receive, heard } = wired();
    open();
    receive({ version, ...message });
    expect(heard.at(-1)?.name).toBe(name);
    if (args !== undefined) expect(heard.at(-1)?.args).toEqual(args);
    close(1006);
    expect(waits).toEqual([]);
  });

  test("a refusal for another reason does not end the connection", () => {
    const { waits, open, close, receive } = wired();
    open();
    receive({ version, type: "refused", reason: "origin" });
    close(1006);
    expect(waits).toHaveLength(1);
  });
});
