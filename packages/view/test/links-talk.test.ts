import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import type { BoardDocument, BoardLink } from "@askstage/contract";
import { Window } from "happy-dom";
import type { ThreadItem } from "../src/shell/chat-model.ts";
import type { Reply, Request } from "../src/shell/connection.ts";
import { Passages } from "../src/shell/links/about-model.ts";
import { Links } from "../src/shell/links/index.ts";
import { queueDialogClose } from "./queued-close.ts";

// Talking to the agent about the file in the enlarged view (Issue #197; EXPERIENCE.md, "Links", 7):
// the chat with a reference that a selection or a clicked block narrows, and questions pinned to a
// passage. The user's own act is the only source of a selection; nothing is sent before Send.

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

const notes: BoardLink = { key: 5, name: "Notes", kind: "markdown", file: "docs/notes.md" };
const board: BoardDocument = {
  askId: "a",
  title: "t",
  agentName: "agent",
  questions: [{ id: "q1", wording: 1, title: "One", links: [notes] }],
  pages: [],
};
const TEXT =
  "# Top\n\nintro\n\n## Risks\n\nrisk text\n\n### Detail\n\ndetail text\n\n## Other\n\nother text\n";

let links: Links;
let sent: Request[];
let closed: boolean;
let text: string;

beforeEach(() => {
  doc.body.innerHTML =
    '<button data-shell="links-open" type="button" hidden><span class="as-links-count"></span></button><aside data-shell="ref" class="as-ref" hidden></aside>';
  sent = [];
  closed = false;
  text = TEXT;
  links = new Links({
    open: async () => ({ type: "done", version: "1.8", id: 1 }) as never,
    overlayClosed: () => undefined,
    said: () => undefined,
    replaced: () => undefined,
    network: () => false,
    pane: {
      element: () => one('[data-shell="ref"]'),
      wide: () => true,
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
    read: async (key) => ({ type: "document", version: "1.8", id: 1, key, text }) as never,
    talk: {
      request: async (request) => {
        sent.push(request);
        return { type: "done", version: "1.8", id: sent.length } as Reply;
      },
      closed: () => closed,
      numberOf: () => 1,
    },
  });
  links.render(board, ["q1"]);
});

afterEach(() => {
  links.view.shut();
  links.dialog.dismiss();
});

const enlarged = async (
  cited: Parameters<typeof links.view.open>[1] = { lines: { from: 5, to: 7 } },
) => {
  links.view.open(notes, cited);
  await later();
  one('[data-action="enlarge"]').click();
};
const block = (from: number) => one(`.as-doc-body [data-from="${from}"]`);
const chip = () => one('[data-talk="chip-text"]');
const choose = (node: Element, type = "mouseup") =>
  node.dispatchEvent(new window.MouseEvent(type, { bubbles: true }) as unknown as Event);
const select = (node: Element) => {
  const range = doc.createRange();
  range.selectNodeContents(node);
  const selection = doc.getSelection();
  selection?.removeAllRanges();
  selection?.addRange(range);
};
const type = (selector: string, value: string) => {
  one<HTMLTextAreaElement>(selector).value = value;
};

const thread = (id: string, lines: string): ThreadItem[] => [
  {
    from: "user",
    text: "Is this right?",
    when: "2026-12-11T10:00:00Z",
    cursor: "e.1",
    read: true,
    about: { file: "docs/notes.md", lines, thread: id },
  },
  { from: "agent", text: "Yes, it is.", when: "2026-12-11T10:00:05Z", to: "e.1", thread: id },
];

describe("the chat beside the file (A)", () => {
  test("the reference starts at the cited part, a selection narrows it and sends the selected text, the cross removes it; nothing is sent before Send", async () => {
    await enlarged();
    expect(chip().textContent).toBe("About: docs/notes.md:5-7");
    // The user's own act chooses: a click on a block chooses its lines and none of its text.
    choose(block(7));
    expect(chip().textContent).toBe("About: docs/notes.md:7");
    expect(one('[data-talk="quote"]').hidden).toBe(true);
    // A selection chooses the lines it touches and the text it holds.
    select(block(7));
    choose(block(7));
    expect(one('[data-talk="quote"]').textContent).toBe("risk text");
    expect(sent).toEqual([]);

    type('[data-talk="text"]', "Is this right?");
    one('[data-talk="send"]').click();
    await later();
    expect(sent).toEqual([
      {
        type: "chat",
        text: "Is this right?",
        about: { link: 5, lines: "7", quote: "risk text" },
      },
    ]);
    expect(one<HTMLTextAreaElement>('[data-talk="text"]').value).toBe("");

    // The cross: the next message goes as a plain chat message.
    one('[data-talk="chip-clear"]').click();
    expect(one('[data-talk="chip"]').hidden).toBe(true);
    type('[data-talk="text"]', "Hello");
    one('[data-talk="send"]').click();
    await later();
    expect(sent[1]).toEqual({ type: "chat", text: "Hello" });
  });

  test("shows the ask's thread with the reference of a message about a file, and takes no message on a closed session", async () => {
    await enlarged();
    links.threadChanged(thread("t-1", "7"));
    const messages = [...doc.querySelectorAll('[data-talk="messages"] [data-shell="msg"]')];
    expect(messages).toHaveLength(2);
    expect(messages[0]?.textContent).toContain("About docs/notes.md:7");
    closed = true;
    links.threadChanged(thread("t-1", "7"));
    expect(one('[data-talk="composer"]').hidden).toBe(true);
  });

  test("a followed file has no column: nothing can be said about a file that is no declared link", async () => {
    text = "[more](more.md)\n\nbody\n";
    await enlarged({});
    expect(one('[data-action="talk"]').isConnected).toBe(true);
    expect(doc.querySelector(".as-big-side[data-open]")).not.toBeNull();
    one(".as-doc-body .as-doc-link").click();
    one('[data-action="follow"]').click();
    await later();
    expect(doc.querySelector('[data-action="talk"]')).toBeNull();
    expect(doc.querySelector(".as-big-side[data-open]")).toBeNull();
    // Choosing a block of the followed file offers nothing and sends nothing.
    choose(one(".as-doc-body p"));
    expect(doc.querySelector('[data-talk="ask-here"]:not([hidden])')).toBeNull();
    expect(sent).toEqual([]);
    one('[data-action="back"]').click();
    await later();
    expect(doc.querySelector(".as-big-side[data-open]")).not.toBeNull();
  });
});

describe("questions pinned to a passage (B)", () => {
  test("a chosen passage, the button, the composer: the question becomes a thread with its number in the margin, and the agent's reply shows in it and in the chat", async () => {
    await enlarged({});
    choose(block(7));
    expect(block(7).hasAttribute("data-chosen")).toBe(true);
    one('[data-talk="ask-here"]').click();
    expect(one('[data-talk="pop"]').hidden).toBe(false);
    expect(one('[data-talk="pop-where"]').textContent).toBe("About: docs/notes.md:7");
    type('[data-talk="pop-text"]', "Why this risk?");
    one('[data-talk="pop-send"]').click();
    await later();
    const asked = sent[0] as Extract<Request, { type: "chat" }>;
    expect(asked.about).toMatchObject({ link: 5, lines: "7" });
    expect(asked.about?.thread).toMatch(/^t-[0-9a-z]{6}$/);
    expect(asked.about?.quote).toBeUndefined();
    expect(one('[data-talk="pop"]').hidden).toBe(true);
    expect(one('[data-talk="threads-pane"]').hidden).toBe(false);

    // The board's state brings the thread back, with the agent's reply to it.
    const id = asked.about?.thread as string;
    links.threadChanged(thread(id, "7"));
    const card = one(`[data-thread="${id}"]`);
    expect(card.textContent).toContain("Is this right?");
    expect(card.textContent).toContain("Yes, it is.");
    expect(doc.querySelector(".as-pin")?.getAttribute("data-pin")).toBe("1");
    // The pin is no text of the file: a selection holds none of it.
    expect(block(7).textContent).toBe("risk text");
    expect(doc.querySelectorAll('[data-talk="messages"] [data-shell="msg"]')).toHaveLength(2);
  });

  test("a thread whose lines no longer hold what they held, after the file is read again, stays in the column marked moved, and its pin goes", async () => {
    await enlarged({});
    choose(block(7));
    one('[data-talk="ask-here"]').click();
    type('[data-talk="pop-text"]', "Why?");
    one('[data-talk="pop-send"]').click();
    await later();
    const id = (sent[0] as Extract<Request, { type: "chat" }>).about?.thread as string;
    links.threadChanged(thread(id, "7"));
    expect(doc.querySelector(".as-pin")).not.toBeNull();
    // The agent rewrote the file: another text stands on line 7.
    text = TEXT.replace("risk text", "a new paragraph\n\nand another");
    one('[data-action="reload"]').click();
    await later();
    links.threadChanged(thread(id, "7"));
    expect(one(`[data-thread="${id}"]`).hasAttribute("data-moved")).toBe(true);
    expect(one(`[data-thread="${id}"]`).textContent).toContain("Moved");
    expect(doc.querySelector(".as-pin")).toBeNull();
  });
});

describe("what the talk keeps and what it does not resend", () => {
  test("a thread question that carried a selection does not send the passage again with the next chat message", async () => {
    await enlarged({});
    select(block(7));
    choose(block(7));
    one('[data-talk="ask-here"]').click();
    type('[data-talk="pop-text"]', "Why?");
    one('[data-talk="pop-send"]').click();
    await later();
    expect((sent[0] as Extract<Request, { type: "chat" }>).about?.quote).toBe("risk text");
    expect(one('[data-talk="quote"]').hidden).toBe(true);
    type('[data-talk="text"]', "And this?");
    one('[data-talk="send"]').click();
    await later();
    const next = sent[1] as Extract<Request, { type: "chat" }>;
    expect(next.about?.quote).toBeUndefined();
    expect(next.about?.thread).toBeUndefined();
  });

  test("a thread keeps its number when it drops out of the board's last messages, and a single line is said as one", async () => {
    await enlarged({});
    links.threadChanged([...thread("t-1", "7"), ...thread("t-2", "11")]);
    const numbers = () =>
      [...doc.querySelectorAll(".as-tcard")].map(
        (card) => `${card.getAttribute("data-number")}:${card.getAttribute("data-thread")}`,
      );
    expect(numbers()).toEqual(["1:t-1", "2:t-2"]);
    expect(one('[data-thread="t-1"] .as-tcard-where').textContent).toContain("line 7");
    // The first thread leaves the window: it stays, numbered as it was.
    links.threadChanged(thread("t-2", "11").map((item) => ({ ...item, cursor: item.cursor })));
    expect(numbers()).toEqual(["1:t-1", "2:t-2"]);
  });

  test("a baseline is not taken while the text is still on its way", () => {
    const passages = new Passages();
    const lines = { from: 1, to: 1 };
    expect(passages.moved("t-1", lines, "")).toBe(false);
    // The text arrives: that is the baseline, so a first sight is not "moved".
    expect(passages.moved("t-1", lines, "first")).toBe(false);
    expect(passages.moved("t-1", lines, "other")).toBe(true);
  });
});

describe("a message that holds a character that does not show (Issue #233)", () => {
  const WORDS = "Holds a character that does not show: ⟨U+200B⟩. Remove it to send.";
  const typeLive = (selector: string, value: string) => {
    const field = one<HTMLTextAreaElement>(selector);
    field.value = value;
    field.dispatchEvent(new window.Event("input", { bubbles: true }) as unknown as Event);
  };
  const enter = (selector: string) =>
    one(selector).dispatchEvent(
      new window.KeyboardEvent("keydown", {
        key: "Enter",
        bubbles: true,
        cancelable: true,
      }) as unknown as Event,
    );

  test("the chat names it, sends nothing by button or Enter, keeps the text, and sends once it is removed", async () => {
    await enlarged();
    typeLive('[data-talk="text"]', "ok​code");
    expect(one('[data-talk="note"]').hidden).toBe(false);
    expect(one('[data-talk="note"]').textContent).toBe(WORDS);
    expect(one('[data-talk="send"]').getAttribute("aria-disabled")).toBe("true");
    one('[data-talk="send"]').click();
    enter('[data-talk="text"]');
    await later();
    expect(sent).toEqual([]);
    expect(one<HTMLTextAreaElement>('[data-talk="text"]').value).toBe("ok​code");
    typeLive('[data-talk="text"]', "okcode");
    expect(one('[data-talk="note"]').hidden).toBe(true);
    one('[data-talk="send"]').click();
    await later();
    expect(sent).toMatchObject([{ type: "chat", text: "okcode" }]);
  });

  test("the passage's composer does the same", async () => {
    await enlarged({});
    choose(block(7));
    one('[data-talk="ask-here"]').click();
    typeLive('[data-talk="pop-text"]', "why​?");
    const line = one('[data-talk="pop"] .as-warn');
    expect(line.textContent).toBe(WORDS);
    one('[data-talk="pop-send"]').click();
    enter('[data-talk="pop-text"]');
    await later();
    expect(sent).toEqual([]);
    expect(one('[data-talk="pop"]').hidden).toBe(false);
    typeLive('[data-talk="pop-text"]', "why?");
    expect(line.hidden).toBe(true);
    one('[data-talk="pop-send"]').click();
    await later();
    expect(sent).toMatchObject([{ type: "chat", text: "why?" }]);
  });
});
