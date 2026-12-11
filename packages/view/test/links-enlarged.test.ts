import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import type { BoardDocument, BoardLink } from "@askstage/contract";
import { Window } from "happy-dom";
import { Links } from "../src/shell/links/index.ts";
import { queueDialogClose } from "./queued-close.ts";

// The enlarged view (Issue #197; EXPERIENCE.md, "Links", 7): the pane's file in a modal of its own,
// the same head, place and controls; Esc, the shrink control or Close bring it back and give the
// focus to the control that opened it; under 700 px, where the view is a dialog, there is no control.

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
let overlays: number;
const SOURCE = "const a = 1;\nconst b = 2;\nconst c = 3;\n";

beforeEach(() => {
  doc.body.innerHTML =
    '<button data-shell="links-open" type="button" hidden><span class="as-links-count"></span></button><button id="cite" data-action="cite" data-key="4" type="button">cite</button><aside data-shell="ref" class="as-ref" hidden></aside>';
  wide = true;
  overlays = 0;
  links = new Links({
    open: async () => ({ type: "done", version: "1.8", id: 1 }) as never,
    overlayClosed: () => void overlays++,
    said: () => undefined,
    replaced: () => undefined,
    network: () => false,
    pane: {
      element: () => one('[data-shell="ref"]'),
      wide: () => wide,
      changed: () => undefined,
    },
    clock: {
      now: () => 0,
      after: (_ms, run) => {
        run();
        return () => undefined;
      },
    },
    picture: () => new Promise(() => undefined),
    read: async (key) => ({ type: "document", version: "1.8", id: 1, key, text: SOURCE }) as never,
  });
  links.render(board, ["q1"]);
});

afterEach(() => {
  links.view.shut();
  links.dialog.dismiss();
});

const pane = () => one('[data-shell="ref"]');
const big = () => doc.querySelector<HTMLDialogElement>('[data-shell="links-doc-big"]');
const enlarge = () => one<HTMLButtonElement>('[data-action="enlarge"]');

describe("the enlarged view", () => {
  test("opens the pane's file in a modal with its head and place, and Esc, the shrink control and Close bring it back, the focus on the control", async () => {
    links.view.open(code, { lines: { from: 2, to: 2 } });
    await later();
    expect(enlarge().getAttribute("aria-label")).toBe("Enlarge the view");
    const body = one(".as-doc-body");
    body.scrollTop = 7;
    const before = overlays;
    enlarge().click();
    // The head, the body and the bar moved into the modal; the pane keeps its place, empty.
    expect(big()?.open).toBe(true);
    expect(big()?.contains(one(".as-doc-head"))).toBe(true);
    expect(big()?.contains(body)).toBe(true);
    expect(pane().contains(body)).toBe(false);
    expect(body.scrollTop).toBe(7);
    expect(big()?.querySelectorAll(".as-code [data-hit]")).toHaveLength(1);
    expect(one(".as-doc-title").textContent).toBe("Retry");
    expect(enlarge().getAttribute("aria-label")).toBe("Back to the side view");
    // The modal covers the board: the holds on the answers start again.
    expect(overlays).toBeGreaterThan(before);
    expect(links.view.isOpen).toBe(true);

    // Escape: the browser's close is refused and the view brings itself back.
    const cancel = new window.Event("cancel", { cancelable: true });
    big()?.dispatchEvent(cancel as unknown as Event);
    expect(cancel.defaultPrevented).toBe(true);
    expect(big()?.open).toBe(false);
    expect(pane().contains(body)).toBe(true);
    expect(pane().contains(one(".as-doc-head"))).toBe(true);
    expect(doc.activeElement).toBe(enlarge());
    expect(links.view.isOpen).toBe(true);

    // The shrink control and Close do the same; Close does not end the view.
    enlarge().click();
    expect(big()?.open).toBe(true);
    enlarge().click();
    expect(big()?.open).toBe(false);
    enlarge().click();
    one('[data-shell="links-doc-close"]').click();
    expect(big()?.open).toBe(false);
    expect(links.view.isOpen).toBe(true);
    expect(doc.activeElement).toBe(enlarge());
    // The pane's own Close ends the view.
    one('[data-shell="links-doc-close"]').click();
    expect(links.view.isOpen).toBe(false);
  });

  test("works for a Markdown file too, and the view closing from outside takes it away", async () => {
    links.view.open(notes, {});
    await later();
    enlarge().click();
    expect(big()?.open).toBe(true);
    links.view.shut();
    expect(big()?.open).toBe(false);
    expect(links.view.isOpen).toBe(false);
    expect(pane().hidden).toBe(true);
  });

  test("is not made where the view is already a dialog", async () => {
    wide = false;
    links.view.open(code, {});
    await later();
    expect(doc.querySelector('[data-action="enlarge"]')).toBeNull();
  });

  test("the window narrowing below 700 px while it is enlarged brings the view to the dialog", async () => {
    links.view.open(code, {});
    await later();
    enlarge().click();
    wide = false;
    links.view.widthChanged();
    expect(big()?.open).toBe(false);
    expect(doc.querySelector<HTMLDialogElement>('[data-shell="links-doc"]')?.open).toBe(true);
    expect(doc.querySelector('[data-action="enlarge"]')).toBeNull();
  });
});
