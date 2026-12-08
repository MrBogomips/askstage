import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import {
  LINK_PICTURES_BYTES,
  LINK_PICTURES_PER_DOCUMENT,
  LINK_PICTURES_PIXELS,
} from "@askstage/contract";
import { Window } from "happy-dom";
import type { Reply } from "../src/shell/connection.ts";
import { type PictureSlot, renderMarkdown } from "../src/shell/links/markdown.ts";
import { pictureImage } from "../src/shell/links/picture.ts";
import {
  askablePictures,
  base64Bytes,
  fillPictures,
  LINK_BUSY_RETRIES,
  LINK_BUSY_WAIT_MS,
} from "../src/shell/links/pictures.ts";

// The pictures of a document (EXPERIENCE.md, "Links", 5; threat model, T-16, F9): the view asks for
// the places the builder listed, one at a time, in the document's order, the first 32 and until the
// bytes add up to 16 MiB, and puts what is answered in place of the words: one `img` from `data:`,
// made from a media type of the closed list and base64 characters, with its words, its class and
// nothing else. A refusal, a lost connection or an answer that does not check leaves the words.

const window = new Window();
const globals = globalThis as unknown as { document?: unknown };
beforeAll(() => {
  globals.document = window.document;
});
afterAll(() => {
  delete globals.document;
});
const doc = window.document as unknown as Document;
const later = () => new Promise<void>((done) => setTimeout(done, 0));

const KEY = 7;
const picture = (data: string, mime = "image/png", key = KEY, width = 1, height = 1): Reply =>
  ({ type: "picture", version: "1.4", id: 1, key, mime, data, width, height }) as Reply;
const refused = (reason: string): Reply =>
  ({ type: "refused", version: "1.4", id: 1, reason, detail: "" }) as Reply;
const offline = { type: "offline", id: 1 } as Reply;

const slots = (count: number): PictureSlot[] =>
  Array.from({ length: count }, (_, index) => {
    const place = doc.createElement("span");
    place.textContent = `words ${index}`;
    doc.body.append(place);
    return { target: `p${index}.png`, words: `alt ${index}`, place };
  });

type Pending = { target: string; settle: (reply: Reply) => void };
const asking = () => {
  const asked: Pending[] = [];
  const ask = (target: string) => new Promise<Reply>((settle) => asked.push({ target, settle }));
  return { asked, ask };
};

describe("the picture", () => {
  test("is one img: a data address, the words, the class, and nothing else", () => {
    const img = pictureImage(picture("iVBORw0KGgo="), "A chart", KEY);
    expect(img?.tagName).toBe("IMG");
    expect(img?.getAttributeNames().sort()).toEqual(["alt", "class", "src"]);
    expect(img?.getAttribute("src")).toBe("data:image/png;base64,iVBORw0KGgo=");
    expect(img?.getAttribute("alt")).toBe("A chart");
    expect(img?.getAttribute("class")).toBe("as-doc-img");
  });

  test("takes each of the four media types, and an empty alt for a picture with no words", () => {
    for (const mime of ["image/png", "image/jpeg", "image/gif", "image/webp"]) {
      const img = pictureImage(picture("AAAA", mime), "", KEY);
      expect(img?.getAttribute("src")).toBe(`data:${mime};base64,AAAA`);
      expect(img?.getAttribute("alt")).toBe("");
    }
  });

  test("the words are text of the attribute, whatever they hold", () => {
    const img = pictureImage(picture("AAAA"), '"><script>x</script>', KEY);
    expect(img?.getAttribute("alt")).toBe('"><script>x</script>');
    expect(img?.getAttributeNames().sort()).toEqual(["alt", "class", "src"]);
  });

  test("is made from nothing but a picture message for the key asked, of a listed type, in base64 characters", () => {
    for (const bad of [
      picture("AAAA", "image/svg+xml"),
      picture("AAAA", "text/html"),
      picture("AAAA", 'image/png;base64,AAAA" onerror="'),
      picture("AAAA", "IMAGE/PNG"),
      picture("AAAA", ""),
      picture("AA AA"),
      picture("AAAA\n"),
      picture('AAAA"'),
      picture("AAA"),
      picture("A=AA"),
      picture("data:image/png;base64,AAAA"),
      picture("../x.png"),
      picture(""),
      picture("AAAA", "image/png", KEY + 1),
      refused("link-missing"),
      offline,
      { type: "document", version: "1.4", id: 1, key: KEY, text: "AAAA" } as Reply,
      { type: "done", version: "1.4", id: 1 } as Reply,
    ]) {
      expect(pictureImage(bad, "w", KEY)).toBeUndefined();
    }
  });

  test("a message with a mime or data that is no string is not made", () => {
    const odd = { type: "picture", id: 1, key: KEY, mime: 5, data: {} } as unknown as Reply;
    expect(pictureImage(odd, "w", KEY)).toBeUndefined();
  });
});

describe("the bytes of a base64 text", () => {
  test("are counted as the decoded size", () => {
    expect(base64Bytes("")).toBe(0);
    expect(base64Bytes("AAAA")).toBe(3);
    expect(base64Bytes("AAA=")).toBe(2);
    expect(base64Bytes("AA==")).toBe(1);
  });
});

describe("asking for the pictures", () => {
  test("one at a time, in the document's order, the target without its # part", async () => {
    const list = slots(3);
    const first = list[0] as PictureSlot;
    list[0] = { ...first, target: "p0.png#frag" };
    const { asked, ask } = asking();
    const done = fillPictures(list, KEY, ask, () => true);
    expect(asked.map((entry) => entry.target)).toEqual(["p0.png"]);
    asked[0]?.settle(picture("AAAA"));
    await later();
    expect(asked.map((entry) => entry.target)).toEqual(["p0.png", "p1.png"]);
    asked[1]?.settle(picture("AAAA"));
    await later();
    asked[2]?.settle(picture("AAAA"));
    await done;
    expect(asked.map((entry) => entry.target)).toEqual(["p0.png", "p1.png", "p2.png"]);
    expect(doc.querySelectorAll("img")).toHaveLength(3);
    expect(doc.querySelectorAll("span")).toHaveLength(0);
  });

  test("puts each img where its words were, and nothing else is touched", async () => {
    doc.body.innerHTML = "";
    const list = slots(2);
    const { asked, ask } = asking();
    const done = fillPictures(list, KEY, ask, () => true);
    asked[0]?.settle(picture("AAAA"));
    await later();
    asked[1]?.settle(picture("AAAA", "image/gif"));
    await done;
    expect([...doc.body.children].map((node) => node.getAttribute("src"))).toEqual([
      "data:image/png;base64,AAAA",
      "data:image/gif;base64,AAAA",
    ]);
  });

  test("asks for the first 32 of a document and no more", async () => {
    doc.body.innerHTML = "";
    const list = slots(LINK_PICTURES_PER_DOCUMENT + 5);
    const { asked, ask } = asking();
    const done = fillPictures(list, KEY, ask, () => true);
    for (let index = 0; index < LINK_PICTURES_PER_DOCUMENT; index += 1) {
      await later();
      asked[index]?.settle(picture("AAAA"));
    }
    await done;
    expect(asked).toHaveLength(32);
    expect(doc.querySelectorAll("img")).toHaveLength(32);
    expect(doc.querySelectorAll("span")).toHaveLength(5);
  });

  test("stops once the bytes received add up to 16 MiB: the picture that reaches it is shown, no other is asked for", async () => {
    doc.body.innerHTML = "";
    const half = "A".repeat(Math.ceil(LINK_PICTURES_BYTES / 2 / 3) * 4);
    expect(base64Bytes(half)).toBeGreaterThanOrEqual(LINK_PICTURES_BYTES / 2);
    const list = slots(4);
    const { asked, ask } = asking();
    const done = fillPictures(list, KEY, ask, () => true);
    asked[0]?.settle(picture(half));
    await later();
    asked[1]?.settle(picture(half));
    await done;
    expect(asked).toHaveLength(2);
    expect(doc.querySelectorAll("img")).toHaveLength(2);
    expect(doc.querySelectorAll("span")).toHaveLength(2);
  });

  test("a refusal, a lost connection and an answer that does not check leave the words, and the next is asked", async () => {
    doc.body.innerHTML = "";
    const list = slots(5);
    const { asked, ask } = asking();
    const done = fillPictures(list, KEY, ask, () => true);
    const answers = [
      refused("link-picture"),
      offline,
      picture("AAAA", "image/svg+xml"),
      picture("not base64!"),
      picture("AAAA"),
    ];
    for (const answer of answers) {
      await later();
      asked[answers.indexOf(answer)]?.settle(answer);
    }
    await done;
    expect(asked).toHaveLength(5);
    expect([...doc.body.children].map((node) => node.tagName)).toEqual([
      "SPAN",
      "SPAN",
      "SPAN",
      "SPAN",
      "IMG",
    ]);
    expect(doc.querySelector("span")?.textContent).toBe("words 0");
  });

  test("an answer that checks and is refused still counts nothing against the bytes", async () => {
    doc.body.innerHTML = "";
    const { asked, ask } = asking();
    const done = fillPictures(slots(2), KEY, ask, () => true);
    asked[0]?.settle(refused("link-missing"));
    await later();
    asked[1]?.settle(picture("AAAA"));
    await done;
    expect(doc.querySelectorAll("img")).toHaveLength(1);
  });

  test("stops asking when what is shown has changed, and drops the answer that comes late", async () => {
    doc.body.innerHTML = "";
    let shown = true;
    const { asked, ask } = asking();
    const done = fillPictures(slots(3), KEY, ask, () => shown);
    shown = false;
    asked[0]?.settle(picture("AAAA"));
    await done;
    expect(asked).toHaveLength(1);
    expect(doc.querySelectorAll("img")).toHaveLength(0);
  });

  test("tells the caller of each img it drew, in its place, and of none that it did not", async () => {
    doc.body.innerHTML = "";
    const drawn: Element[] = [];
    const { asked, ask } = asking();
    const done = fillPictures(
      slots(3),
      KEY,
      ask,
      () => true,
      (img) => void drawn.push(img),
    );
    asked[0]?.settle(picture("AAAA"));
    await later();
    asked[1]?.settle(refused("link-missing"));
    await later();
    asked[2]?.settle(picture("AAAA", "image/gif"));
    await done;
    expect(drawn).toHaveLength(2);
    expect(drawn.map((img) => img.isConnected)).toEqual([true, true]);
    expect(drawn.map((img) => img.tagName)).toEqual(["IMG", "IMG"]);
  });

  test("does not ask at all for a document that has changed already", async () => {
    doc.body.innerHTML = "";
    const { asked, ask } = asking();
    await fillPictures(slots(3), KEY, ask, () => false);
    expect(asked).toHaveLength(0);
  });
});

describe("a hostile document, its pictures drawn", () => {
  const ELEMENTS = new Set([
    "P",
    "H1",
    "UL",
    "LI",
    "BLOCKQUOTE",
    "CODE",
    "PRE",
    "SPAN",
    "BUTTON",
    "BDI",
    "EM",
    "TABLE",
    "THEAD",
    "TBODY",
    "TR",
    "TH",
    "TD",
    "IMG",
  ]);
  const OTHER_ATTRIBUTES = new Set([
    "type",
    "class",
    "dir",
    "tabindex",
    "role",
    "aria-label",
    "data-align",
    "data-checked",
    "start",
  ]);
  const TEXT = [
    "# T <img src=x onerror=alert(1)>",
    "![ok](img/a.png) ![web](http://sink.test/p.png) ![out](../../x.png) ![svg](a.svg)",
    '![quote"](img/b.jpg) ![](img/c.webp)',
    "| ![t](img/d.gif) |\n|-|\n| x |",
    "[![in a link](img/e.png)](other.md)",
    "<img src=x onerror=alert(1)>",
  ].join("\n\n");

  test("walked against the allow-list: img only with a data source of the four types, alt and class", async () => {
    doc.body.innerHTML = "";
    const out = renderMarkdown(TEXT, () => undefined, undefined, undefined, "docs/a.md");
    const box = doc.createElement("div");
    box.append(...out.nodes);
    doc.body.append(box);
    expect(out.pictures.map((slot) => slot.target)).toEqual([
      "img/a.png",
      "img/b.jpg",
      "img/c.webp",
      "img/d.gif",
      "img/e.png",
    ]);
    const types = ["image/png", "image/jpeg", "image/webp", "image/gif", "image/png"];
    const { asked, ask } = asking();
    const done = fillPictures(out.pictures, KEY, ask, () => true);
    for (const [index, mime] of types.entries()) {
      await later();
      asked[index]?.settle(picture("AAAA", mime));
    }
    await done;
    const images = [...box.querySelectorAll("img")];
    expect(images).toHaveLength(5);
    for (const node of box.querySelectorAll("*")) {
      expect(ELEMENTS.has(node.tagName)).toBe(true);
      for (const name of node.getAttributeNames()) {
        if (node.tagName === "IMG") expect(["src", "alt", "class"]).toContain(name);
        else expect(OTHER_ATTRIBUTES.has(name)).toBe(true);
      }
    }
    for (const img of images) {
      expect(img.getAttribute("src")).toMatch(
        /^data:image\/(png|jpeg|gif|webp);base64,[A-Za-z0-9+/]+=*$/,
      );
      expect(img.getAttribute("class")).toBe("as-doc-img");
    }
    // The pictures that were not listed keep their words, and the markup in the file is text.
    expect(box.textContent).toContain("Picture not shown: web (http://sink.test/p.png)");
    expect(box.textContent).toContain("<img src=x onerror=alert(1)>");
    expect(box.querySelectorAll("img[src^='http'], img[onerror]")).toHaveLength(0);
  });
});

describe("a picture the session refused as link-busy", () => {
  const pauses = () => {
    const waited: number[] = [];
    return { waited, pause: (ms: number) => Promise.resolve(void waited.push(ms)) };
  };

  test("is asked for again after about a second, and filled once the session answers", async () => {
    doc.body.innerHTML = "";
    const list = slots(1);
    const { asked, ask } = asking();
    const { waited, pause } = pauses();
    expect(LINK_BUSY_WAIT_MS).toBe(1000);
    const done = fillPictures(list, KEY, ask, () => true, undefined, pause);
    asked[0]?.settle(refused("link-busy"));
    await later();
    expect(waited).toEqual([1000]);
    expect(asked.map((entry) => entry.target)).toEqual(["p0.png", "p0.png"]);
    asked[1]?.settle(picture("AAAA"));
    await done;
    expect(doc.querySelectorAll("img")).toHaveLength(1);
  });

  test("is asked for a bounded number of times, then the words stay, and the next picture is asked for", async () => {
    doc.body.innerHTML = "";
    const list = slots(2);
    const { asked, ask } = asking();
    const { waited, pause } = pauses();
    const done = fillPictures(list, KEY, ask, () => true, undefined, pause);
    for (let at = 0; at <= LINK_BUSY_RETRIES; at += 1) {
      await later();
      asked[at]?.settle(refused("link-busy"));
    }
    await later();
    expect(asked.map((entry) => entry.target)).toEqual([
      ...Array.from({ length: LINK_BUSY_RETRIES + 1 }, () => "p0.png"),
      "p1.png",
    ]);
    expect(waited).toHaveLength(LINK_BUSY_RETRIES);
    asked[LINK_BUSY_RETRIES + 1]?.settle(picture("AAAA"));
    await done;
    expect(doc.querySelectorAll("span")).toHaveLength(1);
    expect(doc.querySelectorAll("img")).toHaveLength(1);
  });

  test("no other refusal is asked for again", async () => {
    doc.body.innerHTML = "";
    const list = slots(1);
    const { asked, ask } = asking();
    const { waited, pause } = pauses();
    const done = fillPictures(list, KEY, ask, () => true, undefined, pause);
    asked[0]?.settle(refused("link-picture"));
    await done;
    expect(asked).toHaveLength(1);
    expect(waited).toEqual([]);
  });

  test("a document that changed while it waited is not asked for again", async () => {
    doc.body.innerHTML = "";
    const list = slots(1);
    const { asked, ask } = asking();
    let shown = true;
    const done = fillPictures(
      list,
      KEY,
      ask,
      () => shown,
      undefined,
      () => {
        shown = false;
        return Promise.resolve();
      },
    );
    asked[0]?.settle(refused("link-busy"));
    await done;
    expect(asked).toHaveLength(1);
  });
});

describe("the pixels of a document's pictures", () => {
  const sized = (width: number, height: number) => picture("AAAA", "image/png", KEY, width, height);

  test("the limit is 64 million pixels, and the contract says so", () => {
    expect(LINK_PICTURES_PIXELS).toBe(64_000_000);
  });

  test("four pictures of 16 million pixels are drawn and no fifth is asked for", async () => {
    doc.body.innerHTML = "";
    const { asked, ask } = asking();
    const done = fillPictures(slots(6), KEY, ask, () => true);
    for (let index = 0; index < 4; index += 1) {
      await later();
      asked[index]?.settle(sized(4000, 4000));
    }
    await done;
    expect(asked).toHaveLength(4);
    expect(doc.querySelectorAll("img")).toHaveLength(4);
    expect(doc.querySelectorAll("span")).toHaveLength(2);
  });

  test("the picture that would pass it is not drawn and keeps its words, and none after it is asked for", async () => {
    doc.body.innerHTML = "";
    const { asked, ask } = asking();
    const done = fillPictures(slots(5), KEY, ask, () => true);
    for (let index = 0; index < 3; index += 1) {
      await later();
      asked[index]?.settle(sized(4000, 4000));
    }
    await later();
    asked[3]?.settle(sized(4000, 4001));
    await done;
    expect(asked).toHaveLength(4);
    expect(doc.querySelectorAll("img")).toHaveLength(3);
    expect(doc.querySelectorAll("span")).toHaveLength(2);
    expect(doc.querySelectorAll("span")[0]?.textContent).toBe("words 3");
  });

  test("the picture that makes the total exactly the limit is drawn, then the asking stops", async () => {
    doc.body.innerHTML = "";
    const { asked, ask } = asking();
    const done = fillPictures(slots(4), KEY, ask, () => true);
    // The session's bound on one picture is 16 million; the shell counts what it is told.
    asked[0]?.settle(sized(8000, 8000));
    await done;
    expect(asked).toHaveLength(1);
    expect(doc.querySelectorAll("img")).toHaveLength(1);
  });

  test("a picture that is not drawn (a refusal, a type outside the list) adds no pixels", async () => {
    doc.body.innerHTML = "";
    const { asked, ask } = asking();
    const done = fillPictures(slots(6), KEY, ask, () => true);
    asked[0]?.settle(refused("link-picture"));
    await later();
    asked[1]?.settle(picture("AAAA", "image/svg+xml", KEY, 8192, 7000));
    for (let index = 2; index < 6; index += 1) {
      await later();
      asked[index]?.settle(sized(4000, 4000));
    }
    await done;
    expect(doc.querySelectorAll("img")).toHaveLength(4);
  });

  test("an answer with no size, or one that is not a whole number of 1 to 8,192, is not drawn and counts the most a picture may", async () => {
    for (const bad of [
      { width: undefined },
      { width: 0 },
      { height: 8193 },
      { width: 1.5 },
      { width: "3" },
    ]) {
      doc.body.innerHTML = "";
      const { asked, ask } = asking();
      const done = fillPictures(slots(3), KEY, ask, () => true);
      asked[0]?.settle({ ...(sized(2, 2) as object), ...bad } as unknown as Reply);
      await later();
      asked[1]?.settle(sized(2, 2));
      await later();
      asked[2]?.settle(sized(2, 2));
      await done;
      expect(doc.querySelectorAll("img")).toHaveLength(2);
      expect(doc.querySelectorAll("span")).toHaveLength(1);
    }
  });

  test("the shell sets nothing from the size: the img holds the same attributes as before", () => {
    const img = pictureImage(sized(3000, 2000), "A chart", KEY);
    expect(img?.getAttributeNames().sort()).toEqual(["alt", "class", "src"]);
  });
});

describe("a picture the browser cannot decode", () => {
  test("puts its words back, in its place, when the img fires error; the img is gone", async () => {
    doc.body.innerHTML = "";
    const list = slots(2);
    const { asked, ask } = asking();
    const done = fillPictures(list, KEY, ask, () => true);
    asked[0]?.settle(picture("AAAA"));
    await later();
    asked[1]?.settle(picture("AAAA"));
    await done;
    const images = [...doc.querySelectorAll("img")];
    expect(images).toHaveLength(2);
    images[0]?.dispatchEvent(new window.Event("error") as unknown as Event);
    expect(doc.querySelectorAll("img")).toHaveLength(1);
    expect([...doc.body.children].map((node) => node.tagName)).toEqual(["SPAN", "IMG"]);
    expect(doc.body.firstElementChild?.textContent).toBe("words 0");
    expect(doc.body.firstElementChild === list[0]?.place).toBe(true);
    // Once back, a second error does nothing more.
    images[0]?.dispatchEvent(new window.Event("error") as unknown as Event);
    expect([...doc.body.children].map((node) => node.tagName)).toEqual(["SPAN", "IMG"]);
  });

  test("the img still has a class, an alt and a src and nothing else: the listener is not an attribute", () => {
    const place = doc.createElement("span");
    doc.body.append(place);
    const img = pictureImage(picture("AAAA"), "A chart", KEY, place);
    expect(img?.getAttributeNames().sort()).toEqual(["alt", "class", "src"]);
  });
});

describe("the places the address check is run for", () => {
  const slotsAt = (count: number, target: (at: number) => string): PictureSlot[] =>
    Array.from({ length: count }, (_, at) => ({
      target: target(at),
      words: `Picture ${at}`,
      place: doc.createElement("span"),
    }));

  test("only the first LINK_PICTURES_PER_DOCUMENT places are looked at, however many the document has", () => {
    const places = slotsAt(5_000, (at) => `img/n${at}.png`);
    const looked: string[] = [];
    const asked = askablePictures(places, "text", (_text, target) => {
      looked.push(target);
      return false;
    });
    expect(looked).toHaveLength(LINK_PICTURES_PER_DOCUMENT);
    expect(asked).toEqual([]);
  });

  test("a place the document does not write counts among the first, and the 33rd keeps its words though it is written plainly", () => {
    const places = slotsAt(LINK_PICTURES_PER_DOCUMENT + 1, (at) => `img/n${at}.png`);
    const asked = askablePictures(places, "text", (_text, target) => target !== "img/n0.png");
    expect(asked.map((slot) => slot.target)).toEqual(
      Array.from({ length: LINK_PICTURES_PER_DOCUMENT - 1 }, (_, at) => `img/n${at + 1}.png`),
    );
    expect(asked).not.toContain(places[LINK_PICTURES_PER_DOCUMENT]);
  });

  test("the target is looked for without its # part", () => {
    const places = slotsAt(1, () => "img/a.png#x");
    const looked: string[] = [];
    askablePictures(places, "text", (_text, target) => {
      looked.push(target);
      return true;
    });
    expect(looked).toEqual(["img/a.png"]);
  });

  test("512 KiB of paragraphs whose address is not written plainly are drawn within the bound of the parser's", () => {
    const text = "![](a\\_b.png)\n\n".repeat(Math.floor((512 * 1024) / 14));
    const started = performance.now();
    const out = renderMarkdown(text, () => undefined, undefined, undefined, "docs/a.md");
    const asked = askablePictures(out.pictures, text);
    expect(performance.now() - started).toBeLessThan(5_000);
    expect(out.pictures.length).toBeGreaterThan(1_000);
    expect(asked).toEqual([]);
  });
});
