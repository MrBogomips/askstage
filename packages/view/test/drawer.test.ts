import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import { Window } from "happy-dom";
import { SHELL_BODY } from "../src/shell/document.ts";
import { Drawer } from "../src/shell/drawer.ts";
import type { HoldClock } from "../src/shell/links/hold.ts";

// The tab, the preview, the pinning and the hold after it (EXPERIENCE.md, Layout, "Answers
// drawer", and Keyboard; threat model, T-4): the modes as the document shows them, on a clock the
// test moves.

const window = new Window({ width: 1200, height: 800 });
const globals = globalThis as unknown as Record<string, unknown>;
beforeAll(() => {
  globals.document = window.document;
  globals.innerWidth = 1200;
  globals.innerHeight = 800;
  globals.addEventListener = window.addEventListener.bind(window);
  globals.getComputedStyle = window.getComputedStyle.bind(window);
});
afterAll(() => {
  for (const name of [
    "document",
    "innerWidth",
    "innerHeight",
    "addEventListener",
    "getComputedStyle",
  ])
    delete globals[name];
});
const doc = window.document as unknown as Document;
const part = (name: string) => doc.querySelector(`[data-shell="${name}"]`) as HTMLElement;

const makeClock = (early = 0) => {
  let at = 0;
  const timers: { at: number; run: () => void }[] = [];
  const clock: HoldClock = {
    now: () => at,
    after: (ms, run) => {
      const timer = { at: at + ms, run };
      timers.push(timer);
      return () => {
        const index = timers.indexOf(timer);
        if (index >= 0) timers.splice(index, 1);
      };
    },
  };
  const advance = (ms: number) => {
    at += ms;
    // A timer may fire a hair before its time, as a browser's can.
    for (const due of timers.filter((timer) => timer.at <= at + early)) {
      const index = timers.indexOf(due);
      if (index < 0) continue;
      timers.splice(index, 1);
      due.run();
    }
  };
  return { clock, advance };
};

let advance: (ms: number) => void;
let drawer: Drawer;
let changed: number;
let stale: number;
let covered = false;

afterEach(() => drawer.dispose());

beforeEach(() => {
  doc.body.innerHTML = SHELL_BODY;
  const made = makeClock();
  advance = made.advance;
  changed = 0;
  stale = 0;
  covered = false;
  drawer = new Drawer({
    clock: made.clock,
    covered: () => covered,
    changed: () => void changed++,
    stale: () => void stale++,
  });
});

// The pointing is at the tab and at the panel, not at the section (the note in it is neither).
const enter = (pointerType = "mouse", at = "drawer-tab") => {
  const event = new window.Event("pointerenter") as unknown as Event & { pointerType: string };
  event.pointerType = pointerType;
  part(at).dispatchEvent(event);
};
const leave = (pointerType = "mouse", at = "drawer-tab") => {
  const event = new window.Event("pointerleave") as unknown as Event & { pointerType: string };
  event.pointerType = pointerType;
  part(at).dispatchEvent(event);
};
const pressEscape = () =>
  doc.dispatchEvent(
    new window.KeyboardEvent("keydown", {
      key: "Escape",
      bubbles: true,
      cancelable: true,
    }) as unknown as Event,
  );

const tab = () => part("drawer-tab");

describe("at rest", () => {
  test("the tab says the drawer is closed, and nothing in the panel can take focus or a click", () => {
    expect(tab().getAttribute("aria-expanded")).toBe("false");
    expect(part("answers").hasAttribute("data-open")).toBe(false);
    for (const name of ["drawer-head", "rows", "actions"]) {
      expect(part(name).hasAttribute("inert")).toBe(true);
    }
    expect(drawer.commandsHeld()).toBe(false);
  });
});

describe("the preview", () => {
  test("pointing at the drawer for 150 ms opens it to be read, with no command", () => {
    enter();
    advance(149);
    expect(drawer.open).toBe(false);
    advance(1);
    expect(drawer.open).toBe(true);
    expect(drawer.pinned).toBe(false);
    expect(part("answers").hasAttribute("data-open")).toBe(true);
    expect(part("answers").hasAttribute("data-pinned")).toBe(false);
    expect(tab().getAttribute("aria-expanded")).toBe("true");
    expect(part("drawer-head").hasAttribute("inert")).toBe(false);
    expect(part("rows").hasAttribute("inert")).toBe(false);
    expect(part("actions").hasAttribute("inert")).toBe(true);
    expect(part("drawer-pin").textContent).toBe("Pin");
    expect(drawer.commandsHeld()).toBe(false);
  });

  test("a press on the tab stops the preview's delay: it does not open between the press and the release", () => {
    enter();
    advance(100);
    part("drawer-tab").dispatchEvent(new window.Event("pointerdown") as unknown as Event);
    advance(1_000);
    expect(drawer.open).toBe(false);
    tab().click();
    expect(drawer.pinned).toBe(true);
  });

  test("passing over it for less than that opens nothing", () => {
    enter();
    advance(100);
    leave();
    advance(1_000);
    expect(drawer.open).toBe(false);
  });

  test("a touch is not a pointing: it opens no preview", () => {
    enter("touch");
    advance(1_000);
    expect(drawer.open).toBe(false);
  });

  test("leaving the tab and the drawer closes it after 450 ms, and coming back before then keeps it", () => {
    enter();
    advance(150);
    leave();
    advance(449);
    expect(drawer.open).toBe(true);
    enter();
    advance(1_000);
    expect(drawer.open).toBe(true);
    leave();
    advance(450);
    expect(drawer.open).toBe(false);
    expect(stale).toBeGreaterThan(0);
  });

  test("a preview stays while a dialog of the shell is open over it", () => {
    enter();
    advance(150);
    leave();
    const dialog = doc.createElement("dialog");
    dialog.setAttribute("open", "");
    doc.body.append(dialog);
    advance(450);
    expect(drawer.open).toBe(true);
  });

  test("pointing at the note, or at the section outside the tab and the panel, opens nothing (R-3)", () => {
    const note = part("send-note");
    note.hidden = false;
    const event = new window.Event("pointerenter") as unknown as Event & { pointerType: string };
    event.pointerType = "mouse";
    note.dispatchEvent(event);
    part("answers").dispatchEvent(event);
    advance(1_000);
    expect(drawer.open).toBe(false);
  });

  test("moving from the tab to the panel keeps the preview open (R-3)", () => {
    enter();
    advance(150);
    leave("mouse", "drawer-tab");
    advance(100);
    enter("mouse", "drawer-panel");
    advance(2_000);
    expect(drawer.open).toBe(true);
    leave("mouse", "drawer-panel");
    advance(450);
    expect(drawer.open).toBe(false);
  });

  test("nothing opens while the board is covered", () => {
    covered = true;
    enter();
    advance(1_000);
    expect(drawer.open).toBe(false);
  });
});

describe("pinning", () => {
  test("a click on the tab pins it: the commands are there, held for a second", () => {
    tab().click();
    expect(drawer.pinned).toBe(true);
    expect(part("answers").hasAttribute("data-pinned")).toBe(true);
    expect(part("actions").hasAttribute("inert")).toBe(false);
    expect(part("drawer-pin").getAttribute("aria-pressed")).toBe("true");
    expect(part("drawer-pin").textContent).toBe("Pinned");
    expect(drawer.commandsHeld()).toBe(true);
    const before = changed;
    advance(1_000);
    expect(drawer.commandsHeld()).toBe(false);
    expect(changed).toBeGreaterThan(before);
  });

  test("a click on a preview pins it", () => {
    enter();
    advance(150);
    tab().click();
    expect(drawer.pinned).toBe(true);
    expect(drawer.commandsHeld()).toBe(true);
  });

  test("a click anywhere in a preview pins it and does nothing else: no card opens, no button acts (R-4)", () => {
    enter();
    advance(150);
    const opened: string[] = [];
    for (const name of ["drawer-close", "drawer-head", "rows"]) {
      part(name).addEventListener("click", () => opened.push(name));
    }
    const row = doc.createElement("div");
    row.setAttribute("data-shell", "row");
    part("rows").append(row);
    let rowClicks = 0;
    row.addEventListener("click", () => void rowClicks++);
    row.click();
    expect(drawer.pinned).toBe(true);
    expect(drawer.commandsHeld()).toBe(true);
    expect(rowClicks).toBe(0);
    expect(opened).toEqual([]);
    // Pinned, a click on the close control is the close control's again once the hold has run out.
    advance(1_000);
    part("drawer-close").click();
    expect(drawer.open).toBe(false);
  });

  test("a click on the close control or the head of a preview pins it, closes nothing (R-4)", () => {
    enter();
    advance(150);
    part("drawer-close").click();
    expect(drawer.open).toBe(true);
    expect(drawer.pinned).toBe(true);
  });

  test("a click on the empty room of a preview, the panel itself, pins it (R-4)", () => {
    enter();
    advance(150);
    part("drawer-panel").click();
    expect(drawer.pinned).toBe(true);
  });

  test("a held key never acts: a repeated Enter on the tab, Pin, the close control or a command is ignored (X-3)", () => {
    for (const name of [
      "drawer-tab",
      "drawer-pin",
      "drawer-close",
      "send",
      "postpone",
      "decline",
    ]) {
      const prevented = !part(name).dispatchEvent(
        new window.KeyboardEvent("keydown", {
          key: "Enter",
          repeat: true,
          bubbles: true,
          cancelable: true,
        }) as unknown as Event,
      );
      expect([name, prevented]).toEqual([name, true]);
    }
    const first = part("drawer-tab").dispatchEvent(
      new window.KeyboardEvent("keydown", {
        key: "Enter",
        bubbles: true,
        cancelable: true,
      }) as unknown as Event,
    );
    expect(first).toBe(true);
  });

  test("the second click of a double click on the tab closes nothing", () => {
    tab().click();
    tab().click();
    expect(drawer.pinned).toBe(true);
    advance(1_000);
    tab().click();
    expect(drawer.open).toBe(false);
    expect(doc.activeElement).toBe(tab());
  });

  test("Pin makes a pinned drawer a preview again, and a preview pinned, starting the hold again", () => {
    tab().click();
    advance(1_000);
    part("drawer-pin").click();
    expect(drawer.state.mode).toBe("preview");
    expect(part("actions").hasAttribute("inert")).toBe(true);
    part("drawer-pin").click();
    expect(drawer.pinned).toBe(true);
    expect(drawer.commandsHeld()).toBe(true);
  });

  test("unpinned with the pointer away, the preview closes by itself", () => {
    tab().click();
    advance(1_000);
    part("drawer-pin").click();
    advance(450);
    expect(drawer.open).toBe(false);
  });

  test("the header's Send pins it with the focus in the drawer, and does not start the hold again", () => {
    drawer.pin();
    expect(drawer.pinned).toBe(true);
    expect(doc.activeElement).toBe(part("drawer-panel"));
    advance(1_000);
    drawer.pin();
    expect(drawer.commandsHeld()).toBe(false);
  });
});

describe("a timer that fires a hair early", () => {
  test("the hold after the pinning is drawn as over once it is: the timer is set again, not left", () => {
    drawer.dispose();
    doc.body.innerHTML = SHELL_BODY;
    const made = makeClock(1);
    const seen: boolean[] = [];
    const early: Drawer = new Drawer({
      clock: made.clock,
      covered: () => false,
      changed: () => void seen.push(early.commandsHeld()),
      stale: () => undefined,
    });
    drawer = early;
    part("drawer-tab").click();
    made.advance(999);
    // The timer ran at 999 ms, with the hold not over: it must not be the last word.
    expect(seen.at(-1)).toBe(true);
    made.advance(1);
    expect(early.commandsHeld()).toBe(false);
    expect(seen.at(-1)).toBe(false);
  });
});

describe("a timer that fires a hair early, on a machine where the drawing takes time", () => {
  test("the hold that ends while it is drawn as still on is drawn again as over", () => {
    drawer.dispose();
    doc.body.innerHTML = SHELL_BODY;
    const made = makeClock(1);
    const seen: boolean[] = [];
    const slow: Drawer = new Drawer({
      clock: made.clock,
      covered: () => false,
      changed: () => {
        const held = slow.commandsHeld();
        seen.push(held);
        // The drawing itself takes longer than what was left of the hold.
        if (held && seen.length > 1) made.advance(2);
      },
      stale: () => undefined,
    });
    drawer = slow;
    part("drawer-tab").click();
    made.advance(999);
    made.advance(1);
    made.advance(10);
    expect(slow.commandsHeld()).toBe(false);
    expect(seen.at(-1)).toBe(false);
  });
});

describe("a hold that ends between two readings of the clock", () => {
  test("the timer that fired a hair early, and found the hold over when it set itself again, draws it as over", () => {
    drawer.dispose();
    doc.body.innerHTML = SHELL_BODY;
    let at = 0;
    let step = 0;
    const timers: Array<() => void> = [];
    const clock: HoldClock = {
      // Every reading takes time, as on a slow machine.
      now: () => {
        const read = at;
        at += step;
        return read;
      },
      after: (_ms, run) => {
        timers.push(run);
        return () => {
          const index = timers.indexOf(run);
          if (index >= 0) timers.splice(index, 1);
        };
      },
    };
    const seen: boolean[] = [];
    const racing: Drawer = new Drawer({
      clock,
      covered: () => false,
      changed: () => void seen.push(racing.commandsHeld()),
      stale: () => undefined,
    });
    drawer = racing;
    part("drawer-tab").click();
    expect(racing.commandsHeld()).toBe(true);
    // The timer fires half a millisecond early, and each reading of the clock costs 0.6 ms.
    at = 999.5;
    step = 0.6;
    for (let rounds = 0; rounds < 5 && timers.length > 0; rounds++) timers.shift()?.();
    step = 0;
    expect(racing.commandsHeld()).toBe(false);
    expect(seen.at(-1)).toBe(false);
    expect(timers.length).toBe(0);
  });
});

describe("disposed", () => {
  test("a resize callback after dispose sets no timer and draws nothing (finding 7)", () => {
    const before = changed;
    drawer.dispose();
    window.dispatchEvent(new window.Event("resize"));
    enter();
    advance(1_000);
    expect(drawer.open).toBe(false);
    expect(changed).toBe(before);
  });
});

describe("closing", () => {
  test("the close control closes it and gives the focus back to the tab", () => {
    tab().click();
    advance(1_000);
    part("drawer-close").click();
    expect(drawer.open).toBe(false);
    expect(tab().getAttribute("aria-expanded")).toBe("false");
    expect(doc.activeElement).toBe(tab());
    expect(stale).toBeGreaterThan(0);
  });

  test("Escape closes a pinned drawer and a preview, the focus to the tab", () => {
    tab().click();
    pressEscape();
    expect(drawer.open).toBe(false);
    expect(doc.activeElement).toBe(tab());
    enter();
    advance(150);
    pressEscape();
    expect(drawer.open).toBe(false);
  });

  test("Escape belongs to the dialog or the menu or the chat that is open over it", () => {
    tab().click();
    covered = true;
    pressEscape();
    expect(drawer.pinned).toBe(true);
  });

  test("another page shown closes it, pinned or not, and the focus stays where it is", () => {
    tab().click();
    part("drawer-pin").focus();
    drawer.pageChanged();
    expect(drawer.open).toBe(false);
    expect(doc.activeElement).not.toBe(tab());
  });
});

describe("what was shown", () => {
  const card = (question: string, draft: number, top: number, bottom: number) => {
    const li = doc.createElement("li");
    li.dataset.question = question;
    li.dataset.draft = String(draft);
    (li as unknown as { getBoundingClientRect: () => unknown }).getBoundingClientRect = () => ({
      left: 10,
      right: 200,
      top,
      bottom,
      width: 190,
      height: bottom - top,
    });
    return li;
  };
  const box = (name: string, top: number, bottom: number) => {
    (part(name) as unknown as { getBoundingClientRect: () => unknown }).getBoundingClientRect =
      () => ({
        left: 0,
        right: 600,
        top,
        bottom,
        width: 600,
        height: bottom - top,
      });
  };
  beforeEach(() => {
    box("rows", 100, 300);
    box("drawer-panel", 50, 400);
    box("main", 0, 700);
    part("rows").append(card("a", 1, 110, 190), card("b", 1, 200, 400));
  });

  test("a preview shows nothing for Send: no card counts", () => {
    enter();
    advance(150);
    drawer.recheck();
    expect(drawer.unshown()).toBe(2);
  });

  test("pinned, the cards in view count, and a card cut by the box a part at a time", () => {
    tab().click();
    expect(drawer.unshown()).toBe(1);
    // The user scrolls: the card's lower part comes into view.
    part("b")?.remove();
    (
      part("rows").children[1] as unknown as { getBoundingClientRect: () => unknown }
    ).getBoundingClientRect = () => ({
      left: 10,
      right: 200,
      top: 100,
      bottom: 300,
      width: 190,
      height: 200,
    });
    drawer.recheck();
    expect(drawer.unshown()).toBe(0);
  });

  test("nothing counts while the board is covered; it counts when it is uncovered and checked again", () => {
    covered = true;
    tab().click();
    expect(drawer.unshown()).toBe(2);
    covered = false;
    drawer.recheck();
    expect(drawer.unshown()).toBe(1);
  });

  test("closing, or unpinning, starts the count over", () => {
    tab().click();
    advance(1_000);
    expect(drawer.unshown()).toBe(1);
    part("drawer-pin").click();
    part("drawer-pin").click();
    expect(drawer.unshown()).toBe(1);
    part("drawer-close").click();
    tab().click();
    expect(drawer.unshown()).toBe(1);
  });

  test("a card whose draft changed is another card: it has to be in view again", () => {
    tab().click();
    expect(drawer.unshown()).toBe(1);
    (part("rows").children[0] as HTMLElement).dataset.draft = "2";
    expect(drawer.unshown()).toBe(2);
    drawer.recheck();
    expect(drawer.unshown()).toBe(1);
  });
});
