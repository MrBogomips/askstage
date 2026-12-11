import { afterAll, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import type { BoardLink } from "@askstage/contract";
import { Window } from "happy-dom";
import type { Reply } from "../src/shell/connection.ts";
import { LinksDialog } from "../src/shell/links/dialog.ts";
import { drawLinksControl, hideLinksControl } from "../src/shell/links/head.ts";
import { type HoldClock, LINK_HOLD_MS } from "../src/shell/links/hold.ts";
import { type LinkGroup, linkGroupsOf, WHOLE_SESSION } from "../src/shell/links/model.ts";
import { queueDialogClose } from "./queued-close.ts";

// The Links dialog (EXPERIENCE.md, "Links"; page contract, 3.1, claims F4, F5, F7, F8): the rows by
// kind, the control that opens a web address, "Open in its application" and every outcome's words,
// the network case, the redraw when links change, the holds on closing, focus and Escape.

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
const part = (name: string) => doc.querySelector(`[data-shell="${name}"]`) as HTMLElement;
const all = (selector: string) => [...doc.querySelectorAll<HTMLElement>(selector)];

const web = (key: number, url = `https://example.com/${key}`, name = `Web ${key}`): BoardLink => ({
  key,
  name,
  kind: "web",
  url,
});
const note = (key: number, file = `docs/note-${key}.md`, name = `Note ${key}`): BoardLink => ({
  key,
  name,
  kind: "markdown",
  file,
});
const sheet = (key: number, file = `docs/sheet-${key}.pdf`): BoardLink => ({
  key,
  name: `Sheet ${key}`,
  kind: "document",
  file,
});

const groups = (...sets: [string, BoardLink[]][]): LinkGroup[] =>
  sets.map(([heading, links]) => ({ heading, links }));

type Pending = { key: number; settle: (reply: Reply) => void };

let opens: Pending[];
let overlays: number;
let reads: BoardLink[];
let lan: boolean;
let dialog: LinksDialog;

// The tests outside the hold's own describe act on rows at once: their clock has no hold running.
// The hold itself is tested below with a clock moved by hand.
const spent: HoldClock = {
  now: () => 0,
  after: (_ms, run) => {
    run();
    return () => undefined;
  },
};

const done: Reply = { type: "done", version: "1.3", id: 1 } as Reply;
const refused = (reason: string): Reply =>
  ({ type: "refused", version: "1.3", id: 1, reason, detail: "" }) as Reply;

beforeEach(() => {
  doc.body.innerHTML =
    '<div data-shell="root"><button data-shell="links-open" type="button"><svg></svg><span class="as-links-word">Links</span><span class="as-links-count"></span></button></div>';
  opens = [];
  overlays = 0;
  reads = [];
  lan = false;
  dialog = new LinksDialog({
    open: (key) => new Promise<Reply>((settle) => opens.push({ key, settle })),
    overlayClosed: () => void overlays++,
    network: () => lan,
    readHere: (link) => void reads.push(link),
    clock: spent,
  });
});

const rows = () => all(".as-link");
const rowOf = (key: number) => doc.querySelector(`.as-link[data-key="${key}"]`) as HTMLElement;
const action = (row: HTMLElement, name: string) =>
  row.querySelector(`[data-action="${name}"]`) as HTMLElement | null;
const outcome = (row: HTMLElement) => row.querySelector(".as-link-outcome") as HTMLElement;
const dlg = () => part("links") as HTMLDialogElement;

describe("the dialog", () => {
  test("is made when needed, once, and opens as a modal named Links", () => {
    dialog.update(groups(["For the whole session", [web(1)]]));
    expect(part("links")).toBeNull();
    dialog.open();
    expect(dlg().open).toBe(true);
    expect(dlg().getAttribute("class")).toBe("as-dialog as-links");
    const title = doc.getElementById(dlg().getAttribute("aria-labelledby") ?? "") as HTMLElement;
    expect(title.textContent).toBe("Links");
    dialog.open();
    expect(all('[data-shell="links"]')).toHaveLength(1);
  });

  test("puts the focus on its title, not on a control", () => {
    dialog.update(groups([WHOLE_SESSION, [web(1)]]));
    dialog.open();
    expect(doc.activeElement).toBe(dlg().querySelector(".as-dialog-title"));
  });

  test("opens nothing when there are no links", () => {
    dialog.update([]);
    dialog.open();
    expect(part("links")).toBeNull();
  });

  test("draws the groups in the order given, each with its heading and its rows in order", () => {
    dialog.update(
      groups(
        ["For question 1", [web(1), note(2)]],
        ["For question 3", [sheet(3)]],
        [WHOLE_SESSION, [web(9)]],
      ),
    );
    dialog.open();
    const sections = all(".as-links-group");
    expect(sections.map((s) => s.querySelector("h3")?.textContent)).toEqual([
      "For question 1",
      "For question 3",
      WHOLE_SESSION,
    ]);
    expect(rows().map((row) => row.getAttribute("data-key"))).toEqual(["1", "2", "3", "9"]);
  });

  test("draws nothing before the user presses a control", () => {
    dialog.update(groups([WHOLE_SESSION, [web(1), note(2), sheet(3)]]));
    dialog.open();
    expect(opens).toEqual([]);
    expect(reads).toEqual([]);
  });
});

describe("a row", () => {
  test("shows the kind's icon, the name as text, the kind in words and the whole target, before the controls", () => {
    dialog.update(
      groups([WHOLE_SESSION, [web(1, "https://example.com/a/very/long?query=1#frag")]]),
    );
    dialog.open();
    const row = rowOf(1);
    expect([...row.children].map((child) => child.className)).toEqual([
      "as-link-name",
      "as-link-kind",
      "as-link-target",
      "as-link-actions",
      "as-link-outcome",
    ]);
    expect(row.getAttribute("data-kind")).toBe("web");
    expect(row.querySelector(".as-link-name svg.as-icon")).not.toBeNull();
    expect(row.querySelector(".as-link-name bdi")?.textContent).toBe("Web 1");
    expect(row.querySelector(".as-link-kind")?.textContent).toBe("Web page");
    expect(row.querySelector(".as-link-target")?.textContent).toBe(
      "https://example.com/a/very/long?query=1#frag",
    );
  });

  test("a row says what the link is: a service's mark and type word, a document's word alone, and a tooltip of detail on the name", () => {
    dialog.update(
      groups([
        WHOLE_SESSION,
        [
          web(1, "https://github.com/acme/app/pull/232", "Retry"),
          sheet(2, "docs/budget.numbers"),
          note(3),
        ],
      ]),
    );
    dialog.open();
    const word = (key: number) => rowOf(key).querySelector(".as-link-word")?.textContent;
    expect(word(1)).toBe("PR");
    expect(rowOf(1).querySelector(".as-link-name svg[data-glyph]")).not.toBeNull();
    // The kind in words stays, as the contract has it, and so does the whole target.
    expect(rowOf(1).querySelector(".as-link-kind")?.textContent).toBe("Web page");
    expect(word(2)).toBe("NUMBERS");
    expect(rowOf(2).querySelector(".as-link-name svg")).toBeNull();
    expect(word(3)).toBeUndefined();
    expect(rowOf(3).querySelector(".as-link-name svg[data-glyph]")).not.toBeNull();
    const name = rowOf(1).querySelector(".as-link-name") as HTMLElement;
    name.dispatchEvent(new window.Event("pointerenter") as never);
    const tip = part("link-tip");
    expect(tip.hidden).toBe(false);
    // In the dialog, which draws over everything else.
    expect(tip.closest("dialog")).toBe(dlg());
    expect(tip.querySelector("b")?.textContent).toBe("GitHub pull request #232");
    expect(tip.textContent).toContain("acme/app");
    name.dispatchEvent(new window.Event("pointerleave") as never);
    expect(tip.hidden).toBe(true);
  });

  test("the kinds have their words and their controls", () => {
    dialog.update(groups([WHOLE_SESSION, [web(1), note(2), sheet(3)]]));
    dialog.open();
    const controls = (key: number) =>
      [...rowOf(key).querySelectorAll(".as-link-actions > *")].map((c) => c.textContent?.trim());
    expect(rowOf(2).querySelector(".as-link-kind")?.textContent).toBe("Markdown file");
    expect(rowOf(3).querySelector(".as-link-kind")?.textContent).toBe("Document");
    expect(controls(1)).toEqual(["Open in a new tab"]);
    expect(controls(2)).toEqual(["Read here", "Open in its application"]);
    expect(controls(3)).toEqual(["Open in its application"]);
    expect(rowOf(2).querySelector(".as-link-target")?.textContent).toBe("docs/note-2.md");
  });

  test("the icon is the kind's own", () => {
    dialog.update(groups([WHOLE_SESSION, [web(1), note(2), sheet(3)]]));
    dialog.open();
    const paths = [1, 2, 3].map((key) => rowOf(key).querySelector("svg")?.innerHTML);
    expect(new Set(paths).size).toBe(3);
  });

  test("a name and a target are text: markup in them is shown, and no attribute holds them", () => {
    const hostile = '<img src="https://sink.test/x" onerror="alert(1)"><script>x()</script>';
    dialog.update(groups([WHOLE_SESSION, [note(1, 'docs/<b onclick="x()">.md', hostile)]]));
    dialog.open();
    const row = rowOf(1);
    expect(row.querySelector(".as-link-name bdi")?.textContent).toBe(hostile);
    expect(row.querySelector(".as-link-target bdi")?.textContent).toBe('docs/<b onclick="x()">.md');
    expect(dlg().querySelector("img, script, b")).toBeNull();
    for (const node of dlg().querySelectorAll("*")) {
      for (const attribute of node.getAttributeNames()) {
        expect(node.getAttribute(attribute)).not.toContain("sink.test");
        expect(node.getAttribute(attribute)).not.toContain("onclick");
      }
    }
  });

  test("a name in another direction cannot reorder the shell's words: it is in a bdi", () => {
    dialog.update(groups([WHOLE_SESSION, [web(1, "https://example.com/", "‮evil")]]));
    dialog.open();
    expect(rowOf(1).querySelector(".as-link-name bdi")?.textContent).toBe("‮evil");
  });
});

describe("the control that opens a web address", () => {
  test("is an a element with the address as written, a new tab, no opener and no referrer", () => {
    dialog.update(groups([WHOLE_SESSION, [web(1, "https://example.com/p?q=1#f")]]));
    dialog.open();
    const link = action(rowOf(1), "web") as HTMLAnchorElement;
    expect(link.tagName).toBe("A");
    expect(link.getAttribute("href")).toBe("https://example.com/p?q=1#f");
    expect(link.getAttribute("target")).toBe("_blank");
    expect(link.getAttribute("rel")).toBe("noopener noreferrer");
    expect(link.getAttribute("referrerpolicy")).toBe("no-referrer");
    expect(outcome(rowOf(1)).textContent).toBe("");
  });

  test("is not made for an address the browser reads as another host: the row says so", () => {
    dialog.update(groups([WHOLE_SESSION, [web(1, "http://0x7f.1/")]]));
    dialog.open();
    expect(rowOf(1).querySelector("a")).toBeNull();
    expect(action(rowOf(1), "web")).toBeNull();
    expect(outcome(rowOf(1)).textContent).toBe(
      "Not opened from here: your browser reads this address as another host.",
    );
    expect(outcome(rowOf(1)).getAttribute("data-outcome")).toBe("refused");
    expect(rowOf(1).querySelector(".as-link-target")?.textContent).toBe("http://0x7f.1/");
  });

  test("is not made for an address the contract's check refuses, whatever the kind says", () => {
    dialog.update(
      groups([WHOLE_SESSION, [web(1, "javascript:alert(1)"), web(2, "data:text/html,x")]]),
    );
    dialog.open();
    expect(dlg().querySelector("a")).toBeNull();
    expect(outcome(rowOf(1)).textContent).toBe(
      "Not opened from here: AskStage opens web addresses only.",
    );
    expect(outcome(rowOf(2)).getAttribute("data-outcome")).toBe("refused");
  });

  test("is the only a in the dialog, and no other control of it calls window.open", () => {
    const calls: unknown[] = [];
    const real = (window as unknown as { open: unknown }).open;
    (window as unknown as { open: unknown }).open = (...args: unknown[]) => void calls.push(args);
    dialog.update(groups([WHOLE_SESSION, [web(1), note(2)]]));
    dialog.open();
    // Pressing the `a` is the browser's own act, which happy-dom imitates with its own window.open.
    (action(rowOf(2), "open") as HTMLElement).click();
    (action(rowOf(2), "read") as HTMLElement).click();
    expect(calls).toEqual([]);
    expect(all("a")).toHaveLength(1);
    (window as unknown as { open: unknown }).open = real;
  });
});

describe("Open in its application", () => {
  const start = (link: BoardLink = note(1)) => {
    dialog.update(groups([WHOLE_SESSION, [link]]));
    dialog.open();
    return rowOf(link.key);
  };

  test("sends the open request with the link's key, and waits with its control off", () => {
    const row = start(note(7));
    const button = action(row, "open") as HTMLButtonElement;
    button.click();
    expect(opens.map((open) => open.key)).toEqual([7]);
    expect(button.disabled).toBe(true);
    button.click();
    expect(opens).toHaveLength(1);
  });

  test("says that the system was asked, and gives the control back", async () => {
    const row = start();
    const button = action(row, "open") as HTMLButtonElement;
    button.click();
    opens[0]?.settle(done);
    await later();
    expect(outcome(row).textContent).toBe("Asked your system to open it.");
    expect(outcome(row).getAttribute("data-outcome")).toBe("asked");
    expect(button.disabled).toBe(false);
  });

  const refusals: [string, string][] = [
    [
      "link-missing",
      "Not opened: the file is no longer there, or is no longer a plain file of the project.",
    ],
    [
      "no-opener",
      "Not opened: nothing on this machine can open files for AskStage. The file is docs/note-1.md, in your project.",
    ],
    [
      "open-failed",
      "Not opened: the system could not start an application for it. The file is docs/note-1.md, in your project.",
    ],
    ["open-busy", "Not opened: another file is being opened. Try again in a moment."],
    [
      "link-not-iwork",
      "Not opened: the file is not an iWork document, which is a single file of a ZIP archive. The file is docs/note-1.md, in your project.",
    ],
    [
      "link-name",
      "Not opened: on this system AskStage opens only files whose path is made of letters, digits, spaces, dots, hyphens and underscores. The file is docs/note-1.md, in your project.",
    ],
    [
      "not-local",
      "Files open in an application only on the machine that runs the session. This board is reached over the network.",
    ],
    ["link-kind", "Not opened: the session refused it (link-kind)."],
    ["schema", "Not opened: the session refused it (schema)."],
  ];
  for (const [reason, words] of refusals) {
    test(`says why for ${reason}, as a refusal`, async () => {
      const row = start();
      const button = action(row, "open") as HTMLButtonElement;
      button.click();
      opens[0]?.settle(refused(reason));
      await later();
      expect(outcome(row).textContent).toBe(words);
      expect(outcome(row).getAttribute("data-outcome")).toBe("refused");
      expect(button.disabled).toBe(false);
    });
  }

  test("the file in a message is the link's own path, as text in a bdi", async () => {
    const row = start(note(1, "docs/<i>odd</i> name.md"));
    (action(row, "open") as HTMLElement).click();
    opens[0]?.settle(refused("no-opener"));
    await later();
    expect(outcome(row).querySelector("bdi")?.textContent).toBe("docs/<i>odd</i> name.md");
    expect(outcome(row).querySelector("i")).toBeNull();
  });

  test("says the board lost its connection when the socket closed before an answer", async () => {
    const row = start();
    (action(row, "open") as HTMLElement).click();
    opens[0]?.settle({ type: "offline", id: 1 });
    await later();
    expect(outcome(row).textContent).toBe(
      "Not opened: the board lost its connection to the session.",
    );
    expect(outcome(row).getAttribute("data-outcome")).toBe("refused");
  });

  test("a new press clears the outcome before it asks again", async () => {
    const row = start();
    const button = action(row, "open") as HTMLButtonElement;
    button.click();
    opens[0]?.settle(refused("open-busy"));
    await later();
    button.click();
    expect(outcome(row).textContent).toBe("");
    expect(outcome(row).getAttribute("data-outcome")).toBeNull();
  });

  test("unknown-link draws the dialog again from the current links, under the changed line", async () => {
    const row = start(note(1));
    (action(row, "open") as HTMLElement).click();
    // The session's `board` with new links arrives first, then the refusal.
    dialog.update(groups([WHOLE_SESSION, [note(5, "docs/new.md", "New note")]]));
    opens[0]?.settle(refused("unknown-link"));
    await later();
    expect(rows().map((r) => r.getAttribute("data-key"))).toEqual(["5"]);
    expect(part("links").querySelector(".as-links-changed")?.textContent).toBe(
      "These links changed. Here are the current ones.",
    );
  });

  test("unknown-link with the links not yet replaced draws the ones it has again, with the line", async () => {
    const row = start(note(1));
    (action(row, "open") as HTMLElement).click();
    opens[0]?.settle(refused("unknown-link"));
    await later();
    const changed = part("links").querySelector(".as-links-changed") as HTMLElement;
    expect(changed.hidden).toBe(false);
    expect(rows()).toHaveLength(1);
    expect(outcome(rowOf(1)).textContent).toBe("");
  });

  test("an answer for a row the dialog no longer draws is dropped", async () => {
    const row = start(note(1));
    (action(row, "open") as HTMLElement).click();
    dialog.update(groups([WHOLE_SESSION, [note(2)]]));
    opens[0]?.settle(done);
    await later();
    expect(rows().map((r) => r.getAttribute("data-key"))).toEqual(["2"]);
    expect(outcome(rowOf(2)).textContent).toBe("");
  });

  test("a key sent is never a key the dialog does not hold: nothing old is sent after a redraw", () => {
    start(note(1));
    dialog.update(groups([WHOLE_SESSION, [note(2)]]));
    expect(action(rowOf(2), "open")).not.toBeNull();
    expect(doc.querySelector('.as-link[data-key="1"]')).toBeNull();
    // A press on the new row sends the new number, and the old number is never sent.
    (action(rowOf(2), "open") as HTMLElement).click();
    expect(opens.map((o) => o.key)).toEqual([2]);
  });
});

describe("Read here", () => {
  test("hands the link to the view's seam, which the dialog stays under", () => {
    dialog.update(groups([WHOLE_SESSION, [note(1), note(2)]]));
    dialog.open();
    (action(rowOf(2), "read") as HTMLElement).click();
    expect(reads.map((link) => link.key)).toEqual([2]);
    expect(dlg().open).toBe(true);
    expect(overlays).toBe(0);
  });

  test("is back from the view: the dialog is drawn again from the current links, the focus on the row's Read here", () => {
    dialog.update(groups([WHOLE_SESSION, [note(1), note(2)]]));
    dialog.open();
    dialog.update(groups([WHOLE_SESSION, [note(1), note(2), web(3)]]));
    dialog.backFromView(2);
    expect(rows()).toHaveLength(3);
    expect(doc.activeElement).toBe(action(rowOf(2), "read"));
  });

  test("when the link is gone the focus goes to the title", () => {
    dialog.update(groups([WHOLE_SESSION, [note(1), note(2)]]));
    dialog.open();
    dialog.update(groups([WHOLE_SESSION, [note(4)]]));
    dialog.backFromView(2);
    expect(doc.activeElement).toBe(dlg().querySelector(".as-dialog-title"));
    expect(rows().map((r) => r.getAttribute("data-key"))).toEqual(["4"]);
  });

  test("when the links are none it closes, and the board is told", () => {
    dialog.update(groups([WHOLE_SESSION, [note(1)]]));
    dialog.open();
    dialog.update([]);
    dialog.backFromView(1);
    expect(dlg().open).toBe(false);
    expect(overlays).toBe(1);
  });
});

describe("a board reached over the network", () => {
  test("has no Open in its application anywhere, and says why once, above the links", () => {
    lan = true;
    dialog.update(groups([WHOLE_SESSION, [web(1), note(2), sheet(3)]]));
    dialog.open();
    expect(all('[data-action="open"]')).toEqual([]);
    expect(all("button, a").some((c) => c.textContent?.includes("Open in its application"))).toBe(
      false,
    );
    const notes = all(".as-links-note");
    expect(notes).toHaveLength(1);
    expect(notes[0]?.textContent).toBe(
      "Files open in an application only on the machine that runs the session. This board is reached over the network.",
    );
    // Above the links.
    const FOLLOWING = 4;
    const position = (notes[0] as HTMLElement).compareDocumentPosition(rowOf(1));
    expect(position & FOLLOWING).toBeTruthy();
  });

  test("keeps Read here and the web page's control", () => {
    lan = true;
    dialog.update(groups([WHOLE_SESSION, [web(1), note(2), sheet(3)]]));
    dialog.open();
    expect(action(rowOf(1), "web")).not.toBeNull();
    expect(action(rowOf(2), "read")).not.toBeNull();
    // A document has no control of its own to offer there: its row still names it and says so.
    expect(rowOf(3).querySelector(".as-link-actions")?.children).toHaveLength(0);
  });

  test("on this machine there is no note", () => {
    dialog.update(groups([WHOLE_SESSION, [note(1)]]));
    dialog.open();
    expect(all(".as-links-note")).toEqual([]);
  });
});

describe("when the links change", () => {
  test("a dialog that is open is drawn again with the changed line, once the links differ", () => {
    dialog.update(groups([WHOLE_SESSION, [web(1)]]));
    dialog.open();
    const before = rowOf(1);
    dialog.update(groups([WHOLE_SESSION, [web(1)]]));
    expect(rowOf(1)).toBe(before);
    expect((part("links").querySelector(".as-links-changed") as HTMLElement).hidden).toBe(true);
    dialog.update(groups([WHOLE_SESSION, [web(2)]]));
    expect(rows().map((r) => r.getAttribute("data-key"))).toEqual(["2"]);
    const changed = part("links").querySelector(".as-links-changed") as HTMLElement;
    expect(changed.hidden).toBe(false);
    expect(changed.textContent).toBe("These links changed. Here are the current ones.");
    expect(changed.getAttribute("role")).toBe("status");
  });

  test("a closed dialog opens at its next time with the current links and no changed line", async () => {
    dialog.update(groups([WHOLE_SESSION, [web(1)]]));
    dialog.open();
    dialog.update(groups([WHOLE_SESSION, [web(2)]]));
    part("links-close").click();
    await later();
    dialog.open();
    expect(rows().map((r) => r.getAttribute("data-key"))).toEqual(["2"]);
    expect((part("links").querySelector(".as-links-changed") as HTMLElement).hidden).toBe(true);
  });

  test("a focus inside the rows that were replaced goes to the title", () => {
    dialog.update(groups([WHOLE_SESSION, [note(1)]]));
    dialog.open();
    (action(rowOf(1), "read") as HTMLElement).focus();
    dialog.update(groups([WHOLE_SESSION, [note(2)]]));
    expect(doc.activeElement).toBe(dlg().querySelector(".as-dialog-title"));
  });

  test("a focus on Close stays there", () => {
    dialog.update(groups([WHOLE_SESSION, [note(1)]]));
    dialog.open();
    part("links-close").focus();
    dialog.update(groups([WHOLE_SESSION, [note(2)]]));
    expect(doc.activeElement).toBe(part("links-close"));
  });

  test("links that become none close it, and the board is told in the same turn", () => {
    dialog.update(groups([WHOLE_SESSION, [web(1)]]));
    dialog.open();
    dialog.update([]);
    expect(dlg().open).toBe(false);
    expect(overlays).toBe(1);
  });

  test("a closed dialog hears no tell when the links become none", () => {
    dialog.update(groups([WHOLE_SESSION, [web(1)]]));
    dialog.update([]);
    expect(overlays).toBe(0);
  });
});

describe("T-2: the controls of rows drawn again by the agent's update are held for a second", () => {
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
  let held: LinksDialog;
  beforeEach(() => {
    time = hand();
    held = new LinksDialog({
      open: (key) => new Promise<Reply>((settle) => opens.push({ key, settle })),
      overlayClosed: () => void overlays++,
      network: () => lan,
      readHere: (link) => void reads.push(link),
      clock: time.clock,
    });
  });
  const mixed = (n: number) => groups([WHOLE_SESSION, [web(n), note(n + 1), sheet(n + 2)]]);
  const press = (control: HTMLElement | null, type = "click") => {
    const event = new window.MouseEvent(type, {
      bubbles: true,
      cancelable: true,
      button: type === "click" ? 0 : 1,
    });
    (control as HTMLElement).dispatchEvent(event as unknown as Event);
    return event.defaultPrevented;
  };

  test("F2: the first drawing holds the rows' controls too, for a second from the opening: a press does nothing", () => {
    held.update(mixed(1));
    held.open();
    const controls = all(".as-link-actions > *");
    expect(controls).toHaveLength(4);
    for (const control of controls) expect(control.getAttribute("aria-disabled")).toBe("true");
    press(action(rowOf(2), "read"));
    press(action(rowOf(3), "open"));
    expect(press(action(rowOf(1), "web"))).toBe(true);
    expect(reads).toEqual([]);
    expect(opens).toEqual([]);
    time.advance(LINK_HOLD_MS - 1);
    press(action(rowOf(2), "read"));
    expect(reads).toEqual([]);
    time.advance(1);
    expect(all('[aria-disabled="true"]')).toEqual([]);
    press(action(rowOf(2), "read"));
    expect(reads.map((link) => link.key)).toEqual([2]);
    press(action(rowOf(3), "open"));
    expect(opens.map((o) => o.key)).toEqual([3]);
    expect(press(action(rowOf(1), "web"))).toBe(false);
  });

  test("after a redraw from changed links every control of a row is held in how it reads, and a press does nothing", () => {
    held.update(mixed(1));
    held.open();
    held.update(mixed(11));
    const controls = all(".as-link-actions > *");
    expect(controls).toHaveLength(4);
    for (const control of controls) expect(control.getAttribute("aria-disabled")).toBe("true");
    expect(press(action(rowOf(11), "web"))).toBe(true);
    press(action(rowOf(12), "read"));
    press(action(rowOf(12), "open"));
    press(action(rowOf(13), "open"));
    expect(reads).toEqual([]);
    expect(opens).toEqual([]);
    expect(overlays).toBe(0);
  });

  test("a middle click on the web control, which the browser opens in a tab by itself, is held too", () => {
    held.update(mixed(1));
    held.open();
    held.update(mixed(11));
    expect(press(action(rowOf(11), "web"), "auxclick")).toBe(true);
    time.advance(LINK_HOLD_MS);
    expect(press(action(rowOf(11), "web"), "auxclick")).toBe(false);
  });

  test("the hold is the answers drawer's second: held until it is over, live after, in handler and look", () => {
    expect(LINK_HOLD_MS).toBe(1_000);
    held.update(mixed(1));
    held.open();
    held.update(mixed(11));
    time.advance(LINK_HOLD_MS - 1);
    press(action(rowOf(12), "read"));
    expect(reads).toEqual([]);
    expect(action(rowOf(12), "read")?.getAttribute("aria-disabled")).toBe("true");
    time.advance(1);
    expect(all('[aria-disabled="true"]')).toEqual([]);
    expect(press(action(rowOf(11), "web"))).toBe(false);
    press(action(rowOf(12), "read"));
    press(action(rowOf(13), "open"));
    expect(reads.map((link) => link.key)).toEqual([12]);
    expect(opens.map((o) => o.key)).toEqual([13]);
  });

  test("a press that is a key, Enter or Space, ends as a click and is held the same", () => {
    held.update(mixed(1));
    held.open();
    held.update(mixed(11));
    (action(rowOf(12), "read") as HTMLButtonElement).focus();
    action(rowOf(12), "read")?.dispatchEvent(
      new window.KeyboardEvent("keydown", { key: "Enter", bubbles: true }) as unknown as Event,
    );
    press(action(rowOf(12), "read"));
    expect(reads).toEqual([]);
  });

  test("a held control stays focusable: it is not disabled", () => {
    held.update(mixed(1));
    held.open();
    held.update(mixed(11));
    expect((action(rowOf(12), "read") as HTMLButtonElement).disabled).toBe(false);
  });

  test("a redraw after the agent's answer to a press on a replaced row holds the new rows", async () => {
    held.update(mixed(1));
    held.open();
    press(action(rowOf(3), "open"));
    held.update(groups([WHOLE_SESSION, [sheet(5)]]));
    // The old row is gone; its refusal draws the dialog again from the current links.
    opens[0]?.settle(refused("unknown-link"));
    await later();
    expect(action(rowOf(5), "open")?.getAttribute("aria-disabled")).toBe("true");
  });

  test("X-4: coming back from the view holds the rows' controls for a second, the links changed or not", () => {
    for (const changed of [false, true]) {
      held.update(groups([WHOLE_SESSION, [note(1), sheet(2), web(3)]]));
      held.open();
      time.advance(LINK_HOLD_MS);
      expect(all('[aria-disabled="true"]')).toEqual([]);
      if (changed) held.update(groups([WHOLE_SESSION, [note(1), sheet(2), web(3), sheet(4)]]));
      held.backFromView(1);
      const controls = all(".as-link-actions > *");
      expect(controls.length).toBeGreaterThan(0);
      for (const control of controls) expect(control.getAttribute("aria-disabled")).toBe("true");
      // The second click of a double click on the view's Close lands on a row's control.
      press(action(rowOf(1), "read"));
      press(action(rowOf(2), "open"));
      expect(press(action(rowOf(3), "web"))).toBe(true);
      expect(reads).toEqual([]);
      expect(opens).toEqual([]);
      time.advance(LINK_HOLD_MS - 1);
      press(action(rowOf(2), "open"));
      expect(opens).toEqual([]);
      time.advance(1);
      expect(all('[aria-disabled="true"]')).toEqual([]);
      press(action(rowOf(2), "open"));
      expect(opens.map((o) => o.key)).toEqual([2]);
      opens.length = 0;
      part("links-close").click();
    }
  });

  test("X-4: the notice that the links changed is not shown by coming back from the view when they did not", () => {
    held.update(groups([WHOLE_SESSION, [note(1)]]));
    held.open();
    held.backFromView(1);
    expect((dlg().querySelector(".as-links-changed") as HTMLElement).hidden).toBe(true);
    // A change the agent made shows it, as before, with the hold.
    held.update(groups([WHOLE_SESSION, [note(1), note(2)]]));
    expect((dlg().querySelector(".as-links-changed") as HTMLElement).hidden).toBe(false);
    expect(action(rowOf(2), "read")?.getAttribute("aria-disabled")).toBe("true");
  });

  const changedLine = () => (dlg().querySelector(".as-links-changed") as HTMLElement).hidden;

  test("F1: links replaced while the view covers the dialog show the changed line when the view closes, once", () => {
    held.update(groups([WHOLE_SESSION, [note(1)]]));
    held.open();
    time.advance(LINK_HOLD_MS);
    press(action(rowOf(1), "read"));
    expect(reads.map((link) => link.key)).toEqual([1]);
    // The agent replaces the links under the view: the line is drawn, behind it.
    held.update(groups([WHOLE_SESSION, [note(1), note(2)]]));
    held.backFromView(1);
    expect(changedLine()).toBe(false);
    expect(rows().map((r) => r.getAttribute("data-key"))).toEqual(["1", "2"]);
    expect(action(rowOf(2), "read")?.getAttribute("aria-disabled")).toBe("true");
    // A later return with nothing changed shows no line.
    time.advance(LINK_HOLD_MS);
    press(action(rowOf(1), "read"));
    held.backFromView(1);
    expect(changedLine()).toBe(true);
  });

  test("F1: a change the user saw before the view opened is not shown again when the view closes", () => {
    held.update(groups([WHOLE_SESSION, [note(1)]]));
    held.open();
    time.advance(LINK_HOLD_MS);
    held.update(groups([WHOLE_SESSION, [note(1), note(2)]]));
    expect(changedLine()).toBe(false);
    time.advance(LINK_HOLD_MS);
    press(action(rowOf(1), "read"));
    held.backFromView(1);
    expect(changedLine()).toBe(true);
  });

  test("F1: a change under the view is forgotten when the dialog closes and opens again", async () => {
    held.update(groups([WHOLE_SESSION, [note(1)]]));
    held.open();
    held.update(groups([WHOLE_SESSION, [note(1), note(2)]]));
    part("links-close").click();
    await later();
    held.open();
    held.backFromView(1);
    expect(changedLine()).toBe(true);
  });

  test("each opening holds the rows for a whole second of its own, whatever hold ran before", async () => {
    held.update(mixed(1));
    held.open();
    held.update(mixed(11));
    part("links-close").click();
    await later();
    time.advance(LINK_HOLD_MS - 100);
    held.open();
    // The opening holds the rows for a whole second of its own, not what is left of the old hold.
    press(action(rowOf(12), "read"));
    expect(reads).toEqual([]);
    time.advance(LINK_HOLD_MS);
    expect(all('[aria-disabled="true"]')).toEqual([]);
    press(action(rowOf(12), "read"));
    expect(reads.map((link) => link.key)).toEqual([12]);
  });

  test("a second change inside the hold holds the newest rows for a whole second again", () => {
    held.update(mixed(1));
    held.open();
    held.update(mixed(11));
    time.advance(600);
    held.update(mixed(21));
    time.advance(600);
    press(action(rowOf(22), "read"));
    expect(reads).toEqual([]);
    time.advance(400);
    press(action(rowOf(22), "read"));
    expect(reads.map((link) => link.key)).toEqual([22]);
  });
});

describe("closing", () => {
  const openIt = () => {
    dialog.update(groups([WHOLE_SESSION, [web(1)]]));
    dialog.open();
  };

  test("the board is told at the click on Close, once, in the same turn", async () => {
    openIt();
    expect(overlays).toBe(0);
    part("links-close").click();
    expect(dlg().open).toBe(false);
    expect(overlays).toBe(1);
    await later();
    expect(overlays).toBe(1);
  });

  test("Escape (the cancel event) tells it, once, and the close that follows does not tell again", async () => {
    openIt();
    dlg().dispatchEvent(new window.Event("cancel", { cancelable: true }) as unknown as Event);
    expect(overlays).toBe(1);
    dlg().close();
    await later();
    expect(overlays).toBe(1);
  });

  test("a close the shell makes tells it at the close event", async () => {
    openIt();
    dlg().close();
    await later();
    expect(overlays).toBe(1);
  });

  test("every opening is told once when it closes", async () => {
    openIt();
    part("links-close").click();
    await later();
    dialog.open();
    part("links-close").click();
    await later();
    expect(overlays).toBe(2);
  });

  test("the focus goes back to the Links control", async () => {
    openIt();
    part("links-close").click();
    await later();
    expect(doc.activeElement).toBe(part("links-open"));
  });

  test("holds no control that sends, postpones, declines or closes the session", () => {
    dialog.update(groups([WHOLE_SESSION, [web(1), note(2), sheet(3)]]));
    dialog.open();
    const names = all("#as-links-title ~ * button, .as-links button").map((b) => b.textContent);
    expect(names.every((name) => /Read here|Open in its application|Close/.test(name ?? ""))).toBe(
      true,
    );
  });
});

describe("the head's control", () => {
  test("shows the number of links with the word, and names itself for a screen reader", () => {
    const button = part("links-open");
    drawLinksControl(button, 3);
    expect(button.hidden).toBe(false);
    expect(button.querySelector(".as-links-count")?.textContent).toBe("3");
    expect(button.getAttribute("aria-label")).toBe("Links 3");
    drawLinksControl(button, 12);
    expect(button.querySelector(".as-links-count")?.textContent).toBe("12");
  });

  test("is hidden when there is no link, and when the board ended", () => {
    const button = part("links-open");
    drawLinksControl(button, 2);
    drawLinksControl(button, 0);
    expect(button.hidden).toBe(true);
    drawLinksControl(button, 1);
    hideLinksControl(button);
    expect(button.hidden).toBe(true);
  });
});

test("the groups of a document feed the dialog as they are", () => {
  const groupsOf = linkGroupsOf(
    {
      askId: "a",
      title: "t",
      agentName: "x",
      questions: [{ id: "q1", wording: 1, title: "Q", links: [web(1)] }],
      pages: [],
      links: [note(2)],
    },
    ["q1"],
  );
  dialog.update(groupsOf);
  dialog.open();
  expect(rows().map((r) => r.getAttribute("data-key"))).toEqual(["1", "2"]);
});
