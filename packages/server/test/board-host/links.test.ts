import { describe, expect, test } from "bun:test";
import type { IncomingMessage } from "node:http";
import { networkInterfaces } from "node:os";
import { LINK_VIEW_BYTES } from "@askstage/contract";
import { isLocalConnection } from "../../src/board-host/http.ts";
import type { LinkOpener } from "../../src/board-host/index.ts";
import {
  type BoardSocket,
  connectBoard,
  freeRange,
  PLAIN,
  PLAIN_QUESTION,
  startHost,
  version,
} from "./helpers.ts";
import { FAKE_ROOT } from "./link-files-fake.ts";
import { expectHostMessage, nextState, shell } from "./protocol-requests.ts";

// A link's two requests (docs/shell-seams.md, group F and minor 1.3): `read` answers the text of a
// Markdown file as it is now, `open` asks the system to open a file in its application. Both name a
// link by its number, work on a closed ask, and refuse with a reason that leaves the board as it is.

const FILES = {
  "docs/requirements.md": "# Requirements\n\nThe first text.",
  "docs/figures.xlsx": "not read by the view",
  "docs/notes.md": "Notes of the question.",
};

const linkedAsk = (askId: string = PLAIN.askId) => ({
  askId,
  title: "Order database",
  links: [
    { name: "Requirements", file: "docs/requirements.md" },
    { name: "Figures", file: "docs/figures.xlsx" },
    { name: "Reference", url: "https://example.com/ref" },
  ],
  questions: [{ ...PLAIN_QUESTION, links: [{ name: "Notes", file: "docs/notes.md" }] }],
});

type Shown = { key: number; name: string; kind: string; file?: string; url?: string };

/** What a test's opener was asked, and how it answers: `asked` unless given another. */
const recordingOpener = (outcome: Awaited<ReturnType<LinkOpener["open"]>> = "asked") => {
  const paths: string[] = [];
  const opener: LinkOpener = {
    open: async (path) => {
      paths.push(path);
      return outcome;
    },
  };
  return { opener, paths };
};

const withBoard = async (
  run: (t: {
    host: ReturnType<typeof startHost>;
    board: BoardSocket;
    keys: Record<string, number>;
    paths: string[];
  }) => Promise<void>,
  options: Parameters<typeof startHost>[0] = {},
) => {
  const recorded = recordingOpener();
  const host = startHost({
    ports: await freeRange(1),
    linkFiles: FILES,
    opener: recorded.opener,
    ...options,
  });
  try {
    const { port, askId, token } = await host.ask(PLAIN.askId, linkedAsk());
    const board = await connectBoard(port, askId, token);
    const view = host.core.board(askId);
    if (view === undefined || view.state === "discarded") throw new Error("no open board");
    const links = [
      ...(view.document.links ?? []),
      ...view.document.questions.flatMap((question) => question.links ?? []),
    ] as Shown[];
    const keys = Object.fromEntries(links.map((link) => [link.name, link.key]));
    await run({ host, board, keys, paths: recorded.paths });
  } finally {
    await host.host.close();
  }
};

const refusal = async (board: BoardSocket, id: number, reason: string) => {
  const reply = expectHostMessage(await board.next());
  expect(reply).toMatchObject({ type: "refused", id, reason });
  return reply as { detail: string };
};

describe("the board lists the links with their numbers", () => {
  test("the board message holds the ask's links and each question's, a number each", async () => {
    await withBoard(async ({ host }) => {
      const view = host.core.board(PLAIN.askId);
      if (view === undefined || view.state === "discarded") throw new Error("no open board");
      const links = (view.document.links ?? []) as Shown[];
      expect(links.map(({ name, kind }) => [name, kind])).toEqual([
        ["Requirements", "markdown"],
        ["Figures", "document"],
        ["Reference", "web"],
      ]);
      expect(view.document.questions[0]?.links?.[0]).toMatchObject({ name: "Notes" });
      const keys = [...links, ...(view.document.questions[0]?.links ?? [])].map((l) => l.key);
      expect(new Set(keys).size).toBe(4);
    });
  });
});

describe("read", () => {
  test("answers the file's text as it is now: an edit shows at the next read", async () => {
    await withBoard(async ({ host, board, keys }) => {
      const key = keys.Requirements ?? 0;
      await board.send(shell("read", 1, { key }));
      expect(expectHostMessage(await board.next())).toEqual({
        version,
        type: "document",
        id: 1,
        key,
        text: FILES["docs/requirements.md"],
      });
      host.linkFiles.write("docs/requirements.md", "# Requirements\n\nThe edited text.");
      await board.send(shell("read", 2, { key }));
      expect(await board.next()).toMatchObject({
        id: 2,
        text: "# Requirements\n\nThe edited text.",
      });
    });
  });

  test("answers an empty file with an empty text", async () => {
    await withBoard(async ({ host, board, keys }) => {
      host.linkFiles.write("docs/requirements.md", "");
      await board.send(shell("read", 1, { key: keys.Requirements }));
      expect(expectHostMessage(await board.next())).toMatchObject({ type: "document", text: "" });
    });
  });

  test("reads a question's link too, and changes nothing: no state follows", async () => {
    await withBoard(async ({ board, keys }) => {
      await board.send(shell("read", 1, { key: keys.Notes }));
      expect(await board.next()).toMatchObject({ type: "document", text: FILES["docs/notes.md"] });
      expect(board.pending).toEqual([]);
    });
  });

  test("F7: a number that is not one of the ask's links is refused as unknown-link", async () => {
    await withBoard(async ({ board }) => {
      await board.send(shell("read", 7, { key: 999 }));
      await refusal(board, 7, "unknown-link");
    });
  });

  test("a web address and a file that is not Markdown are refused as link-kind", async () => {
    await withBoard(async ({ board, keys }) => {
      await board.send(shell("read", 1, { key: keys.Reference }));
      await refusal(board, 1, "link-kind");
      await board.send(shell("read", 2, { key: keys.Figures }));
      await refusal(board, 2, "link-kind");
    });
  });

  test.each([
    ["not-found", "link-missing"],
    ["not-a-file", "link-missing"],
    ["invalid-path", "link-missing"],
    ["too-large", "link-too-large"],
    ["not-text", "link-not-text"],
  ] as const)(
    "a file that is %s now is refused as %s, and the board stays open",
    async (now, reason) => {
      await withBoard(async ({ host, board, keys }) => {
        host.linkFiles.write("docs/requirements.md", now);
        await board.send(shell("read", 3, { key: keys.Requirements }));
        const { detail } = await refusal(board, 3, reason);
        expect(detail).not.toContain("docs/requirements.md");
        // The board still answers.
        await board.send(shell("read", 4, { key: keys.Notes }));
        expect(await board.next()).toMatchObject({ type: "document", id: 4 });
      });
    },
  );

  test("a file the project no longer has is refused as link-missing", async () => {
    await withBoard(async ({ host, board, keys }) => {
      host.linkFiles.remove("docs/requirements.md");
      await board.send(shell("read", 1, { key: keys.Requirements }));
      await refusal(board, 1, "link-missing");
    });
  });

  test("a host with no link files refuses a read as link-missing", async () => {
    await withBoard(
      async ({ board, keys }) => {
        await board.send(shell("read", 1, { key: keys.Requirements }));
        await refusal(board, 1, "link-missing");
      },
      { noHostLinks: true },
    );
  });

  test("the largest admitted file arrives whole over the socket", async () => {
    await withBoard(async ({ host, board, keys }) => {
      // A control character escapes to six bytes of JSON: the worst case of the message.
      const text = "\u0001".repeat(LINK_VIEW_BYTES);
      host.linkFiles.write("docs/requirements.md", text);
      await board.send(shell("read", 1, { key: keys.Requirements }));
      const reply = (await board.next()) as { type: string; text: string };
      expect(reply.type).toBe("document");
      expect(reply.text).toBe(text);
      expect(host.reported).toEqual([]);
    });
  }, 20_000);

  test("works on a closed ask", async () => {
    await withBoard(async ({ host, board, keys }) => {
      await board.send(shell("close", 1));
      await board.next();
      await nextState(board);
      await board.next();
      expect(host.core.board(PLAIN.askId)).toMatchObject({ state: "closed" });
      await board.send(shell("read", 2, { key: keys.Requirements }));
      expect(await board.next()).toMatchObject({ type: "document", id: 2 });
    });
  });
});

describe("open", () => {
  test("F5: asks the opener once, with the file's absolute path, and answers done", async () => {
    await withBoard(async ({ board, keys, paths }) => {
      await board.send(shell("open", 1, { key: keys.Figures }));
      expect(expectHostMessage(await board.next())).toEqual({ version, type: "done", id: 1 });
      expect(paths).toEqual([`${FAKE_ROOT}/docs/figures.xlsx`]);
      await board.send(shell("open", 2, { key: keys.Requirements }));
      expect(await board.next()).toMatchObject({ type: "done", id: 2 });
      expect(paths).toEqual([
        `${FAKE_ROOT}/docs/figures.xlsx`,
        `${FAKE_ROOT}/docs/requirements.md`,
      ]);
    });
  });

  test("a web address is refused as link-kind: the shell opens it, not the host", async () => {
    await withBoard(async ({ board, keys, paths }) => {
      await board.send(shell("open", 1, { key: keys.Reference }));
      await refusal(board, 1, "link-kind");
      expect(paths).toEqual([]);
    });
  });

  test("F7: a number that is not one of the ask's links is refused, and nothing is started", async () => {
    await withBoard(async ({ board, paths }) => {
      await board.send(shell("open", 1, { key: 999 }));
      await refusal(board, 1, "unknown-link");
      expect(paths).toEqual([]);
    });
  });

  test("a file that went missing is refused as link-missing, and nothing is started", async () => {
    await withBoard(async ({ host, board, keys, paths }) => {
      host.linkFiles.write("docs/figures.xlsx", "not-a-file");
      await board.send(shell("open", 1, { key: keys.Figures }));
      await refusal(board, 1, "link-missing");
      expect(paths).toEqual([]);
    });
  });

  test("Issue #196: an iWork file whose bytes are no ZIP archive is refused as link-not-iwork, with no path in the detail, and nothing is started", async () => {
    await withBoard(async ({ host, board, keys, paths }) => {
      host.linkFiles.write("docs/figures.xlsx", "not-iwork");
      await board.send(shell("open", 1, { key: keys.Figures }));
      const reply = await refusal(board, 1, "link-not-iwork");
      expect(reply.detail).toContain("not an iWork document");
      expect(reply.detail).not.toContain("figures");
      expect(paths).toEqual([]);
    });
  });

  test.each([
    ["failed", "open-failed"],
    ["no-opener", "no-opener"],
    ["busy", "open-busy"],
    ["not-absolute", "open-failed"],
    ["link-name", "link-name"],
  ] as const)("an opener that answers %s is refused as %s", async (outcome, reason) => {
    const recorded = recordingOpener(outcome);
    await withBoard(
      async ({ board, keys }) => {
        await board.send(shell("open", 1, { key: keys.Figures }));
        await refusal(board, 1, reason);
        expect(recorded.paths).toHaveLength(1);
      },
      { opener: recorded.opener },
    );
  });

  test("F5: an opener that cannot be handed the path refuses as link-name, with a detail that names no path", async () => {
    const recorded = recordingOpener("link-name");
    await withBoard(
      async ({ board, keys }) => {
        await board.send(shell("open", 1, { key: keys.Figures }));
        const reply = await refusal(board, 1, "link-name");
        expect(reply.detail).toBe(
          "the file's path holds a character this system's opener cannot be handed",
        );
        expect(reply.detail).not.toContain("figures");
        expect(reply.detail).not.toContain(FAKE_ROOT);
        // The board stays open: a later request is answered.
        await board.send(shell("read", 2, { key: keys.Requirements }));
        expect(expectHostMessage(await board.next())).toMatchObject({ type: "document", id: 2 });
      },
      { opener: recorded.opener },
    );
  });

  test("a host with no opener refuses as no-opener", async () => {
    const host = startHost({ ports: await freeRange(1), linkFiles: FILES });
    try {
      const { port, askId, token } = await host.ask(PLAIN.askId, linkedAsk());
      const board = await connectBoard(port, askId, token);
      const view = host.core.board(askId);
      if (view === undefined || view.state === "discarded") throw new Error("no open board");
      await board.send(shell("open", 1, { key: view.document.links?.[1]?.key }));
      await refusal(board, 1, "no-opener");
    } finally {
      await host.host.close();
    }
  });

  test("an opening that ends after the board closed is not answered, and fails nothing", async () => {
    let release: (outcome: "asked") => void = () => undefined;
    const opener: LinkOpener = {
      open: () => new Promise((resolve) => (release = resolve)),
    };
    await withBoard(
      async ({ host, board, keys }) => {
        await board.send(shell("open", 1, { key: keys.Figures }));
        await Bun.sleep(50);
        board.socket.close();
        await board.closed();
        release("asked");
        await Bun.sleep(50);
        expect(host.reported).toEqual([]);
      },
      { opener },
    );
  });

  test("works on a closed ask", async () => {
    await withBoard(async ({ board, keys, paths }) => {
      await board.send(shell("close", 1));
      await board.next();
      await nextState(board);
      await board.next();
      await board.send(shell("open", 2, { key: keys.Figures }));
      expect(await board.next()).toMatchObject({ type: "done", id: 2 });
      expect(paths).toHaveLength(1);
    });
  });
});

describe("F7: a link the agent replaced is not read or opened", () => {
  test("F7: after a links update the old numbers are refused by both requests, the new ones answer", async () => {
    await withBoard(async ({ host, board, keys, paths }) => {
      const outcome = host.core.update({
        askId: PLAIN.askId,
        actions: [
          { action: "links", links: [{ name: "Requirements v2", file: "docs/requirements.md" }] },
        ],
      });
      expect(outcome.kind).toBe("updated");
      // The board hears the new document, and its new numbers.
      const heard = (await board.next()) as { type: string; document: { links: Shown[] } };
      expect(heard.type).toBe("board");
      const fresh = heard.document.links[0]?.key ?? 0;
      expect(Object.values(keys)).not.toContain(fresh);
      await board.next();
      await board.send(shell("read", 1, { key: keys.Requirements }));
      await refusal(board, 1, "unknown-link");
      await board.send(shell("open", 2, { key: keys.Figures }));
      await refusal(board, 2, "unknown-link");
      expect(paths).toEqual([]);
      await board.send(shell("read", 3, { key: fresh }));
      expect(await board.next()).toMatchObject({ type: "document", id: 3 });
    });
  });
});

describe("F5: a file is opened only on the machine that runs the session", () => {
  const NAME = "askstage.lan";

  const bindable = (address: string): boolean => {
    try {
      Bun.listen({ hostname: address, port: 0, socket: { data: () => undefined } }).stop(true);
      return true;
    } catch {
      return false;
    }
  };
  const lanAddress = Object.values(networkInterfaces())
    .flat()
    .filter((entry) => entry !== undefined && !entry.internal && entry.family === "IPv4")
    .map((entry) => entry?.address ?? "")
    .find(bindable);

  test("F5: a connection whose Host names the LAN host is refused as not-local, and nothing starts", async () => {
    const recorded = recordingOpener();
    const host = startHost({
      ports: await freeRange(1),
      linkFiles: FILES,
      opener: recorded.opener,
      lan: { address: "127.0.0.1", name: NAME },
    });
    try {
      const { port, askId, token } = await host.ask(PLAIN.askId, linkedAsk());
      const board = await connectBoard(port, askId, token, { host: `${NAME}:${port}` });
      const view = host.core.board(askId);
      if (view === undefined || view.state === "discarded") throw new Error("no open board");
      const [markdown, document] = [view.document.links?.[0], view.document.links?.[1]];
      for (const [id, link] of [
        [1, markdown],
        [2, document],
      ] as const) {
        await board.send(shell("open", id, { key: link?.key }));
        await refusal(board, id, "not-local");
      }
      expect(recorded.paths).toEqual([]);
      // The text of a Markdown file travels like the rest of the board.
      await board.send(shell("read", 3, { key: markdown?.key }));
      expect(await board.next()).toMatchObject({ type: "document", id: 3 });
    } finally {
      await host.host.close();
    }
  });

  test.skipIf(lanAddress === undefined)(
    "F5: a connection that came to the LAN interface is refused as not-local, whatever its Host says",
    async () => {
      const address = lanAddress ?? "";
      const recorded = recordingOpener();
      const host = startHost({
        ports: await freeRange(1),
        linkFiles: FILES,
        opener: recorded.opener,
        lan: { address },
      });
      try {
        const { port, askId, token } = await host.ask(PLAIN.askId, linkedAsk());
        const view = host.core.board(askId);
        if (view === undefined || view.state === "discarded") throw new Error("no open board");
        const key = view.document.links?.[1]?.key;
        // Host the LAN address, and then a loopback Host on the same connection: the interface counts.
        for (const hostHeader of [`${address}:${port}`, `127.0.0.1:${port}`]) {
          const board = await connectBoard(port, askId, token, { to: address, host: hostHeader });
          await board.send(shell("open", 1, { key }));
          await refusal(board, 1, "not-local");
          board.socket.close();
          await board.closed();
        }
        expect(recorded.paths).toEqual([]);
        // The same board on the loopback interface opens the file, exactly once.
        const near = await connectBoard(port, askId, token);
        await near.send(shell("open", 2, { key }));
        expect(await near.next()).toMatchObject({ type: "done", id: 2 });
        expect(recorded.paths).toEqual([`${FAKE_ROOT}/docs/figures.xlsx`]);
      } finally {
        await host.host.close();
      }
    },
  );

  test("F5: a connection is local when its Host and the address it came to are both loopback", () => {
    const connection = (headers: Record<string, string>, localAddress?: string) =>
      ({ headers, socket: { localAddress } }) as unknown as IncomingMessage;
    expect(isLocalConnection(connection({ host: "127.0.0.1:4317" }, "127.0.0.1"))).toBe(true);
    expect(isLocalConnection(connection({ host: "localhost:4317" }, "::1"))).toBe(true);
    expect(isLocalConnection(connection({ host: "127.0.0.1:4317" }, "192.168.1.20"))).toBe(false);
    expect(isLocalConnection(connection({ host: "askstage.lan:4317" }, "127.0.0.1"))).toBe(false);
    expect(isLocalConnection(connection({ host: "192.168.1.20:4317" }, "192.168.1.20"))).toBe(
      false,
    );
    expect(isLocalConnection(connection({}, "127.0.0.1"))).toBe(false);
    expect(isLocalConnection(connection({ host: "127.0.0.1:4317" }, undefined))).toBe(false);
  });
});
