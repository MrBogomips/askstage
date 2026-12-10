import { afterAll, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import type { BoardDocument, BoardLink } from "@askstage/contract";
import { Window } from "happy-dom";
import { Links } from "../src/shell/links/index.ts";
import { queueDialogClose } from "./queued-close.ts";

// The links in the shell: the control in the page's head and the dialog it opens, kept in step with
// the board's document and the questions in view (EXPERIENCE.md, section 1 and "Links").

const window = new Window();
const globals = globalThis as unknown as { document?: unknown };
let restoreClose = (): void => undefined;
beforeAll(() => {
  restoreClose = queueDialogClose(window);
  globals.document = window.document;
});
afterAll(() => {
  restoreClose();
  delete globals.document;
});
const doc = window.document as unknown as Document;
const part = (name: string) => doc.querySelector(`[data-shell="${name}"]`) as HTMLElement;

const web = (key: number): BoardLink => ({
  key,
  name: `Web ${key}`,
  kind: "web",
  url: `https://example.com/${key}`,
});

const documentOf = (ask: BoardLink[], first: BoardLink[], second: BoardLink[]): BoardDocument => ({
  askId: "a",
  title: "t",
  agentName: "agent",
  questions: [
    { id: "q1", wording: 1, title: "One", links: first },
    { id: "q2", wording: 1, title: "Two", links: second },
  ],
  pages: [],
  links: ask,
});

let links: Links;
let overlays: number;
let reads: number[];
let answer: string;
beforeEach(() => {
  doc.body.innerHTML =
    '<button data-shell="links-open" type="button" hidden><svg></svg><span class="as-links-word">Links</span><span class="as-links-count"></span></button>';
  overlays = 0;
  reads = [];
  answer = "# Notes";
  links = new Links({
    open: async () => ({ type: "done", version: "1.3", id: 1 }) as never,
    overlayClosed: () => void overlays++,
    said: () => undefined,
    replaced: () => undefined,
    network: () => false,
    // These tests are not about the holds on the controls: none runs.
    clock: {
      now: () => 0,
      after: (_ms, run) => {
        run();
        return () => undefined;
      },
    },
    picture: () => new Promise(() => undefined),
    read: async (key) => {
      reads.push(key);
      return { type: "document", version: "1.3", id: 1, key, text: answer } as never;
    },
  });
});

describe("the control", () => {
  test("counts the links of the ask and of the questions in view, and hides at none", () => {
    const board = documentOf([web(9)], [web(1), web(2)], [web(3)]);
    links.render(board, ["q1"]);
    expect(part("links-open").hidden).toBe(false);
    expect(part("links-open").querySelector(".as-links-count")?.textContent).toBe("3");
    links.render(board, ["q1", "q2"]);
    expect(part("links-open").querySelector(".as-links-count")?.textContent).toBe("4");
    links.render(documentOf([], [], []), ["q1"]);
    expect(part("links-open").hidden).toBe(true);
  });

  test("opens the dialog on a click, and the dialog follows what is drawn after", () => {
    links.render(documentOf([web(9)], [web(1)], []), ["q1"]);
    part("links-open").click();
    expect(links.dialog.isOpen).toBe(true);
    expect(doc.querySelectorAll(".as-link")).toHaveLength(2);
    links.render(documentOf([web(9)], [], []), ["q1"]);
    expect(doc.querySelectorAll(".as-link")).toHaveLength(1);
    expect(doc.querySelector(".as-links-changed")?.hasAttribute("hidden")).toBe(false);
  });

  test("a board that ended has none: the control goes, the dialog closes and is told, and nothing draws it back", () => {
    const board = documentOf([web(9)], [web(1)], []);
    links.render(board, ["q1"]);
    part("links-open").click();
    links.ended();
    expect(part("links-open").hidden).toBe(true);
    expect(links.dialog.isOpen).toBe(false);
    expect(overlays).toBe(1);
    links.render(board, ["q1"]);
    expect(part("links-open").hidden).toBe(true);
  });
});

const note: BoardLink = { key: 4, name: "Notes", kind: "markdown", file: "docs/notes.md" };
const later = () => new Promise<void>((done) => setTimeout(done, 0));
const withNote = (): BoardDocument => documentOf([note], [web(1)], []);

describe("the Markdown view", () => {
  test("Read here opens it over the dialog, which stays open under it, and asks for that file", async () => {
    links.render(withNote(), ["q1"]);
    part("links-open").click();
    (doc.querySelector('[data-key="4"] [data-action="read"]') as HTMLElement).click();
    await later();
    expect(reads).toEqual([4]);
    expect(links.view.isOpen).toBe(true);
    expect(links.dialog.isOpen).toBe(true);
    expect(doc.querySelector(".as-doc-body h1")?.textContent).toBe("Notes");
  });

  test("Close brings the dialog back with the focus on that row's Read here, and tells the board", async () => {
    links.render(withNote(), ["q1"]);
    part("links-open").click();
    (doc.querySelector('[data-key="4"] [data-action="read"]') as HTMLElement).click();
    (doc.querySelector('[data-shell="links-doc-close"]') as HTMLElement).click();
    await later();
    expect(links.view.isOpen).toBe(false);
    expect(links.dialog.isOpen).toBe(true);
    expect(overlays).toBe(1);
    expect(doc.activeElement).toBe(doc.querySelector('[data-key="4"] [data-action="read"]'));
  });

  test("a board that ended closes the view and the dialog under it, and the board is told for each", async () => {
    links.render(withNote(), ["q1"]);
    part("links-open").click();
    (doc.querySelector('[data-key="4"] [data-action="read"]') as HTMLElement).click();
    links.ended();
    await later();
    expect(links.view.isOpen).toBe(false);
    expect(links.dialog.isOpen).toBe(false);
    expect(overlays).toBe(2);
  });

  test("links that drop to none close the view with the dialog", async () => {
    links.render(withNote(), ["q1"]);
    part("links-open").click();
    (doc.querySelector('[data-key="4"] [data-action="read"]') as HTMLElement).click();
    links.render(documentOf([], [], []), ["q1"]);
    await later();
    expect(links.view.isOpen).toBe(false);
    expect(links.dialog.isOpen).toBe(false);
  });

  test("links that change while the view is open leave it open; the dialog under it is drawn again when it closes", async () => {
    links.render(withNote(), ["q1"]);
    part("links-open").click();
    (doc.querySelector('[data-key="4"] [data-action="read"]') as HTMLElement).click();
    links.render(documentOf([], [web(1)], []), ["q1"]);
    expect(links.view.isOpen).toBe(true);
    (doc.querySelector('[data-shell="links-doc-close"]') as HTMLElement).click();
    await later();
    expect(links.dialog.isOpen).toBe(true);
    expect(doc.querySelectorAll(".as-link")).toHaveLength(1);
  });
});
