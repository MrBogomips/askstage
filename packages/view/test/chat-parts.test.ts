import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { Window } from "happy-dom";
import {
  composerFoot,
  messageNode,
  targetRow,
  threadEmptyNode,
  UNREAD_TEXT,
} from "../src/shell/chat-parts.ts";

// The chat's parts as drawn (docs/shell-seams.md, section 2): a message, the empty thread, the
// composer's foot and the row that names the question a change request is about.

const window = new Window();
const globals = globalThis as unknown as { document?: unknown };
beforeAll(() => {
  globals.document = window.document;
});
afterAll(() => {
  delete globals.document;
});

const found = (root: Element, selector: string) => root.querySelector(selector) as HTMLElement;
const noNumber = () => undefined;

describe("a message", () => {
  test("holds its author's label and its text, with no blank between them", () => {
    const node = messageNode({ from: "agent", text: "Doing it now.", when: "t" }, noNumber);
    expect([...node.childNodes].map((child) => child.nodeType)).toEqual([1, 1]);
    expect(found(node, '[data-shell="msg-author"]').textContent).toBe("Agent");
    expect(found(node, "bdi").textContent).toBe("Doing it now.");
    expect(node.getAttribute("data-from")).toBe("agent");
  });

  test("a user's message carries the quiet note that the agent has not read it, in sentence case", () => {
    const node = messageNode({ from: "user", text: "Why?", when: "t" }, noNumber);
    const unread = found(node, '[data-shell="msg-unread"]');
    expect(unread.textContent).toBe(UNREAD_TEXT);
    expect(UNREAD_TEXT).toBe("Not read by the agent yet");
    expect(unread.className).toBe("as-msg-unread");
    expect(unread.hidden).toBe(true);
    expect(node.lastElementChild).toBe(unread);
  });

  test("the agent's text stays in a bdi and in no attribute", () => {
    const node = messageNode(
      { from: "agent", text: "<b>x</b>", when: "t", closing: true },
      noNumber,
    );
    expect(found(node, "bdi").textContent).toBe("<b>x</b>");
    expect(found(node, "b")).toBeNull();
    expect(node.hasAttribute("title")).toBe(false);
    expect(found(node, '[data-shell="msg-author"]').textContent).toBe("Agent · closed the session");
  });
});

describe("the empty thread", () => {
  test("says what the chat is for", () => {
    const node = threadEmptyNode();
    expect(node.tagName).toBe("LI");
    expect(node.getAttribute("data-shell")).toBe("thread-empty");
    expect(node.className).toBe("as-thread-empty");
    expect(node.textContent).toBe("Ask the agent about a question, or tell it what to change.");
  });
});

describe("the composer's foot", () => {
  test("holds the hint, in two lines, Ask changes and Send, in that order", () => {
    const foot = composerFoot();
    expect(foot.element.className).toBe("as-composer-foot");
    expect(foot.element.getAttribute("data-shell")).toBe("composer-foot");
    const hint = found(foot.element, '[data-shell="composer-hint"]');
    expect(hint.className).toBe("as-composer-hint");
    expect([...hint.children].map((line) => line.textContent)).toEqual([
      "Enter to send",
      "Shift+Enter for a new line",
    ]);
    expect(foot.element.children[1]).toBe(foot.ask);
    expect(foot.element.children[2]).toBe(foot.send);
    expect(foot.ask.getAttribute("data-shell")).toBe("ask-change");
    expect(foot.ask.getAttribute("aria-pressed")).toBe("false");
    expect(foot.ask.textContent).toBe("Ask changes");
  });

  test("Send is an outlined button: a submit with the send icon and no variant", () => {
    const { send } = composerFoot();
    expect(send.getAttribute("data-shell")).toBe("composer-send");
    expect(send.type).toBe("submit");
    expect(send.hasAttribute("data-variant")).toBe(false);
    expect(send.className).toBe("as-btn");
    expect(send.textContent).toBe("Send");
    expect(found(send, "svg.as-icon")).not.toBeNull();
    expect(found(send, "svg").getAttribute("aria-hidden")).toBe("true");
  });
});

describe("the reference inside the box", () => {
  test("is one piece: a pencil, the question's name as a control and a cross", () => {
    const row = targetRow();
    expect(row.element.getAttribute("data-shell")).toBe("composer-target");
    expect(row.element.hidden).toBe(true);
    expect(found(row.element, "svg.as-icon")).not.toBeNull();
    expect(row.text.getAttribute("data-shell")).toBe("composer-target-text");
    expect(row.text.type).toBe("button");
    expect(row.clear.getAttribute("data-shell")).toBe("composer-clear");
    expect(row.clear.type).toBe("button");
    expect(row.clear.getAttribute("aria-label")).toContain("Remove the reference");
  });

  test("says the number and the title in the name, the title isolated (T-10)", () => {
    const row = targetRow();
    row.say(3, "Retries");
    expect(row.text.textContent).toBe("Q3 · Retries");
    expect(row.text.querySelector("bdi")?.textContent).toBe("Retries");
  });
});
