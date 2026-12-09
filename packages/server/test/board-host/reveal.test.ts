import { describe, expect, test } from "bun:test";
import { MEDIA_FOLDER } from "@askstage/contract";
import { WebSocket } from "ws";
import type { HostPictures, LinkOpener } from "../../src/board-host/index.ts";
import { type BoardSocket, connectBoard, freeRange, PLAIN, startHost, version } from "./helpers.ts";
import { expectHostMessage, nextState, shell } from "./protocol-requests.ts";

// Showing a saved session picture (docs/shell-seams.md, board protocol 1.5; threat model T-14 and
// T-16, Issue #92): `reveal` names a picture by the number the picture route answered with, never
// by a path; the host refuses unless the connection is local, looks at the file again, and hands
// the opener only the absolute path the picture store's own check gave.

const PICTURE = "/home/ada/project/.askstage/media/ask-1-20261209T080000Z-abc123.png";
const KEY = 2;

type Located = ReturnType<HostPictures["locate"]>;

/** A store that knows one picture of the ask, and records what it is asked to locate. */
const store = (located: Located = { kind: "found", path: PICTURE }) => {
  const asked: { askId: string; key: number }[] = [];
  const pictures: HostPictures = {
    save: async () => ({ kind: "failed" }),
    locate: (askId, key) => {
      asked.push({ askId, key });
      return key === KEY ? located : { kind: "unknown" };
    },
  };
  return { pictures, asked };
};

/** An opener that records what it is asked to show, and answers as given. */
const opener = (
  outcome: Awaited<ReturnType<LinkOpener["open"]>> = "asked",
  as: "file" | "folder" | "none" = "file",
) => {
  const shown: string[] = [];
  const opened: string[] = [];
  const given: LinkOpener = {
    open: async (path) => {
      opened.push(path);
      return "asked";
    },
    revealAs: () => (as === "none" ? undefined : as),
    reveal: async (path) => {
      shown.push(path);
      return outcome;
    },
  };
  return { opener: given, shown, opened };
};

const withBoard = async (
  run: (t: { host: ReturnType<typeof startHost>; board: BoardSocket }) => Promise<void>,
  options: Parameters<typeof startHost>[0] = {},
) => {
  const host = startHost({ ports: await freeRange(1), ...options });
  try {
    const { port, askId, token } = await host.ask(PLAIN.askId);
    await run({ host, board: await connectBoard(port, askId, token) });
  } finally {
    await host.host.close();
  }
};

const refusal = async (board: BoardSocket, id: number, reason: string) => {
  const reply = expectHostMessage(await board.next());
  expect(reply).toMatchObject({ type: "refused", id, reason });
  return reply as { detail: string };
};

describe("reveal", () => {
  test("asks the opener once, with the absolute path the store gave, and answers done", async () => {
    const { pictures, asked } = store();
    const { opener: given, shown, opened } = opener();
    await withBoard(
      async ({ board }) => {
        await board.send(shell("reveal", 1, { picture: KEY }));
        expect(expectHostMessage(await board.next())).toEqual({ version, type: "done", id: 1 });
        expect(shown).toEqual([PICTURE]);
        expect(opened).toEqual([]);
        expect(asked).toEqual([{ askId: PLAIN.askId, key: KEY }]);
      },
      { pictures, opener: given },
    );
  });

  test("changes nothing in the ask: no state follows, and the board keeps working", async () => {
    const { pictures } = store();
    const { opener: given } = opener();
    await withBoard(
      async ({ board }) => {
        await board.send(shell("reveal", 1, { picture: KEY }));
        await board.next();
        await board.send(shell("close", 2));
        expect(await board.next()).toMatchObject({ type: "done", id: 2 });
        await nextState(board);
      },
      { pictures, opener: given },
    );
  });

  test("works on a closed ask: the closing screen's Report a bug still shows a saved picture", async () => {
    const { pictures } = store();
    const { opener: given, shown } = opener();
    await withBoard(
      async ({ board }) => {
        await board.send(shell("close", 1));
        expect(await board.next()).toMatchObject({ type: "done", id: 1 });
        await nextState(board);
        await board.next();
        await board.send(shell("reveal", 2, { picture: KEY }));
        expect(await board.next()).toMatchObject({ type: "done", id: 2 });
        expect(shown).toEqual([PICTURE]);
      },
      { pictures, opener: given },
    );
  });

  test("a number the ask was not given is refused as unknown-picture, and nothing starts", async () => {
    const { pictures } = store();
    const { opener: given, shown } = opener();
    await withBoard(
      async ({ board }) => {
        for (const [id, picture] of [
          [1, 1],
          [2, 999],
        ] as const) {
          await board.send(shell("reveal", id, { picture }));
          await refusal(board, id, "unknown-picture");
        }
        expect(shown).toEqual([]);
      },
      { pictures, opener: given },
    );
  });

  test("a picture removed, replaced by a link or no longer a plain file is refused as picture-missing", async () => {
    const { pictures } = store({ kind: "missing" });
    const { opener: given, shown } = opener();
    await withBoard(
      async ({ board }) => {
        await board.send(shell("reveal", 1, { picture: KEY }));
        const reply = await refusal(board, 1, "picture-missing");
        expect(reply.detail).not.toContain(PICTURE);
        expect(reply.detail).not.toContain("askstage");
        expect(shown).toEqual([]);
      },
      { pictures, opener: given },
    );
  });

  test("a request that carries a path or an address is refused by the schema, and nothing starts", async () => {
    const { pictures, asked } = store();
    const { opener: given, shown } = opener();
    await withBoard(
      async ({ board }) => {
        let id = 0;
        for (const extra of [
          { path: PICTURE },
          { file: `${MEDIA_FOLDER}/x.png` },
          { folder: "/etc" },
          { key: KEY },
        ]) {
          id += 1;
          await board.send(shell("reveal", id, { picture: KEY, ...extra }));
          await refusal(board, id, "schema");
        }
        await board.send(shell("reveal", 9, { picture: "../../etc/passwd" }));
        await refusal(board, 9, "schema");
        expect(shown).toEqual([]);
        expect(asked).toEqual([]);
      },
      { pictures, opener: given },
    );
  });

  test.each([
    ["failed", "open-failed"],
    ["no-opener", "no-opener"],
    ["busy", "open-busy"],
    ["not-absolute", "open-failed"],
    ["link-name", "open-failed"],
  ] as const)("an opener that answers %s is refused as %s", async (outcome, reason) => {
    const { pictures } = store();
    const { opener: given, shown } = opener(outcome);
    await withBoard(
      async ({ board }) => {
        await board.send(shell("reveal", 1, { picture: KEY }));
        const reply = await refusal(board, 1, reason);
        expect(reply.detail).not.toContain(PICTURE);
        expect(shown).toHaveLength(1);
      },
      { pictures, opener: given },
    );
  });

  test("where showing is not offered (WSL, no desktop opener) it is refused as no-opener, and the store is not asked", async () => {
    const { pictures, asked } = store();
    const { opener: given, shown } = opener("asked", "none");
    await withBoard(
      async ({ board }) => {
        await board.send(shell("reveal", 1, { picture: KEY }));
        await refusal(board, 1, "no-opener");
        expect(shown).toEqual([]);
        expect(asked).toEqual([]);
      },
      { pictures, opener: given },
    );
  });

  test("a host with no opener, an opener that cannot show, or no store refuses without starting anything", async () => {
    const { pictures } = store();
    const plain: LinkOpener = { open: async () => "asked" };
    for (const options of [
      { pictures },
      { pictures, opener: plain },
      { opener: opener().opener },
    ]) {
      await withBoard(async ({ board }) => {
        await board.send(shell("reveal", 1, { picture: KEY }));
        const reply = expectHostMessage(await board.next());
        expect(reply).toMatchObject({ type: "refused", id: 1 });
        expect(["no-opener", "unknown-picture"]).toContain((reply as { reason: string }).reason);
      }, options);
    }
  });

  test("an opening that ends after the board closed is not answered, and fails nothing", async () => {
    const { pictures } = store();
    let release: (outcome: "asked") => void = () => undefined;
    const given: LinkOpener = {
      open: async () => "asked",
      revealAs: () => "file",
      reveal: () => new Promise((resolve) => (release = resolve)),
    };
    await withBoard(
      async ({ host, board }) => {
        await board.send(shell("reveal", 1, { picture: KEY }));
        await Bun.sleep(50);
        board.socket.close();
        await board.closed();
        release("asked");
        await Bun.sleep(50);
        expect(host.reported).toEqual([]);
      },
      { pictures, opener: given },
    );
  });

  test("an opening that ends after another tab took the board over is sent to neither tab", async () => {
    const { pictures } = store();
    let release: (outcome: "asked") => void = () => undefined;
    const given: LinkOpener = {
      open: async () => "asked",
      revealAs: () => "file",
      reveal: () => new Promise((resolve) => (release = resolve)),
    };
    const host = startHost({ ports: await freeRange(1), pictures, opener: given });
    // Every `done` handed to `ws`, on any socket. What this pins is the outcome: no tab, old or new,
    // gets an answer to the older tab's request. It does not single out `#answerLater`'s check of the
    // connection's phase: the older socket is already closed when the opening ends, and `#send` drops
    // a message to a socket that is not open before `ws` sees it, so that check cannot be told apart
    // from the socket's own state here.
    const attempted: string[] = [];
    const send = WebSocket.prototype.send;
    WebSocket.prototype.send = function (this: WebSocket, ...args: Parameters<typeof send>) {
      if (String(args[0]).includes('"type":"done"')) attempted.push(String(args[0]));
      return send.apply(this, args);
    } as typeof send;
    try {
      const { port, askId, token } = await host.ask(PLAIN.askId);
      const first = await connectBoard(port, askId, token);
      await first.send(shell("reveal", 1, { picture: KEY }));
      await Bun.sleep(50);
      const second = await connectBoard(port, askId, token);
      expect(await first.next()).toMatchObject({ type: "moved" });
      await first.closed();
      release("asked");
      await Bun.sleep(100);
      // The older tab's request was answered after it had moved: nothing of it reaches either.
      expect(attempted).toEqual([]);
      expect(first.types).not.toContain("done");
      expect(first.pending).toEqual([]);
      expect(second.types).not.toContain("done");
      expect(host.reported).toEqual([]);
    } finally {
      WebSocket.prototype.send = send;
      await host.host.close();
    }
  });

  test("a store or an opener that throws is reported, and the board stays open", async () => {
    const { opener: given } = opener();
    const throwing: HostPictures = {
      save: async () => ({ kind: "failed" }),
      locate: () => {
        throw new Error("broken");
      },
    };
    await withBoard(
      async ({ host, board }) => {
        await board.send(shell("reveal", 1, { picture: KEY }));
        await Bun.sleep(50);
        expect(host.reported).toHaveLength(1);
        await board.send(shell("close", 2));
        expect(await board.next()).toMatchObject({ type: "done", id: 2 });
      },
      { pictures: throwing, opener: given },
    );
  });
});

describe("a picture is shown only on the machine that runs the session", () => {
  test("a connection whose Host names the LAN host is refused as not-local, and nothing starts", async () => {
    const NAME = "askstage.lan";
    const { pictures, asked } = store();
    const { opener: given, shown } = opener();
    const host = startHost({
      ports: await freeRange(1),
      pictures,
      opener: given,
      lan: { address: "127.0.0.1", name: NAME },
    });
    try {
      const { port, askId, token } = await host.ask(PLAIN.askId);
      const board = await connectBoard(port, askId, token, { host: `${NAME}:${port}` });
      await board.send(shell("reveal", 1, { picture: KEY }));
      await refusal(board, 1, "not-local");
      expect(shown).toEqual([]);
      expect(asked).toEqual([]);
    } finally {
      await host.host.close();
    }
  });
});
