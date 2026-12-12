import { afterAll, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import { Window } from "happy-dom";
import { DeclineDialog, type DeclineInfo } from "../src/shell/decline-dialog.ts";
import type { HoldClock } from "../src/shell/links/hold.ts";
import { queueDialogClose } from "./queued-close.ts";

// "Decline…" opens a dialog of the shell (EXPERIENCE.md, Layout, Answering; threat model, T-4,
// Rules): how many questions it covers, an optional reason, Cancel and "Decline n", which is held for
// a second from the dialog's opening, in the button and in its handler, Enter in the field included.

const window = new Window();
const globals = globalThis as unknown as Record<string, unknown>;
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

/** A clock the test moves. */
const makeClock = () => {
  let at = 0;
  const timers: { at: number; run: () => void }[] = [];
  const clock: HoldClock = {
    now: () => at,
    after: (ms, run) => {
      const timer = { at: at + ms, run };
      timers.push(timer);
      return () => {
        timers.splice(timers.indexOf(timer) >>> 0, 1);
      };
    },
  };
  const advance = (ms: number) => {
    at += ms;
    for (const due of timers.filter((timer) => timer.at <= at)) {
      timers.splice(timers.indexOf(due), 1);
      due.run();
    }
  };
  return { clock, advance };
};

const INFO: DeclineInfo = {
  questions: [
    { number: 1, title: "Delivery guarantee" },
    { number: 2, title: "<b>Retry</b> policy" },
    { number: 4, title: "Rollout" },
  ],
  ready: 2,
};

let advance: (ms: number) => void;
let dialog: DeclineDialog;
let told: number;

beforeEach(() => {
  doc.body.innerHTML = "";
  const made = makeClock();
  advance = made.advance;
  told = 0;
  dialog = new DeclineDialog({
    clock: made.clock,
    overlayClosed: () => {
      told += 1;
    },
  });
});

const key = (name: string, type = "keydown", repeat = false, target = "decline-reason") =>
  part(target).dispatchEvent(
    new window.KeyboardEvent(type, {
      key: name,
      repeat,
      bubbles: true,
      cancelable: true,
    }) as unknown as Event,
  );

describe("what the dialog says", () => {
  test("how many questions it covers, which, that the agent is told and that it cannot be taken back", () => {
    void dialog.ask(INFO);
    const modal = part("decline-dialog") as HTMLDialogElement;
    expect(modal.open).toBe(true);
    expect(modal.getAttribute("class")).toBe("as-dialog");
    expect(part("decline-title").textContent).toBe("Decline 3 questions?");
    expect(modal.getAttribute("aria-labelledby")).toBe(part("decline-title").id);
    const text = part("decline-text").textContent ?? "";
    expect(text).toContain("The agent is told");
    expect(text).toContain("cannot be taken back");
    expect(text).toContain("2 with an answer ready to send");
    const items = [...part("decline-list").children].map((item) => item.textContent);
    expect(items).toEqual(["1 · Delivery guarantee", "2 · <b>Retry</b> policy", "4 · Rollout"]);
    expect(part("decline-list").querySelector("b")).toBeNull();
    expect(part("decline-confirm").textContent).toBe("Decline 3");
    expect(part("decline-cancel").textContent).toBe("Cancel");
  });

  test("one question reads in the singular, and no answer ready adds no clause", () => {
    void dialog.ask({ questions: [{ number: 3, title: "Region" }], ready: 0 });
    expect(part("decline-title").textContent).toBe("Decline 1 question?");
    expect(part("decline-confirm").textContent).toBe("Decline 1");
    expect(part("decline-text").textContent).not.toContain("ready");
  });

  test("the reason is optional and its field is named for a screen reader", () => {
    void dialog.ask(INFO);
    const label = doc.querySelector(`label[for="${part("decline-reason").id}"]`);
    expect(label?.textContent).toBe("Why you decline (optional)");
    expect(part("decline-reason").getAttribute("maxlength")).toBe("500");
    expect(doc.activeElement).toBe(part("decline-reason"));
  });
});

describe("the hold of a second from the opening", () => {
  test("Decline n is dimmed and does nothing before the second, in its handler too", async () => {
    const settled = dialog.ask(INFO);
    const confirm = part("decline-confirm");
    expect(confirm.getAttribute("aria-disabled")).toBe("true");
    (part("decline-reason") as HTMLInputElement).value = "later";
    advance(999);
    confirm.click();
    key("Enter");
    expect((part("decline-dialog") as HTMLDialogElement).open).toBe(true);
    expect(told).toBe(0);
    advance(1);
    expect(confirm.getAttribute("aria-disabled")).toBe("false");
    confirm.click();
    expect(await settled).toEqual({ reason: "later" });
  });

  test("Enter in the reason confirms once the second is over, and not before", async () => {
    const settled = dialog.ask(INFO);
    (part("decline-reason") as HTMLInputElement).value = "  not mine  ";
    advance(500);
    key("Enter");
    expect((part("decline-dialog") as HTMLDialogElement).open).toBe(true);
    advance(500);
    key("Enter");
    expect(await settled).toEqual({ reason: "not mine" });
  });

  test("a held Enter never declines: repeated keydowns before and after the second leave the dialog open (X-3)", async () => {
    const settled = dialog.ask(INFO);
    advance(400);
    key("Enter", "keydown", true);
    advance(700);
    expect(part("decline-confirm").getAttribute("aria-disabled")).toBe("false");
    for (let n = 0; n < 5; n++) {
      key("Enter", "keydown", true);
      // On the button a held Enter would click it: the default of a repeated key is prevented.
      const held = key("Enter", "keydown", true, "decline-confirm");
      expect(held).toBe(false);
    }
    expect((part("decline-dialog") as HTMLDialogElement).open).toBe(true);
    expect(told).toBe(0);
    // A fresh press of Enter in the field still declines.
    key("Enter");
    expect(await settled).toEqual({});
  });

  test("a key that ends a composition of text is not Enter", async () => {
    const settled = dialog.ask(INFO);
    advance(1_000);
    part("decline-reason").dispatchEvent(
      new window.KeyboardEvent("keydown", {
        key: "Enter",
        isComposing: true,
        bubbles: true,
        cancelable: true,
      }) as unknown as Event,
    );
    expect((part("decline-dialog") as HTMLDialogElement).open).toBe(true);
    part("decline-cancel").click();
    expect(await settled).toBeUndefined();
  });

  test("with no reason typed, the answer carries none; each opening starts the hold and the field again", async () => {
    let settled = dialog.ask(INFO);
    advance(1_000);
    (part("decline-reason") as HTMLInputElement).value = "x";
    part("decline-cancel").click();
    await settled;
    await later();
    settled = dialog.ask(INFO);
    expect(part("decline-confirm").getAttribute("aria-disabled")).toBe("true");
    expect((part("decline-reason") as HTMLInputElement).value).toBe("");
    advance(1_000);
    part("decline-confirm").click();
    expect(await settled).toEqual({});
  });
});

describe("closing it", () => {
  test("Cancel declines nothing, and tells the board at the click, once", async () => {
    const settled = dialog.ask(INFO);
    part("decline-cancel").click();
    expect(told).toBe(1);
    expect(await settled).toBeUndefined();
    await later();
    expect(told).toBe(1);
  });

  test("Decline n tells the board at the click, once", async () => {
    const settled = dialog.ask(INFO);
    advance(1_000);
    part("decline-confirm").click();
    expect(told).toBe(1);
    await settled;
    await later();
    expect(told).toBe(1);
  });

  test("Escape, a `cancel` and then a close, declines nothing and tells once", async () => {
    const settled = dialog.ask(INFO);
    part("decline-dialog").dispatchEvent(
      new window.Event("cancel", { cancelable: true }) as unknown as Event,
    );
    expect(told).toBe(1);
    (part("decline-dialog") as HTMLDialogElement).close();
    expect(await settled).toBeUndefined();
    await later();
    expect(told).toBe(1);
  });

  test("the shell closing it (the session closed) declines nothing and tells", async () => {
    const settled = dialog.ask(INFO);
    dialog.shellClose();
    expect(told).toBe(1);
    expect(await settled).toBeUndefined();
    dialog.shellClose();
    expect(told).toBe(1);
  });
});

describe("a reason that holds a character that does not show", () => {
  const typed = (value: string) => {
    const field = part("decline-reason") as HTMLInputElement;
    field.value = value;
    field.dispatchEvent(new window.Event("input", { bubbles: true }) as unknown as Event);
  };

  test("is named on a line, keeps Decline n off, button and Enter, and declines once it is removed", async () => {
    const settled = dialog.ask(INFO);
    advance(1_000);
    const confirm = part("decline-confirm");
    const line = part("decline-problem");
    expect(line.hidden).toBe(true);
    expect(confirm.getAttribute("aria-disabled")).toBe("false");
    typed("not​ mine");
    expect(line.hidden).toBe(false);
    expect(line.textContent).toBe(
      "Holds a character that does not show: ⟨U+200B⟩. Remove it to send.",
    );
    expect(confirm.getAttribute("aria-disabled")).toBe("true");
    confirm.click();
    key("Enter");
    expect((part("decline-dialog") as HTMLDialogElement).open).toBe(true);
    expect(told).toBe(0);
    // The text is the user's: it is never edited.
    expect((part("decline-reason") as HTMLInputElement).value).toBe("not​ mine");
    typed("not mine");
    expect(line.hidden).toBe(true);
    expect(confirm.getAttribute("aria-disabled")).toBe("false");
    confirm.click();
    expect(await settled).toEqual({ reason: "not mine" });
  });

  test("a reason of blank letters only is named, declines nothing, and spaces alone are no reason", async () => {
    const settled = dialog.ask(INFO);
    advance(1_000);
    const confirm = part("decline-confirm");
    typed("\u2800\ufffc");
    expect(part("decline-problem").textContent).toBe(
      "Holds nothing that shows. Type some words, or leave it empty.",
    );
    expect(confirm.getAttribute("aria-disabled")).toBe("true");
    confirm.click();
    key("Enter");
    expect((part("decline-dialog") as HTMLDialogElement).open).toBe(true);
    expect(told).toBe(0);
    // Spaces alone are no reason: it declines with none, as before.
    typed("   ");
    expect(part("decline-problem").hidden).toBe(true);
    confirm.click();
    expect(await settled).toEqual({});
  });

  test("the hold's end does not arm Decline n while the line stands, and a new opening starts clean", async () => {
    void dialog.ask(INFO);
    typed("a‮b");
    advance(1_000);
    expect(part("decline-confirm").getAttribute("aria-disabled")).toBe("true");
    key("Escape", "keydown");
    (part("decline-dialog") as HTMLDialogElement).close();
    await later();
    void dialog.ask(INFO);
    expect(part("decline-problem").hidden).toBe(true);
    expect((part("decline-reason") as HTMLInputElement).value).toBe("");
  });
});
