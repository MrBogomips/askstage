import { afterAll, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import { MEDIA_FOLDER } from "@askstage/contract";
import { Window } from "happy-dom";
import type { Reply } from "../src/shell/connection.ts";
import { say } from "../src/shell/dom.ts";
import { NotATab } from "../src/shell/feedback/capture.ts";
import { FeedbackDialog } from "../src/shell/feedback/dialog.ts";
import { FEEDBACK_MARKUP } from "../src/shell/feedback/markup.ts";
import type { HoldClock } from "../src/shell/links/hold.ts";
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
// The tests outside the hold's own describe press the control at once: their clock has no hold running.
const spent: HoldClock = {
  now: () => 0,
  after: (_ms, run) => {
    run();
    return () => undefined;
  },
};

let revealed: number[];
let revealReply: () => Promise<Reply>;

beforeEach(() => {
  doc.body.innerHTML = `<div data-shell="root"></div>${FEEDBACK_MARKUP}`;
  told = 0;
  take = () => Promise.resolve();
  opened = [];
  revealed = [];
  revealReply = async () => ({ type: "done" }) as Reply;
  (window as unknown as { open: unknown }).open = (address: string) => void opened.push(address);
  feedback = new FeedbackDialog({
    askId: "ask-1",
    token: "t".repeat(22),
    overlayClosed: () => {
      told += 1;
    },
    take: () => take(),
    clock: spent,
    reveal: (picture) => {
      revealed.push(picture);
      return revealReply();
    },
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

  test("the close the Capture itself caused tells once: the answers drawer is uncovered until the dialog shows again", async () => {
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
    const later = new FeedbackDialog({
      askId: "ask-1",
      token: "t",
      overlayClosed: () => {},
      clock: spent,
      reveal: async () => ({ type: "done" }) as Reply,
    });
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

/** A picture kept, Continue pressed, and the session's answer to the save. */
const savedWith = async (answer: unknown, path = `${MEDIA_FOLDER}/shot-1.png`) => {
  globals.fetch = async () => ({
    ok: true,
    status: 201,
    json: async () => ({ path, ...(answer as object) }),
  });
  (part("shot-preview") as unknown as { toBlob: unknown }).toBlob = (done: (b: Blob) => void) =>
    done(new Blob(["png"]));
  await capture();
  part("feedback-continue").click();
  await flush();
  await flush();
};

const control = () => part("feedback-reveal") as HTMLButtonElement;

describe("showing the saved picture (EXPERIENCE.md, Feedback, step 5; Issue #92)", () => {
  const PATH = `${MEDIA_FOLDER}/shot-1.png`;

  test("is hidden before anything is saved, and while the save is under way", async () => {
    expect(control().hidden).toBe(true);
    let release: (value: unknown) => void = () => undefined;
    globals.fetch = () =>
      new Promise((resolve) => {
        release = resolve;
      });
    (part("shot-preview") as unknown as { toBlob: unknown }).toBlob = (done: (b: Blob) => void) =>
      done(new Blob(["png"]));
    await capture();
    part("feedback-continue").click();
    await flush();
    expect(part("feedback-saved").textContent).toBe("Saving the picture in the project…");
    expect(control().hidden).toBe(true);
    release({ ok: true, status: 201, json: async () => ({ path: PATH }) });
    await flush();
    await flush();
    expect(part("feedback-saved").textContent).toContain(PATH);
  });

  test.each([
    ["file", "Show in Finder"],
    ["folder", "Open its folder"],
  ] as const)(
    "when the session offers it as %s the control reads %s, beside the line that names the path",
    async (as, label) => {
      await savedWith({ reveal: { key: 4, as } });
      expect(part("feedback-saved").textContent).toBe(
        `Drop the picture saved at ${PATH} into the Issue.`,
      );
      expect(control().hidden).toBe(false);
      expect(control().textContent).toBe(label);
      expect(control().closest("[data-shell='feedback']")).not.toBeNull();
    },
  );

  test("is absent where the session offers nothing, and the line with the path stays", async () => {
    await savedWith({});
    expect(control().hidden).toBe(true);
    expect(part("feedback-saved").textContent).toContain(PATH);
  });

  test.each([
    ["no number", { as: "file" }],
    ["a number that is not a positive integer", { key: 0, as: "file" }],
    ["a fractional number", { key: 1.5, as: "file" }],
    ["a number as text", { key: "1", as: "file" }],
    ["a way that is not file or folder", { key: 1, as: "open" }],
    ["no way", { key: 1 }],
    ["something that is not an object", "yes"],
  ])("an answer with %s offers no control", async (_, reveal) => {
    await savedWith({ reveal });
    expect(control().hidden).toBe(true);
  });

  test("a press asks the session to show that picture by its number, and says nothing when it is done", async () => {
    await savedWith({ reveal: { key: 4, as: "file" } });
    control().click();
    await flush();
    expect(revealed).toEqual([4]);
    expect(part("feedback-note").hidden).toBe(true);
    expect(control().hidden).toBe(false);
    expect(control().disabled).toBe(false);
  });

  test("a second press while the first is waiting sends nothing", async () => {
    let release: (reply: Reply) => void = () => undefined;
    await savedWith({ reveal: { key: 4, as: "folder" } });
    revealReply = () =>
      new Promise((resolve) => {
        release = resolve;
      });
    control().click();
    control().click();
    expect(revealed).toEqual([4]);
    expect(control().disabled).toBe(true);
    release({ type: "done" } as Reply);
    await flush();
    expect(control().disabled).toBe(false);
  });

  test.each([
    ["a refusal", async () => ({ type: "refused", reason: "open-failed" }) as unknown as Reply],
    ["an offline board", async () => ({ type: "offline" }) as unknown as Reply],
    [
      "a request that cannot be sent",
      async (): Promise<Reply> => {
        throw new Error("down");
      },
    ],
  ])(
    "%s says the folder could not be opened and where the picture is, and keeps the control",
    async (_, reply) => {
      await savedWith({ reveal: { key: 4, as: "file" } });
      revealReply = reply;
      control().click();
      await flush();
      expect(part("feedback-note").hidden).toBe(false);
      expect(part("feedback-note").textContent).toBe(
        `The folder could not be opened. The picture is at ${PATH}.`,
      );
      expect(control().hidden).toBe(false);
      expect(control().disabled).toBe(false);
    },
  );

  test("a later success clears the failure", async () => {
    await savedWith({ reveal: { key: 4, as: "file" } });
    revealReply = async () => ({ type: "refused" }) as unknown as Reply;
    control().click();
    await flush();
    revealReply = async () => ({ type: "done" }) as Reply;
    control().click();
    await flush();
    expect(part("feedback-note").hidden).toBe(true);
  });

  test("a showing that succeeds leaves another note alone, such as Continue's refusal", async () => {
    await savedWith({ reveal: { key: 4, as: "file" } });
    (part("feedback-title") as HTMLInputElement).value = "  ";
    part("feedback-continue").click();
    expect(part("feedback-note").textContent).toBe("Not opened: the title is empty.");
    control().click();
    await flush();
    expect(revealed).toEqual([4]);
    expect(part("feedback-note").textContent).toBe("Not opened: the title is empty.");
  });

  test("a picture removed has no control, and no late answer brings a note back", async () => {
    await savedWith({ reveal: { key: 4, as: "file" } });
    let release: (reply: Reply) => void = () => undefined;
    revealReply = () =>
      new Promise((resolve) => {
        release = resolve;
      });
    control().click();
    part("shot-remove").click();
    expect(control().hidden).toBe(true);
    release({ type: "refused" } as unknown as Reply);
    await flush();
    expect(part("feedback-note").hidden).toBe(true);
    expect(control().hidden).toBe(true);
    expect(part("feedback-saved").textContent).toContain("delete it there");
  });

  test("a picture removed takes its failure note with it, and leaves another note alone", async () => {
    await savedWith({ reveal: { key: 4, as: "file" } });
    revealReply = async () => ({ type: "refused" }) as unknown as Reply;
    control().click();
    await flush();
    expect(part("feedback-note").hidden).toBe(false);
    part("shot-remove").click();
    expect(part("feedback-note").hidden).toBe(true);
    await savedWith({ reveal: { key: 5, as: "file" } });
    say(part("feedback-note"), "Not opened: the title is empty.");
    part("shot-remove").click();
    expect(part("feedback-note").textContent).toBe("Not opened: the title is empty.");
  });

  test("a picture taken again has no control until the new one is saved, and then names the new number", async () => {
    await savedWith({ reveal: { key: 4, as: "file" } });
    await capture();
    expect(control().hidden).toBe(true);
    globals.fetch = async () => ({
      ok: true,
      status: 201,
      json: async () => ({ path: `${MEDIA_FOLDER}/shot-2.png`, reveal: { key: 5, as: "file" } }),
    });
    part("feedback-continue").click();
    await flush();
    await flush();
    expect(control().hidden).toBe(false);
    control().click();
    await flush();
    expect(revealed).toEqual([5]);
  });

  test("a save the session refuses has no control", async () => {
    (part("shot-preview") as unknown as { toBlob: unknown }).toBlob = (done: (b: Blob) => void) =>
      done(new Blob(["png"]));
    await capture();
    globals.fetch = async () => ({ ok: false, status: 413, json: async () => ({}) });
    part("feedback-continue").click();
    await flush();
    await flush();
    expect(control().hidden).toBe(true);
  });

  test("a picture saved while it was replaced has no control for the stale file", async () => {
    let release: (value: unknown) => void = () => undefined;
    globals.fetch = () =>
      new Promise((resolve) => {
        release = resolve;
      });
    (part("shot-preview") as unknown as { toBlob: unknown }).toBlob = (done: (b: Blob) => void) =>
      done(new Blob(["png"]));
    await capture();
    part("feedback-continue").click();
    await capture();
    release({
      ok: true,
      status: 201,
      json: async () => ({ path: PATH, reveal: { key: 4, as: "file" } }),
    });
    await flush();
    await flush();
    expect(control().hidden).toBe(true);
    expect(part("feedback-saved").textContent).toContain("replaced");
  });
});

describe("T-14: the control is held for a second after it is drawn (Issue #92)", () => {
  // A clock moved by hand, so the second is crossed without waiting.
  const hand = () => {
    let now = 5_000;
    const timers: { at: number; run: () => void }[] = [];
    const clock: HoldClock = {
      now: () => now,
      after: (ms, run) => {
        const timer = { at: now + ms, run };
        timers.push(timer);
        return () => void timers.splice(timers.indexOf(timer) >>> 0, 1);
      },
    };
    const advance = (ms: number) => {
      now += ms;
      for (const timer of timers.filter((t) => t.at <= now)) {
        timers.splice(timers.indexOf(timer), 1);
        timer.run();
      }
    };
    return { clock, advance };
  };
  let time: ReturnType<typeof hand>;

  beforeEach(() => {
    time = hand();
    doc.body.innerHTML = `<div data-shell="root"></div>${FEEDBACK_MARKUP}`;
    revealed = [];
    feedback = new FeedbackDialog({
      askId: "ask-1",
      token: "t".repeat(22),
      overlayClosed: () => {},
      take: () => take(),
      clock: time.clock,
      reveal: (picture) => {
        revealed.push(picture);
        return revealReply();
      },
    });
    feedback.heard(DRAFT);
  });

  test("a press within the second does nothing, with the control marked aria-disabled", async () => {
    await savedWith({ reveal: { key: 4, as: "file" } });
    expect(control().getAttribute("aria-disabled")).toBe("true");
    control().click();
    time.advance(999);
    control().click();
    expect(revealed).toEqual([]);
    expect(part("feedback-note").hidden).toBe(true);
  });

  test("a press after the second is sent, and the control reads as live again", async () => {
    await savedWith({ reveal: { key: 4, as: "file" } });
    time.advance(1_000);
    expect(control().hasAttribute("aria-disabled")).toBe(false);
    control().click();
    await flush();
    expect(revealed).toEqual([4]);
  });

  test("a press at the place Continue stood, as the row appears, is the one that is ignored", async () => {
    await savedWith({ reveal: { key: 4, as: "folder" } });
    // The click that saved the picture was on Continue; a second one, aimed there, lands here.
    control().click();
    expect(revealed).toEqual([]);
    time.advance(1_000);
    control().click();
    await flush();
    expect(revealed).toEqual([4]);
  });

  test("S-5: a dialog opened again, by a newer draft or by Help, holds the saved picture's control again", async () => {
    await savedWith({ reveal: { key: 4, as: "file" } });
    time.advance(1_000);
    part("feedback-close").click();
    feedback.heard({ ...DRAFT, rev: 2, title: "[bug] Second" });
    expect(dialog().open).toBe(true);
    expect(control().getAttribute("aria-disabled")).toBe("true");
    control().click();
    expect(revealed).toEqual([]);
    time.advance(1_000);
    expect(control().hasAttribute("aria-disabled")).toBe(false);
    control().click();
    await flush();
    expect(revealed).toEqual([4]);
    // Help's "Open your drafted Issue" opens it again the same way.
    part("feedback-close").click();
    time.advance(1_000);
    feedback.open();
    expect(control().getAttribute("aria-disabled")).toBe("true");
    control().click();
    await flush();
    expect(revealed).toEqual([4]);
  });

  test("a dialog opened with no saved picture has no hold to start", () => {
    part("feedback-close").click();
    feedback.open();
    expect(control().hidden).toBe(true);
    expect(control().hasAttribute("aria-disabled")).toBe(false);
  });

  test("a picture saved again holds its new control again", async () => {
    await savedWith({ reveal: { key: 4, as: "file" } });
    time.advance(1_000);
    await capture();
    globals.fetch = async () => ({
      ok: true,
      status: 201,
      json: async () => ({ path: `${MEDIA_FOLDER}/shot-2.png`, reveal: { key: 5, as: "file" } }),
    });
    part("feedback-continue").click();
    await flush();
    await flush();
    control().click();
    expect(revealed).toEqual([]);
    time.advance(1_000);
    control().click();
    await flush();
    expect(revealed).toEqual([5]);
  });
});

function sessionStorageSeen(rev: number): void {
  const store = new Map<string, string>([["askstage:feedback-seen:ask-1", String(rev)]]);
  globals.sessionStorage = {
    getItem: (key: string) => store.get(key) ?? null,
    setItem: (key: string, value: string) => void store.set(key, value),
  };
}
