import { afterAll, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import type { BoardLink } from "@askstage/contract";
import { Window } from "happy-dom";
import type { Reply } from "../src/shell/connection.ts";
import { type HoldClock, LINK_HOLD_MS } from "../src/shell/links/hold.ts";
import { MarkdownView } from "../src/shell/links/view.ts";
import { queueDialogClose } from "./queued-close.ts";

// The Markdown view (EXPERIENCE.md, "Links", 5; page contract, 3.1, claims F3, F4, F8; threat
// model, T-16): the read and what takes its place, Reload, "Open in its application", the bar at the
// foot for a link of the document, the heading a link of the document scrolls to, and the way it
// closes, which the board is told of in the same task.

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
const later = () => new Promise<void>((done) => setTimeout(done, 0));
const one = <T extends HTMLElement = HTMLElement>(selector: string): T =>
  doc.querySelector(selector) as T;
const view = () => one<HTMLDialogElement>('[data-shell="links-doc"]');
const body = () => one(".as-doc-body");
const bar = () => one(".as-doc-bar");
const action = (name: string) => one<HTMLButtonElement>(`.as-doc-head [data-action="${name}"]`);
const close = () => one<HTMLButtonElement>('[data-shell="links-doc-close"]');

const note: BoardLink = { key: 7, name: "Design notes", kind: "markdown", file: "docs/notes.md" };
const done = { type: "done", version: "1.3", id: 1 } as Reply;
const document_ = (text: string, key = 7): Reply =>
  ({ type: "document", version: "1.3", id: 1, key, text }) as Reply;
const refused = (reason: string): Reply =>
  ({ type: "refused", version: "1.3", id: 1, reason, detail: "" }) as Reply;
const offline = { type: "offline", id: 1 } as Reply;

type Pending = { key: number; settle: (reply: Reply) => void };
let reads: Pending[];
let opens: Pending[];
let overlays: number;
let backs: number[];
let lan: boolean;
let shown: MarkdownView;
// What the session answers a `picture` request with: nothing, unless a test says.
let pictureAnswer: () => Promise<Reply> = () => new Promise<Reply>(() => undefined);

// A clock moved by hand, so the second of a hold is crossed without waiting.
const handClock = () => {
  let now = 5_000;
  let due: { at: number; run: () => void }[] = [];
  const clock: HoldClock = {
    now: () => now,
    after: (ms, run) => {
      const timer = { at: now + ms, run };
      due.push(timer);
      return () => {
        due = due.filter((entry) => entry !== timer);
      };
    },
  };
  const advance = (ms: number) => {
    now += ms;
    for (const timer of due.filter((entry) => entry.at <= now)) {
      due = due.filter((entry) => entry !== timer);
      timer.run();
    }
  };
  return { clock, advance };
};
let time = handClock();

const request = (into: Pending[]) => (key: number) =>
  new Promise<Reply>((settle) => into.push({ key, settle }));

beforeEach(() => {
  doc.body.innerHTML = "";
  reads = [];
  opens = [];
  overlays = 0;
  backs = [];
  lan = false;
  pictureAnswer = () => new Promise<Reply>(() => undefined);
  time = handClock();
  shown = new MarkdownView({
    read: request(reads),
    picture: () => pictureAnswer(),
    open: request(opens),
    overlayClosed: () => void overlays++,
    network: () => lan,
    back: (key) => void backs.push(key),
    clock: time.clock,
  });
});

/** Opens the view on the note and answers its read with `text`. */
const showing = async (text: string): Promise<void> => {
  shown.open(note);
  reads[0]?.settle(document_(text));
  await later();
};

describe("opening", () => {
  test("a modal named by the link: its name, its path, the actions, and nothing sent but a read", () => {
    shown.open(note);
    expect(view().open).toBe(true);
    expect(view().getAttribute("class")).toBe("as-dialog as-doc");
    expect(one(".as-doc-title").textContent).toBe("Design notes");
    expect(doc.getElementById(view().getAttribute("aria-labelledby") ?? "")).toBe(
      one(".as-doc-title"),
    );
    expect(one(".as-doc-file").textContent).toBe("docs/notes.md");
    expect(
      [...doc.querySelectorAll(".as-doc-actions button")].map((node) => node.textContent),
    ).toEqual(["Reload", "Open in its application", "Close"]);
    expect(reads.map((read) => read.key)).toEqual([7]);
    expect(opens).toEqual([]);
    expect(doc.activeElement).toBe(one(".as-doc-title"));
  });

  test("the name and the path are text, never attributes, and each in a bdi", () => {
    shown.open({ key: 1, name: '"><b>x</b>', kind: "markdown", file: "a<i>.md" });
    expect(one(".as-doc-title bdi").textContent).toBe('"><b>x</b>');
    expect(one(".as-doc-file bdi").textContent).toBe("a<i>.md");
    expect(view().querySelector("b, i")).toBeNull();
  });

  test("says Reading… while the text is on its way, then shows it formatted", async () => {
    shown.open(note);
    expect(body().textContent).toBe("Reading…");
    expect(action("reload").disabled).toBe(true);
    reads[0]?.settle(document_("# Title\n\nSome *text*."));
    await later();
    expect(body().querySelector("h1")?.textContent).toBe("Title");
    expect(body().querySelector("em")?.textContent).toBe("text");
    expect(action("reload").disabled).toBe(false);
  });

  test("the control is made again for an opening on a board that is not over the network", () => {
    lan = true;
    shown.open(note);
    close().click();
    lan = false;
    shown.open(note);
    expect(
      [...doc.querySelectorAll(".as-doc-actions button")].map((node) => node.textContent),
    ).toEqual(["Reload", "Open in its application", "Close"]);
  });

  test("a second opening while open does nothing", () => {
    shown.open(note);
    shown.open(note);
    expect(reads).toHaveLength(1);
    expect(doc.querySelectorAll('[data-shell="links-doc"]')).toHaveLength(1);
  });

  test("makes no Open in its application over the network, and the bar and the outcome start empty", () => {
    lan = true;
    shown.open(note);
    expect(action("open")).toBeNull();
    expect(bar().hidden).toBe(true);
    expect(one(".as-doc-head .as-link-outcome").textContent).toBe("");
  });
});

describe("what takes the place of a document", () => {
  const cases: [Reply, string][] = [
    [
      refused("link-missing"),
      "This file is no longer there, or is no longer a plain file of the project.",
    ],
    [
      refused("link-too-large"),
      "This file is larger than the 512 KiB the view reads. Open it in its application.",
    ],
    [refused("link-not-text"), "This file is not UTF-8 text."],
    [
      refused("unknown-link"),
      "This link is no longer one of the session's links. Close to see the current ones.",
    ],
    [offline, "The board lost its connection to the session."],
    [refused("link-kind"), "The session refused to read it (link-kind)."],
    [document_("x", 99), "The session refused to read it (unexpected)."],
  ];
  for (const [reply, words] of cases) {
    test(`${reply.type === "refused" ? reply.reason : reply.type}: "${words}"`, async () => {
      shown.open(note);
      reads[0]?.settle(reply);
      await later();
      expect(one(".as-doc-trouble").textContent).toBe(words);
      expect(body().children).toHaveLength(1);
      expect(action("reload").disabled).toBe(false);
    });
  }

  test("a file too large over the network does not send the reader to an application that is not there", async () => {
    lan = true;
    shown.open(note);
    reads[0]?.settle(refused("link-too-large"));
    await later();
    expect(one(".as-doc-trouble").textContent).toBe(
      "This file is larger than the 512 KiB the view reads.",
    );
  });

  test("a reply that comes after the view closed shows nothing, and does not tell again", async () => {
    shown.open(note);
    close().click();
    await later();
    reads[0]?.settle(document_("# Late"));
    await later();
    expect(body().querySelector("h1")).toBeNull();
    expect(overlays).toBe(1);
  });
});

describe("Reload", () => {
  test("reads again, shows Reading… and then the new text, at the same offset", async () => {
    await showing("# One");
    body().scrollTop = 120;
    action("reload").click();
    expect(reads).toHaveLength(2);
    expect(reads[1]?.key).toBe(7);
    expect(body().textContent).toBe("Reading…");
    expect(action("reload").disabled).toBe(true);
    reads[1]?.settle(document_("# Two"));
    await later();
    expect(body().querySelector("h1")?.textContent).toBe("Two");
    expect(body().scrollTop).toBe(120);
  });

  test("an answer to the first read, late, does not replace the second", async () => {
    shown.open(note);
    reads[0]?.settle(document_("# First"));
    await later();
    action("reload").click();
    action("reload").click();
    expect(reads).toHaveLength(2);
  });

  test("a stale answer is dropped when a newer read is waiting", async () => {
    shown.open(note);
    // Close and open again: the first read's answer is no longer wanted.
    close().click();
    await later();
    shown.open(note);
    reads[0]?.settle(document_("# Old"));
    await later();
    expect(body().querySelector("h1")).toBeNull();
    reads[1]?.settle(document_("# New"));
    await later();
    expect(body().querySelector("h1")?.textContent).toBe("New");
  });

  test("hides the bar of the old text", async () => {
    await showing("[x](http://example.com/)");
    body().querySelector("button")?.click();
    expect(bar().hidden).toBe(false);
    action("reload").click();
    expect(bar().hidden).toBe(true);
  });
});

describe("Open in its application", () => {
  test("asks for the link's key, is disabled while it waits, and says it asked", async () => {
    await showing("x");
    time.advance(LINK_HOLD_MS);
    action("open").click();
    expect(opens.map((entry) => entry.key)).toEqual([7]);
    expect(action("open").disabled).toBe(true);
    action("open").click();
    expect(opens).toHaveLength(1);
    opens[0]?.settle(done);
    await later();
    expect(action("open").disabled).toBe(false);
    const outcome = one(".as-doc-head .as-link-outcome");
    expect(outcome.textContent).toBe("Asked your system to open it.");
    expect(outcome.getAttribute("data-outcome")).toBe("asked");
  });

  test("says why not, with the path of the link as text", async () => {
    await showing("x");
    time.advance(LINK_HOLD_MS);
    action("open").click();
    opens[0]?.settle(refused("no-opener"));
    await later();
    const outcome = one(".as-doc-head .as-link-outcome");
    expect(outcome.textContent).toBe(
      "Not opened: nothing on this machine can open files for AskStage. The file is docs/notes.md, in your project.",
    );
    expect(outcome.querySelector("bdi")?.textContent).toBe("docs/notes.md");
    expect(outcome.getAttribute("data-outcome")).toBe("refused");
    action("open").click();
    expect(outcome.textContent).toBe("");
    opens[1]?.settle(offline);
    await later();
    expect(outcome.textContent).toBe("Not opened: the board lost its connection to the session.");
  });

  test("a link the session no longer knows is said in the view's words", async () => {
    await showing("x");
    time.advance(LINK_HOLD_MS);
    action("open").click();
    opens[0]?.settle(refused("unknown-link"));
    await later();
    expect(one(".as-doc-head .as-link-outcome").textContent).toBe(
      "This link is no longer one of the session's links. Close to see the current ones.",
    );
  });

  test("F3: a Reload while the opening is asked does not lose its answer: the control is given back and the outcome is shown", async () => {
    await showing("x");
    time.advance(LINK_HOLD_MS);
    action("open").click();
    expect(action("open").disabled).toBe(true);
    action("reload").click();
    expect(reads).toHaveLength(2);
    // The answer comes while the second read is in flight, and again after it.
    opens[0]?.settle(done);
    await later();
    expect(action("open").disabled).toBe(false);
    const outcome = one(".as-doc-head .as-link-outcome");
    expect(outcome.textContent).toBe("Asked your system to open it.");
    reads[1]?.settle(document_("y"));
    await later();
    expect(action("open").disabled).toBe(false);
    expect(outcome.textContent).toBe("Asked your system to open it.");
  });

  test("an answer that comes after the view closed is not shown, and the next opening starts clean", async () => {
    await showing("x");
    time.advance(LINK_HOLD_MS);
    action("open").click();
    close().click();
    await later();
    opens[0]?.settle(done);
    await later();
    expect(one(".as-doc-head .as-link-outcome").textContent).toBe("");
    shown.open(note);
    expect(action("open").disabled).toBe(false);
  });
});

describe("X-4: the view's own Open in its application is held for a second from the view's opening", () => {
  const press = (type = "click") => {
    const event = new window.MouseEvent(type, { bubbles: true, cancelable: true });
    action("open").dispatchEvent(event as unknown as Event);
    return event.defaultPrevented;
  };

  test("a press in the first second does nothing, and the control reads and looks held", async () => {
    await showing("x");
    expect(action("open").getAttribute("aria-disabled")).toBe("true");
    expect(action("open").disabled).toBe(false);
    press();
    time.advance(LINK_HOLD_MS - 1);
    press();
    expect(opens).toEqual([]);
    expect(action("open").getAttribute("aria-disabled")).toBe("true");
  });

  test("a double click on Read here, whose second click lands on the control that rose, does not open the file", async () => {
    shown.open(note);
    // The first click opened the view; the second comes a few milliseconds later.
    time.advance(120);
    press();
    expect(opens).toEqual([]);
  });

  test("after the second the control is live again, in handler and look", async () => {
    await showing("x");
    time.advance(LINK_HOLD_MS);
    expect(action("open").hasAttribute("aria-disabled")).toBe(false);
    press();
    expect(opens.map((entry) => entry.key)).toEqual([7]);
  });

  test("the hold counts from this opening: a view closed and opened again holds it for a whole second again", async () => {
    await showing("x");
    time.advance(LINK_HOLD_MS);
    close().click();
    await later();
    time.advance(5_000);
    shown.open(note);
    expect(action("open").getAttribute("aria-disabled")).toBe("true");
    time.advance(500);
    press();
    expect(opens).toEqual([]);
    time.advance(500);
    press();
    expect(opens).toHaveLength(1);
  });

  test("over the network there is no control to hold", () => {
    lan = true;
    shown.open(note);
    expect(action("open")).toBeNull();
  });

  test("holds no other control of the view: Reload and Close work at once", async () => {
    await showing("x");
    expect(action("reload").hasAttribute("aria-disabled")).toBe(false);
    expect(close().hasAttribute("aria-disabled")).toBe(false);
    action("reload").click();
    expect(reads).toHaveLength(2);
  });
});

describe("a link of the document", () => {
  const press = (words: string): void => {
    const button = [...body().querySelectorAll("button")].find(
      (node) => node.textContent === words,
    );
    // A pointer press focuses the button first, as a browser does.
    button?.focus();
    button?.click();
  };
  const barText = () => bar().querySelector("p")?.textContent;

  test("a web address opens nothing: the bar says where it goes, in full, and offers a new tab", async () => {
    await showing("[words](http://example.com/a/b?c=1#d) tail");
    expect(bar().hidden).toBe(true);
    press("words");
    expect(bar().hidden).toBe(false);
    expect(barText()).toBe("This link goes to http://example.com/a/b?c=1#d");
    expect(bar().querySelector(".as-doc-address")?.textContent).toBe(
      "http://example.com/a/b?c=1#d",
    );
    const open = bar().querySelector("a") as HTMLAnchorElement;
    expect(open.getAttribute("href")).toBe("http://example.com/a/b?c=1#d");
    expect(open.getAttribute("target")).toBe("_blank");
    expect(open.getAttribute("rel")).toBe("noopener noreferrer");
    expect(open.textContent).toBe("Open in a new tab");
    expect([...bar().querySelectorAll("button")].map((node) => node.textContent)).toEqual([
      "Dismiss",
    ]);
    expect(reads).toHaveLength(1);
    expect(opens).toEqual([]);
  });

  test("anything but a web address is Not opened from here, with the target whole", async () => {
    const targets = [
      "javascript:alert(1)",
      "mailto:a@b.example",
      "docs/other.docx",
      "data:text/html,x",
      "http://user:pw@example.com/",
      "http://0x7f.1/x",
    ];
    await showing(targets.map((target, index) => `[l${index}](<${target}>)`).join("\n\n"));
    for (const [index, target] of targets.entries()) {
      press(`l${index}`);
      expect(barText()).toBe(
        `Not opened from here: ${target}. AskStage opens web addresses and the project's Markdown files only.`,
      );
      expect(bar().querySelector("a")).toBeNull();
      expect(bar().querySelector(".as-doc-address")).toBeNull();
      expect([...bar().querySelectorAll("button")].map((node) => node.textContent)).toEqual([
        "Dismiss",
      ]);
    }
  });

  test("Dismiss hides the bar and returns to the link that raised it", async () => {
    await showing("[words](http://example.com/)");
    press("words");
    expect(doc.activeElement?.textContent).toBe("Dismiss");
    (doc.activeElement as HTMLElement).click();
    expect(bar().hidden).toBe(true);
    expect(bar().textContent).toBe("");
    expect(doc.activeElement?.textContent).toBe("words");
  });

  test("a link to a heading scrolls to it and takes the focus there, with no bar and no request", async () => {
    await showing("[go](#the-end)\n\n## Middle\n\n### The End\n");
    const heading = body().querySelector("h3") as HTMLElement;
    let scrolled = 0;
    heading.scrollIntoView = () => void scrolled++;
    press("go");
    expect(scrolled).toBe(1);
    expect(doc.activeElement).toBe(heading);
    expect(bar().hidden).toBe(true);
    expect(reads).toHaveLength(1);
    expect(opens).toEqual([]);
  });

  test("a link to a heading takes away a bar that showed", async () => {
    await showing("[web](http://example.com/) [go](#a)\n\n# A\n");
    (body().querySelector("h1") as HTMLElement).scrollIntoView = () => undefined;
    press("web");
    press("go");
    expect(bar().hidden).toBe(true);
  });

  test("a link to a heading that is not there says so, in the bar, with Dismiss only", async () => {
    await showing("[go](#nowhere) [pct](#%E0%A4%A)\n\n# Here\n");
    press("go");
    expect(barText()).toBe("This document has no heading for #nowhere.");
    expect([...bar().querySelectorAll("button")].map((node) => node.textContent)).toEqual([
      "Dismiss",
    ]);
    expect(bar().querySelector("a")).toBeNull();
    press("pct");
    expect(barText()).toBe("This document has no heading for #%E0%A4%A.");
  });

  test("the bar's target is text, as the document wrote it", async () => {
    await showing("[x](<docs/&lt;img src=x&gt;.md>)");
    press("x");
    expect(bar().querySelector("img")).toBeNull();
    expect(barText()).toBe(
      "This link goes to docs/docs/&lt;img src=x&gt;.md, a file of your project.",
    );
  });
});

describe("T-3: the bar's Open in a new tab is held for a second after the bar shows or changes its address", () => {
  let now = 0;
  let due: { at: number; run: () => void }[] = [];
  const clock: HoldClock = {
    now: () => now,
    after: (ms, run) => {
      const timer = { at: now + ms, run };
      due.push(timer);
      return () => {
        due = due.filter((entry) => entry !== timer);
      };
    },
  };
  const advance = (ms: number) => {
    now += ms;
    for (const timer of due.filter((entry) => entry.at <= now)) {
      due = due.filter((entry) => entry !== timer);
      timer.run();
    }
  };
  beforeEach(() => {
    now = 0;
    due = [];
    shown = new MarkdownView({
      read: request(reads),
      picture: () => new Promise<Reply>(() => undefined),
      open: request(opens),
      overlayClosed: () => void overlays++,
      network: () => lan,
      back: (key) => void backs.push(key),
      clock,
    });
  });
  const press = (words: string): void => {
    const button = [...body().querySelectorAll("button")].find((n) => n.textContent === words);
    button?.focus();
    button?.click();
  };
  const control = () => bar().querySelector("a") as HTMLAnchorElement;
  const click = (target: HTMLElement, type = "click") => {
    const event = new window.MouseEvent(type, { bubbles: true, cancelable: true });
    target.dispatchEvent(event as unknown as Event);
    return event.defaultPrevented;
  };

  test("the control reads as unavailable and a click on it is cancelled; Dismiss is live at once", async () => {
    await showing("[words](http://example.com/a) tail");
    press("words");
    expect(control().getAttribute("aria-disabled")).toBe("true");
    expect(click(control())).toBe(true);
    const dismiss = bar().querySelector("button") as HTMLButtonElement;
    expect(dismiss.getAttribute("aria-disabled")).toBeNull();
    expect(dismiss.disabled).toBe(false);
    dismiss.click();
    expect(bar().hidden).toBe(true);
  });

  test("a middle click on the control, which the browser opens in a tab by itself, is held too", async () => {
    await showing("[words](http://example.com/a) tail");
    press("words");
    expect(click(control(), "auxclick")).toBe(true);
    advance(LINK_HOLD_MS);
    expect(click(control(), "auxclick")).toBe(false);
  });

  test("after the second it is live: the look is lifted and a click goes through", async () => {
    await showing("[words](http://example.com/a) tail");
    press("words");
    advance(LINK_HOLD_MS - 1);
    expect(click(control())).toBe(true);
    advance(1);
    expect(control().getAttribute("aria-disabled")).toBeNull();
    expect(click(control())).toBe(false);
  });

  test("a press on another link, or the same one again, holds the control for a whole second again", async () => {
    await showing("[one](http://example.com/a) and [two](http://example.com/b)");
    press("one");
    advance(800);
    press("two");
    expect(control().getAttribute("href")).toBe("http://example.com/b");
    expect(control().getAttribute("aria-disabled")).toBe("true");
    advance(800);
    expect(click(control())).toBe(true);
    advance(200);
    expect(click(control())).toBe(false);
    press("two");
    expect(click(control())).toBe(true);
  });

  test("a bar with no address has no control to hold", async () => {
    await showing("[odd](docs/other.docx)");
    press("odd");
    expect(bar().querySelector("a")).toBeNull();
    expect(bar().querySelectorAll("[aria-disabled]")).toHaveLength(0);
  });
});

describe("closing", () => {
  test("Close shuts the view, tells the board in the same turn, and brings the Links dialog back", async () => {
    await showing("x");
    close().click();
    expect(view().open).toBe(false);
    expect(overlays).toBe(1);
    expect(backs).toEqual([7]);
    await later();
    expect(overlays).toBe(1);
    expect(backs).toEqual([7]);
  });

  test("Escape tells the board at the cancel, and the dialog comes back once the view has closed", async () => {
    await showing("x");
    view().dispatchEvent(new window.Event("cancel", { cancelable: true }) as unknown as Event);
    expect(overlays).toBe(1);
    expect(backs).toEqual([]);
    view().close();
    await later();
    expect(overlays).toBe(1);
    expect(backs).toEqual([7]);
  });

  test("a close from outside (the closing screen) tells the board and has no dialog to bring back", async () => {
    await showing("x");
    view().close();
    await later();
    expect(overlays).toBe(1);
    expect(backs).toEqual([7]);
  });

  test("shut() closes it for a board that ended or lost its links: told, nothing brought back", async () => {
    shown.shut();
    expect(overlays).toBe(0);
    await showing("x");
    expect(shown.isOpen).toBe(true);
    shown.shut();
    await later();
    expect(shown.isOpen).toBe(false);
    expect(overlays).toBe(1);
    expect(backs).toEqual([]);
  });

  test("each opening is told once and brings back once", async () => {
    for (let n = 1; n <= 2; n += 1) {
      shown.open(note);
      close().click();
      await later();
      expect(overlays).toBe(n);
      expect(backs).toHaveLength(n);
    }
  });

  test("holds no control that sends, postpones, declines or closes the ask", async () => {
    await showing("x");
    const names = [...view().querySelectorAll("button")].map((node) => node.textContent);
    // The choice of a citation is hidden unless one opened the view; the others are the three.
    expect(names).toEqual([
      "",
      "Cited section",
      "Whole file",
      "Formatted",
      "Source",
      "Reload",
      "Open in its application",
      "Close",
    ]);
    expect(view().querySelector(".as-doc-choice")?.hasAttribute("hidden")).toBe(true);
  });
});

describe("the view empties itself when it closes", () => {
  const PNG = {
    type: "picture",
    version: "1.4",
    id: 1,
    key: 7,
    mime: "image/png",
    data: "AAAA",
    width: 3,
    height: 2,
  } as Reply;
  const TEXT = "# Notes\n\n![chart](a.png) and [more](b.md)\n\nA paragraph.";
  const drawn = async () => {
    pictureAnswer = () => Promise.resolve(PNG);
    await showing(TEXT);
    await later();
    expect(body().querySelectorAll("img")).toHaveLength(1);
    expect(body().children.length).toBeGreaterThan(1);
  };
  const holdsNothing = () => {
    expect(doc.querySelectorAll("img")).toHaveLength(0);
    expect(body().childNodes).toHaveLength(0);
    expect(body().textContent).toBe("");
  };

  test("Close", async () => {
    await drawn();
    close().click();
    await later();
    holdsNothing();
  });

  test("Escape, which cancels and then closes the dialog", async () => {
    await drawn();
    view().dispatchEvent(new window.Event("cancel", { cancelable: true }) as unknown as Event);
    view().close();
    await later();
    holdsNothing();
  });

  test("a close from outside (the dialog's own close, the closing screen)", async () => {
    await drawn();
    view().close();
    await later();
    holdsNothing();
  });

  test("the ask ending under it (shut)", async () => {
    await drawn();
    shown.shut();
    await later();
    holdsNothing();
  });

  test("the document before the next opening: reopening reads again, and shows the new document", async () => {
    await drawn();
    close().click();
    await later();
    reads.length = 0;
    shown.open(note);
    expect(reads).toHaveLength(1);
    expect(body().textContent).toBe("Reading…");
    reads[0]?.settle(document_("# Again"));
    await later();
    expect(body().querySelector("h1")?.textContent).toBe("Again");
    expect(doc.querySelectorAll("img")).toHaveLength(0);
  });

  test("the bar's words and the pressed link go too", async () => {
    await drawn();
    const link = [...body().querySelectorAll("button")].find((node) => node.textContent === "more");
    link?.click();
    expect(bar().hidden).toBe(false);
    close().click();
    await later();
    holdsNothing();
    expect(bar().hidden).toBe(true);
  });
});
