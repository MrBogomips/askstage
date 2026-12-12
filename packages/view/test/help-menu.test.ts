import { afterAll, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import { ISSUE_NEW_URL } from "@askstage/contract";
import { Window } from "happy-dom";
import { shellDocument } from "../src/shell/document.ts";
import { HELP_EVENT, HelpMenu } from "../src/shell/feedback/help.ts";
import { HELP_MARKUP } from "../src/shell/feedback/markup.ts";

// The Help menu (EXPERIENCE.md, "Feedback and bug reports" steps 1 and 2, and "Help and the
// legend"): four groups, each item with an icon, what the Feedback items do said before the click,
// the product's name in its own case, and the confirmation in sentence case with a tick.

const window = new Window();
const globals = globalThis as unknown as { document?: unknown; window?: unknown };
beforeAll(() => {
  globals.document = window.document;
  globals.window = window;
});
afterAll(() => {
  delete globals.document;
  delete globals.window;
});

const doc = window.document as unknown as Document;
const part = (name: string) => doc.querySelector(`[data-shell="${name}"]`) as HTMLElement;
const item = (help: string) => doc.querySelector(`[data-help="${help}"]`) as HTMLElement;

const HOW_OPEN =
  "Your agent asks you a few questions in the chat and drafts the Issue. You read it and post it yourself.";
const HOW_CLOSED = "Each opens GitHub’s form in a new tab.";

let closed: boolean;
let sent: string[];
let reply: string | undefined;
let opened: string[];
let legends: number;
let shortcuts: number;
let drafts: number;
let overlays: number;
let menu: HelpMenu;

beforeEach(() => {
  doc.body.innerHTML = `<div data-shell="root">${HELP_MARKUP}</div>`;
  closed = false;
  sent = [];
  reply = undefined;
  opened = [];
  legends = 0;
  shortcuts = 0;
  drafts = 0;
  overlays = 0;
  (window as unknown as { open: unknown }).open = (address: string) => void opened.push(address);
  menu = new HelpMenu({
    chat: async (text) => {
      sent.push(text);
      return reply;
    },
    closed: () => closed,
    openDraft: () => void drafts++,
    openLegend: () => void legends++,
    openShortcuts: () => void shortcuts++,
    overlayClosed: () => void overlays++,
  });
});

const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

describe("what the menu holds", () => {
  test("three groups, Learn, Feedback and About, in that order, each with its items", () => {
    const labels = [...part("help-menu").querySelectorAll(".as-menu-label")].map(
      (label) => label.textContent,
    );
    expect(labels).toEqual(["Learn", "Feedback", "About"]);
    const items = [...part("help-menu").querySelectorAll('[data-shell="help-item"]')];
    expect(items.map((each) => each.getAttribute("data-help"))).toEqual([
      "docs",
      "legend",
      "keys",
      "draft",
      "bug",
      "feedback",
      "source",
    ]);
    expect(items.map((each) => each.getAttribute("role"))).toEqual(Array(7).fill("menuitem"));
    expect(items.map((each) => each.textContent?.replace(/\s+/g, " ").trim())).toEqual([
      "How AskStage works (opens a new tab)",
      "What the marks mean",
      "Keyboard shortcuts?",
      "Open your drafted Issue",
      "Report a bug",
      "Give feedback",
      "Source on GitHub (opens a new tab)",
    ]);
  });

  test("each group's items are a group of their own, named by the group's label, so a screen reader walking the items hears it", () => {
    const groups = [...part("help-menu").querySelectorAll('[role="group"]')];
    expect(groups).toHaveLength(3);
    const names = groups.map((group) => {
      const label = doc.getElementById(group.getAttribute("aria-labelledby") ?? "");
      expect(label?.getAttribute("class")).toBe("as-menu-label");
      return label?.textContent;
    });
    expect(names).toEqual(["Learn", "Feedback", "About"]);
    expect(
      groups.map((group) =>
        [...group.querySelectorAll('[data-shell="help-item"]')].map((each) =>
          each.getAttribute("data-help"),
        ),
      ),
    ).toEqual([["docs", "legend", "keys"], ["draft", "bug", "feedback"], ["source"]]);
  });

  test("Report a bug and Give feedback are described by the line that says what they do; the others by none", () => {
    const how = part("help-how");
    expect(how.id).not.toBe("");
    for (const help of ["bug", "feedback"]) {
      expect(item(help).getAttribute("aria-describedby")).toBe(how.id);
    }
    for (const help of ["docs", "legend", "keys", "draft", "source"]) {
      expect(item(help).hasAttribute("aria-describedby")).toBe(false);
    }
    // The line stays what it says as the session closes: the items point at the element, not the words.
    closed = true;
    menu.refresh();
    expect(
      doc.getElementById(item("bug").getAttribute("aria-describedby") ?? "")?.textContent,
    ).toBe(HOW_CLOSED);
  });

  test("each item starts with an icon of the board's set", () => {
    for (const each of part("help-menu").querySelectorAll('[data-shell="help-item"]')) {
      expect(each.firstElementChild?.getAttribute("class")).toBe("as-icon");
      expect(each.firstElementChild?.getAttribute("aria-hidden")).toBe("true");
    }
  });

  test("the two links open a new tab, show the out arrow and say so to a screen reader", () => {
    for (const help of ["docs", "source"]) {
      const link = item(help);
      expect(link.tagName).toBe("A");
      expect(link.getAttribute("target")).toBe("_blank");
      expect(link.getAttribute("rel")).toBe("noopener noreferrer");
      expect(link.querySelector('.as-icon[data-size="s"]')).not.toBeNull();
      expect(link.querySelector(".as-visually-hidden")?.textContent).toBe(" (opens a new tab)");
    }
  });

  test("the product's name is written as it is, never as a label's capitals", () => {
    expect(item("docs").querySelector(".as-name")?.textContent).toBe("AskStage");
    const about = part("help-version");
    expect(about.getAttribute("class")).toBe("as-menu-about");
    expect(about.querySelector(".as-wordmark")?.innerHTML).toBe("<i>Ask</i><b>Stage</b>");
  });

  test("the version number is the build's, after the wordmark", () => {
    const page = shellDocument([], "", "1.2.3");
    expect(page).toContain(
      '<p data-shell="help-version" class="as-menu-about"><span class="as-wordmark"><i>Ask</i><b>Stage</b></span> <span>1.2.3</span></p>',
    );
  });

  test("a place for the confirmation: a status in the menu's own words, hidden until a click", () => {
    const note = part("help-note");
    expect(note.getAttribute("role")).toBe("status");
    expect(note.getAttribute("class")).toBe("as-menu-text as-menu-done");
    expect(note.hidden).toBe(true);
  });
});

describe("what the Feedback group says", () => {
  test("while the agent can answer, that it asks in the chat and drafts the Issue", () => {
    expect(part("help-how").textContent).toBe(HOW_OPEN);
    expect(part("help-how").getAttribute("class")).toBe("as-menu-text");
  });

  test("once nobody can answer, that each item opens GitHub's form", () => {
    closed = true;
    menu.refresh();
    expect(part("help-how").textContent).toBe(HOW_CLOSED);
    closed = false;
    menu.refresh();
    expect(part("help-how").textContent).toBe(HOW_OPEN);
  });

  test("the drafted Issue shows only with a draft, in its place before the two items", () => {
    expect(item("draft").hidden).toBe(true);
    menu.hasDraft = true;
    expect(item("draft").hidden).toBe(false);
    expect(item("draft").nextElementSibling).toBe(item("bug"));
    menu.hasDraft = false;
    expect(item("draft").hidden).toBe(true);
  });
});

describe("what the items do", () => {
  test("Report a bug and Give feedback tell the agent in fixed words and confirm with a tick", async () => {
    item("bug").click();
    await settle();
    expect(sent).toEqual(["I want to report a bug in AskStage."]);
    const note = part("help-note");
    expect(note.hidden).toBe(false);
    expect(note.textContent).toBe(
      "Sent to your agent. It will ask you a few questions in the chat.",
    );
    expect(note.querySelector('.as-icon[data-size="s"]')).not.toBeNull();
    item("feedback").click();
    await settle();
    expect(sent.at(-1)).toBe("I want to give feedback on AskStage.");
  });

  test("a message the session refused says so, with no tick", async () => {
    reply = "the session is busy";
    item("bug").click();
    await settle();
    const note = part("help-note");
    expect(note.hidden).toBe(false);
    expect(note.textContent).toBe("Not sent to the agent (the session is busy).");
    expect(note.querySelector(".as-icon")).toBeNull();
  });

  test("once closed, both open GitHub's empty format in a new tab and send nothing", () => {
    closed = true;
    item("bug").click();
    item("feedback").click();
    expect(opened).toEqual([
      `${ISSUE_NEW_URL}?template=bug.md`,
      `${ISSUE_NEW_URL}?template=feedback.md`,
    ]);
    expect(sent).toEqual([]);
    expect(part("help-note").hidden).toBe(true);
  });

  test("the legend, the keys and the drafted Issue close the menu and open what they name", () => {
    part("help-menu").hidden = false;
    item("keys").click();
    expect(shortcuts).toBe(1);
    expect(part("help-menu").hidden).toBe(true);
    part("help-menu").hidden = false;
    item("legend").click();
    expect(legends).toBe(1);
    expect(part("help-menu").hidden).toBe(true);
    part("help-menu").hidden = false;
    menu.hasDraft = true;
    item("draft").click();
    expect(drafts).toBe(1);
    expect(part("help-menu").hidden).toBe(true);
  });

  test("the closing screen's event asks for the same", async () => {
    part("root").dispatchEvent(
      new window.CustomEvent(HELP_EVENT, { detail: { action: "feedback" } }) as unknown as Event,
    );
    await settle();
    expect(sent).toEqual(["I want to give feedback on AskStage."]);
  });
});

describe("what the menu covered", () => {
  test("tells the board each time the menu closes, so the holds start again, and not when it was shut", () => {
    part("help").click();
    expect(overlays).toBe(0);
    part("help").click();
    expect(overlays).toBe(1);
    part("help").click();
    part("help-menu").dispatchEvent(
      new window.KeyboardEvent("keydown", { key: "Escape", bubbles: true }) as unknown as Event,
    );
    expect(overlays).toBe(2);
    // Choosing "What the marks mean" closes the menu, then opens the legend.
    part("help").click();
    (part("help-menu").querySelector('[data-help="legend"]') as HTMLElement).click();
    expect(overlays).toBe(3);
    expect(legends).toBe(1);
  });
});
