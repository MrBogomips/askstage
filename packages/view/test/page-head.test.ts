import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { Window } from "happy-dom";
import { SHELL_BODY } from "../src/shell/document.ts";
import { drawPageHead, markReadOnly } from "../src/shell/page-head.ts";

// The page's head, one row (EXPERIENCE.md, section 1, "Page frame"; DESIGN.md, section 6, "Page
// frame"): what the head holds for a page and for a plain question, and "Links".

const window = new Window();
const globals = globalThis as unknown as { document?: unknown };
beforeAll(() => {
  globals.document = window.document;
});
afterAll(() => {
  delete globals.document;
});

const head = () => window.document.createElement("p") as unknown as HTMLElement;
const found = (root: HTMLElement, selector: string) => root.querySelector(selector) as HTMLElement;
const texts = (root: HTMLElement, selector: string) =>
  [...root.querySelectorAll(selector)].map((node) => node.textContent);

describe("the head of a page", () => {
  test("holds the label, Sandboxed, the file, the questions and the revision, in that order", () => {
    const root = head();
    drawPageHead(root, { kind: "page", file: "pages/delivery.html", rev: 2, questions: [4] });
    expect([...root.children].map((child) => child.className)).toEqual([
      "as-fh-label",
      "as-frame-sandbox",
      "as-fh-file",
      "as-fh-meta as-fh-questions",
      "as-fh-meta as-fh-revision",
    ]);
    expect(found(root, ".as-frame-sandbox").textContent).toBe("Sandboxed");
    expect(found(root, ".as-fh-revision").textContent).toBe("revision 2");
  });

  test("says who made it in long and short words, two elements of which the look shows one", () => {
    const root = head();
    drawPageHead(root, { kind: "page", file: "a.html", rev: 1, questions: [1] });
    expect(found(root, ".as-fh-label > .as-fh-long").textContent).toBe("Page by the agent");
    expect(found(root, ".as-fh-label > .as-fh-short").textContent).toBe("Agent page");
  });

  test("names one question or several, in long and short words", () => {
    const one = head();
    drawPageHead(one, { kind: "page", file: "a.html", rev: 1, questions: [4] });
    expect(texts(one, ".as-fh-qlong")).toEqual(["Question 4"]);
    expect(texts(one, ".as-fh-qshort")).toEqual(["Q 4"]);
    const two = head();
    drawPageHead(two, { kind: "page", file: "a.html", rev: 1, questions: [4, 5] });
    expect(texts(two, ".as-fh-qlong")).toEqual(["Questions 4, 5"]);
    expect(texts(two, ".as-fh-qshort")).toEqual(["Q 4, 5"]);
    expect(found(two, ".as-fh-questions").children).toHaveLength(2);
  });

  test("writes the file in its own case, in a left-to-right bdi, and puts no agent text in an attribute", () => {
    const root = head();
    drawPageHead(root, { kind: "page", file: "Pages/Δelivery.HTML", rev: 3, questions: [1] });
    const file = found(root, ".as-fh-file");
    expect(file.firstElementChild?.tagName).toBe("BDI");
    expect(file.firstElementChild?.getAttribute("dir")).toBe("ltr");
    expect(file.textContent).toBe("Pages/Δelivery.HTML");
    for (const node of root.querySelectorAll("*")) {
      for (const name of ["title", "aria-label"]) expect(node.hasAttribute(name)).toBe(false);
    }
  });

  test("is drawn again in place: the second drawing leaves one head", () => {
    const root = head();
    drawPageHead(root, { kind: "page", file: "a.html", rev: 1, questions: [1] });
    drawPageHead(root, { kind: "page", file: "a.html", rev: 2, questions: [1] });
    expect(root.querySelectorAll(".as-fh-revision")).toHaveLength(1);
    expect(texts(root, ".as-fh-revision")).toEqual(["revision 2"]);
  });
});

describe("the head of a plain question", () => {
  test("names the form and says the shell drew it", () => {
    const root = head();
    drawPageHead(root, { kind: "plain" });
    expect([...root.children].map((child) => child.className)).toEqual([
      "as-fh-label",
      "as-fh-meta",
    ]);
    expect(root.textContent).toBe("Plain questiondrawn by the shell");
    expect(root.querySelector(".as-fh-file")).toBeNull();
  });
});

describe("Links", () => {
  test("stands with the head in the page's bar, after it and after Postpone and Decline…, in one group", () => {
    const box = window.document.createElement("div");
    box.innerHTML = SHELL_BODY;
    const bar = box.querySelector('[data-shell="page-bar"]') as unknown as HTMLElement;
    // The zoom group (Issue #155) stands between them: the tools are anchored at the bar's right.
    expect([...bar.children].map((child) => child.getAttribute("data-shell"))).toEqual([
      "page-head",
      "zoom",
      "page-tools",
    ]);
    const tools = bar.querySelector('[data-shell="page-tools"]') as unknown as HTMLElement;
    expect([...tools.children].map((child) => child.getAttribute("data-shell"))).toEqual([
      "postpone",
      "decline",
      "links-open",
    ]);
  });

  test("Postpone and Decline… are icon buttons with a name and a tooltip, and no word of their own", () => {
    const box = window.document.createElement("div");
    box.innerHTML = SHELL_BODY;
    for (const [part, name] of [
      ["postpone", "Postpone this page's open questions"],
      ["decline", "Decline this page's open questions…"],
    ] as const) {
      const button = box.querySelector(`[data-shell="${part}"]`) as unknown as HTMLElement;
      expect(button.getAttribute("aria-label")).toBe(name);
      expect(button.getAttribute("data-tip")).toBe(name);
      expect(button.textContent).toBe("");
      expect(button.firstElementChild?.getAttribute("class")).toBe("as-icon");
    }
  });

  test("Links is a quiet button with a link's icon, the word and the number, hidden until there are links", () => {
    const box = window.document.createElement("div");
    box.innerHTML = SHELL_BODY;
    const links = box.querySelector('[data-shell="links-open"]') as unknown as HTMLElement;
    expect(links.className).toBe("as-btn as-quiet as-links-open");
    expect(links.hidden).toBe(true);
    expect(links.getAttribute("aria-haspopup")).toBe("dialog");
    expect(links.firstElementChild?.getAttribute("class")).toBe("as-icon");
    expect(links.querySelector(".as-links-word")?.textContent).toBe("Links");
    expect(links.querySelector(".as-links-count")).not.toBeNull();
  });
});

describe("Read-only in the head", () => {
  test("a page's head holds it after Sandboxed once the session is closed", () => {
    const root = head();
    drawPageHead(root, { kind: "page", file: "a.html", rev: 1, questions: [1], readOnly: true });
    expect([...root.children].map((child) => child.className)).toEqual([
      "as-fh-label",
      "as-frame-sandbox",
      "as-frame-readonly",
      "as-fh-file",
      "as-fh-meta as-fh-questions",
      "as-fh-meta as-fh-revision",
    ]);
    expect(found(root, ".as-frame-readonly").textContent).toBe("Read-only");
  });

  test("a plain question's head holds it after the label", () => {
    const root = head();
    drawPageHead(root, { kind: "plain", readOnly: true });
    expect([...root.children].map((child) => child.className)).toEqual([
      "as-fh-label",
      "as-frame-readonly",
      "as-fh-meta",
    ]);
  });

  test("an open session's head has none, and none is drawn by default", () => {
    const root = head();
    drawPageHead(root, { kind: "page", file: "a.html", rev: 1, questions: [1] });
    expect(root.querySelector(".as-frame-readonly")).toBeNull();
  });

  test("markReadOnly adds it to a head already drawn, once, and takes it away again", () => {
    const root = head();
    drawPageHead(root, { kind: "page", file: "a.html", rev: 1, questions: [1] });
    markReadOnly(root, true);
    markReadOnly(root, true);
    expect(root.querySelectorAll(".as-frame-readonly")).toHaveLength(1);
    expect(found(root, ".as-frame-readonly").previousElementSibling?.className).toBe(
      "as-frame-sandbox",
    );
    markReadOnly(root, false);
    expect(root.querySelector(".as-frame-readonly")).toBeNull();
  });
});
