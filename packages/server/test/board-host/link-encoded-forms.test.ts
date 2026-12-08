import { describe, expect, test } from "bun:test";
import { PNG_RGB_3X2 } from "./picture-fixtures.ts";
import { shell } from "./protocol-requests.ts";
import { refusedFor, withWalk } from "./walk-board.ts";

// Targets written in a document in encoded or odd forms (board protocol 1.4; threat model, T-16,
// F9): each is a target the document writes, so the address check passes, and each is refused
// `link-target` when the target is resolved, in the name only, before any file is looked at. The
// files that a naive join of the same text would reach on the disk are there, and none is opened.

const TARGETS = ["%2e%2e/%2e%2e/outside", "..%2fx", "a%5cb", "%00", "/abs", "//host/x", "x?raw=1"];

const documentFor = (extension: string, picture: boolean) =>
  TARGETS.map((target) => `${picture ? "!" : ""}[t](${target}.${extension})`).join("\n\n");

// What the targets would reach if they were joined to the folder or followed on the disk: a file
// above the project's root has no name here, so its stand-in sits at the root and in the folder.
const REACHED = [
  "outside",
  "x",
  "abs",
  "host/x",
  "sub/outside",
  "sub/x",
  "sub/abs",
  "sub/host/x",
  "sub/a/b",
  "a/b",
  "sub/a\\b",
];

const FILES = (extension: string, picture: boolean): Record<string, string | Uint8Array> => ({
  "plan.md": "[doc](sub/doc.md)",
  "sub/doc.md": documentFor(extension, picture),
  ...Object.fromEntries(
    REACHED.map((name) => [`${name}.${extension}`, extension === "md" ? "# Out" : PNG_RGB_3X2]),
  ),
});

const opened = (looks: readonly string[]) =>
  looks.map((look) => look.slice(look.indexOf(" ") + 1)).filter((file) => file !== "plan.md");

describe("a via target written in an encoded or odd form", () => {
  test.each(TARGETS)(
    "%s is link-target, and no file but the documents on the way is opened",
    async (target) => {
      await withWalk(FILES("md", false), async ({ host, board, keys }) => {
        await board.send(shell("read", 1, { key: keys.Plan, via: ["sub/doc.md", `${target}.md`] }));
        await refusedFor(board, 1, "link-target");
        for (const file of opened(host.linkFiles.looks)) expect(file).toBe("sub/doc.md");
      });
    },
  );

  test("none of them reads a file outside the way, all together", async () => {
    await withWalk(FILES("md", false), async ({ host, board, keys }) => {
      let id = 0;
      for (const target of TARGETS) {
        id += 1;
        await board.send(
          shell("read", id, { key: keys.Plan, via: ["sub/doc.md", `${target}.md`] }),
        );
        await refusedFor(board, id, "link-target");
      }
      expect(new Set(opened(host.linkFiles.looks))).toEqual(new Set(["sub/doc.md"]));
    });
  });
});

describe("a picture target written in an encoded or odd form", () => {
  test.each(TARGETS)(
    "%s is link-target, and no file but the documents on the way is opened",
    async (target) => {
      await withWalk(FILES("png", true), async ({ host, board, keys }) => {
        await board.send(
          shell("picture", 1, { key: keys.Plan, via: ["sub/doc.md"], target: `${target}.png` }),
        );
        await refusedFor(board, 1, "link-target");
        for (const file of opened(host.linkFiles.looks)) expect(file).toBe("sub/doc.md");
      });
    },
  );

  test("none of them reads a picture outside the way, all together", async () => {
    await withWalk(FILES("png", true), async ({ host, board, keys }) => {
      let id = 0;
      for (const target of TARGETS) {
        id += 1;
        await board.send(
          shell("picture", id, { key: keys.Plan, via: ["sub/doc.md"], target: `${target}.png` }),
        );
        await refusedFor(board, id, "link-target");
      }
      expect(new Set(opened(host.linkFiles.looks))).toEqual(new Set(["sub/doc.md"]));
    });
  });
});
