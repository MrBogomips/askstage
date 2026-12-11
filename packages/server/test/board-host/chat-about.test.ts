import { describe, expect, test } from "bun:test";
import { connectBoard, freeRange, PLAIN, PLAIN_QUESTION, startHost } from "./helpers.ts";
import { answered, shell } from "./protocol-requests.ts";

// A chat message about a file, over the board's socket and around the real ask-core (page contract
// 6.2 and 6.3, 1.7; Issue #197): the shell names the link by its number, the host holds the message
// to the schema, ask-core turns the number into the path, and the agent reads `about` in its log.

const withFile = async (
  run: (t: {
    board: Awaited<ReturnType<typeof connectBoard>>;
    host: ReturnType<typeof startHost>;
    key: number;
  }) => Promise<void>,
) => {
  const host = startHost({ ports: await freeRange(1), linkFiles: { "docs/plan.md": "# Plan\n" } });
  try {
    const { port, askId, token } = await host.ask(PLAIN.askId, {
      askId: PLAIN.askId,
      title: "About",
      links: [{ name: "Plan", file: "docs/plan.md" }],
      questions: [PLAIN_QUESTION],
    });
    const board = await connectBoard(port, askId, token);
    const view = host.core.board(askId);
    if (view === undefined || view.state === "discarded") throw new Error("no open board");
    await run({ board, host, key: view.document.links?.[0]?.key ?? 0 });
  } finally {
    await host.host.close();
  }
};

const logOf = (host: ReturnType<typeof startHost>) => {
  const read = host.core.read(PLAIN.askId, `${host.core.epoch}.0`);
  if (read.kind !== "events") throw new Error(`read ${read.kind}`);
  return read.events;
};

describe("a chat message about a file", () => {
  test("is done, shown in the thread with the path, and logged with it for the agent", async () => {
    await withFile(async ({ board, host, key }) => {
      await board.send(
        shell("chat", 1, {
          text: "Is this right?",
          about: { link: key, lines: "2-3", quote: "a passage", thread: "t-1" },
        }),
      );
      const { reply, state } = await answered(board);
      expect(reply).toMatchObject({ type: "done", id: 1 });
      const about = { file: "docs/plan.md", lines: "2-3", quote: "a passage", thread: "t-1" };
      expect(state.thread[0]).toMatchObject({ from: "user", about });
      expect(logOf(host)[0]).toMatchObject({ type: "chat", about });
    });
  });

  test("is refused, and nothing is logged, for a link the ask does not have or a path sent in its place", async () => {
    await withFile(async ({ board, host }) => {
      await board.send(shell("chat", 1, { text: "Hm", about: { link: 99 } }));
      expect((await answered(board)).reply).toMatchObject({
        type: "refused",
        id: 1,
        reason: "unknown-link",
      });
      await board.send(shell("chat", 2, { text: "Hm", about: { link: 1, file: "docs/plan.md" } }));
      // A message the schema refuses changes nothing, so no state follows.
      expect(await board.next()).toMatchObject({ type: "refused", id: 2, reason: "schema" });
      expect(logOf(host)).toEqual([]);
    });
  });
});
