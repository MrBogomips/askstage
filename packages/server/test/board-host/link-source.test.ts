import { describe, expect, test } from "bun:test";
import { LINK_VIEW_BYTES } from "@askstage/contract";
import type { LinkOpener } from "../../src/board-host/index.ts";
import { connectBoard, freeRange, PLAIN, PLAIN_QUESTION, startHost, version } from "./helpers.ts";
import { expectHostMessage, shell } from "./protocol-requests.ts";

// A source file (page contract 3.1, 1.4; threat model T-6 and T-16, claim F12): the shell reads its
// text beside the question by its number and the system's opener never gets it.

const FILES = {
  "src/retry.ts": "export const retry = () => 1;\n",
  "src/binary.ts": "x",
  "docs/plan.md": "# Plan\n\n[the code](../src/retry.ts)\n",
  "img/flow.png": new Uint8Array([0x89, 0x50]),
};

const withSource = async (
  run: (t: {
    board: Awaited<ReturnType<typeof connectBoard>>;
    host: ReturnType<typeof startHost>;
    keys: Record<string, number>;
    opened: string[];
  }) => Promise<void>,
) => {
  const opened: string[] = [];
  const opener: LinkOpener = {
    open: async (path) => {
      opened.push(path);
      return "asked";
    },
  };
  const host = startHost({ ports: await freeRange(1), linkFiles: FILES, opener });
  try {
    const { port, askId, token } = await host.ask(PLAIN.askId, {
      askId: PLAIN.askId,
      title: "Source",
      links: [
        { name: "Retry", file: "src/retry.ts" },
        { name: "Binary", file: "src/binary.ts" },
        { name: "Plan", file: "docs/plan.md" },
      ],
      questions: [PLAIN_QUESTION],
    });
    const board = await connectBoard(port, askId, token);
    const view = host.core.board(askId);
    if (view === undefined || view.state === "discarded") throw new Error("no open board");
    const keys = Object.fromEntries((view.document.links ?? []).map((l) => [l.name, l.key]));
    await run({ board, host, keys, opened });
  } finally {
    await host.host.close();
  }
};

describe("a source file", () => {
  test("F12: the board lists it as the kind source", async () => {
    await withSource(async ({ host }) => {
      const view = host.core.board(PLAIN.askId);
      if (view === undefined || view.state === "discarded") throw new Error("no open board");
      expect((view.document.links ?? []).map((link) => link.kind)).toEqual([
        "source",
        "source",
        "markdown",
      ]);
    });
  });

  test("F12: a read answers its text as it is now, whole, with no lines in the request", async () => {
    await withSource(async ({ board, keys, host }) => {
      await board.send(shell("read", 1, { key: keys.Retry }));
      expect(expectHostMessage(await board.next())).toEqual({
        version,
        type: "document",
        id: 1,
        key: keys.Retry,
        text: FILES["src/retry.ts"],
      });
      host.linkFiles.write("src/retry.ts", "changed\n");
      await board.send(shell("read", 2, { key: keys.Retry }));
      expect(await board.next()).toMatchObject({ id: 2, text: "changed\n" });
    });
  });

  test("F12: a file that is not UTF-8 text, over the limit, or gone is refused as for Markdown", async () => {
    await withSource(async ({ board, keys, host }) => {
      host.linkFiles.write("src/binary.ts", "not-text");
      await board.send(shell("read", 1, { key: keys.Binary }));
      expect(await board.next()).toMatchObject({ type: "refused", id: 1, reason: "link-not-text" });
      host.linkFiles.write("src/binary.ts", "too-large");
      await board.send(shell("read", 2, { key: keys.Binary }));
      expect(await board.next()).toMatchObject({ reason: "link-too-large" });
      host.linkFiles.remove("src/binary.ts");
      await board.send(shell("read", 3, { key: keys.Binary }));
      expect(await board.next()).toMatchObject({ reason: "link-missing" });
      expect(LINK_VIEW_BYTES).toBe(512 * 1024);
    });
  });

  test("F12: a NUL byte in a source file refuses the read as not text", async () => {
    await withSource(async ({ board, keys, host }) => {
      host.linkFiles.write("src/retry.ts", "const a = 1;\0\n");
      await board.send(shell("read", 1, { key: keys.Retry }));
      expect(await board.next()).toMatchObject({ type: "refused", id: 1, reason: "link-not-text" });
    });
  });

  test("F12: it never reaches the opener: open is refused as link-kind, and nothing starts", async () => {
    await withSource(async ({ board, keys, opened }) => {
      await board.send(shell("open", 1, { key: keys.Retry }));
      expect(await board.next()).toMatchObject({ type: "refused", id: 1, reason: "link-kind" });
      expect(opened).toEqual([]);
      // The same request for the Markdown file still starts the opener: the refusal is the kind's.
      await board.send(shell("open", 2, { key: keys.Plan }));
      expect(await board.next()).toMatchObject({ type: "done", id: 2 });
      expect(opened).toHaveLength(1);
    });
  });

  test("F12: no document is followed from it and no picture is asked of it", async () => {
    await withSource(async ({ board, keys }) => {
      await board.send(shell("read", 1, { key: keys.Retry, via: ["../docs/plan.md"] }));
      expect(await board.next()).toMatchObject({ type: "refused", id: 1, reason: "link-kind" });
      await board.send(shell("picture", 2, { key: keys.Retry, target: "../img/flow.png" }));
      expect(await board.next()).toMatchObject({ type: "refused", id: 2, reason: "link-kind" });
    });
  });
});
