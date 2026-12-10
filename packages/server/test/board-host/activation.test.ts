import { describe, expect, test } from "bun:test";
import { freeRange, openSocket, PLAIN, startHost, version } from "./helpers.ts";

// The opening state's `activation` (minor 1.6): the rule is asked once for each connect, the later
// states carry none, and a closed ask's board neither asks it nor shows the screen.

const { askId, token } = PLAIN;

const open = async (port: number) => {
  const board = await openSocket(port, askId);
  board.send({ version, type: "connect", token });
  expect(await board.next()).toMatchObject({ type: "board" });
  return { board, state: (await board.next()) as Record<string, unknown> };
};

describe("the opening state's activation", () => {
  test("the rule's answer comes with each connect's state and no later state carries it", async () => {
    const answers = [true, false];
    const fixture = startHost({
      ports: await freeRange(1),
      tokens: [token],
      activation: () => answers.shift() ?? false,
    });
    try {
      const { port } = await fixture.ask(askId);
      const first = await open(port);
      expect(first.state.activation).toBe(true);
      const second = await open(port);
      expect(second.state.activation).toBe(false);
    } finally {
      await fixture.host.close();
    }
  });

  test("a later state has no activation field", async () => {
    const fixture = startHost({
      ports: await freeRange(1),
      tokens: [token],
      activation: () => true,
    });
    try {
      const { port } = await fixture.ask(askId);
      const { board } = await open(port);
      fixture.core.update({ askId, actions: [{ action: "activity", text: "Working" }] });
      const next = (await board.next()) as Record<string, unknown>;
      expect(next.type).toBe("state");
      expect("activation" in next).toBe(false);
    } finally {
      await fixture.host.close();
    }
  });

  test("a closed ask's connect sends false and does not ask the rule", async () => {
    let asked = 0;
    const fixture = startHost({
      ports: await freeRange(1),
      tokens: [token],
      activation: () => {
        asked += 1;
        return true;
      },
    });
    try {
      const { port } = await fixture.ask(askId);
      fixture.core.update({ askId, actions: [{ action: "close", reason: "Done." }] });
      const { state } = await open(port);
      expect(state.activation).toBe(false);
      expect(asked).toBe(0);
    } finally {
      await fixture.host.close();
    }
  });
});
