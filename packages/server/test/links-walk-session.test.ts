import { afterAll, describe, expect, test } from "bun:test";
import { linkSync, mkdirSync, realpathSync, symlinkSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { LINK_PICTURE_BYTES, LINK_VIEW_BYTES } from "@askstage/contract";
import { connectBoard, version } from "./board-host/helpers.ts";
import {
  APNG_3X2,
  GIF_3X2,
  GIF_ANIM_3X2,
  JPEG_BASE_3X2,
  PNG_RGB_3X2,
  pngDeclaring,
  WEBP_ANIM_3X2,
  WEBP_LOSSY_3X2,
} from "./board-host/picture-fixtures.ts";
import { composedAsk, composedSessions } from "./composed-session.ts";

// What a document names, on the real files (docs/shell-seams.md, groups F and minor 1.4; threat
// model T-16, F9): the real link files over a real project folder, driven through a board socket.
// A followed file or a picture that is a symbolic link, is reached through one, has a second name,
// is of another type, is too large or is not what its name says is refused; nothing of a walk
// reaches the agent.

const { project, start, remove } = composedSessions();
afterAll(remove);

const docs = join(project, "docs");
mkdirSync(join(docs, "img"), { recursive: true });
mkdirSync(join(docs, "more"), { recursive: true });
mkdirSync(join(project, "elsewhere"), { recursive: true });

const PLAN = [
  "# Plan",
  "[risks](risks.md) [more](more/deep.md) [sym](sym.md) [hard](hard.md) [folder](linked/x.md)",
  "[figures](figures.xlsx) [big](big.md) [binary](binary.md) [out](../../outside.md)",
  "![flow](img/flow.png) ![photo](img/photo.jpg) ![anim](img/anim.gif) ![shot](img/shot.webp)",
  "![symbolic](img/sym.png) ![hard](img/hard.png) ![huge](img/huge.png) ![wide](img/wide.png)",
  "![fake](img/fake.png) ![moving](img/moving.gif) ![apng](img/moving.png) ![shot2](img/moving.webp) ![vector](img/vector.svg) ![page](img/page.html) ![via](linked/flow.png)",
].join("\n");
const RISKS = "# Risks\n\n![chart](chart.png) [deep](more/deep.md) [plan](plan.md)";
const DEEP = "# Deep\n\n![up](../img/flow.png) ![own](own.png) [plan](../plan.md)";

writeFileSync(join(docs, "plan.md"), PLAN);
writeFileSync(join(docs, "risks.md"), RISKS);
writeFileSync(join(docs, "more", "deep.md"), DEEP);
writeFileSync(join(docs, "figures.xlsx"), "not read");
writeFileSync(join(docs, "big.md"), "x".repeat(LINK_VIEW_BYTES + 1));
writeFileSync(join(docs, "binary.md"), Buffer.from([0x23, 0x20, 0xff, 0xfe]));
symlinkSync(join(docs, "risks.md"), join(docs, "sym.md"));
writeFileSync(join(docs, "twin.md"), "# Twin");
linkSync(join(docs, "twin.md"), join(docs, "hard.md"));
symlinkSync(join(project, "elsewhere"), join(docs, "linked"));
writeFileSync(join(project, "elsewhere", "x.md"), "# Outside\n");
writeFileSync(join(project, "elsewhere", "flow.png"), PNG_RGB_3X2);
writeFileSync(join(project, "outside.md"), "# Outside the docs folder\n");
writeFileSync(join(docs, "img", "flow.png"), PNG_RGB_3X2);
writeFileSync(join(docs, "img", "photo.jpg"), JPEG_BASE_3X2);
writeFileSync(join(docs, "img", "anim.gif"), GIF_3X2);
writeFileSync(join(docs, "img", "shot.webp"), WEBP_LOSSY_3X2);
writeFileSync(join(docs, "chart.png"), PNG_RGB_3X2);
writeFileSync(join(docs, "more", "own.png"), PNG_RGB_3X2);
symlinkSync(join(docs, "img", "flow.png"), join(docs, "img", "sym.png"));
writeFileSync(join(docs, "img", "twin.png"), PNG_RGB_3X2);
linkSync(join(docs, "img", "twin.png"), join(docs, "img", "hard.png"));
writeFileSync(join(docs, "img", "huge.png"), pngDeclaring(4001, 4000));
writeFileSync(join(docs, "img", "wide.png"), Buffer.alloc(LINK_PICTURE_BYTES + 1, 7));
writeFileSync(join(docs, "img", "fake.png"), JPEG_BASE_3X2);
writeFileSync(join(docs, "img", "moving.gif"), GIF_ANIM_3X2);
writeFileSync(join(docs, "img", "moving.png"), APNG_3X2);
writeFileSync(join(docs, "img", "moving.webp"), WEBP_ANIM_3X2);
writeFileSync(join(docs, "img", "vector.svg"), "<svg xmlns='http://www.w3.org/2000/svg'/>");
writeFileSync(join(docs, "img", "page.html"), "<script>alert(1)</script>");

const open = async (askId: string) => {
  const run = await start({});
  const asked = await run.call("ask", {
    ...composedAsk(askId),
    links: [
      { name: "Plan", file: "docs/plan.md" },
      { name: "Reference", url: "https://example.com/ref" },
      { name: "Figures", file: "docs/figures.xlsx" },
    ],
  });
  const link = new URL(asked.board);
  const board = await connectBoard(Number(link.port), askId, link.searchParams.get("t") ?? "");
  return { run, asked, board };
};

let ids = 0;
const ask = async (
  board: Awaited<ReturnType<typeof open>>["board"],
  fields: object,
  type: "read" | "picture" = "read",
) => {
  ids += 1;
  await board.send({ version, type, id: ids, key: 1, ...fields });
  return (await board.next()) as { type: string; reason?: string; file?: string; mime?: string };
};
const reasonOf = async (...args: Parameters<typeof ask>) => {
  const reply = await ask(...args);
  return reply.type === "refused" ? reply.reason : reply.type;
};

describe("read with via, on real files", () => {
  test("F9: a file one hop away and one two hops away are read, each document as it is then", async () => {
    const { board } = await open("walk-read-x7k2");
    expect(await ask(board, { via: ["risks.md"] })).toMatchObject({
      type: "document",
      file: "docs/risks.md",
      text: RISKS,
    });
    expect(await ask(board, { via: ["risks.md", "more/deep.md"] })).toMatchObject({
      file: "docs/more/deep.md",
      text: DEEP,
    });
    // A way never passes the same file twice: back to the declared file is refused (Y-2).
    expect(await reasonOf(board, { via: ["more/deep.md", "../plan.md"] })).toBe("link-target");
  });

  test("F9: a target that is a symbolic link, a name with a second name, or reached through a linked folder is refused as link-missing", async () => {
    const { board } = await open("walk-links-x7k2");
    for (const via of [["sym.md"], ["hard.md"], ["linked/x.md"]]) {
      expect(await reasonOf(board, { via })).toBe("link-missing");
    }
  });

  test("F9: a file of another type, one that leaves the project, one too large and one that is not text", async () => {
    const { board } = await open("walk-kinds-x7k2");
    expect(await reasonOf(board, { via: ["figures.xlsx"] })).toBe("link-target");
    expect(await reasonOf(board, { via: ["../../outside.md"] })).toBe("link-target");
    expect(await reasonOf(board, { via: ["big.md"] })).toBe("link-too-large");
    expect(await reasonOf(board, { via: ["binary.md"] })).toBe("link-not-text");
  });

  test("F9: a target the document held and no longer holds, rewritten between two requests", async () => {
    const { board } = await open("walk-edit-x7k2");
    const file = join(docs, "edited.md");
    writeFileSync(join(docs, "plan.md"), `${PLAN}\n[edited](edited.md)`);
    writeFileSync(file, "# Edited");
    try {
      expect(await reasonOf(board, { via: ["edited.md"] })).toBe("document");
      writeFileSync(join(docs, "plan.md"), PLAN);
      expect(await reasonOf(board, { via: ["edited.md"] })).toBe("link-not-named");
    } finally {
      writeFileSync(join(docs, "plan.md"), PLAN);
    }
  });

  test("F9: a web link and a document link do not start a walk", async () => {
    const { board } = await open("walk-kind-x7k2");
    expect(await reasonOf(board, { key: 2, via: ["risks.md"] })).toBe("link-kind");
    expect(await reasonOf(board, { key: 3, via: ["risks.md"] })).toBe("link-kind");
  });

  test("F7, F9: a link the agent replaced takes its documents and pictures with it", async () => {
    const { run, board } = await open("walk-replaced-x7k2");
    expect(await reasonOf(board, { via: ["risks.md"] })).toBe("document");
    await run.call("update", {
      askId: "walk-replaced-x7k2",
      actions: [{ action: "links", links: [{ name: "Risks", file: "docs/risks.md" }] }],
    });
    await board.next();
    await board.next();
    expect(await reasonOf(board, { via: ["risks.md"] })).toBe("unknown-link");
    expect(await reasonOf(board, { target: "img/flow.png" }, "picture")).toBe("unknown-link");
  });
});

describe("picture, on real files", () => {
  test.each([
    ["img/flow.png", "image/png"],
    ["img/photo.jpg", "image/jpeg"],
    ["img/anim.gif", "image/gif"],
    ["img/shot.webp", "image/webp"],
  ])("F9: %s is sent as data", async (target, mime) => {
    const { board } = await open(`walk-pic-${mime.slice(6)}-x7k2`);
    expect(await ask(board, { target }, "picture")).toMatchObject({ type: "picture", mime });
  });

  test("F9: a picture of a document two hops away", async () => {
    const { board } = await open("walk-pic-deep-x7k2");
    const reply = (await ask(
      board,
      { via: ["risks.md", "more/deep.md"], target: "../img/flow.png" },
      "picture",
    )) as { type: string; data?: string };
    expect(reply.type).toBe("picture");
    expect(reply.data).toBe(Buffer.from(PNG_RGB_3X2).toString("base64"));
    expect(await reasonOf(board, { via: ["more/deep.md"], target: "own.png" }, "picture")).toBe(
      "picture",
    );
  });

  test("F9: a picture only another document names is link-not-named", async () => {
    const { board } = await open("walk-pic-named-x7k2");
    expect(await reasonOf(board, { target: "img/flow.png" }, "picture")).toBe("picture");
    expect(await reasonOf(board, { target: "chart.png" }, "picture")).toBe("link-not-named");
    expect(await reasonOf(board, { target: "own.png" }, "picture")).toBe("link-not-named");
    expect(await reasonOf(board, { via: ["risks.md"], target: "img/flow.png" }, "picture")).toBe(
      "link-not-named",
    );
  });

  test("F9: a symbolic link, a second name, a path through a linked folder, over the bytes, the wrong type and too many pixels are refused", async () => {
    const { board } = await open("walk-pic-refused-x7k2");
    const by = async (target: string) => reasonOf(board, { target }, "picture");
    expect(await by("img/sym.png")).toBe("link-missing");
    expect(await by("img/hard.png")).toBe("link-missing");
    expect(await by("linked/flow.png")).toBe("link-missing");
    expect(await by("img/wide.png")).toBe("link-too-large");
    expect(await by("img/fake.png")).toBe("link-picture");
    expect(await by("img/huge.png")).toBe("link-picture");
  });

  test("W-1: an animated GIF, an animated PNG and an animated WebP are link-picture", async () => {
    const { board } = await open("walk-pic-moving-x7k2");
    for (const target of ["img/moving.gif", "img/moving.png", "img/moving.webp"]) {
      expect(await reasonOf(board, { target }, "picture")).toBe("link-picture");
    }
  });

  test("F9: an SVG, an HTML file and a Markdown file as a picture are link-target", async () => {
    const { board } = await open("walk-pic-types-x7k2");
    for (const target of ["img/vector.svg", "img/page.html", "risks.md"]) {
      expect(await reasonOf(board, { target }, "picture")).toBe("link-target");
    }
  });
});

describe("F6: nothing of a walk reaches the agent", () => {
  test("F6: reads, pictures and refusals change no tool result and name no path or target on standard error", async () => {
    const { run, asked, board } = await open("walk-quiet-x7k2");
    const collect = () =>
      run.call("collect", { asks: [{ askId: asked.askId, after: asked.cursor }] });
    const fetch = () => run.call("fetch", { askId: asked.askId, questionId: "database" });
    const before = JSON.stringify([await collect(), await fetch()]);
    await ask(board, { via: ["risks.md", "more/deep.md"] });
    await ask(board, { via: ["sym.md"] });
    await ask(board, { via: ["secret-notes.md"] });
    await ask(board, { target: "img/flow.png" }, "picture");
    await ask(board, { target: "img/fake.png" }, "picture");
    await ask(board, { target: "img/missing.png" }, "picture");
    const after = JSON.stringify([await collect(), await fetch()]);
    expect(after).toBe(before);
    const output = `${after}\n${run.stderr.join("\n")}`;
    for (const text of [
      RISKS,
      DEEP,
      realpathSync(project),
      "risks.md",
      "deep.md",
      "flow.png",
      "fake.png",
      "missing.png",
      "secret-notes",
    ]) {
      expect(output).not.toContain(text);
    }
  });
});
