import { describe, expect, test } from "bun:test";
import { freeRange, openSocket, PLAIN, startHost, version } from "./helpers.ts";

// The opening state's `update` (minor 1.10): asked once for each connect, on a closed ask's board
// too, absent when the check says nothing or throws, and never on a later state.

const { askId, token } = PLAIN;

const open = async (port: number) => {
  const board = await openSocket(port, askId);
  board.send({ version, type: "connect", token });
  expect(await board.next()).toMatchObject({ type: "board" });
  return { board, state: (await board.next()) as Record<string, unknown> };
};

describe("the opening state's update", () => {
  test("each connect asks the check and carries its answer; a later state carries none", async () => {
    const answers = [{ status: "newer", version: "1.5.0" }, { status: "current" }] as const;
    let asked = 0;
    const fixture = startHost({
      ports: await freeRange(1),
      tokens: [token],
      update: () => answers[asked++],
    });
    try {
      const { port } = await fixture.ask(askId);
      const first = await open(port);
      expect(first.state.update).toEqual({ status: "newer", version: "1.5.0" });
      fixture.core.update({ askId, actions: [{ action: "activity", text: "Working" }] });
      const next = (await first.board.next()) as Record<string, unknown>;
      expect(next.type).toBe("state");
      expect("update" in next).toBe(false);
      const second = await open(port);
      expect(second.state.update).toEqual({ status: "current" });
      expect(asked).toBe(2);
    } finally {
      await fixture.host.close();
    }
  });

  test("an unknown check leaves the field out, and so does one that throws, which is reported", async () => {
    let throws = false;
    const fixture = startHost({
      ports: await freeRange(1),
      tokens: [token],
      update: () => {
        if (throws) throw new Error("boom");
        return undefined;
      },
    });
    try {
      const { port } = await fixture.ask(askId);
      expect("update" in (await open(port)).state).toBe(false);
      throws = true;
      expect("update" in (await open(port)).state).toBe(false);
      expect(fixture.reported).toHaveLength(1);
    } finally {
      await fixture.host.close();
    }
  });

  test("a closed ask's board still carries it", async () => {
    const fixture = startHost({
      ports: await freeRange(1),
      tokens: [token],
      activation: () => true,
      update: () => ({ status: "current" }),
    });
    try {
      const { port } = await fixture.ask(askId);
      fixture.core.update({ askId, actions: [{ action: "close", reason: "Done." }] });
      const { state } = await open(port);
      expect(state.update).toEqual({ status: "current" });
      expect(state.activation).toBe(false);
    } finally {
      await fixture.host.close();
    }
  });
});
