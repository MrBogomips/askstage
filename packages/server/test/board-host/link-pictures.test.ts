import { describe, expect, test } from "bun:test";
import { LINK_PICTURE_BYTES } from "@askstage/contract";
import { version } from "./helpers.ts";
import {
  APNG_3X2,
  GIF_3X2,
  GIF_ANIM_3X2,
  JPEG_BASE_3X2,
  PNG_RGB_3X2,
  pngDeclaring,
  WEBP_ANIM_3X2,
  WEBP_LOSSY_3X2,
} from "./picture-fixtures.ts";
import { expectHostMessage, nextState, shell } from "./protocol-requests.ts";
import { refusedFor, withWalk } from "./walk-board.ts";

// A `picture` request (board protocol 1.4, Issue #124; threat model T-16, F9): the same walk as a
// `read` with `via`, to the document at the end of it, then the target that document names, which
// must be a picture of the project whose header is the type's and whose size the view shows.

const DOCUMENT = [
  "# Plan",
  "![flow](img/flow.png) ![photo](img/photo.jpg) ![anim](img/anim.gif) ![shot](img/shot.webp)",
  "![caps](img/CAPS.JPEG) [risks](risks.md) [vector](img/vector.svg) [page](page.html)",
].join("\n");

const FILES = {
  "plan.md": DOCUMENT,
  "img/flow.png": PNG_RGB_3X2,
  "img/photo.jpg": JPEG_BASE_3X2,
  "img/anim.gif": GIF_3X2,
  "img/shot.webp": WEBP_LOSSY_3X2,
  "img/CAPS.JPEG": JPEG_BASE_3X2,
  "img/vector.svg": "<svg xmlns='http://www.w3.org/2000/svg'/>",
  "page.html": "<script>alert(1)</script>",
  "risks.md": "# Risks\n\n![chart](charts/risk.png) ![sibling](flow.png) ![up](../img/flow.png)",
  "charts/risk.png": PNG_RGB_3X2,
  "risks-flow.png": PNG_RGB_3X2,
  "flow.png": PNG_RGB_3X2,
  "figures.xlsx": "not read",
};

const base64 = (bytes: Uint8Array) => Buffer.from(bytes).toString("base64");

describe("each picture type is sent as data with its media type", () => {
  test.each([
    ["img/flow.png", "image/png", PNG_RGB_3X2],
    ["img/photo.jpg", "image/jpeg", JPEG_BASE_3X2],
    ["img/anim.gif", "image/gif", GIF_3X2],
    ["img/shot.webp", "image/webp", WEBP_LOSSY_3X2],
    ["img/CAPS.JPEG", "image/jpeg", JPEG_BASE_3X2],
  ])("%s", async (target, mime, bytes) => {
    await withWalk(FILES, async ({ board, keys }) => {
      await board.send(shell("picture", 1, { key: keys.Plan, target }));
      expect(expectHostMessage(await board.next())).toEqual({
        version,
        type: "picture",
        id: 1,
        key: keys.Plan,
        mime,
        data: base64(bytes),
        // The size the header says, which the view counts and sets nothing from.
        width: 3,
        height: 2,
      });
    });
  });

  test("the size is the header's: a GIF whose frame passes its screen says the frame's", async () => {
    await withWalk(
      { ...FILES, "img/anim.gif": gifOneFrame(1, 1, 50, 40) },
      async ({ board, keys }) => {
        await board.send(shell("picture", 1, { key: keys.Plan, target: "img/anim.gif" }));
        expect(await board.next()).toMatchObject({ type: "picture", width: 50, height: 40 });
      },
    );
  });
});

const gifOneFrame = (screenW: number, screenH: number, w: number, h: number) =>
  Uint8Array.from([
    ...Buffer.from("GIF89a", "latin1"),
    screenW & 255,
    screenW >> 8,
    screenH & 255,
    screenH >> 8,
    0,
    0,
    0,
    0x2c,
    0,
    0,
    0,
    0,
    w & 255,
    w >> 8,
    h & 255,
    h >> 8,
    0,
    2,
    2,
    0x44,
    1,
    0,
    0x3b,
  ]);

describe("an animated picture is link-picture, and nothing of it is sent (W-1)", () => {
  test.each([
    ["img/flow.png", APNG_3X2],
    ["img/anim.gif", GIF_ANIM_3X2],
    ["img/shot.webp", WEBP_ANIM_3X2],
  ])("%s", async (target, bytes) => {
    await withWalk({ ...FILES, [target]: bytes }, async ({ board, keys }) => {
      await board.send(shell("picture", 1, { key: keys.Plan, target }));
      await refusedFor(board, 1, "link-picture");
      expect(board.pending).toEqual([]);
    });
  });
});

describe("a picture of a followed document", () => {
  test("one hop away, its target resolved from that document's folder", async () => {
    await withWalk(FILES, async ({ board, keys }) => {
      await board.send(
        shell("picture", 1, { key: keys.Plan, via: ["risks.md"], target: "charts/risk.png" }),
      );
      expect(await board.next()).toMatchObject({ type: "picture", data: base64(PNG_RGB_3X2) });
    });
  });

  test("two hops away, with a parent path", async () => {
    await withWalk(
      {
        ...FILES,
        "risks.md": "[deep](deep/more.md)",
        "deep/more.md": "![up](../img/flow.png)",
      },
      async ({ board, keys }) => {
        await board.send(
          shell("picture", 1, {
            key: keys.Plan,
            via: ["risks.md", "deep/more.md"],
            target: "../img/flow.png",
          }),
        );
        expect(await board.next()).toMatchObject({ type: "picture", mime: "image/png" });
      },
    );
  });

  test("a picture named only in another document is link-not-named", async () => {
    await withWalk(FILES, async ({ board, keys }) => {
      // `charts/risk.png` is named by risks.md, not by plan.md.
      await board.send(shell("picture", 1, { key: keys.Plan, target: "charts/risk.png" }));
      const detail = await refusedFor(board, 1, "link-not-named");
      expect(detail).not.toContain("risk.png");
      // And the one of plan.md is not named by risks.md.
      await board.send(
        shell("picture", 2, { key: keys.Plan, via: ["risks.md"], target: "img/photo.jpg" }),
      );
      await refusedFor(board, 2, "link-not-named");
    });
  });

  test("a picture the document writes only as the end of a web address is link-not-named (Y-1)", async () => {
    await withWalk(
      {
        "plan.md": "![p](https://host/a.png) and a.png in prose, ![q](old/b.png)",
        "a.png": PNG_RGB_3X2,
        "b.png": PNG_RGB_3X2,
        "old/b.png": PNG_RGB_3X2,
      },
      async ({ board, keys }) => {
        await board.send(shell("picture", 1, { key: keys.Plan, target: "a.png" }));
        await refusedFor(board, 1, "link-not-named");
        await board.send(shell("picture", 2, { key: keys.Plan, target: "b.png" }));
        await refusedFor(board, 2, "link-not-named");
        await board.send(shell("picture", 3, { key: keys.Plan, target: "old/b.png" }));
        expect(await board.next()).toMatchObject({ type: "picture" });
      },
    );
  });

  test("a target the document held and no longer holds is refused at the next request", async () => {
    await withWalk(FILES, async ({ host, board, keys }) => {
      await board.send(shell("picture", 1, { key: keys.Plan, target: "img/flow.png" }));
      expect(await board.next()).toMatchObject({ type: "picture" });
      host.linkFiles.write("plan.md", "# Plan\n\nNo pictures.");
      await board.send(shell("picture", 2, { key: keys.Plan, target: "img/flow.png" }));
      await refusedFor(board, 2, "link-not-named");
    });
  });

  test("a document on the way that fails the walk refuses the picture as the walk does", async () => {
    await withWalk(FILES, async ({ board, keys }) => {
      await board.send(
        shell("picture", 1, { key: keys.Plan, via: ["nothing.md"], target: "img/flow.png" }),
      );
      await refusedFor(board, 1, "link-not-named");
      await board.send(
        shell("picture", 2, { key: keys.Plan, via: ["img/flow.png"], target: "img/flow.png" }),
      );
      await refusedFor(board, 2, "link-target");
    });
  });
});

describe("the target must be a picture of the project", () => {
  test.each([
    ["an SVG", "img/vector.svg"],
    ["an HTML file", "page.html"],
    ["a Markdown file", "risks.md"],
  ])("%s is link-target, with no word of it", async (_case, target) => {
    await withWalk(FILES, async ({ board, keys }) => {
      await board.send(shell("picture", 1, { key: keys.Plan, target }));
      const detail = await refusedFor(board, 1, "link-target");
      expect(detail).not.toContain(target);
    });
  });

  test.each([
    ["a path that leaves the project", "../x.png"],
    ["a web address", "https://example.com/x.png"],
    ["a data address", "data:image/png;base64,AAAA"],
    ["an absolute path", "/img/flow.png"],
    ["a query", "img/flow.png?x=1"],
  ])("%s is link-target", async (_case, target) => {
    await withWalk(
      { ...FILES, "plan.md": `${DOCUMENT}\n![x](${target})` },
      async ({ board, keys }) => {
        await board.send(shell("picture", 1, { key: keys.Plan, target }));
        await refusedFor(board, 1, "link-target");
      },
    );
  });

  test("a heading part is ignored: the picture is the file", async () => {
    await withWalk({ ...FILES, "plan.md": "![x](img/flow.png#top)" }, async ({ board, keys }) => {
      await board.send(shell("picture", 1, { key: keys.Plan, target: "img/flow.png#top" }));
      expect(await board.next()).toMatchObject({ type: "picture", mime: "image/png" });
    });
  });
});

describe("the picture's file and its bytes", () => {
  test("a picture that is not there is link-missing", async () => {
    await withWalk(FILES, async ({ host, board, keys }) => {
      host.linkFiles.remove("img/flow.png");
      await board.send(shell("picture", 1, { key: keys.Plan, target: "img/flow.png" }));
      await refusedFor(board, 1, "link-missing");
      host.linkFiles.write("img/flow.png", "not-a-file");
      await board.send(shell("picture", 2, { key: keys.Plan, target: "img/flow.png" }));
      await refusedFor(board, 2, "link-missing");
    });
  });

  test("2 MiB are sent, one byte more is link-too-large", async () => {
    await withWalk(FILES, async ({ host, board, keys }) => {
      // A real PNG, then padding: the walk of its chunks stops at the first IDAT.
      const padded = new Uint8Array(LINK_PICTURE_BYTES);
      padded.set(PNG_RGB_3X2);
      host.linkFiles.write("img/flow.png", padded);
      await board.send(shell("picture", 1, { key: keys.Plan, target: "img/flow.png" }));
      expect(await board.next()).toMatchObject({ type: "picture", mime: "image/png" });
      host.linkFiles.write("img/flow.png", new Uint8Array(LINK_PICTURE_BYTES + 1));
      await board.send(shell("picture", 2, { key: keys.Plan, target: "img/flow.png" }));
      await refusedFor(board, 2, "link-too-large");
    });
  });

  test("a file that is not the type its name says is link-picture", async () => {
    await withWalk(FILES, async ({ host, board, keys }) => {
      host.linkFiles.write("img/flow.png", JPEG_BASE_3X2);
      host.linkFiles.write("img/photo.jpg", "<html><script>alert(1)</script></html>");
      host.linkFiles.write("img/anim.gif", PNG_RGB_3X2);
      host.linkFiles.write("img/shot.webp", "<svg xmlns='http://www.w3.org/2000/svg'/>");
      let id = 1;
      for (const target of ["img/flow.png", "img/photo.jpg", "img/anim.gif", "img/shot.webp"]) {
        await board.send(shell("picture", id, { key: keys.Plan, target }));
        const detail = await refusedFor(board, id, "link-picture");
        expect(detail).not.toContain(target);
        id += 1;
      }
    });
  });

  test("a header that declares too many pixels is link-picture, and one at the bound is sent", async () => {
    await withWalk(FILES, async ({ host, board, keys }) => {
      host.linkFiles.write("img/flow.png", pngDeclaring(4000, 4000));
      await board.send(shell("picture", 1, { key: keys.Plan, target: "img/flow.png" }));
      expect(await board.next()).toMatchObject({ type: "picture" });
      for (const [id, size] of [
        [2, [4001, 4000]],
        [3, [8193, 1]],
        [4, [0, 5]],
      ] as const) {
        host.linkFiles.write("img/flow.png", pngDeclaring(size[0], size[1]));
        await board.send(shell("picture", id, { key: keys.Plan, target: "img/flow.png" }));
        await refusedFor(board, id, "link-picture");
      }
    });
  });

  test("the link, not the target, is what the request starts from", async () => {
    await withWalk(FILES, async ({ board, keys }) => {
      await board.send(shell("picture", 1, { key: keys.Reference, target: "img/flow.png" }));
      await refusedFor(board, 1, "link-kind");
      await board.send(shell("picture", 2, { key: keys.Figures, target: "img/flow.png" }));
      await refusedFor(board, 2, "link-kind");
      await board.send(shell("picture", 3, { key: 999, target: "img/flow.png" }));
      await refusedFor(board, 3, "unknown-link");
    });
  });

  test("it works on a closed ask, changes nothing and sends no state", async () => {
    await withWalk(FILES, async ({ board, keys }) => {
      await board.send(shell("close", 1));
      await board.next();
      await nextState(board);
      await board.next();
      await board.send(shell("picture", 2, { key: keys.Plan, target: "img/flow.png" }));
      expect(await board.next()).toMatchObject({ type: "picture", id: 2 });
      expect(board.pending).toEqual([]);
    });
  });

  test("a session with no link files refuses it as link-missing", async () => {
    await withWalk(
      FILES,
      async ({ board, keys }) => {
        await board.send(shell("picture", 1, { key: keys.Plan, target: "img/flow.png" }));
        await refusedFor(board, 1, "link-missing");
      },
      { noHostLinks: true },
    );
  });
});
