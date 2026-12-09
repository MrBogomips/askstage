import { describe, expect, test } from "bun:test";
import { LINK_FOLLOW_DEPTH } from "@askstage/contract";
import {
  LINK_BUDGET_BYTES_PER_TOKEN,
  LINK_BUDGET_CAPACITY,
} from "../../src/board-host/link-budget.ts";
import { type BoardSocket, PLAIN, version } from "./helpers.ts";
import { PNG_RGB_3X2 } from "./picture-fixtures.ts";
import { expectHostMessage, nextState, shell } from "./protocol-requests.ts";
import { refusedFor, withWalk } from "./walk-board.ts";

// A `read` with `via` (board protocol 1.4, Issue #124; threat model T-16, F9): the session process
// starts from the declared link and, for each target, reads the document it stands in as it is
// then, refuses a target the text does not hold, resolves it inside the project and goes on.

const FILES = {
  "plan.md": "# Plan\n\nSee [the risks](risks.md) and [the notes](docs/notes.md).",
  "risks.md": "# Risks\n\nBack to [the plan](plan.md#top), or on to [more](deep/more.md#last).",
  "docs/notes.md": "# Notes\n\nNext: [the sibling](sibling.md), or up: [the risks](../risks.md).",
  "docs/sibling.md": "# Sibling",
  "deep/more.md": "# More\n\nThe last one.",
  "figures.xlsx": "not read",
};

describe("read with via", () => {
  test("a file one hop away: its text, and its path from the project's root", async () => {
    await withWalk(FILES, async ({ board, keys }) => {
      await board.send(shell("read", 1, { key: keys.Plan, via: ["risks.md"] }));
      expect(expectHostMessage(await board.next())).toEqual({
        version,
        type: "document",
        id: 1,
        key: keys.Plan,
        text: FILES["risks.md"],
        file: "risks.md",
      });
    });
  });

  test("a file two hops away, each target resolved from the folder of the document before it", async () => {
    await withWalk(FILES, async ({ board, keys }) => {
      await board.send(shell("read", 1, { key: keys.Plan, via: ["risks.md", "deep/more.md"] }));
      expect(await board.next()).toMatchObject({
        type: "document",
        text: FILES["deep/more.md"],
        file: "deep/more.md",
      });
      await board.send(shell("read", 2, { key: keys.Plan, via: ["docs/notes.md", "sibling.md"] }));
      expect(await board.next()).toMatchObject({ text: "# Sibling", file: "docs/sibling.md" });
      await board.send(shell("read", 3, { key: keys.Plan, via: ["docs/notes.md", "../risks.md"] }));
      expect(await board.next()).toMatchObject({ file: "risks.md" });
    });
  });

  test("a file the document names with a heading: the fragment is the shell's, the file is read", async () => {
    await withWalk(FILES, async ({ board, keys }) => {
      await board.send(
        shell("read", 1, { key: keys.Plan, via: ["risks.md", "deep/more.md#last"] }),
      );
      expect(await board.next()).toMatchObject({ file: "deep/more.md" });
    });
  });

  test("without via nothing changed: the link's own file, and no `file` in the answer", async () => {
    await withWalk(FILES, async ({ board, keys }) => {
      await board.send(shell("read", 1, { key: keys.Plan }));
      const reply = expectHostMessage(await board.next());
      expect(reply).toEqual({
        version,
        type: "document",
        id: 1,
        key: keys.Plan,
        text: FILES["plan.md"],
      });
      expect(Object.keys(reply as object)).not.toContain("file");
    });
  });

  test("a version 1.3 read without via is the same", async () => {
    await withWalk(FILES, async ({ board, keys }) => {
      await board.send({ ...shell("read", 1, { key: keys.Plan }), version: "1.3" });
      expect(await board.next()).toMatchObject({ type: "document", text: FILES["plan.md"] });
    });
  });

  test("the way is 8 targets at most: 8 pass, 9 are refused by the schema", async () => {
    const chain: Record<string, string> = {};
    for (let at = 0; at <= LINK_FOLLOW_DEPTH; at += 1) {
      chain[at === 0 ? "plan.md" : `c${at}.md`] = `# ${at}\n\n[next](c${at + 1}.md)`;
    }
    await withWalk(chain, async ({ board, keys }) => {
      const via = (count: number) => Array.from({ length: count }, (_, at) => `c${at + 1}.md`);
      await board.send(shell("read", 1, { key: keys.Plan, via: via(LINK_FOLLOW_DEPTH) }));
      expect(await board.next()).toMatchObject({ type: "document", file: "c8.md" });
      await board.send(shell("read", 2, { key: keys.Plan, via: via(LINK_FOLLOW_DEPTH + 1) }));
      expect(await board.next()).toMatchObject({ type: "refused", id: 2, reason: "schema" });
    });
  });

  test("every document on the way is read at that moment, on every request, and nothing is remembered", async () => {
    await withWalk(FILES, async ({ host, board, keys }) => {
      await board.send(shell("read", 1, { key: keys.Plan, via: ["risks.md", "deep/more.md"] }));
      await board.next();
      expect(host.linkFiles.looks.filter((look) => look.startsWith("read "))).toEqual([
        "read plan.md",
        "read risks.md",
        "read deep/more.md",
      ]);
      host.linkFiles.write("deep/more.md", "# More\n\nEdited.");
      await board.send(shell("read", 2, { key: keys.Plan, via: ["risks.md", "deep/more.md"] }));
      expect(await board.next()).toMatchObject({ text: "# More\n\nEdited." });
      // No key is minted and no state is sent: the ask is as it was.
      expect(board.pending).toEqual([]);
    });
  });
});

describe("the target the document must hold", () => {
  test("a target the document does not hold is refused as link-not-named, with no word of it", async () => {
    await withWalk(FILES, async ({ board, keys }) => {
      await board.send(shell("read", 1, { key: keys.Plan, via: ["secret-notes.md"] }));
      const detail = await refusedFor(board, 1, "link-not-named");
      expect(detail).not.toContain("secret-notes");
      expect(detail).not.toContain("plan.md");
    });
  });

  test("it must stand exactly as written: a decoded or recased name is not the text", async () => {
    await withWalk(
      { ...FILES, "plan.md": "[x](my%20notes.md) and [y](Risks.md)", "my notes.md": "# Spaced" },
      async ({ board, keys }) => {
        await board.send(shell("read", 1, { key: keys.Plan, via: ["my%20notes.md"] }));
        expect(await board.next()).toMatchObject({ type: "document", file: "my notes.md" });
        await board.send(shell("read", 2, { key: keys.Plan, via: ["my notes.md"] }));
        await refusedFor(board, 2, "link-not-named");
        await board.send(shell("read", 3, { key: keys.Plan, via: ["risks.md"] }));
        await refusedFor(board, 3, "link-not-named");
      },
    );
  });

  test("a target the document held and no longer holds is refused at the next request", async () => {
    await withWalk(FILES, async ({ host, board, keys }) => {
      await board.send(shell("read", 1, { key: keys.Plan, via: ["risks.md"] }));
      expect(await board.next()).toMatchObject({ type: "document" });
      host.linkFiles.write("plan.md", "# Plan\n\nNo links any more.");
      await board.send(shell("read", 2, { key: keys.Plan, via: ["risks.md"] }));
      await refusedFor(board, 2, "link-not-named");
    });
  });

  test("a document on the way that no longer holds the next target refuses the whole way", async () => {
    await withWalk(FILES, async ({ host, board, keys }) => {
      host.linkFiles.write("risks.md", "# Risks\n\nNothing to follow.");
      await board.send(shell("read", 1, { key: keys.Plan, via: ["risks.md", "deep/more.md"] }));
      await refusedFor(board, 1, "link-not-named");
    });
  });
});

describe("a way never passes the same file twice", () => {
  const LOOP = {
    "plan.md": "[a](a.md) [self](plan.md)",
    "a.md": "[b](b.md) [plan](plan.md) [self](a.md)",
    "b.md": "[a](a.md) [end](end.md)",
    "end.md": "# End",
  };

  test("a target that resolves to the declared file, to the file it is in or to one already on the way is link-target", async () => {
    await withWalk(LOOP, async ({ board, keys }) => {
      const refused = [
        ["a.md", "plan.md"],
        ["plan.md"],
        ["a.md", "a.md"],
        ["a.md", "b.md", "a.md"],
        ["a.md", "b.md", "a.md", "b.md", "end.md"],
      ];
      for (const [at, via] of refused.entries()) {
        await board.send(shell("read", at + 1, { key: keys.Plan, via }));
        await refusedFor(board, at + 1, "link-target");
      }
      await board.send(shell("read", 9, { key: keys.Plan, via: ["a.md", "b.md", "end.md"] }));
      expect(await board.next()).toMatchObject({ type: "document", file: "end.md" });
    });
  });

  test("a picture asked through such a way is refused as link-target too", async () => {
    await withWalk({ ...LOOP, "b.png": "x" }, async ({ board, keys }) => {
      await board.send(
        shell("picture", 1, { key: keys.Plan, via: ["a.md", "b.md", "a.md"], target: "b.png" }),
      );
      await refusedFor(board, 1, "link-target");
    });
  });

  test("the refusal is made before the later documents are read", async () => {
    await withWalk(LOOP, async ({ host, board, keys }) => {
      await board.send(shell("read", 1, { key: keys.Plan, via: ["a.md", "plan.md", "a.md"] }));
      await refusedFor(board, 1, "link-target");
      expect(host.linkFiles.looks.filter((look) => look.startsWith("read "))).toEqual([
        "read plan.md",
        "read a.md",
      ]);
    });
  });
});

describe("requests for linked files are counted for each connection", () => {
  const SMALL = { "plan.md": "[r](risks.md)", "risks.md": "# R", "p.png": "x" };
  const clock = () => {
    let now = Date.parse("2026-12-08T10:00:00Z");
    return {
      now: () => now,
      advance: (ms: number) => {
        now += ms;
      },
    };
  };
  const reads = (host: { linkFiles: { looks: string[] } }) =>
    host.linkFiles.looks.filter((look) => look.startsWith("read ")).length;

  test("a request beyond the capacity is link-busy, with no word of a file, and nothing is read for it", async () => {
    const time = clock();
    await withWalk(
      SMALL,
      async ({ host, board, keys }) => {
        for (let at = 1; at <= LINK_BUDGET_CAPACITY; at += 1) {
          await board.send(shell("read", at, { key: keys.Plan }));
          expect(await board.next()).toMatchObject({ type: "document" });
        }
        const before = host.linkFiles.looks.length;
        await board.send(shell("read", 100, { key: keys.Plan, via: ["risks.md"] }));
        const detail = await refusedFor(board, 100, "link-busy");
        expect(detail).not.toContain("plan");
        expect(detail).not.toContain("risks");
        await board.send(shell("picture", 101, { key: keys.Plan, target: "p.png" }));
        await refusedFor(board, 101, "link-busy");
        expect(host.linkFiles.looks.length).toBe(before);
      },
      { now: time.now },
    );
  });

  test("it fills with time: 32 a second, on the host's clock", async () => {
    const time = clock();
    await withWalk(
      SMALL,
      async ({ host, board, keys }) => {
        for (let at = 1; at <= LINK_BUDGET_CAPACITY; at += 1) {
          await board.send(shell("read", at, { key: keys.Plan }));
          await board.next();
        }
        await board.send(shell("read", 100, { key: keys.Plan }));
        await refusedFor(board, 100, "link-busy");
        time.advance(1_000);
        const before = reads(host);
        for (let at = 0; at < 32; at += 1) {
          await board.send(shell("read", 200 + at, { key: keys.Plan }));
          expect(await board.next()).toMatchObject({ type: "document" });
        }
        await board.send(shell("read", 300, { key: keys.Plan }));
        await refusedFor(board, 300, "link-busy");
        expect(reads(host) - before).toBe(32);
      },
      { now: time.now },
    );
  });

  test("a refusal that costs nothing to make still takes its token: an unknown key, a wrong kind", async () => {
    const time = clock();
    await withWalk(
      SMALL,
      async ({ board, keys }) => {
        for (let at = 1; at <= LINK_BUDGET_CAPACITY; at += 1) {
          await board.send(shell("read", at, { key: at % 2 === 0 ? 9_999 : keys.Reference }));
          expect(await board.next()).toMatchObject({ type: "refused" });
        }
        await board.send(shell("read", 100, { key: keys.Plan }));
        await refusedFor(board, 100, "link-busy");
      },
      { now: time.now },
    );
  });

  test("what a request read costs more, in proportion: a few big documents empty it sooner", async () => {
    const time = clock();
    const big = `[r](risks.md)${" ".repeat(512 * 1024 - 13)}`;
    await withWalk(
      { "plan.md": big, "risks.md": "# R" },
      async ({ board, keys }) => {
        let answered = 0;
        for (;;) {
          await board.send(shell("read", answered + 1, { key: keys.Plan }));
          const reply = (await board.next()) as { type: string };
          if (reply.type === "refused") break;
          answered += 1;
          expect(answered).toBeLessThan(LINK_BUDGET_CAPACITY);
        }
        // A token and two for the 512 KiB it read: 64 / 3, rounded down, and no more.
        const each = 1 + (512 * 1024) / LINK_BUDGET_BYTES_PER_TOKEN;
        expect(answered).toBe(
          Math.floor(LINK_BUDGET_CAPACITY / each) + (LINK_BUDGET_CAPACITY % each > 0 ? 1 : 0),
        );
      },
      { now: time.now },
    );
  });

  test("what a request read is charged in bytes: a document of 3-byte characters costs what the same bytes of ASCII do", async () => {
    const answeredFor = async (text: string) => {
      const time = clock();
      let answered = 0;
      await withWalk(
        { "plan.md": text, "risks.md": "# R" },
        async ({ board, keys }) => {
          for (;;) {
            await board.send(shell("read", answered + 1, { key: keys.Plan }));
            if (((await board.next()) as { type: string }).type === "refused") break;
            answered += 1;
          }
        },
        { now: time.now },
      );
      return answered;
    };
    const ascii = `[r](risks.md)${" ".repeat(512 * 1024 - 13)}`;
    // 13 characters, a space, and 174,758 of three bytes: 512 KiB exactly, a third of that in characters.
    const cjk = `[r](risks.md) ${"あ".repeat(174_758)}`;
    expect(Buffer.byteLength(cjk)).toBe(512 * 1024);
    expect(cjk.length).toBeLessThan(200_000);
    expect(await answeredFor(cjk)).toBe(await answeredFor(ascii));
  });

  test("each connection has its own count, and open is not counted", async () => {
    const time = clock();
    await withWalk(
      SMALL,
      async ({ host, board, keys }) => {
        for (let at = 1; at <= LINK_BUDGET_CAPACITY; at += 1) {
          await board.send(shell("read", at, { key: keys.Plan }));
          await board.next();
        }
        await board.send(shell("read", 100, { key: keys.Plan }));
        await refusedFor(board, 100, "link-busy");
        await board.send(shell("open", 101, { key: keys.Plan }));
        expect(await board.next()).not.toMatchObject({ reason: "link-busy" });
        expect(host.reported).toEqual([]);
      },
      { now: time.now },
    );
  });
});

describe("the document must write the target as an address", () => {
  const WORKS = {
    "plan.md": [
      "[m](archive/meeting-notes.md) and https://host/x/SECURITY.md",
      "and a note: xplan.md plan.md.bak old/risks.md and prose about risks.md.",
    ].join("\n"),
    "notes.md": "# the local notes",
    "docs/SECURITY.md": "# the local security file",
    "risks.md": "# the local risks",
    "plan.md.bak": "# backup",
  };

  test("a piece of another address, a longer name or prose does not name a file", async () => {
    await withWalk(WORKS, async ({ board, keys }) => {
      let id = 0;
      for (const target of ["notes.md", "SECURITY.md", "docs/SECURITY.md", "risks.md", "plan.md"]) {
        id += 1;
        await board.send(shell("read", id, { key: keys.Plan, via: [target] }));
        await refusedFor(board, id, "link-not-named");
      }
    });
  });

  test("the forms an address is written in all name it", async () => {
    const text = [
      "[a](a.md)",
      "[b]( b.md )",
      "[c](<my c.md>)",
      '[d](d.md "title")',
      "[e](e.md#risks)",
      "![p](p.md)",
      "[r1]: r1.md",
      "[r2]: <r2.md>",
      "[l](",
      "l.md)",
    ].join("\n");
    const files: Record<string, string> = { "plan.md": text };
    const names = ["a.md", "b.md", "my c.md", "d.md", "e.md", "p.md", "r1.md", "r2.md", "l.md"];
    for (const name of names) files[name] = `# ${name}`;
    await withWalk(files, async ({ board, keys }) => {
      let id = 0;
      for (const target of names) {
        id += 1;
        await board.send(shell("read", id, { key: keys.Plan, via: [target] }));
        expect(await board.next()).toMatchObject({ type: "document", text: `# ${target}` });
      }
    });
  });

  test("CRLF line ends end an address", async () => {
    await withWalk(
      { "plan.md": "# Plan\r\n\r\n[r]: risks.md\r\n[x](\r\nrisks.md\r\n)", "risks.md": "# R" },
      async ({ board, keys }) => {
        await board.send(shell("read", 1, { key: keys.Plan, via: ["risks.md"] }));
        expect(await board.next()).toMatchObject({ type: "document", file: "risks.md" });
      },
    );
  });
});

describe("the target must resolve to a Markdown file of the project", () => {
  test.each([
    ["a path that leaves the project", "../outside.md"],
    ["an absolute path", "/etc/notes.md"],
    ["a web address", "https://example.com/x.md"],
    ["a mail address", "mailto:me@example.com"],
    ["a query", "risks.md?raw=1"],
    ["an empty segment", "docs//notes.md"],
    ["a file of another type", "figures.xlsx"],
    ["a picture", "img/flow.png"],
    ["a type outside the list", "page.html"],
  ])("%s is refused as link-target", async (_case, target) => {
    const text = `[a](${target})`;
    await withWalk({ ...FILES, "plan.md": text }, async ({ board, keys }) => {
      await board.send(shell("read", 1, { key: keys.Plan, via: [target] }));
      const detail = await refusedFor(board, 1, "link-target");
      expect(detail).not.toContain(target);
    });
  });

  test("a followed file that is not there is link-missing; too large, link-too-large; not UTF-8, link-not-text", async () => {
    await withWalk(FILES, async ({ host, board, keys }) => {
      host.linkFiles.remove("risks.md");
      await board.send(shell("read", 1, { key: keys.Plan, via: ["risks.md"] }));
      await refusedFor(board, 1, "link-missing");
      host.linkFiles.write("risks.md", "too-large");
      await board.send(shell("read", 2, { key: keys.Plan, via: ["risks.md"] }));
      await refusedFor(board, 2, "link-too-large");
      host.linkFiles.write("risks.md", "not-text");
      await board.send(shell("read", 3, { key: keys.Plan, via: ["risks.md"] }));
      await refusedFor(board, 3, "link-not-text");
      host.linkFiles.write("risks.md", "not-a-file");
      await board.send(shell("read", 4, { key: keys.Plan, via: ["risks.md"] }));
      await refusedFor(board, 4, "link-missing");
    });
  });

  test("the first document's own refusal is as without via", async () => {
    await withWalk(FILES, async ({ host, board, keys }) => {
      host.linkFiles.remove("plan.md");
      await board.send(shell("read", 1, { key: keys.Plan, via: ["risks.md"] }));
      await refusedFor(board, 1, "link-missing");
    });
  });
});

describe("the link the walk starts from", () => {
  test("a web link and a document link are refused as link-kind, with a via too", async () => {
    await withWalk(FILES, async ({ board, keys }) => {
      await board.send(shell("read", 1, { key: keys.Reference, via: ["x.md"] }));
      await refusedFor(board, 1, "link-kind");
      await board.send(shell("read", 2, { key: keys.Figures, via: ["x.md"] }));
      await refusedFor(board, 2, "link-kind");
    });
  });

  test("a number that is not the ask's is unknown-link", async () => {
    await withWalk(FILES, async ({ board }) => {
      await board.send(shell("read", 1, { key: 999, via: ["risks.md"] }));
      await refusedFor(board, 1, "unknown-link");
    });
  });

  test("a link the agent replaced takes its documents with it", async () => {
    await withWalk(FILES, async ({ host, board, keys }) => {
      await board.send(shell("read", 1, { key: keys.Plan, via: ["risks.md"] }));
      expect(await board.next()).toMatchObject({ type: "document" });
      const outcome = host.core.update({
        askId: PLAIN.askId,
        actions: [{ action: "links", links: [{ name: "Other", file: "risks.md" }] }],
      });
      expect(outcome.kind).toBe("updated");
      await board.next();
      await board.next();
      await board.send(shell("read", 2, { key: keys.Plan, via: ["risks.md"] }));
      await refusedFor(board, 2, "unknown-link");
    });
  });

  describe("a link the agent replaces while the reads wait takes its documents with it", () => {
    const replaced = [{ action: "links", links: [{ name: "Other", file: "plan.md" }] }];
    const PICTURES = { "plan.md": "# Plan\n\n![flow](img/flow.png)", "img/flow.png": PNG_RGB_3X2 };

    // The next message that answers request `id`, whatever state messages come before it.
    const answerTo = async (board: BoardSocket, id: number) => {
      for (let at = 0; at < 10; at += 1) {
        const message = expectHostMessage(await board.next()) as { id?: number };
        if (message.id === id) return message;
      }
      throw new Error(`no answer to request ${id}`);
    };

    test("a read of the link's own document", async () => {
      await withWalk(FILES, async ({ host, board, keys }) => {
        host.linkFiles.delay(60);
        await board.send(shell("read", 1, { key: keys.Plan }));
        await Bun.sleep(20);
        expect(host.core.update({ askId: PLAIN.askId, actions: replaced }).kind).toBe("updated");
        expect(await answerTo(board, 1)).toMatchObject({ type: "refused", reason: "unknown-link" });
      });
    });

    test("a read with via, whose documents are read one after another", async () => {
      await withWalk(FILES, async ({ host, board, keys }) => {
        host.linkFiles.delay(40);
        await board.send(shell("read", 1, { key: keys.Plan, via: ["risks.md", "deep/more.md"] }));
        await Bun.sleep(60);
        expect(host.core.update({ askId: PLAIN.askId, actions: replaced }).kind).toBe("updated");
        expect(await answerTo(board, 1)).toMatchObject({ type: "refused", reason: "unknown-link" });
      });
    });

    test("a picture", async () => {
      await withWalk(PICTURES, async ({ host, board, keys }) => {
        host.linkFiles.delay(60);
        await board.send(shell("picture", 1, { key: keys.Plan, target: "img/flow.png" }));
        await Bun.sleep(20);
        expect(host.core.update({ askId: PLAIN.askId, actions: replaced }).kind).toBe("updated");
        expect(await answerTo(board, 1)).toMatchObject({ type: "refused", reason: "unknown-link" });
      });
    });

    test("and with nobody replacing anything, the same requests are answered", async () => {
      await withWalk(PICTURES, async ({ host, board, keys }) => {
        host.linkFiles.delay(20);
        await board.send(shell("picture", 1, { key: keys.Plan, target: "img/flow.png" }));
        expect(await answerTo(board, 1)).toMatchObject({ type: "picture" });
      });
    });
  });

  test("a session with no link files refuses a walk as link-missing", async () => {
    await withWalk(
      FILES,
      async ({ board, keys }) => {
        await board.send(shell("read", 1, { key: keys.Plan, via: ["risks.md"] }));
        await refusedFor(board, 1, "link-missing");
      },
      { noHostLinks: true },
    );
  });

  test("a walk works on a closed ask", async () => {
    await withWalk(FILES, async ({ board, keys }) => {
      await board.send(shell("close", 1));
      await board.next();
      await nextState(board);
      await board.next();
      await board.send(shell("read", 2, { key: keys.Plan, via: ["risks.md"] }));
      expect(await board.next()).toMatchObject({ type: "document", id: 2, file: "risks.md" });
    });
  });
});
