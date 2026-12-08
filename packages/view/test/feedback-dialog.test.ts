import { afterAll, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import { MEDIA_FOLDER } from "@askstage/contract";
import { Window } from "happy-dom";
import { NotATab } from "../src/shell/feedback/capture.ts";
import { FeedbackDialog } from "../src/shell/feedback/dialog.ts";
import { FEEDBACK_MARKUP } from "../src/shell/feedback/markup.ts";
import { queueDialogClose } from "./queued-close.ts";

// The feedback dialog's tell of its close (threat model, T-4, Rules): the board hears of every close
// of every opening once, in the same task as the click or the key, also after a Capture, which closes
// the dialog and opens it again.

const window = new Window();
const globals = globalThis as unknown as Record<string, unknown>;
// The process's own fetch: the tests replace it, and the suites that run after need it back.
const realFetch = globals.fetch;
let restoreClose: () => void;
beforeAll(() => {
  // A browser queues the dialog's `close` event: only a tell at the click or the key passes.
  restoreClose = queueDialogClose(window);
  globals.document = window.document;
  globals.window = window;
  globals.isSecureContext = false;
  globals.location = { origin: "http://127.0.0.1:4317", hostname: "127.0.0.1" };
});
afterAll(() => {
  restoreClose();
  for (const name of ["document", "window", "isSecureContext", "location", "sessionStorage"]) {
    delete globals[name];
  }
  globals.fetch = realFetch;
});

const doc = window.document as unknown as Document;
const part = (name: string) => doc.querySelector(`[data-shell="${name}"]`) as HTMLElement;
const dialog = () => part("feedback") as HTMLDialogElement;

const BODY = "## What happened\nSend hid.\n\n## Session\n2 questions.\n\n## Pictures\nNone.\n";
const DRAFT = { rev: 1, kind: "bug", title: "[bug] Send hides", body: BODY } as const;

let told: number;
let take: () => Promise<void>;
let feedback: FeedbackDialog;
let opened: string[];

beforeEach(() => {
  doc.body.innerHTML = `<div data-shell="root"></div>${FEEDBACK_MARKUP}`;
  told = 0;
  take = () => Promise.resolve();
  opened = [];
  (window as unknown as { open: unknown }).open = (address: string) => void opened.push(address);
  feedback = new FeedbackDialog({
    askId: "ask-1",
    token: "t".repeat(22),
    overlayClosed: () => {
      told += 1;
    },
    take: () => take(),
  });
  feedback.heard(DRAFT);
});

const flush = () => new Promise((done) => setTimeout(done, 0));

/** Escape on a modal dialog: the `cancel` event, then the dialog closes. */
const pressEscape = () => {
  dialog().dispatchEvent(new window.Event("cancel", { cancelable: true }) as unknown as Event);
  dialog().close();
};

const capture = async () => {
  part("capture").click();
  await flush();
};

describe("one opening, one tell", () => {
  test("its Close tells the board once, in the click", () => {
    expect(dialog().open).toBe(true);
    part("feedback-close").click();
    expect(told).toBe(1);
  });

  test("Escape tells the board once, in the cancel", () => {
    pressEscape();
    expect(told).toBe(1);
  });
});

describe("after a Capture the dialog is open again and tells its next close", () => {
  const branches: [string, () => Promise<void>][] = [
    ["resolved", () => Promise.resolve()],
    ["refused", () => Promise.reject(new DOMException("refused", "NotAllowedError"))],
    ["not a tab", () => Promise.reject(new NotATab("shared a screen, not a tab"))],
  ];
  for (const [branch, outcome] of branches) {
    test(`the share ${branch}: Close tells once`, async () => {
      take = outcome;
      await capture();
      expect(dialog().open).toBe(true);
      const before = told;
      part("feedback-close").click();
      expect(told).toBe(before + 1);
    });

    test(`the share ${branch}: Escape tells once`, async () => {
      take = outcome;
      await capture();
      const before = told;
      pressEscape();
      expect(told).toBe(before + 1);
    });
  }

  test("a second Capture, and a Close after it, tell once more", async () => {
    await capture();
    await capture();
    const before = told;
    part("feedback-close").click();
    expect(told).toBe(before + 1);
  });

  test("the close the Capture itself caused tells once: the answers bar is uncovered until the dialog shows again", async () => {
    take = () => new Promise(() => undefined);
    await capture();
    expect(dialog().open).toBe(false);
    expect(told).toBe(1);
  });

  test("a close event that arrives after the dialog opened again belongs to the earlier opening and tells nothing", async () => {
    await capture();
    const before = told;
    dialog().dispatchEvent(new window.Event("close") as unknown as Event);
    expect(dialog().open).toBe(true);
    expect(told).toBe(before);
    part("feedback-close").click();
    expect(told).toBe(before + 1);
  });
});

describe("the rest of the dialog the tell sits in", () => {
  const field = (name: string) => part(name) as HTMLInputElement;

  test("a draft heard again, or none, changes nothing; the first draft fills the fields and opens it", () => {
    expect(feedback.hasDraft).toBe(true);
    expect(field("feedback-title").value).toBe("[bug] Send hides");
    expect(dialog().open).toBe(true);
    field("feedback-title").value = "[bug] Mine";
    part("feedback-title").dispatchEvent(new window.Event("input") as unknown as Event);
    part("feedback-close").click();
    feedback.heard(undefined);
    feedback.heard(DRAFT);
    expect(feedback.hasDraft).toBe(true);
    expect(field("feedback-title").value).toBe("[bug] Mine");
    expect(part("feedback-newer").hidden).toBe(true);
    expect(dialog().open).toBe(false);
  });

  test("a new draft after edits is offered, not forced, and 'Use the new draft' fills it", () => {
    field("feedback-title").value = "[bug] Mine";
    part("feedback-title").dispatchEvent(new window.Event("input") as unknown as Event);
    part("feedback-close").click();
    feedback.heard({ ...DRAFT, rev: 2, title: "[bug] Second" });
    expect(part("feedback-newer").hidden).toBe(false);
    expect(field("feedback-title").value).toBe("[bug] Mine");
    part("feedback-use-newer").click();
    expect(field("feedback-title").value).toBe("[bug] Second");
    expect(part("feedback-newer").hidden).toBe(true);
  });

  test("a draft seen before a reload is held and does not open the dialog", () => {
    part("feedback-close").click();
    sessionStorageSeen(1);
    doc.body.innerHTML = `<div data-shell="root"></div>${FEEDBACK_MARKUP}`;
    const later = new FeedbackDialog({ askId: "ask-1", token: "t", overlayClosed: () => {} });
    later.heard(DRAFT);
    expect(later.hasDraft).toBe(true);
    expect(dialog().open).toBe(false);
    delete globals.sessionStorage;
  });

  test("Continue opens GitHub's form at once, or says why it did not", () => {
    part("feedback-continue").click();
    expect(opened).toHaveLength(1);
    expect(opened[0]).toContain("github.com");
    field("feedback-title").value = "  ";
    part("feedback-continue").click();
    expect(opened).toHaveLength(1);
    expect(part("feedback-note").textContent).toBe("Not opened: the title is empty.");
  });

  test("a kept picture is saved once, in the project, after Continue; Remove says where it went", async () => {
    const calls: string[] = [];
    globals.fetch = async (address: string) => {
      calls.push(address);
      return { ok: true, status: 200, json: async () => ({ path: `${MEDIA_FOLDER}/shot-1.png` }) };
    };
    (part("shot-preview") as unknown as { toBlob: unknown }).toBlob = (done: (b: Blob) => void) =>
      done(new Blob(["png"]));
    await capture();
    expect(part("shot-preview").hidden).toBe(false);
    expect(part("capture").textContent).toBe("Capture again");
    part("shot-zoom").click();
    expect(part("shot-zoom").getAttribute("aria-pressed")).toBe("true");
    part("feedback-continue").click();
    part("feedback-continue").click();
    await flush();
    await flush();
    expect(calls).toHaveLength(1);
    expect(part("feedback-saved").textContent).toContain(`${MEDIA_FOLDER}/shot-1.png`);
    part("shot-remove").click();
    expect(part("shot-preview").hidden).toBe(true);
    expect(part("feedback-saved").textContent).toContain("delete it there");
  });

  test("a save the session refuses, or cannot be reached for, is said", async () => {
    (part("shot-preview") as unknown as { toBlob: unknown }).toBlob = (done: (b: Blob) => void) =>
      done(new Blob(["png"]));
    await capture();
    globals.fetch = async () => ({ ok: false, status: 413, json: async () => ({}) });
    part("feedback-continue").click();
    await flush();
    await flush();
    expect(part("feedback-saved").textContent).toContain("it is over 8 MiB");
    globals.fetch = async () => {
      throw new Error("down");
    };
    part("feedback-continue").click();
    await flush();
    await flush();
    expect(part("feedback-saved").textContent).toContain("could not be reached");
  });

  test("a refused share says so in the dialog, and a window or the screen says why that is not kept", async () => {
    take = () => Promise.reject(new DOMException("refused", "NotAllowedError"));
    await capture();
    expect(part("feedback-note").textContent).toContain("refused or stopped");
    take = () => Promise.reject(new NotATab("a screen"));
    await capture();
    expect(part("feedback-note").textContent).toContain("share this tab");
  });
});

function sessionStorageSeen(rev: number): void {
  const store = new Map<string, string>([["askstage:feedback-seen:ask-1", String(rev)]]);
  globals.sessionStorage = {
    getItem: (key: string) => store.get(key) ?? null,
    setItem: (key: string, value: string) => void store.set(key, value),
  };
}
