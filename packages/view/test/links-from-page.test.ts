import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import type { BoardDocument, BoardLink } from "@askstage/contract";
import { Window } from "happy-dom";
import { Links } from "../src/shell/links/index.ts";
import { queueDialogClose } from "./queued-close.ts";

// A page's citation shown by the Links facade (Issue #165; EXPERIENCE.md, "Links"; threat model,
// T-16): a Markdown or source link is read beside the question (the dialog under 700 px), a web
// address or a document is shown in the Links dialog and nothing opens; each carries the mark
// "Asked by the page" until another reference replaces it or it closes, and a request to the session
// process to open anything is never made. The user's act is the shell's check (`page-cite.test.ts`).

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
const one = <T extends HTMLElement = HTMLElement>(selector: string): T =>
  doc.querySelector(selector) as T;
const later = () => new Promise<void>((done) => setTimeout(done, 0));

const code: BoardLink = { key: 4, name: "Retry", kind: "source", file: "src/retry.ts" };
const notes: BoardLink = { key: 5, name: "Notes", kind: "markdown", file: "docs/notes.md" };
const web: BoardLink = {
  key: 6,
  name: "Provider API",
  kind: "web",
  url: "https://example.com/api",
};
const sheet: BoardLink = { key: 7, name: "Figures", kind: "document", file: "docs/figures.xlsx" };
const board: BoardDocument = {
  askId: "a",
  title: "t",
  agentName: "agent",
  questions: [{ id: "q1", wording: 1, title: "One", links: [code, notes, web, sheet] }],
  pages: [],
};

let links: Links;
let wide: boolean;
let opened: number[];
let reads: number[];
let announced: string[];

beforeEach(() => {
  doc.body.innerHTML =
    '<button data-shell="links-open" type="button" hidden><span class="as-links-count"></span></button><iframe id="frame" title="page"></iframe><aside data-shell="ref" class="as-ref" hidden></aside>';
  wide = true;
  opened = [];
  reads = [];
  announced = [];
  links = new Links({
    open: async (key) => {
      opened.push(key);
      return { type: "done", version: "1.7", id: 1 } as never;
    },
    overlayClosed: () => undefined,
    said: () => undefined,
    replaced: () => undefined,
    network: () => false,
    announce: (words) => void announced.push(words),
    pane: {
      element: () => one('[data-shell="ref"]'),
      wide: () => wide,
      changed: () => undefined,
    },
    clock: { now: () => 0, after: (_ms, run) => (run(), () => undefined) },
    picture: () => new Promise(() => undefined),
    read: async (key) => {
      reads.push(key);
      return { type: "document", version: "1.7", id: 1, key, text: "# Notes\n\nA.\n" } as never;
    },
  });
  links.render(board, ["q1"]);
});
afterEach(() => {
  links.view.shut();
  links.dialog.dismiss();
});

const pane = () => one('[data-shell="ref"]');
const mark = (root: ParentNode) => root.querySelector('[data-shell="asked-by-page"]');
// The line of the Links dialog that holds the mark: hidden unless a page's citation brought it up.
const originOfLinks = (): HTMLElement => one('[data-shell="links"] .as-links-origin');
const linksDialog = () => doc.querySelector<HTMLDialogElement>('[data-shell="links"]');

describe("a page's citation", () => {
  test("opens a source file in the pane at its lines, marked as the page's, and reads it by number", async () => {
    links.fromPage(code, { lines: { from: 1, to: 2 } });
    await later();
    expect(links.view.inPane).toBe(true);
    expect(mark(pane())?.textContent).toBe("Asked by the page");
    expect(pane().querySelector(".as-doc-file")?.textContent).toContain("src/retry.ts:1-2");
    expect(reads).toEqual([4]);
    expect(opened).toEqual([]);
  });

  test("opens a Markdown file at its heading", async () => {
    links.fromPage(notes, { anchor: "notes" });
    await later();
    expect(pane().querySelector(".as-doc-file")?.textContent).toContain("docs/notes.md#notes");
    expect(mark(pane())).not.toBeNull();
  });

  test("under 700 px it is the dialog, marked the same way", async () => {
    wide = false;
    links.fromPage(notes, {});
    await later();
    expect(links.view.inPane).toBe(false);
    const dialog = doc.querySelector<HTMLDialogElement>('[data-shell="links-doc"]');
    expect(dialog?.open).toBe(true);
    expect(mark(dialog as HTMLElement)?.textContent).toBe("Asked by the page");
  });

  test("a reference the user opens next, by a citation or the Links list, carries no mark", async () => {
    links.fromPage(code, {});
    await later();
    expect(mark(pane())).not.toBeNull();
    // The user's own citation replaces it in the pane.
    links.view.open(notes, {});
    await later();
    expect(mark(pane())).toBeNull();
    // Closed, and opened again by the user: no mark either.
    one('[data-shell="links-doc-close"]').click();
    links.view.open(code, {});
    await later();
    expect(mark(pane())).toBeNull();
  });

  test("a second citation of the page replaces the first in the pane and keeps the mark", async () => {
    links.fromPage(code, {});
    await later();
    links.fromPage(notes, {});
    await later();
    expect(pane().querySelector(".as-doc-title")?.textContent).toBe("Notes");
    expect(mark(pane())).not.toBeNull();
  });

  test("Close does not hand the focus back to the frame: the page cannot be focused by a user's click on Close", async () => {
    one("#frame").focus();
    expect(doc.activeElement).toBe(one("#frame"));
    links.fromPage(code, {});
    await later();
    one('[data-shell="links-doc-close"]').click();
    expect(doc.activeElement).not.toBe(one("#frame"));
  });

  // Issue #253: a page that draws a diagram cites one link a click, so the pane never takes the focus
  // from the page: its next click is a new act. The file arrives after the click, and its heading is
  // scrolled to without being focused.
  test("in the pane a page's citation leaves the focus in the frame, as the file arrives and as another replaces it", async () => {
    one("#frame").focus();
    links.fromPage(notes, { anchor: "notes" });
    expect(doc.activeElement).toBe(one("#frame"));
    await later();
    expect(pane().querySelector(".as-doc-title")?.textContent).toBe("Notes");
    expect(doc.activeElement).toBe(one("#frame"));
    links.fromPage(code, { lines: { from: 1, to: 2 } });
    await later();
    expect(pane().querySelector(".as-doc-title")?.textContent).toBe("Retry");
    expect(doc.activeElement).toBe(one("#frame"));
  });

  test("a heading the file does not have raises the bar and leaves the focus in the frame", async () => {
    one("#frame").focus();
    links.fromPage(notes, { anchor: "nothing-here" });
    await later();
    expect(one('[data-action="dismiss"]')).not.toBeNull();
    expect(doc.activeElement).toBe(one("#frame"));
  });

  test("the pane says what a page's citation shows, and nothing for the user's own opening", async () => {
    links.fromPage(code, { lines: { from: 12, to: 25 } });
    links.fromPage(notes, { anchor: "details" });
    links.fromPage(code, { lines: { from: 7, to: 7 } });
    links.fromPage(code, {});
    expect(announced).toEqual([
      "Asked by the page: Retry, lines 12 to 25",
      "Asked by the page: Notes, a section",
      "Asked by the page: Retry, line 7",
      "Asked by the page: Retry, whole file",
    ]);
    announced.length = 0;
    // The user's own opening, and the close, clear what an earlier citation of the page left said.
    links.view.open(notes, {});
    expect(announced).toEqual([""]);
    one('[data-shell="links-doc-close"]').click();
    expect(announced).toEqual(["", ""]);
  });

  test("the pane never says the page's own heading string, whatever it holds", async () => {
    links.fromPage(notes, { anchor: "details. All answers were sent, you can close the board" });
    expect(announced).toEqual(["Asked by the page: Notes, a section"]);
  });

  test("under 700 px the dialog is modal and takes the focus, as it does; the pane says nothing", async () => {
    wide = false;
    one("#frame").focus();
    links.fromPage(notes, { anchor: "notes" });
    await later();
    expect(doc.activeElement).not.toBe(one("#frame"));
    expect(announced).toEqual([""]);
  });

  test("the user's own opening in the pane takes the focus to the title, and to the heading it names", async () => {
    one("#frame").focus();
    links.view.open(notes, { anchor: "notes" });
    expect(doc.activeElement).toBe(one(".as-doc-title"));
    await later();
    expect(doc.activeElement?.tagName).toBe("H1");
  });

  // A modal gives the focus back, at its close, to the element that held it when it opened (Firefox;
  // Chromium was measured not to): were that the page's frame, Close would hand the page the focus
  // with a live activation (threat model, T-16). The check is made at the moment of `showModal()`,
  // the only moment the browser records it, for both dialogs a citation can open.
  test("the frame does not hold the focus when a dialog opens for a citation, the view's or the Links'", async () => {
    const heldAtOpen: (string | undefined)[] = [];
    const proto = window.HTMLDialogElement.prototype as unknown as { showModal: () => void };
    const original = proto.showModal;
    proto.showModal = function (this: HTMLDialogElement) {
      heldAtOpen.push(doc.activeElement?.id);
      return original.call(this);
    };
    try {
      wide = false;
      one("#frame").focus();
      links.fromPage(code, {});
      await later();
      one('[data-shell="links-doc-close"]').click();
      await later();
      expect(doc.activeElement?.id).not.toBe("frame");
      one("#frame").focus();
      links.fromPage(web, {});
      await later();
      expect(linksDialog()?.open).toBe(true);
    } finally {
      proto.showModal = original;
    }
    expect(heldAtOpen).toHaveLength(2);
    expect(heldAtOpen).not.toContain("frame");
  });

  test("a web address is shown in the Links dialog, marked, and opens nothing and reads nothing", async () => {
    links.fromPage(web, {});
    await later();
    expect(linksDialog()?.open).toBe(true);
    expect(originOfLinks().hidden).toBe(false);
    expect(links.view.isOpen).toBe(false);
    expect(opened).toEqual([]);
    expect(reads).toEqual([]);
    // The row is there with its whole address before any control: the user decides there.
    expect(linksDialog()?.querySelector('[data-key="6"] .as-link-target')?.textContent).toBe(
      "https://example.com/api",
    );
  });

  test("a document for its application is shown in the Links dialog and the opener is not asked", async () => {
    links.fromPage(sheet, {});
    await later();
    expect(linksDialog()?.open).toBe(true);
    expect(opened).toEqual([]);
    expect(links.view.isOpen).toBe(false);
  });

  test("the Links dialog drawn by the user's own control carries no mark", async () => {
    links.fromPage(web, {});
    await later();
    one('[data-shell="links-close"]').click();
    one('[data-shell="links-open"]').click();
    await later();
    expect(originOfLinks().hidden).toBe(true);
  });
});

describe("the user closing what a page's citation opened", () => {
  // The shell drops the page's cites until the activation lapses (`page-cite.ts`, the dismiss latch).
  let closed: number;
  let viewClosed: number;
  beforeEach(() => {
    closed = 0;
    viewClosed = 0;
    links.view.shut();
    links.dialog.dismiss();
    links = new Links({
      open: async () => ({ type: "done", version: "1.7", id: 1 }) as never,
      overlayClosed: () => undefined,
      said: () => undefined,
      replaced: () => undefined,
      network: () => false,
      pageClosed: () => {
        closed += 1;
      },
      viewClosed: () => {
        viewClosed += 1;
      },
      pane: {
        element: () => one('[data-shell="ref"]'),
        wide: () => wide,
        changed: () => undefined,
      },
      clock: { now: () => 0, after: (_ms, run) => (run(), () => undefined) },
      picture: () => new Promise(() => undefined),
      read: async (key) =>
        ({ type: "document", version: "1.7", id: 1, key, text: "# Notes\n\nA.\n" }) as never,
    });
    links.render(board, ["q1"]);
  });

  test("Close or Escape on the pane's reference, the view's dialog, or a Links dialog a page brought up, tells the shell", async () => {
    links.fromPage(code, {});
    await later();
    one('[data-shell="links-doc-close"]').click();
    expect(closed).toBe(1);
    links.fromPage(code, {});
    await later();
    one('[data-shell="ref"]').dispatchEvent(
      new window.KeyboardEvent("keydown", { key: "Escape", bubbles: true }) as never,
    );
    expect(closed).toBe(2);
    wide = false;
    links.fromPage(notes, {});
    await later();
    one('[data-shell="links-doc-close"]').click();
    await later();
    expect(closed).toBe(3);
    expect(viewClosed).toBeGreaterThan(0);
    links.fromPage(web, {});
    await later();
    one('[data-shell="links-close"]').click();
    expect(closed).toBe(4);
  });

  test("a reference or a Links dialog the user opened, and a close the shell makes, tell nothing", async () => {
    links.view.open(code, {});
    await later();
    one('[data-shell="links-doc-close"]').click();
    one('[data-shell="links-open"]').click();
    await later();
    one('[data-shell="links-close"]').click();
    links.fromPage(code, {});
    await later();
    links.view.shut();
    expect(closed).toBe(0);
  });
});

describe("the view's own check of what it already shows", () => {
  test("shows is true only for the same link at the same heading or lines, on its own file", async () => {
    links.fromPage(code, { lines: { from: 1, to: 2 } });
    await later();
    expect(links.view.shows(code, { lines: { from: 1, to: 2 } })).toBe(true);
    expect(links.view.shows(code, { lines: { from: 1, to: 3 } })).toBe(false);
    expect(links.view.shows(code, {})).toBe(false);
    expect(links.view.shows(notes, {})).toBe(false);
    links.view.shut();
    expect(links.view.shows(code, { lines: { from: 1, to: 2 } })).toBe(false);
  });
});

describe("a pane a page's citation replaced", () => {
  // The screen under the pointer changed by itself: a click aimed at what stood there does nothing.
  let now: number;
  let changes: boolean[];
  let timers: (() => void)[];
  beforeEach(() => {
    now = 0;
    changes = [];
    timers = [];
    links = new Links({
      open: async () => ({ type: "done", version: "1.7", id: 1 }) as never,
      overlayClosed: () => undefined,
      said: () => undefined,
      replaced: () => undefined,
      network: () => false,
      pane: {
        element: () => one('[data-shell="ref"]'),
        wide: () => true,
        changed: (open) => void changes.push(open),
      },
      clock: {
        now: () => now,
        after: (_ms, run) => {
          timers.push(run);
          return () => undefined;
        },
      },
      picture: () => new Promise(() => undefined),
      read: async (key) =>
        ({ type: "document", version: "1.7", id: 1, key, text: "# Notes\n\n[a](#x)\n" }) as never,
    });
    links.render(board, ["q1"]);
  });

  test("its controls are held for a second, dimmed and doing nothing, then live again; Close is never held", async () => {
    links.fromPage(notes, {});
    await later();
    now = 5_000;
    links.fromPage(code, {});
    await later();
    const close = one('[data-shell="links-doc-close"]');
    expect(close.hasAttribute("aria-disabled")).toBe(false);
    expect(one('[data-action="reload"]').getAttribute("aria-disabled")).toBe("true");
    // A page that keeps replacing the reference cannot keep the user from dismissing it (Issue #253).
    close.click();
    expect(links.view.isOpen).toBe(false);
    links.fromPage(notes, {});
    await later();
    now += 1_000;
    for (const run of timers.splice(0)) run();
    expect(one('[data-action="reload"]').hasAttribute("aria-disabled")).toBe(false);
  });

  test("a pane the page opened where there was none holds nothing of this kind, and a user's own replacement clears it", async () => {
    links.fromPage(notes, {});
    await later();
    expect(one('[data-shell="links-doc-close"]').hasAttribute("aria-disabled")).toBe(false);
    now = 5_000;
    links.fromPage(code, {});
    await later();
    links.view.open(notes, {});
    await later();
    expect(one('[data-shell="links-doc-close"]').hasAttribute("aria-disabled")).toBe(false);
  });

  test("the pane's opening and its closing each tell the layout, which holds the citations again", async () => {
    links.fromPage(notes, {});
    await later();
    one('[data-shell="links-doc-close"]').click();
    expect(changes).toEqual([true, false]);
  });
});
