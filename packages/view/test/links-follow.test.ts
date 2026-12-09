import { afterAll, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import { type BoardLink, LINK_FOLLOW_DEPTH } from "@askstage/contract";
import { Window } from "happy-dom";
import type { Reply } from "../src/shell/connection.ts";
import { type HoldClock, LINK_HOLD_MS } from "../src/shell/links/hold.ts";
import { MarkdownView } from "../src/shell/links/view.ts";
import { queueDialogClose } from "./queued-close.ts";

// The way through documents in the Markdown view (EXPERIENCE.md, "Links", 5; page contract, 3.1;
// threat model, T-16, F9): a link of the document to another Markdown file of the project shows the
// bar with its path and "Read here"; "Read here", held for a second, reads the file in place of the
// document with the way the user came by; "Back" returns; a file on the way is gone back to, not read
// as a further one; the ninth is not followed; a refusal shows in place of the document; an answer
// for a document no longer shown is dropped; and the pictures of the document shown are asked for.

const window = new Window();
const globals = globalThis as unknown as { document?: unknown };
let restoreClose = (): void => undefined;
const scrolled: Element[] = [];
beforeAll(() => {
  restoreClose = queueDialogClose(window);
  globals.document = window.document;
  (window.HTMLElement.prototype as unknown as { scrollIntoView: () => void }).scrollIntoView =
    function (this: Element) {
      scrolled.push(this);
    };
});
afterAll(() => {
  restoreClose();
  delete globals.document;
});
const doc = window.document as unknown as Document;
const later = () => new Promise<void>((done) => setTimeout(done, 0));
const one = <T extends HTMLElement = HTMLElement>(selector: string): T =>
  doc.querySelector(selector) as T;
const body = () => one(".as-doc-body");
const bar = () => one(".as-doc-bar");
const head = (name: string) => doc.querySelector(`.as-doc-head [data-action="${name}"]`);
const heads = () =>
  [...doc.querySelectorAll(".as-doc-actions button")].map((node) => node.textContent);
const barButtons = () => [...bar().querySelectorAll("button")].map((node) => node.textContent);
const barText = () => bar().querySelector("p")?.textContent;

const note: BoardLink = { key: 7, name: "Design notes", kind: "markdown", file: "docs/notes.md" };

const document_ = (text: string, file?: string, key = 7): Reply =>
  ({
    type: "document",
    version: "1.4",
    id: 1,
    key,
    text,
    ...(file === undefined ? {} : { file }),
  }) as Reply;
const refused = (reason: string): Reply =>
  ({ type: "refused", version: "1.4", id: 1, reason, detail: "" }) as Reply;
const offline = { type: "offline", id: 1 } as Reply;
const picture = (data = "AAAA", mime = "image/png"): Reply =>
  ({ type: "picture", version: "1.4", id: 1, key: 7, mime, data, width: 3, height: 2 }) as Reply;

type Read = { key: number; via: readonly string[] | undefined; settle: (reply: Reply) => void };
type Picture = Read & { target: string };
let reads: Read[];
let pictures: Picture[];
let opens: { key: number; settle: (reply: Reply) => void }[];
/** Whether an `open` waits for the test to answer it. */
let holdOpen = false;
let overlays: number;
let lan: boolean;
let shown: MarkdownView;

const handClock = () => {
  let now = 5_000;
  let due: { at: number; run: () => void }[] = [];
  const clock: HoldClock = {
    now: () => now,
    after: (ms, run) => {
      const timer = { at: now + ms, run };
      due.push(timer);
      return () => {
        due = due.filter((entry) => entry !== timer);
      };
    },
  };
  const advance = (ms: number) => {
    now += ms;
    for (const timer of due.filter((entry) => entry.at <= now)) {
      due = due.filter((entry) => entry !== timer);
      timer.run();
    }
  };
  return { clock, advance };
};
let time = handClock();

beforeEach(() => {
  doc.body.innerHTML = "";
  reads = [];
  pictures = [];
  opens = [];
  overlays = 0;
  lan = false;
  holdOpen = false;
  scrolled.length = 0;
  time = handClock();
  shown = new MarkdownView({
    read: (key, via) => new Promise((settle) => reads.push({ key, via, settle })),
    picture: (key, via, target) =>
      new Promise((settle) => pictures.push({ key, via, target, settle })),
    open: (key) =>
      new Promise((settle) => {
        opens.push({ key, settle });
        if (!holdOpen) settle({ type: "done", version: "1.4", id: 1 } as Reply);
      }),
    overlayClosed: () => void overlays++,
    network: () => lan,
    back: () => undefined,
    clock: time.clock,
  });
});

const press = (words: string): void => {
  const button = [...body().querySelectorAll("button")].find((node) => node.textContent === words);
  button?.focus();
  button?.click();
};
const barButton = (words: string) =>
  [...bar().querySelectorAll("button")].find((node) => node.textContent === words);

/** Opens the view on the note and answers its read with `text`. */
const showing = async (text: string): Promise<void> => {
  shown.open(note);
  reads[0]?.settle(document_(text));
  await later();
};

/** Presses the link, then "Read here" once its second has passed. */
const follow = (words: string): void => {
  press(words);
  time.advance(LINK_HOLD_MS);
  barButton("Read here")?.click();
};

/** Follows the link and answers the read with `text` for `file`. */
const went = async (words: string, text: string, file: string): Promise<void> => {
  follow(words);
  reads[reads.length - 1]?.settle(document_(text, file));
  await later();
};

describe("a link to a Markdown file of the project", () => {
  test("shows the bar with the path from the project's root, Read here and Dismiss, and sends nothing", async () => {
    await showing("[plan](../plan/risks.md#top) and [same](other.md)");
    press("plan");
    expect(bar().hidden).toBe(false);
    expect(barText()).toBe("This link goes to plan/risks.md, a file of your project.");
    expect(bar().querySelector(".as-doc-address")?.textContent).toBe("plan/risks.md");
    expect(barButtons()).toEqual(["Read here", "Dismiss"]);
    expect(bar().querySelector("a")).toBeNull();
    expect(doc.activeElement?.textContent).toBe("Dismiss");
    expect(reads).toHaveLength(1);
    expect(pictures).toEqual([]);
    press("same");
    expect(barText()).toBe("This link goes to docs/other.md, a file of your project.");
  });

  test("the path is text, in a bdi", async () => {
    await showing("[x](<a b.md>)");
    press("x");
    expect(bar().querySelector("bdi")?.textContent).toBe("docs/a b.md");
    expect(bar().querySelector("a, img")).toBeNull();
  });

  test("Read here is held for a second after the bar shows, and again when the bar changes", async () => {
    await showing("[one](a.md) [two](b.md)");
    press("one");
    const readHere = barButton("Read here") as HTMLButtonElement;
    expect(readHere.getAttribute("aria-disabled")).toBe("true");
    readHere.click();
    expect(reads).toHaveLength(1);
    time.advance(LINK_HOLD_MS - 1);
    readHere.click();
    expect(reads).toHaveLength(1);
    press("two");
    time.advance(LINK_HOLD_MS - 1);
    (barButton("Read here") as HTMLButtonElement).click();
    expect(reads).toHaveLength(1);
    time.advance(1);
    expect((barButton("Read here") as HTMLButtonElement).hasAttribute("aria-disabled")).toBe(false);
    (barButton("Read here") as HTMLButtonElement).click();
    expect(reads).toHaveLength(2);
  });

  test("Dismiss is never held", async () => {
    await showing("[one](a.md)");
    press("one");
    (barButton("Dismiss") as HTMLButtonElement).click();
    expect(bar().hidden).toBe(true);
    expect(reads).toHaveLength(1);
  });

  test("Read here reads the file with the way, shows Reading… and the file's name and path", async () => {
    await showing("[plan](../plan/risks.md)");
    follow("plan");
    expect(reads).toHaveLength(2);
    expect(reads[1]).toMatchObject({ key: 7, via: ["../plan/risks.md"] });
    expect(body().textContent).toBe("Reading…");
    expect(one(".as-doc-title").textContent).toBe("risks.md");
    expect(one(".as-doc-file").textContent).toBe("plan/risks.md");
    expect(bar().hidden).toBe(true);
    expect(head("reload")?.hasAttribute("disabled")).toBe(true);
    reads[1]?.settle(document_("# Risks", "plan/risks.md"));
    await later();
    expect(body().querySelector("h1")?.textContent).toBe("Risks");
    expect(head("reload")?.hasAttribute("disabled")).toBe(false);
    expect(one(".as-doc-file").textContent).toBe("plan/risks.md");
  });

  test("the first read of the link's own file has no via, as before", async () => {
    shown.open(note);
    expect(reads[0]?.via).toBeUndefined();
  });

  test("the head: Back while the way is not empty, Open in its application only when it is empty", async () => {
    await showing("[a](a.md)");
    expect(heads()).toEqual(["Reload", "Open in its application", "Close"]);
    follow("a");
    expect(heads()).toEqual(["Back", "Reload", "Close"]);
    reads[1]?.settle(document_("[b](b.md)", "docs/a.md"));
    await later();
    expect(heads()).toEqual(["Back", "Reload", "Close"]);
  });

  test("the title is the link's name on its own file and the file's name on a followed one", async () => {
    await showing("[a](sub/a.md)");
    expect(one(".as-doc-title").textContent).toBe("Design notes");
    await went("a", "x", "docs/sub/a.md");
    expect(one(".as-doc-title").textContent).toBe("a.md");
    expect(doc.activeElement).toBe(one(".as-doc-title"));
  });

  test("the session's name for the file is the one shown", async () => {
    await showing("[a](a.md)");
    follow("a");
    reads[1]?.settle(document_("x", "docs/Elsewhere.md"));
    await later();
    expect(one(".as-doc-file").textContent).toBe("docs/Elsewhere.md");
    expect(one(".as-doc-title").textContent).toBe("Elsewhere.md");
  });

  test("a followed document's links are resolved from its own folder, the way grows by the target as written", async () => {
    await showing("[a](sub/a.md)");
    await went("a", "[b](../b.md#x)", "docs/sub/a.md");
    press("b");
    expect(barText()).toBe("This link goes to docs/b.md, a file of your project.");
    time.advance(LINK_HOLD_MS);
    barButton("Read here")?.click();
    expect(reads[2]?.via).toEqual(["sub/a.md", "../b.md"]);
  });

  test("a followed read of a file with a # part sends the target without it", async () => {
    await showing("[a](a.md#top)");
    follow("a");
    expect(reads[1]?.via).toEqual(["a.md"]);
  });
});

describe("a heading named with the target", () => {
  test("is scrolled to, once the file is drawn, and takes the focus", async () => {
    await showing("[a](a.md#the-end)");
    follow("a");
    expect(scrolled).toHaveLength(0);
    reads[1]?.settle(document_("# Top\n\n## The end\n", "docs/a.md"));
    await later();
    const heading = body().querySelector("h2") as HTMLElement;
    expect(scrolled).toEqual([heading]);
    expect(doc.activeElement).toBe(heading);
    expect(bar().hidden).toBe(true);
  });

  test("with none, the document shows from its top and the bar says so", async () => {
    await showing("[a](a.md#nowhere)");
    follow("a");
    reads[1]?.settle(document_("# Top\n", "docs/a.md"));
    await later();
    expect(body().scrollTop).toBe(0);
    expect(bar().hidden).toBe(false);
    expect(barText()).toBe("This document has no heading for #nowhere.");
    expect(barButtons()).toEqual(["Dismiss"]);
  });

  test("a percent-encoded heading is found as a link to a heading finds it", async () => {
    await showing("[a](a.md#risks%2Dlist)");
    follow("a");
    reads[1]?.settle(document_("# Risks list\n", "docs/a.md"));
    await later();
    expect(bar().hidden).toBe(true);
    expect(scrolled).toHaveLength(1);
  });
});

describe("Back", () => {
  test("drops the last file, reads the one before with its way, and restores where the user left it", async () => {
    await showing("[a](a.md)");
    body().scrollTop = 321;
    await went("a", "[b](b.md)", "docs/a.md");
    body().scrollTop = 45;
    await went("b", "end", "docs/b.md");
    expect(reads[2]?.via).toEqual(["a.md", "b.md"]);
    (head("back") as HTMLButtonElement).click();
    expect(reads[3]?.via).toEqual(["a.md"]);
    expect(body().textContent).toBe("Reading…");
    expect(one(".as-doc-title").textContent).toBe("a.md");
    expect(heads()).toEqual(["Back", "Reload", "Close"]);
    reads[3]?.settle(document_("[b](b.md)".padEnd(50, " "), "docs/a.md"));
    await later();
    expect(body().scrollTop).toBe(45);
    (head("back") as HTMLButtonElement).click();
    expect(reads[4]?.via).toBeUndefined();
    expect(one(".as-doc-title").textContent).toBe("Design notes");
    expect(one(".as-doc-file").textContent).toBe("docs/notes.md");
    expect(heads()).toEqual(["Reload", "Open in its application", "Close"]);
    reads[4]?.settle(document_("[a](a.md)"));
    await later();
    expect(body().scrollTop).toBe(321);
  });

  test("brings Open in its application back, live, held for a second, and keeps the title focused", async () => {
    await showing("[a](a.md)");
    await went("a", "x", "docs/a.md");
    (head("back") as HTMLButtonElement).click();
    const open = head("open") as HTMLButtonElement;
    expect(open.getAttribute("aria-disabled")).toBe("true");
    open.click();
    expect(opens).toEqual([]);
    time.advance(LINK_HOLD_MS);
    open.click();
    await later();
    expect(opens.map((entry) => entry.key)).toEqual([7]);
    expect(doc.activeElement).toBe(one(".as-doc-title"));
  });

  test("over the network Open in its application is never made", async () => {
    lan = true;
    await showing("[a](a.md)");
    await went("a", "x", "docs/a.md");
    (head("back") as HTMLButtonElement).click();
    expect(heads()).toEqual(["Reload", "Close"]);
  });

  test("answers an Open in its application for the link's file that comes after a follow are dropped", async () => {
    await showing("[a](a.md)");
    time.advance(LINK_HOLD_MS);
    (head("open") as HTMLButtonElement).click();
    await went("a", "x", "docs/a.md");
    await later();
    expect(one(".as-link-outcome").textContent).toBe("");
  });

  test("an Open in its application still waiting for its answer when the user went to a file and came back to the link's own is live again", async () => {
    holdOpen = true;
    await showing("[a](a.md) [me](notes.md)");
    time.advance(LINK_HOLD_MS);
    (head("open") as HTMLButtonElement).click();
    expect((head("open") as HTMLButtonElement).disabled).toBe(true);
    // The way goes to the link's own file again, with the answer still out: that answer is dropped.
    follow("me");
    reads[1]?.settle(document_("[a](a.md)"));
    await later();
    const open = head("open") as HTMLButtonElement;
    expect(open.disabled).toBe(false);
    opens[0]?.settle({ type: "done", version: "1.4", id: 1 } as Reply);
    await later();
    expect(one(".as-link-outcome").textContent).toBe("");
    time.advance(LINK_HOLD_MS);
    open.click();
    expect(opens).toHaveLength(2);
  });

  test("works while a file is still being read, and the late answer is dropped", async () => {
    await showing("[a](a.md)");
    follow("a");
    (head("back") as HTMLButtonElement).click();
    reads[1]?.settle(document_("late", "docs/a.md"));
    await later();
    expect(body().textContent).toBe("Reading…");
    reads[2]?.settle(document_("# Own"));
    await later();
    expect(body().querySelector("h1")?.textContent).toBe("Own");
  });

  test("Close and Escape shut the whole view, as before, and the way is forgotten for the next opening", async () => {
    await showing("[a](a.md)");
    await went("a", "x", "docs/a.md");
    one<HTMLButtonElement>('[data-shell="links-doc-close"]').click();
    await later();
    expect(overlays).toBe(1);
    shown.open(note);
    expect(reads[reads.length - 1]?.via).toBeUndefined();
    expect(heads()).toEqual(["Reload", "Open in its application", "Close"]);
    expect(one(".as-doc-title").textContent).toBe("Design notes");
  });
});

describe("the place left, in a document with pictures", () => {
  // A picture that arrives above the place left changes the height of what lies above it: the offset
  // is set again as each one is drawn, until the user scrolls.
  const withPictures = "![a](a.png) ![b](b.png)\n\n[go](go.md)";
  const arrive = async (count: number): Promise<HTMLImageElement[]> => {
    for (let index = 0; index < count; index += 1) {
      await later();
      pictures[index]?.settle(picture());
    }
    await later();
    return [...body().querySelectorAll("img")];
  };
  const comeBack = async (): Promise<void> => {
    body().scrollTop = 400;
    await went("go", "x", "docs/go.md");
    (head("back") as HTMLButtonElement).click();
    reads[reads.length - 1]?.settle(document_(withPictures));
    await later();
  };

  test("is set again when a picture has loaded, until the user scrolls", async () => {
    await showing(withPictures);
    pictures.length = 0;
    await comeBack();
    expect(body().scrollTop).toBe(400);
    const [first, second] = await arrive(2);
    body().scrollTop = 970;
    first?.dispatchEvent(new window.Event("load") as unknown as Event);
    expect(body().scrollTop).toBe(400);
    body().scrollTop = 810;
    second?.dispatchEvent(new window.Event("load") as unknown as Event);
    expect(body().scrollTop).toBe(400);
  });

  test("stops when the user scrolls with the wheel, a key, a touch or the pointer", async () => {
    for (const type of ["wheel", "keydown", "touchstart", "pointerdown"]) {
      doc.body.innerHTML = "";
      shown = new MarkdownView({
        read: (key, via) => new Promise((settle) => reads.push({ key, via, settle })),
        picture: (key, via, target) =>
          new Promise((settle) => pictures.push({ key, via, target, settle })),
        open: () => new Promise(() => undefined),
        overlayClosed: () => undefined,
        network: () => false,
        back: () => undefined,
        clock: time.clock,
      });
      reads = [];
      pictures = [];
      await showing(withPictures);
      pictures.length = 0;
      await comeBack();
      const [first] = await arrive(1);
      body().dispatchEvent(new window.Event(type, { bubbles: true }) as unknown as Event);
      body().scrollTop = 123;
      first?.dispatchEvent(new window.Event("load") as unknown as Event);
      expect({ type, at: body().scrollTop }).toEqual({ type, at: 123 });
    }
  });

  test("is not held for a document read from its top, or for a read that came after", async () => {
    await showing(withPictures);
    pictures.length = 0;
    await comeBack();
    const [first] = await arrive(1);
    (head("reload") as HTMLButtonElement).click();
    body().scrollTop = 55;
    first?.dispatchEvent(new window.Event("load") as unknown as Event);
    expect(body().scrollTop).toBe(55);
  });

  test("Reload keeps the place the same way", async () => {
    await showing(withPictures);
    pictures.length = 0;
    body().scrollTop = 300;
    (head("reload") as HTMLButtonElement).click();
    reads[reads.length - 1]?.settle(document_(withPictures));
    await later();
    const [first] = await arrive(1);
    body().scrollTop = 800;
    first?.dispatchEvent(new window.Event("load") as unknown as Event);
    expect(body().scrollTop).toBe(300);
  });
});

describe("a file already on the way", () => {
  test("is gone back to, the link's own file included, and the way does not grow", async () => {
    await showing("[a](a.md)");
    await went("a", "[notes](notes.md)", "docs/a.md");
    follow("notes");
    expect(reads[2]?.via).toBeUndefined();
    expect(one(".as-doc-title").textContent).toBe("Design notes");
    expect(heads()).toEqual(["Reload", "Open in its application", "Close"]);
  });

  test("two files that link to each other keep a way of one", async () => {
    await showing("[a](a.md)");
    await went("a", "[b](b.md)", "docs/a.md");
    await went("b", "[a](a.md)", "docs/b.md");
    follow("a");
    expect(reads[3]?.via).toEqual(["a.md"]);
    reads[3]?.settle(document_("[b](b.md)", "docs/a.md"));
    await later();
    follow("b");
    expect(reads[4]?.via).toEqual(["a.md", "b.md"]);
  });

  test("a link to the file shown reads it again, from its top", async () => {
    await showing("[me](notes.md)");
    body().scrollTop = 90;
    follow("me");
    expect(reads[1]?.via).toBeUndefined();
    reads[1]?.settle(document_("[me](notes.md)"));
    await later();
    expect(body().scrollTop).toBe(0);
  });

  test("a heading named with it is scrolled to", async () => {
    await showing("[a](a.md)");
    await went("a", "[top](notes.md#intro)", "docs/a.md");
    follow("top");
    reads[2]?.settle(document_("# Intro\n"));
    await later();
    expect(scrolled).toEqual([body().querySelector("h1") as HTMLElement]);
  });
});

describe("the ninth file in a row", () => {
  const chain = async (count: number): Promise<void> => {
    await showing("[f1](f1.md)");
    for (let index = 1; index <= count; index += 1) {
      await went(`f${index}`, `[f${index + 1}](f${index + 1}.md)`, `docs/f${index}.md`);
    }
  };

  test("is not followed: the first press says so in words, with Dismiss only, and sends nothing", async () => {
    await chain(LINK_FOLLOW_DEPTH);
    expect(reads).toHaveLength(LINK_FOLLOW_DEPTH + 1);
    press("f9");
    expect(barButtons()).toEqual(["Dismiss"]);
    expect(barButton("Read here")).toBeUndefined();
    expect(barText()).toBe(
      "Not followed: this would be the ninth file in a row from the session's link. Go back, or open the file from a link of its own.",
    );
    expect(reads).toHaveLength(LINK_FOLLOW_DEPTH + 1);
    expect(doc.activeElement?.textContent).toBe("Dismiss");
    time.advance(LINK_HOLD_MS);
    expect(reads).toHaveLength(LINK_FOLLOW_DEPTH + 1);
  });

  test("a file already on the way still offers Read here at the ninth place, to go back to it", async () => {
    await chain(LINK_FOLLOW_DEPTH);
    // The document of the eighth file links back to the first: it is on the way, so it is a cut-back.
    reads.length = 0;
    (head("reload") as HTMLButtonElement).click();
    reads[0]?.settle(document_("[f1](f1.md) [f9](f9.md)", `docs/f${LINK_FOLLOW_DEPTH}.md`));
    await later();
    press("f1");
    expect(barButtons()).toEqual(["Read here", "Dismiss"]);
    press("f9");
    expect(barButtons()).toEqual(["Dismiss"]);
  });

  test("the eighth is followed", async () => {
    await chain(LINK_FOLLOW_DEPTH - 1);
    follow("f8");
    expect(reads).toHaveLength(LINK_FOLLOW_DEPTH + 1);
    expect(reads[LINK_FOLLOW_DEPTH]?.via).toHaveLength(LINK_FOLLOW_DEPTH);
  });
});

describe("what the document does not write as an address is not asked for", () => {
  const UNREAD =
    " in a form AskStage does not read. Write it plainly, with no backslash and no character reference.";

  test("a link written with a backslash escape raises Not followed, in words of its own, with Dismiss only, and nothing is sent", async () => {
    await showing("[a](a\\_b.md) and [plain](a_c.md)");
    press("a");
    expect(barText()).toBe(
      `Not followed: this document writes the address of docs/a_b.md${UNREAD}`,
    );
    expect(bar().querySelector(".as-doc-address")?.textContent).toBe("docs/a_b.md");
    expect(barButtons()).toEqual(["Dismiss"]);
    expect(doc.activeElement?.textContent).toBe("Dismiss");
    time.advance(LINK_HOLD_MS);
    expect(reads).toHaveLength(1);
    // A link the text writes plainly is offered as ever.
    press("plain");
    expect(barButtons()).toEqual(["Read here", "Dismiss"]);
  });

  test("a character reference is a plain target the text writes: it is offered, followed, and the session says the file is missing", async () => {
    await showing("[a](a&amp;b.md)");
    press("a");
    expect(barButtons()).toEqual(["Read here", "Dismiss"]);
    expect(bar().querySelector(".as-doc-address")?.textContent).toBe("docs/a&amp;b.md");
    time.advance(LINK_HOLD_MS);
    barButton("Read here")?.click();
    expect(reads[1]?.via).toEqual(["a&amp;b.md"]);
    reads[1]?.settle(refused("link-missing"));
    await later();
    expect(body().textContent).toBe(
      "This file is no longer there, or is no longer a plain file of the project.",
    );
  });

  test("a link back to a file already on the way needs no check: nothing is sent for it", async () => {
    await showing("[a](a.md)");
    await went("a", "[again](a.md\\_x) [first](../notes.md)", "docs/a.md");
    press("first");
    expect(barButtons()).toEqual(["Read here", "Dismiss"]);
  });

  test("a picture the text does not write as an address is not asked for, and its words stay; the others are asked for", async () => {
    await showing("![one](img/a\\_b.png) ![two](img/c.png) ![three](img/d&amp;e.png)");
    expect(pictures.map((entry) => entry.target)).toEqual(["img/c.png"]);
    pictures[0]?.settle(picture());
    await later();
    expect(pictures.map((entry) => entry.target)).toEqual(["img/c.png", "img/d&amp;e.png"]);
    pictures[1]?.settle(refused("link-missing"));
    await later();
    expect([...body().querySelectorAll(".as-doc-picture")].map((node) => node.textContent)).toEqual(
      ["Picture not shown: one (img/a_b.png)", "Picture not shown: three (img/d&amp;e.png)"],
    );
    expect(body().querySelectorAll("img")).toHaveLength(1);
  });
});

describe("a read refused as link-busy, in the view", () => {
  const BUSY = "The session is busy reading linked files. Reload in a moment.";

  test("keeps saying Reading… and asks again after a second on the view's clock, then shows the document", async () => {
    shown.open(note);
    reads[0]?.settle(refused("link-busy"));
    await later();
    expect(body().textContent).toBe("Reading…");
    expect(reads).toHaveLength(1);
    expect(head("reload")?.hasAttribute("disabled")).toBe(true);
    time.advance(999);
    await later();
    expect(reads).toHaveLength(1);
    time.advance(1);
    await later();
    expect(reads).toHaveLength(2);
    expect(reads[1]?.key).toBe(7);
    reads[1]?.settle(document_("# There"));
    await later();
    expect(body().querySelector("h1")?.textContent).toBe("There");
    expect(head("reload")?.hasAttribute("disabled")).toBe(false);
  });

  test("a followed read asks again with the same way", async () => {
    await showing("[a](a.md)");
    follow("a");
    reads[1]?.settle(refused("link-busy"));
    await later();
    time.advance(1000);
    await later();
    expect(reads[2]?.via).toEqual(["a.md"]);
  });

  test("is asked again three times at most, then the general words show, with Reload to read again", async () => {
    shown.open(note);
    for (let at = 0; at < 4; at += 1) {
      reads[at]?.settle(refused("link-busy"));
      await later();
      time.advance(1000);
      await later();
    }
    expect(reads).toHaveLength(4);
    expect(body().textContent).toBe(BUSY);
    expect(head("reload")?.hasAttribute("disabled")).toBe(false);
    (head("reload") as HTMLButtonElement).click();
    expect(reads).toHaveLength(5);
  });

  test("no other refusal is asked for again", async () => {
    shown.open(note);
    reads[0]?.settle(refused("link-missing"));
    await later();
    time.advance(5000);
    await later();
    expect(reads).toHaveLength(1);
  });

  test("the view left, or another file read, while it waits: it is not asked for again", async () => {
    shown.open(note);
    reads[0]?.settle(refused("link-busy"));
    await later();
    one<HTMLButtonElement>('[data-shell="links-doc-close"]').click();
    time.advance(1000);
    await later();
    expect(reads).toHaveLength(1);
  });
});

describe("a picture refused as link-busy, in the view", () => {
  test("is asked for again after a second on the view's clock, and drawn once answered", async () => {
    await showing("![chart](a.png)");
    expect(pictures.map((entry) => entry.target)).toEqual(["a.png"]);
    pictures[0]?.settle(refused("link-busy"));
    await later();
    expect(pictures).toHaveLength(1);
    expect(body().querySelector("img")).toBeNull();
    time.advance(999);
    await later();
    expect(pictures).toHaveLength(1);
    time.advance(1);
    await later();
    expect(pictures.map((entry) => entry.target)).toEqual(["a.png", "a.png"]);
    pictures[1]?.settle(picture());
    await later();
    expect(body().querySelector("img")).not.toBeNull();
  });

  test("keeps its words after the retries, and a document left meanwhile is not asked for again", async () => {
    await showing("![chart](a.png)");
    for (let at = 0; at < 4; at += 1) {
      pictures[at]?.settle(refused("link-busy"));
      await later();
      time.advance(1000);
      await later();
    }
    expect(pictures).toHaveLength(4);
    expect(body().querySelector("img")).toBeNull();
    expect(body().textContent).toContain("chart");
  });

  test("a document left while it waits is not asked for again", async () => {
    await showing("![chart](a.png)");
    pictures[0]?.settle(refused("link-busy"));
    await later();
    one<HTMLButtonElement>('[data-shell="links-doc-close"]').click();
    time.advance(1000);
    await later();
    expect(pictures).toHaveLength(1);
  });
});

describe("a refusal of a followed read", () => {
  const cases: [string, string][] = [
    ["link-missing", "This file is no longer there, or is no longer a plain file of the project."],
    // A followed file has no application control, so the words do not send the user to one.
    ["link-too-large", "This file is larger than the 512 KiB the view reads."],
    ["link-not-text", "This file is not UTF-8 text."],
    [
      "unknown-link",
      "This link is no longer one of the session's links. Close to see the current ones.",
    ],
    ["link-not-named", "The document no longer links to this file."],
    ["link-target", "The document no longer links to this file."],
    ["link-kind", "The session refused to read it (link-kind)."],
  ];
  for (const [reason, words] of cases) {
    test(`${reason} shows in place of the document, with Back`, async () => {
      await showing("[a](a.md)");
      follow("a");
      reads[1]?.settle(refused(reason));
      await later();
      expect(body().textContent).toBe(words);
      expect(heads()).toEqual(["Back", "Reload", "Close"]);
      (head("back") as HTMLButtonElement).click();
      reads[2]?.settle(document_("# Own"));
      await later();
      expect(body().querySelector("h1")?.textContent).toBe("Own");
    });
  }

  test("a lost connection says so, and Reload reads the same file with the same way", async () => {
    await showing("[a](a.md)");
    await went("a", "[b](b.md)", "docs/a.md");
    follow("b");
    reads[2]?.settle(offline);
    await later();
    expect(body().textContent).toBe("The board lost its connection to the session.");
    (head("reload") as HTMLButtonElement).click();
    expect(reads[3]?.via).toEqual(["a.md", "b.md"]);
  });

  test("a document answer for another link is a refusal in words, not a document", async () => {
    await showing("[a](a.md)");
    follow("a");
    reads[1]?.settle(document_("x", "docs/a.md", 8));
    await later();
    expect(body().textContent).toBe("The session refused to read it (unexpected).");
  });
});

describe("Reload of a followed file", () => {
  test("reads it again with the same way and keeps the place where it can", async () => {
    await showing("[a](a.md)");
    await went("a", "x".repeat(10), "docs/a.md");
    body().scrollTop = 77;
    (head("reload") as HTMLButtonElement).click();
    expect(reads[2]?.via).toEqual(["a.md"]);
    reads[2]?.settle(document_("y", "docs/a.md"));
    await later();
    expect(body().scrollTop).toBe(77);
    expect(one(".as-doc-title").textContent).toBe("a.md");
  });
});

describe("an answer for a document the view no longer shows", () => {
  test("is dropped when the user went on", async () => {
    await showing("[a](a.md) [b](b.md)");
    follow("a");
    reads[1]?.settle(document_("[c](c.md)", "docs/a.md"));
    await later();
    follow("c");
    expect(reads).toHaveLength(3);
    reads[2]?.settle(document_("# C", "docs/c.md"));
    await later();
    expect(body().querySelector("h1")?.textContent).toBe("C");
  });

  test("is dropped after the view closed", async () => {
    await showing("[a](a.md)");
    follow("a");
    one<HTMLButtonElement>('[data-shell="links-doc-close"]').click();
    reads[1]?.settle(document_("# Late", "docs/a.md"));
    await later();
    expect(body().querySelector("h1")).toBeNull();
    expect(overlays).toBe(1);
  });
});

describe("a link that is not a file the view follows", () => {
  const WORDS = (target: string) =>
    `Not opened from here: ${target}. AskStage opens web addresses and the project's Markdown files only.`;

  test("another type, a path that leaves the project, a mail address and a script are said in the new words, with Dismiss only", async () => {
    const targets = [
      "diagram.png",
      "data.csv",
      "../../x.md",
      "/abs.md",
      "mailto:a@b.example",
      "javascript:alert(1)",
      "data:text/html,x",
      "http://user:pw@example.com/a.md",
      "http://0x7f.1/x.md",
      "ftp://example.com/a.md",
    ];
    await showing(targets.map((target, index) => `[l${index}](<${target}>)`).join("\n\n"));
    for (const [index, target] of targets.entries()) {
      press(`l${index}`);
      expect(barText()).toBe(WORDS(target));
      expect(barButtons()).toEqual(["Dismiss"]);
    }
    expect(reads).toHaveLength(1);
  });

  test("a web address that names a Markdown file is a web address", async () => {
    await showing("[w](http://example.com/readme.md)");
    press("w");
    expect(barText()).toBe("This link goes to http://example.com/readme.md");
    expect(bar().querySelector("a")?.getAttribute("href")).toBe("http://example.com/readme.md");
    expect(barButtons()).toEqual(["Dismiss"]);
  });
});

describe("the pictures of the document shown", () => {
  test("are asked for after the document is drawn, one at a time, with the key, the way and the target as written", async () => {
    await showing("![a](img/a.png) ![b](http://evil.test/b.png) ![c](<img/c d.gif#x>)");
    expect(pictures.map((entry) => entry.target)).toEqual(["img/a.png"]);
    expect(pictures[0]).toMatchObject({ key: 7, via: undefined });
    pictures[0]?.settle(picture());
    await later();
    expect(pictures.map((entry) => entry.target)).toEqual(["img/a.png", "img/c d.gif"]);
    pictures[1]?.settle(picture("AAAA", "image/gif"));
    await later();
    const images = [...body().querySelectorAll("img")];
    expect(images.map((img) => img.getAttribute("src"))).toEqual([
      "data:image/png;base64,AAAA",
      "data:image/gif;base64,AAAA",
    ]);
    expect(images.map((img) => img.getAttribute("alt"))).toEqual(["a", "c"]);
    expect(body().textContent).toContain("Picture not shown: b (http://evil.test/b.png)");
  });

  test("of a followed document are asked for with its way and from its folder", async () => {
    await showing("[a](sub/a.md)");
    await went("a", "![p](../img/p.png)", "docs/sub/a.md");
    expect(pictures[0]).toMatchObject({ key: 7, via: ["sub/a.md"], target: "../img/p.png" });
  });

  test("a document with no picture of the project asks for none", async () => {
    await showing("![w](http://evil.test/b.png) ![o](../../out.png) ![s](a.svg)");
    expect(pictures).toEqual([]);
    expect(body().querySelectorAll("img")).toHaveLength(0);
  });

  test("a refusal and a lost connection leave the words", async () => {
    await showing("![a](a.png) ![b](b.png)");
    pictures[0]?.settle(refused("link-picture"));
    await later();
    pictures[1]?.settle(offline);
    await later();
    expect(body().querySelectorAll("img")).toHaveLength(0);
    expect(body().querySelectorAll(".as-doc-picture")).toHaveLength(2);
  });

  for (const change of ["follow", "back", "reload", "close"]) {
    test(`a ${change} stops the asking, and the late answer is dropped`, async () => {
      shown.open(note);
      reads[0]?.settle(document_("![a](a.png) ![b](b.png) [l](l.md)"));
      await later();
      if (change === "back") {
        follow("l");
        reads[1]?.settle(document_("![x](a.png) ![y](b.png)", "docs/l.md"));
        await later();
      }
      const pending = pictures[pictures.length - 1];
      expect(pending).toBeDefined();
      if (change === "follow") follow("l");
      if (change === "back") (head("back") as HTMLButtonElement).click();
      if (change === "reload") (head("reload") as HTMLButtonElement).click();
      if (change === "close") one<HTMLButtonElement>('[data-shell="links-doc-close"]').click();
      const asked = pictures.length;
      pending?.settle(picture());
      await later();
      expect(pictures.length - asked).toBe(0);
      expect(doc.querySelectorAll("img")).toHaveLength(0);
    });
  }
});
