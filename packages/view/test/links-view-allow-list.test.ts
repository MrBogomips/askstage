import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import type { BoardLink } from "@askstage/contract";
import { Window } from "happy-dom";
import type { Reply } from "../src/shell/connection.ts";
import { MarkdownView } from "../src/shell/links/view.ts";
import { queueDialogClose } from "./queued-close.ts";

// The allow-list walk, through the real view (threat model, T-16, F3, F9): a hostile document is
// shown by `MarkdownView` itself, its pictures answered by a fake session, and every element and
// attribute that the view's body then holds is checked against what the builder and `picture.ts` make.
// An attribute or an element the view adds to a picture, or to anything it draws, fails it.

const window = new Window();
const globals = globalThis as unknown as { document?: unknown };
let restoreClose = (): void => undefined;
beforeAll(() => {
  restoreClose = queueDialogClose(window);
  globals.document = window.document;
  (window.HTMLElement.prototype as unknown as { scrollIntoView: () => void }).scrollIntoView = () =>
    undefined;
});
afterAll(() => {
  restoreClose();
  delete globals.document;
});
const doc = window.document as unknown as Document;
const later = () => new Promise<void>((done) => setTimeout(done, 0));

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
const MIME: Record<string, string> = {
  "img/a.png": "image/png",
  "img/b.jpg": "image/jpeg",
  "img/c.webp": "image/webp",
  "img/d.gif": "image/gif",
  "img/e.png": "image/png",
};

const note: BoardLink = { key: 7, name: "Notes", kind: "markdown", file: "docs/notes.md" };

describe("the view's body, walked against the allow-list", () => {
  test("a hostile document shown by the view, its pictures answered: only the builder's elements, and an img with a data source, alt and class", async () => {
    doc.body.innerHTML = "";
    const asked: string[] = [];
    const view = new MarkdownView({
      read: () =>
        Promise.resolve({ type: "document", version: "1.4", id: 1, key: 7, text: TEXT } as Reply),
      picture: (_key, _via, target) => {
        asked.push(target);
        return Promise.resolve({
          type: "picture",
          version: "1.4",
          id: 1,
          key: 7,
          mime: MIME[target] ?? "image/png",
          data: "AAAA",
          width: 3,
          height: 2,
        } as Reply);
      },
      open: () => Promise.resolve({ type: "done", version: "1.4", id: 1 } as Reply),
      overlayClosed: () => undefined,
      network: () => false,
      back: () => undefined,
    });
    view.open(note);
    for (let at = 0; at < 12; at += 1) await later();
    expect(asked).toEqual(["img/a.png", "img/b.jpg", "img/c.webp", "img/d.gif", "img/e.png"]);
    const body = doc.querySelector(".as-doc-body") as HTMLElement;
    const images = [...body.querySelectorAll("img")];
    expect(images).toHaveLength(5);
    for (const node of body.querySelectorAll("*")) {
      expect({ tag: node.tagName, known: ELEMENTS.has(node.tagName) }).toEqual({
        tag: node.tagName,
        known: true,
      });
      for (const name of node.getAttributeNames()) {
        if (node.tagName === "IMG") expect(["src", "alt", "class"]).toContain(name);
        else
          expect({ tag: node.tagName, name, ok: OTHER_ATTRIBUTES.has(name) }).toEqual({
            tag: node.tagName,
            name,
            ok: true,
          });
      }
    }
    for (const img of images) {
      expect(img.getAttribute("src")).toMatch(
        /^data:image\/(png|jpeg|gif|webp);base64,[A-Za-z0-9+/]+=*$/,
      );
      expect(img.getAttribute("class")).toBe("as-doc-img");
    }
    expect(body.textContent).toContain("Picture not shown: web (http://sink.test/p.png)");
    expect(body.textContent).toContain("<img src=x onerror=alert(1)>");
    expect(body.querySelectorAll("img[src^='http'], img[onerror], [style], [srcset]")).toHaveLength(
      0,
    );
    // And the view's own dialog holds nothing that fetches.
    expect(
      doc.querySelectorAll(
        "iframe, object, embed, form, style, script, video, audio, source, link",
      ),
    ).toHaveLength(0);
  });
});
