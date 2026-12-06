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
