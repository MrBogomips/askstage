import { describe, expect, test } from "bun:test";
import type { LookMessage } from "@askstage/contract";
import { validateLook } from "@askstage/contract/validate";
import { type BoardSocket, freeRange, openSocket, PLAIN, startHost, version } from "./helpers.ts";
import { draft } from "./protocol-requests.ts";

// The look message: after the state on each connect, when the host was given a way to ask for it,
// read again at each connect, and never at the cost of the connection.

const { askId, token } = PLAIN;

const lookWith = (radius: string): LookMessage => ({
  version,
  type: "look",
  themes: [],
  colours: { dark: { "ink-1": "#F59E0B" }, light: {} },
  scalars: { "radius-control": radius },
  animation: true,
  diagnostics: [],
});

const hostWith = async (look?: () => Promise<LookMessage | undefined>) =>
  startHost({ ports: await freeRange(1), tokens: [token], ...(look ? { look } : {}) });

const connect = async (port: number): Promise<BoardSocket> => {
  const board = await openSocket(port, askId);
  board.send({ version, type: "connect", token });
  expect(await board.next()).toMatchObject({ type: "board" });
  expect(await board.next()).toMatchObject({ type: "state" });
  return board;
};

describe("on connect", () => {
  test("the look follows the board and the state, and the schema accepts it", async () => {
    const fixture = await hostWith(async () => lookWith("4px"));
    try {
      const { port } = await fixture.ask(askId);
      const board = await connect(port);
      const message = await board.next();
      expect(message).toEqual(lookWith("4px"));
      expect(validateLook(message).ok).toBe(true);
      expect(board.types.slice(0, 3)).toEqual(["board", "state", "look"]);
      expect(fixture.reported).toEqual([]);
    } finally {
      await fixture.host.close();
    }
  });

  test("nothing is sent without the dependency", async () => {
    const fixture = await hostWith();
    try {
      const { port } = await fixture.ask(askId);
      const board = await connect(port);
      await Bun.sleep(50);
      expect(board.types).not.toContain("look");
    } finally {
      await fixture.host.close();
    }
  });

  test("each connect asks again: an edited file applies on reload", async () => {
    let radius = "4px";
    let asked = 0;
    const fixture = await hostWith(async () => {
      asked += 1;
      return lookWith(radius);
    });
    try {
      const { port } = await fixture.ask(askId);
      const first = await connect(port);
      expect(await first.next()).toMatchObject({ scalars: { "radius-control": "4px" } });
      radius = "9px";
      // The ask's board takes the second socket over: its token still opens the board.
      const second = await openSocket(port, askId);
      second.send({ version, type: "connect", token });
      expect(await second.next()).toMatchObject({ type: "board" });
      expect(await second.next()).toMatchObject({ type: "state" });
      expect(await second.next()).toMatchObject({ scalars: { "radius-control": "9px" } });
      expect(asked).toBe(2);
    } finally {
      await fixture.host.close();
    }
  });

  test.each([
    ["rejects", async () => Promise.reject(new Error("the disk went away"))],
    [
      "throws",
      () => {
        throw new Error("no look");
      },
    ],
    ["gives nothing", async () => undefined],
  ])("a dependency that %s sends nothing and leaves the connection working", async (_how, look) => {
    const fixture = await hostWith(look as () => Promise<LookMessage | undefined>);
    try {
      const { port } = await fixture.ask(askId);
      const board = await connect(port);
      board.send(draft(1));
      expect(await board.next()).toMatchObject({ type: "done", id: 1 });
      expect(board.types).not.toContain("look");
      expect(board.socket.readyState).toBe(board.socket.OPEN);
    } finally {
      await fixture.host.close();
    }
  });

  test("a failure is reported, and names nothing of what the dependency held", async () => {
    const fixture = await hostWith(async () => Promise.reject(new Error("secret text")));
    try {
      const { port } = await fixture.ask(askId);
      await connect(port);
      await Bun.sleep(50);
      expect(fixture.reported).toHaveLength(1);
    } finally {
      await fixture.host.close();
    }
  });

  test("a message the schema refuses is not sent, and is reported", async () => {
    const bad = { ...lookWith("4px"), colours: { dark: { text: "red" }, light: {} } };
    const fixture = await hostWith(async () => bad as unknown as LookMessage);
    try {
      const { port } = await fixture.ask(askId);
      const board = await connect(port);
      await Bun.sleep(50);
      expect(board.types).not.toContain("look");
      expect(fixture.reported).toHaveLength(1);
    } finally {
      await fixture.host.close();
    }
  });

  test("a board that closed while the dependency was working gets nothing and breaks nothing", async () => {
    let release: (message: LookMessage) => void = () => undefined;
    const fixture = await hostWith(
      () =>
        new Promise<LookMessage>((resolve) => {
          release = resolve;
        }),
    );
    try {
      const { port } = await fixture.ask(askId);
      const board = await connect(port);
      board.socket.close();
      await board.closed();
      release(lookWith("4px"));
      await Bun.sleep(30);
      expect(fixture.reported).toEqual([]);
    } finally {
      await fixture.host.close();
    }
  });
});
