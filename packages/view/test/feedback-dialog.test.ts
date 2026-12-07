import { afterAll, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import { Window } from "happy-dom";
import { NotATab } from "../src/shell/feedback/capture.ts";
import { FeedbackDialog } from "../src/shell/feedback/dialog.ts";
import { FEEDBACK_MARKUP } from "../src/shell/feedback/markup.ts";

// The feedback dialog's tell of its close (threat model, T-4, Rules): the board hears of every close
// of every opening once, in the same task as the click or the key, also after a Capture, which closes
// the dialog and opens it again.

const window = new Window();
const globals = globalThis as unknown as Record<string, unknown>;
beforeAll(() => {
  globals.document = window.document;
  globals.window = window;
  globals.isSecureContext = false;
});
afterAll(() => {
  for (const name of ["document", "window", "isSecureContext"]) delete globals[name];
});

const doc = window.document as unknown as Document;
const part = (name: string) => doc.querySelector(`[data-shell="${name}"]`) as HTMLElement;
const dialog = () => part("feedback") as HTMLDialogElement;

const BODY = "## What happened\nSend hid.\n\n## Session\n2 questions.\n\n## Pictures\nNone.\n";
const DRAFT = { rev: 1, kind: "bug", title: "[bug] Send hides", body: BODY } as const;

let told: number;
let take: () => Promise<void>;

beforeEach(() => {
  doc.body.innerHTML = `<div data-shell="root"></div>${FEEDBACK_MARKUP}`;
  told = 0;
  take = () => Promise.resolve();
  const feedback = new FeedbackDialog({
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

  test("the close the Capture itself caused tells nothing: the board is not covered while the browser asks", async () => {
    take = () => new Promise(() => undefined);
    await capture();
    expect(dialog().open).toBe(false);
    expect(told).toBe(0);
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
