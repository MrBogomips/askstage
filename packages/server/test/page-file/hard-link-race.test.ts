import { afterAll, describe, expect, test } from "bun:test";
import {
  linkSync,
  mkdirSync,
  mkdtempSync,
  renameSync,
  rmSync,
  statSync,
  unlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { PAGES_FOLDER } from "@askstage/contract";
import { pictureLink } from "../../src/board-host/link-requests.ts";
import type { LinkFileAccess } from "../../src/core/index.ts";
import { linkFilesOf } from "../../src/link-files.ts";
import { openConfined, pageFilesOf, readPageFile } from "../../src/page-files.ts";
import { PNG_RGB_3X2 } from "../board-host/picture-fixtures.ts";
import { CoarseMachine, NS_PER_MS, NS_PER_SECOND } from "./coarse-clock.ts";

// D5, Issue #122: a second process adds and removes a hard link to an outside file under a name of
// the project, and the reader must never return the outside file's content. The real race
// (races.test.ts) gets the interleaving only now and then, and on APFS never: the change time
// there moves at every step. Here the clock is coarse, as the kernel's tick makes it on Linux, and
// the second process acts between the reader's steps, so that the interleaving of the Issue is
// exact, on every platform, for the page-file reader and for the link files.

const made: string[] = [];
afterAll(() => {
  for (const folder of made) rmSync(folder, { recursive: true, force: true });
});

const temporaryFolder = (prefix: string): string => {
  const folder = mkdtempSync(join(tmpdir(), prefix));
  made.push(folder);
  return folder;
};

type World = {
  readonly root: string;
  readonly outside: string;
  readonly machine: CoarseMachine;
  /** The project's name for the file, whether or not it exists. */
  readonly name: string;
};

const OUTSIDE = "<p>OUTSIDE the project</p>";

const world = (folder: string, file: string): World => {
  const root = temporaryFolder("askstage-race122-");
  mkdirSync(join(root, folder), { recursive: true });
  const elsewhere = temporaryFolder("askstage-outside122-");
  const outside = join(elsewhere, "secret.html");
  writeFileSync(outside, OUTSIDE);
  const machine = new CoarseMachine();
  return { root, outside, machine, name: join(root, folder, file) };
};

const pageWorld = (): World => world(PAGES_FOLDER, "race.html");
const PAGE = `${PAGES_FOLDER}/race.html`;
const LINK_FOLDER = "docs";
const LINK = `${LINK_FOLDER}/race.md`;

type Reading = (w: World) => Promise<{ text: string | undefined; sawOpens: number }>;

const pageReading: Reading = async (w) => {
  const read = await readPageFile(w.root, PAGE, w.machine.open(openConfined), w.machine.looks);
  return { text: read.ok ? Buffer.from(read.bytes).toString() : undefined, sawOpens: 0 };
};

const linkReading: Reading = async (w) => {
  const files = linkFilesOf(w.root, w.machine.open(openConfined), w.machine.looks);
  const read = await files.read(LINK);
  return { text: read.ok ? read.text : undefined, sawOpens: 0 };
};

const bytesReading: Reading = async (w) => {
  const files = linkFilesOf(w.root, w.machine.open(openConfined), w.machine.looks);
  const read = await files.readBytes(LINK, 1_024);
  return { text: read.ok ? Buffer.from(read.bytes).toString() : undefined, sawOpens: 0 };
};

describe.each([
  ["the page-file reader", pageWorld, pageReading],
  ["the link files", () => world(LINK_FOLDER, "race.md"), linkReading],
  ["the link files' bytes, for a picture", () => world(LINK_FOLDER, "race.md"), bytesReading],
] as const)("D5 (Issue #122), %s, on a clock with a coarse change time", (_name, make, reading) => {
  test("the name linked while the reader opens it, removed, linked and removed again, is not read", async () => {
    const w = make();
    const { machine } = w;
    // 1. The second process links the name; the reader opens it and holds the outside file.
    machine.link(w.outside, w.name);
    // 2. It removes the name: the reader's first look sees one name.
    machine.afterOpen(() => machine.unlink(w.name));
    // 4. After the read it links the name again, and the reader's second open reaches the same file.
    machine.afterRead(() => machine.link(w.outside, w.name));
    // 5. It removes the name once more: the looks after the read see one name.
    machine.afterOpen(() => machine.unlink(w.name));
    // Every step is inside one tick of the kernel's clock: the change time never differs.
    expect((await reading(w)).text).toBeUndefined();
  });

  test("a second name put on the project's own file and removed during a stall makes the reader wait", async () => {
    // The stamp the removal leaves is a second old when the reader looks, so a reader that
    // trusted a stamp only for being older than the clock at the look would pass the file. The
    // clock was read before the open: the removal is after that, and the file is waited for.
    const w = make();
    writeFileSync(w.name, "<p>inside</p>");
    const twin = `${w.name}.twin`;
    w.machine.afterOpen(() => {
      w.machine.link(w.name, twin);
      w.machine.advance(1_000);
      w.machine.unlink(twin);
      w.machine.advance(1_000);
    });
    expect((await reading(w)).text).toBe("<p>inside</p>");
    // Opened and found too young for the clock before the open, then opened again, and the name
    // looked up once more after the read: three opens, where a reader that trusted the stamp's
    // age at the look would make two. The clock had passed the stamp's settling already, so there
    // was nothing to wait for.
    expect(w.machine.opens).toBe(3);
  });

  test("the hard link of the outside file, whose name exists throughout, is not read", async () => {
    const w = make();
    machine_link_long_ago(w);
    expect((await reading(w)).text).toBeUndefined();
  });

  test("a file that has had one name since long ago is read without a wait", async () => {
    const w = make();
    writeFileSync(w.name, "<p>inside</p>");
    expect((await reading(w)).text).toBe("<p>inside</p>");
    expect(w.machine.waited).toBe(0);
  });

  test("a file changed a moment ago is read after a wait that lets the stamp settle", async () => {
    const w = make();
    writeFileSync(w.name, "<p>inside</p>");
    w.machine.changed(statSync(w.name, { bigint: true }).ino);
    expect((await reading(w)).text).toBe("<p>inside</p>");
    expect(w.machine.waited).toBeGreaterThan(10);
    expect(w.machine.waited).toBeLessThan(100);
  });

  test("a file that is changed again whenever the reader waits is refused, after one wait", async () => {
    const w = make();
    writeFileSync(w.name, "<p>inside</p>");
    const inode = statSync(w.name, { bigint: true }).ino;
    w.machine.changed(inode);
    w.machine.whileWaiting = () => w.machine.changed(inode);
    const waited = (): number => w.machine.waited;
    expect((await reading(w)).text).toBeUndefined();
    expect(waited()).toBeGreaterThan(0);
    expect(waited()).toBeLessThan(100);
  });

  test("a change time in the future is refused without a long wait", async () => {
    const w = make();
    writeFileSync(w.name, "<p>inside</p>");
    w.machine.madeAgo(statSync(w.name, { bigint: true }).ino, -3_600_000);
    expect((await reading(w)).text).toBeUndefined();
    expect(w.machine.waited).toBe(0);
  });

  test("a change time a second ahead of the clock is refused at once, not waited out", async () => {
    const w = make();
    writeFileSync(w.name, "<p>inside</p>");
    w.machine.madeAgo(statSync(w.name, { bigint: true }).ino, -1_000);
    expect((await reading(w)).text).toBeUndefined();
    expect(w.machine.waited).toBe(0);
    expect(w.machine.opens).toBe(1);
  });

  describe("a file system whose stamps are whole seconds", () => {
    /** A file changed 1 ms after a round second, on a file system that stamps the round second. */
    const justWritten = (w: World): bigint => {
      w.machine.stepNs = NS_PER_SECOND;
      w.machine.time = 1_800_000_000n * NS_PER_SECOND + NS_PER_MS;
      writeFileSync(w.name, "<p>inside</p>");
      const inode = statSync(w.name, { bigint: true }).ino;
      w.machine.changed(inode);
      return inode;
    };

    test("a file written just before the clock reading is waited for about a second, then read", async () => {
      const w = make();
      justWritten(w);
      expect((await reading(w)).text).toBe("<p>inside</p>");
      expect(w.machine.waited).toBeGreaterThanOrEqual(1_000);
      expect(w.machine.waited).toBeLessThanOrEqual(1_300);
    });

    test("a file that is changed again during that wait is refused", async () => {
      const w = make();
      const inode = justWritten(w);
      w.machine.whileWaiting = () => w.machine.changed(inode);
      expect((await reading(w)).text).toBeUndefined();
      expect(w.machine.waited).toBeGreaterThanOrEqual(1_000);
      expect(w.machine.waited).toBeLessThanOrEqual(1_300);
    });
  });

  describe("after the read, on a file that passed the first look", () => {
    // The file is old and has one name: the first look passes. What the second process does after
    // the read is then seen only by the looks that follow it, which are held here one by one.
    const old = (w: World): string => {
      writeFileSync(w.name, "<p>inside</p>");
      return `${w.name}.twin`;
    };

    test("the name removed is refused", async () => {
      const w = make();
      old(w);
      w.machine.afterRead(() => unlinkSync(w.name));
      expect((await reading(w)).text).toBeUndefined();
    });

    test("the file moved aside and another file renamed over the name is refused", async () => {
      const w = make();
      const twin = old(w);
      w.machine.afterRead(() => {
        renameSync(w.name, twin);
        writeFileSync(`${w.name}.other`, "<p>other</p>");
        renameSync(`${w.name}.other`, w.name);
      });
      expect((await reading(w)).text).toBeUndefined();
    });

    test("a second name added and kept is refused", async () => {
      const w = make();
      const twin = old(w);
      // The machine is not told: the change time stays as it was, so only the count of names shows.
      w.machine.afterRead(() => linkSync(w.name, twin));
      expect((await reading(w)).text).toBeUndefined();
    });

    test("a change that lands between the look at the name and the last look is refused", async () => {
      const w = make();
      old(w);
      const inode = statSync(w.name, { bigint: true }).ino;
      // The file's own look and the look at the name see the old stamp; the change comes after.
      w.machine.afterLooks(
        () => {},
        () => w.machine.changed(inode),
      );
      expect((await reading(w)).text).toBeUndefined();
    });

    test("a second name added and removed within one tick is refused", async () => {
      const w = make();
      const twin = old(w);
      w.machine.afterRead(() => {
        w.machine.link(w.name, twin);
        w.machine.unlink(twin);
      });
      expect((await reading(w)).text).toBeUndefined();
    });
  });
});

/** The outside file under the project's name from long ago and for good: a plain hard link. */
const machine_link_long_ago = (w: World): void => {
  w.machine.link(w.outside, w.name);
  w.machine.advance(10_000);
};

describe("D5 (Issue #122), the wait that the reads of one call share", () => {
  const young = (name: string, w: World): void => {
    const file = join(w.root, PAGES_FOLDER, name);
    writeFileSync(file, "<p>inside</p>");
    w.machine.changed(statSync(file, { bigint: true }).ino);
  };
  const touch = (name: string, w: World): void =>
    w.machine.changed(statSync(join(w.root, PAGES_FOLDER, name), { bigint: true }).ino);
  const A = `${PAGES_FOLDER}/a.html`;
  const B = `${PAGES_FOLDER}/b.html`;
  const filesOf = (w: World) => pageFilesOf(w.root, w.machine.open(openConfined), w.machine.looks);

  test("once one read of a call has waited, the next young file of that call is refused", async () => {
    const w = pageWorld();
    young("a.html", w);
    young("b.html", w);
    const call = filesOf(w).forCall?.();
    if (call === undefined) throw new Error("the page files have no call");
    await call.prepare?.([A]);
    expect(call.read(A).ok).toBe(true);
    const waited = w.machine.waited;
    expect(waited).toBeGreaterThan(0);
    // The clock has moved on while the first was waited for: touch the second, so that it is young.
    touch("b.html", w);
    await call.prepare?.([B]);
    expect(call.read(B)).toEqual({ ok: false, reason: "not-a-file", changing: true });
    expect(w.machine.waited).toBe(waited);
  });

  test("two calls in flight at once each have their own wait", async () => {
    const w = pageWorld();
    young("a.html", w);
    young("b.html", w);
    const files = filesOf(w);
    const first = files.forCall?.();
    const second = files.forCall?.();
    if (first === undefined || second === undefined) throw new Error("the page files have no call");
    await first.prepare?.([A]);
    expect(first.read(A).ok).toBe(true);
    touch("b.html", w);
    // The second call's page is young and its call has not waited: it is waited for, not refused.
    await second.prepare?.([B]);
    expect(second.read(B).ok).toBe(true);
  });

  test("a page stamped a little after the first is settled by the same wait", async () => {
    const w = pageWorld();
    young("a.html", w);
    w.machine.advance(10);
    young("b.html", w);
    w.machine.advance(5);
    const call = filesOf(w).forCall?.();
    if (call === undefined) throw new Error("the page files have no call");
    await call.prepare?.([A, B]);
    expect(call.read(A).ok).toBe(true);
    // The wait was sized to the margin from the moment the reader began to wait, not to the first
    // page's stamp alone, so the page stamped 10 ms later has settled too.
    expect(call.read(B).ok).toBe(true);
  });

  describe("the link files, whose reads of one request share one wait", () => {
    const linkYoung = (name: string, w: World): void => {
      const file = join(w.root, LINK_FOLDER, name);
      writeFileSync(file, "<p>inside</p>");
      w.machine.changed(statSync(file, { bigint: true }).ino);
    };
    const linkWorld = (): World => world(LINK_FOLDER, "x.md");
    const linksOf = (w: World) =>
      linkFilesOf(w.root, w.machine.open(openConfined), w.machine.looks);

    test("a document and a picture read in one run wait once", async () => {
      const w = linkWorld();
      linkYoung("a.md", w);
      linkYoung("b.png", w);
      const links = linksOf(w).forRequest?.() as LinkFileAccess;
      expect((await links.read(`${LINK_FOLDER}/a.md`)).ok).toBe(true);
      const waited = w.machine.waited;
      w.machine.changed(statSync(join(w.root, LINK_FOLDER, "b.png"), { bigint: true }).ino);
      expect(await links.readBytes(`${LINK_FOLDER}/b.png`, 1_024)).toEqual({
        ok: false,
        reason: "not-a-file",
        changing: true,
      });
      expect(w.machine.waited).toBe(waited);
    });

    test("the next request waits again", async () => {
      const w = linkWorld();
      linkYoung("a.md", w);
      linkYoung("b.md", w);
      const links = linksOf(w);
      const first = links.forRequest?.() as LinkFileAccess;
      expect((await first.read(`${LINK_FOLDER}/a.md`)).ok).toBe(true);
      w.machine.changed(statSync(join(w.root, LINK_FOLDER, "b.md"), { bigint: true }).ino);
      expect((await first.read(`${LINK_FOLDER}/b.md`)).ok).toBe(false);
      // Another request has a wait of its own.
      const second = links.forRequest?.() as LinkFileAccess;
      expect((await second.read(`${LINK_FOLDER}/b.md`)).ok).toBe(true);
    });
  });
});

describe("D5 (Issue #122), a picture request of the Markdown view", () => {
  // The request walks to the linked document, which names a picture of the project; the picture's
  // file is the outside one, linked under that name and removed again between the reader's steps.
  const DOCUMENT = `${LINK_FOLDER}/doc.md`;

  const serving = (w: World) =>
    ({
      core: {
        link: () => ({ kind: "found", link: { kind: "markdown", name: "doc", file: DOCUMENT } }),
      },
      links: linkFilesOf(w.root, w.machine.open(openConfined), w.machine.looks),
    }) as never;

  const request = { id: 1, key: "doc", target: "pic.png" } as never;

  test("the picture's file linked while it is opened, removed, linked and removed again, is not sent", async () => {
    const w = world(LINK_FOLDER, "pic.png");
    writeFileSync(join(w.root, DOCUMENT), "# Plan\n\n![flow](pic.png)\n");
    writeFileSync(w.outside, PNG_RGB_3X2);
    const { machine } = w;
    machine.link(w.outside, w.name);
    // The document's own open and the look at its name are the first two opens.
    machine.afterOpen(() => {});
    machine.afterOpen(() => {});
    machine.afterOpen(() => machine.unlink(w.name));
    machine.afterRead(() => {});
    machine.afterRead(() => machine.link(w.outside, w.name));
    machine.afterOpen(() => machine.unlink(w.name));
    const answer = await pictureLink(serving(w), "ask", request);
    expect(answer).toMatchObject({ type: "refused" });
  });

  test("the same picture, with nobody touching it, is sent", async () => {
    const w = world(LINK_FOLDER, "pic.png");
    writeFileSync(join(w.root, DOCUMENT), "# Plan\n\n![flow](pic.png)\n");
    writeFileSync(w.name, PNG_RGB_3X2);
    expect(await pictureLink(serving(w), "ask", request)).toMatchObject({
      type: "picture",
      width: 3,
      height: 2,
    });
  });
});
