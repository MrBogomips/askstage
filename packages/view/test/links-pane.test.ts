import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import type { BoardDocument, BoardLink } from "@askstage/contract";
import { Window } from "happy-dom";
import { Links } from "../src/shell/links/index.ts";
import { queueDialogClose } from "./queued-close.ts";

// The reference pane (Issue #163; EXPERIENCE.md, "Layout" and "Links"): from 700 px wide the view
// is an `aside` beside the question and the Links dialog goes for it; under 700 px it is the dialog.
// What the pane keeps from the dialog: the board is told of each close (the holds start again), and
// the focus goes back to what opened it. It is not modal.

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
const board: BoardDocument = {
  askId: "a",
  title: "t",
  agentName: "agent",
  questions: [{ id: "q1", wording: 1, title: "One", links: [code, notes] }],
  pages: [],
};

let links: Links;
let wide: boolean;
let changes: boolean[];
let overlays: number;
const SOURCE = "const a = 1;\nconst b = 2;\nconst c = 3;\n";

beforeEach(() => {
  doc.body.innerHTML =
    '<button data-shell="links-open" type="button" hidden><span class="as-links-count"></span></button><button id="cite" data-action="cite" data-key="4" type="button">cite</button><aside data-shell="ref" class="as-ref" hidden></aside>';
  wide = true;
  changes = [];
  overlays = 0;
  links = new Links({
    open: async () => ({ type: "done", version: "1.7", id: 1 }) as never,
    overlayClosed: () => void overlays++,
    said: () => undefined,
    replaced: () => undefined,
    network: () => false,
    pane: {
      element: () => one('[data-shell="ref"]'),
      wide: () => wide,
      changed: (open) => void changes.push(open),
    },
    clock: {
      now: () => 0,
      after: (_ms, run) => {
        run();
        return () => undefined;
      },
    },
    picture: () => new Promise(() => undefined),
    read: async (key) => ({ type: "document", version: "1.7", id: 1, key, text: SOURCE }) as never,
  });
  links.render(board, ["q1"]);
});

// A view left open would hear the next test's keys: each test closes its own.
afterEach(() => {
  links.view.shut();
  links.dialog.dismiss();
});

const pane = () => one('[data-shell="ref"]');
const dialog = () => doc.querySelector<HTMLDialogElement>('[data-shell="links-doc"]');

describe("the pane", () => {
  test("a citation with lines opens the view in the pane, beside, marked, the page left usable", async () => {
    one("#cite").focus();
    links.view.open(code, { lines: { from: 2, to: 2 } });
    await later();
    expect(links.view.inPane).toBe(true);
    expect(pane().hidden).toBe(false);
    expect(dialog()?.open ?? false).toBe(false);
    expect(changes).toEqual([true]);
    // The holds on the answers start again for the layout change, as for an overlay.
    expect(overlays).toBe(1);
    expect(pane().querySelector(".as-doc-title")?.textContent).toBe("Retry");
    expect(pane().querySelector(".as-doc-file")?.textContent).toBe("src/retry.ts:2");
    expect(pane().querySelectorAll(".as-code [data-hit]")).toHaveLength(1);
    expect(pane().querySelector('[data-action="open"]')).toBeNull();
  });

  test("Close and Escape in the pane close it, tell the board and give the focus to the citation", async () => {
    one("#cite").focus();
    links.view.open(code, {});
    await later();
    one('[data-shell="links-doc-close"]').click();
    expect(links.view.isOpen).toBe(false);
    expect(pane().hidden).toBe(true);
    expect(changes).toEqual([true, false]);
    expect(overlays).toBe(2);
    expect(doc.activeElement).toBe(one("#cite"));
    // Escape with the focus in the pane.
    links.view.open(code, {});
    await later();
    one(".as-doc-title").dispatchEvent(
      new window.KeyboardEvent("keydown", { key: "Escape", bubbles: true }) as unknown as Event,
    );
    expect(links.view.isOpen).toBe(false);
    expect(doc.activeElement).toBe(one("#cite"));
  });

  test("a second citation, with the pane open, shows its link in place; Close returns to that citation", async () => {
    doc.body.insertAdjacentHTML(
      "beforeend",
      '<button id="cite2" data-action="cite" data-key="5" type="button">cite</button>',
    );
    one("#cite").focus();
    links.view.open(code, {});
    await later();
    expect(pane().querySelector(".as-doc-title")?.textContent).toBe("Retry");
    one("#cite2").focus();
    links.view.open(notes, {});
    await later();
    expect(pane().querySelector(".as-doc-title")?.textContent).toBe("Notes");
    expect(pane().querySelector(".as-doc-file")?.textContent).toBe("docs/notes.md");
    // The pane stayed open: no second layout change, no second start of the holds.
    expect(changes).toEqual([true]);
    expect(overlays).toBe(1);
    one('[data-shell="links-doc-close"]').click();
    expect(doc.activeElement).toBe(one("#cite2"));
  });

  test("an Escape with the focus outside the pane closes nothing: the question beside it is typed in", async () => {
    links.view.open(code, {});
    await later();
    one("#cite").dispatchEvent(
      new window.KeyboardEvent("keydown", { key: "Escape", bubbles: true }) as unknown as Event,
    );
    expect(links.view.isOpen).toBe(true);
  });

  test("a citation whose control was drawn again is found by its link when Close returns the focus", async () => {
    one("#cite").focus();
    links.view.open(code, {});
    await later();
    one("#cite").remove();
    doc.body.append(Object.assign(doc.createElement("button"), { id: "again", type: "button" }));
    one("#again").setAttribute("data-action", "cite");
    one("#again").setAttribute("data-key", "4");
    one('[data-shell="links-doc-close"]').click();
    expect(doc.activeElement).toBe(one("#again"));
  });

  test("under 700 px wide it is the dialog, over the Links dialog as before", async () => {
    wide = false;
    links.view.open(code, {});
    await later();
    expect(links.view.inPane).toBe(false);
    expect(dialog()?.open).toBe(true);
    expect(pane().hidden).toBe(true);
    expect(changes).toEqual([]);
  });

  test("the window crossing 700 px moves the open view between the pane and the dialog", async () => {
    links.view.open(code, {});
    await later();
    wide = false;
    links.view.widthChanged();
    await later();
    expect(links.view.inPane).toBe(false);
    expect(dialog()?.open).toBe(true);
    expect(dialog()?.querySelector(".as-doc-body")?.textContent).toContain("const a");
    expect(changes).toEqual([true, false]);
    wide = true;
    links.view.widthChanged();
    await later();
    expect(links.view.inPane).toBe(true);
    expect(dialog()?.open ?? false).toBe(false);
    // The dialog's own close, which comes later, was not a close of the view.
    expect(links.view.isOpen).toBe(true);
  });

  test("a board that ended or lost its links closes the pane and tells the board", async () => {
    links.view.open(code, {});
    await later();
    links.render({ ...board, questions: [{ id: "q1", wording: 1, title: "One" }] }, ["q1"]);
    expect(links.view.isOpen).toBe(false);
    expect(changes).toEqual([true, false]);
  });
});

describe("from the Links list", () => {
  test("Read here goes to the pane, the dialog goes for it, and Links n or Close bring the list back at that link", async () => {
    one('[data-shell="links-open"]').click();
    expect(links.dialog.isOpen).toBe(true);
    const row = doc.querySelector(`[data-key="${code.key}"] [data-action="read"]`) as HTMLElement;
    row.click();
    await later();
    expect(links.dialog.isOpen).toBe(false);
    expect(links.view.inPane).toBe(true);
    const back = pane().querySelector<HTMLButtonElement>('[data-action="links"]');
    expect(back?.hidden).toBe(false);
    expect(back?.textContent).toBe("Links 2");
    back?.click();
    await later();
    expect(links.view.isOpen).toBe(false);
    expect(links.dialog.isOpen).toBe(true);
    expect(doc.activeElement?.getAttribute("data-action")).toBe("read");
    expect(doc.activeElement?.closest("[data-key]")?.getAttribute("data-key")).toBe("4");
    // Close in the pane does the same.
    doc.querySelector<HTMLElement>(`[data-key="${notes.key}"] [data-action="read"]`)?.click();
    await later();
    one('[data-shell="links-doc-close"]').click();
    await later();
    expect(links.dialog.isOpen).toBe(true);
    expect(doc.activeElement?.closest("[data-key]")?.getAttribute("data-key")).toBe("5");
  });

  test("a view opened from a citation shows Links n, but not in the dialog", async () => {
    links.view.open(code, {});
    await later();
    expect(pane().querySelector<HTMLElement>('[data-action="links"]')?.hidden).toBe(false);
    wide = false;
    links.view.widthChanged();
    await later();
    expect(dialog()?.querySelector<HTMLElement>('[data-action="links"]')?.hidden).toBe(true);
  });
});
