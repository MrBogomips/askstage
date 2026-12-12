import { afterAll, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import { DOCS_URL } from "@askstage/contract";
import { Window } from "happy-dom";
import { HEADER_MARKUP } from "../src/shell/header-markup.ts";
import { drawKeyHints } from "../src/shell/key-hints.ts";
import { Shortcuts } from "../src/shell/shortcuts.ts";
import { queueDialogClose } from "./queued-close.ts";

// The header's key hint and the list of keys (EXPERIENCE.md, section 1, "Header", and "Help and the
// legend"; Issue #228).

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
const later = () => new Promise<void>((done) => setTimeout(done, 0));

beforeEach(() => {
  doc.body.innerHTML = `<div data-shell="root">${HEADER_MARKUP}</div>`;
});

describe("the key hint on Review and send", () => {
  test("a chip, a tooltip of two lines with their keys and aria-keyshortcuts, for a Mac and for the rest", () => {
    drawKeyHints(true);
    const button = part("send-all");
    expect(part("send-chip").textContent).toBe("⌘↵");
    expect(button.getAttribute("aria-keyshortcuts")).toBe("Meta+Enter");
    expect(button.getAttribute("aria-describedby")).toBe(part("send-tip").id);
    expect([...part("send-tip").children].map((line) => line.textContent)).toEqual([
      "Open the review ⌘↵",
      "Send without the review ⌘⇧↵",
    ]);
    drawKeyHints(false);
    expect(part("send-chip").textContent).toBe("Ctrl+Enter");
    expect(button.getAttribute("aria-keyshortcuts")).toBe("Control+Enter");
    expect(part("send-tip").textContent).toContain("Ctrl+Shift+Enter");
    // The button's name is its label alone: not the chip, not the tooltip.
    expect(button.getAttribute("aria-labelledby")).toBe("as-send-label");
    expect(part("send-all").querySelector(".as-btn-label")?.id).toBe("as-send-label");
    expect(part("send-chip").getAttribute("aria-hidden")).toBe("true");
  });
});

describe("the list of keys", () => {
  test("opens at its title, in the groups of the document, and Escape gives the focus back to the opener", async () => {
    let told = 0;
    const opener = doc.createElement("button");
    doc.body.append(opener);
    new Shortcuts({ mac: false, overlayClosed: () => void told++ }).open(opener);
    const dialog = part("keys") as HTMLDialogElement;
    expect(dialog.open).toBe(true);
    expect(dialog.getAttribute("aria-labelledby")).toBe("as-keys-title");
    expect([...dialog.querySelectorAll(".as-keys-heading")].map((h) => h.textContent)).toEqual([
      "Move",
      "Panels",
      "Answer & send",
      "Agent",
      "Help",
    ]);
    const rows = [...dialog.querySelectorAll(".as-keys-row")].map((row) =>
      row.textContent?.replace(/\s+/g, " "),
    );
    expect(rows).toContain("Next questionJCtrl+Alt+↓");
    expect(rows).toContain("Send without the reviewCtrl+Shift+Enter");
    expect(rows).toContain("Question 1–91…9");
    const docs = part("keys-docs") as HTMLAnchorElement;
    expect(docs.getAttribute("href")).toBe(DOCS_URL);
    expect(docs.getAttribute("rel")).toBe("noopener noreferrer");
    dialog.dispatchEvent(new window.Event("cancel") as unknown as Event);
    dialog.close();
    await later();
    expect(told).toBe(1);
    expect(doc.activeElement).toBe(opener);
  });
});
