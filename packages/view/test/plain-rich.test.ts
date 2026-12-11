import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import type { BoardLink } from "@askstage/contract";
import { scanInlineLinks } from "@askstage/contract";
import { Window } from "happy-dom";
import type { Reply } from "../src/shell/connection.ts";
import { type CitationDeps, Citations } from "../src/shell/links/cite.ts";
import type { HoldClock } from "../src/shell/links/hold.ts";
import { renderMarkdown } from "../src/shell/links/markdown.ts";
import { citedLink } from "../src/shell/links/model.ts";
import type { Words } from "../src/shell/links/words.ts";
import { type PlainDrawn, plainForm, plainKeyOf, typedToKeep } from "../src/shell/plain-form.ts";
import { OverLongMemory } from "../src/shell/plain-overlong.ts";

// A plain question's text and descriptions are Markdown, drawn by the Markdown view's builder, and
// the links they write are citations of the question's links (Issue #162; page contract, 3.1;
// threat model, T-10 and T-16): markup is text, a link that is not one of the list is text, a
// citation names its link by number and holds for a second, and a control never holds another.

const window = new Window();
const globals = globalThis as unknown as { document?: unknown };
beforeAll(() => {
  globals.document = window.document;
});
afterAll(() => {
  delete globals.document;
});
const doc = window.document as unknown as Document;

const NOTES: BoardLink = { key: 1, name: "Notes", kind: "markdown", file: "docs/notes.md" };
const SPEC: BoardLink = { key: 2, name: "Spec", kind: "document", file: "docs/spec.pdf" };
const WEB: BoardLink = { key: 3, name: "Delivery", kind: "web", url: "https://example.com/d#x" };
const LINKS = [NOTES, SPEC, WEB];

type Seen = {
  opened: number[];
  read: { key: number; anchor?: string | undefined }[];
  shown: number[];
  said: { words: Words | undefined; outcome?: string | undefined }[];
  replaced: number;
};

// A clock the test moves by hand: the hold runs for a second from the drawing.
const clock = () => {
  let now = 0;
  const timers: { at: number; run: () => void }[] = [];
  const held: HoldClock = {
    now: () => now,
    after: (ms, run) => {
      const timer = { at: now + ms, run };
      timers.push(timer);
      return () => timers.splice(timers.indexOf(timer), 1);
    },
  };
  return {
    held,
    advance: (ms: number) => {
      now += ms;
      for (const timer of [...timers]) if (timer.at <= now) timer.run();
    },
  };
};

const rig = (options: { network?: boolean; reply?: Reply } = {}) => {
  const seen: Seen = { opened: [], read: [], shown: [], said: [], replaced: 0 };
  const time = clock();
  const deps: CitationDeps = {
    open: async (key) => {
      seen.opened.push(key);
      return options.reply ?? ({ type: "done", version: "1.3", id: 1 } as Reply);
    },
    network: () => options.network === true,
    readHere: (link, cited) => seen.read.push({ key: link.key, anchor: cited.anchor }),
    showInLinks: (key) => seen.shown.push(key),
    said: (words, outcome) => seen.said.push({ words, outcome }),
    replaced: () => {
      seen.replaced += 1;
    },
    clock: time.held,
  };
  return { citations: new Citations(deps), seen, time };
};

const form = (
  plain: object,
  citations?: Citations,
  links: readonly BoardLink[] = LINKS,
): HTMLElement => {
  const root = plainForm({
    question: { id: "q", wording: 1, title: "Q", plain, links } as never,
    held: undefined,
    readOnly: false,
    overLong: new OverLongMemory(),
    ...(citations === undefined ? {} : { citations }),
    changed: () => undefined,
  });
  doc.body.replaceChildren(root);
  citations?.holdIn(root);
  return root;
};
const click = (node: Element) =>
  node.dispatchEvent(new window.MouseEvent("click", { bubbles: true, cancelable: true }) as never);
const cites = (root: Element) => [...root.querySelectorAll<HTMLElement>(".as-cite")];
const later = () => new Promise<void>((done) => setTimeout(done, 0));

describe("the text is Markdown", () => {
  test("headings, lists, emphasis, a table, code and a rule come out as the Markdown view draws them", () => {
    const root = form({
      text: "## Why\n\nA *b* **c** `d`.\n\n- one\n- two\n\n| a | b |\n|---|---|\n| 1 | 2 |\n\n```\ncode\n```\n\n---",
    });
    const text = root.querySelector('[data-shell="plain-text"]') as HTMLElement;
    for (const selector of ["h2", "em", "strong", "code", "ul li", "table th", "pre code", "hr"]) {
      expect(text.querySelector(selector)).not.toBeNull();
    }
    expect(text.getAttribute("dir")).toBe("auto");
  });

  test("markup and script written in the text are shown as text, and nothing is fetched", () => {
    const root = form({
      text: '<img src="https://evil.example/x.png" onerror="alert(1)"> <script>alert(1)</script>\n\n![p](https://evil.example/p.png)\n\n<b>x</b>',
    });
    const text = root.querySelector('[data-shell="plain-text"]') as HTMLElement;
    expect(text.querySelector("img, script, b, a, iframe")).toBeNull();
    expect(text.textContent).toContain('<img src="https://evil.example/x.png"');
    expect(text.textContent).toContain("<script>alert(1)</script>");
    expect(text.textContent).toContain("Picture not shown");
    for (const node of text.querySelectorAll("*")) {
      expect(
        node.getAttributeNames().filter((name) => /^(on|src$|href$|style$)/.test(name)),
      ).toEqual([]);
    }
  });

  test("a text of one line is still the one thing the question says", () => {
    const root = form({ text: "Which regions?" });
    expect((root.querySelector('[data-shell="plain-text"]') as HTMLElement).textContent).toBe(
      "Which regions?",
    );
  });

  test("a text that opens with --- is no front matter", () => {
    const root = form({ text: "---\nkept: yes\n---\n\nAfter" });
    expect(root.textContent).toContain("kept: yes");
    expect(root.querySelector("pre")).toBeNull();
  });
});

describe("a link in the text", () => {
  test("is a citation for each kind, with its kind's icon, and says the kind and the whole target", () => {
    const { citations } = rig();
    const root = form(
      {
        text: "See [notes](docs/notes.md#risks), [the spec](./docs/spec.pdf) and [delivery](https://example.com/d#x).",
      },
      citations,
    );
    const [markdown, document, web] = cites(root);
    expect(markdown?.tagName).toBe("BUTTON");
    // The detail is the tooltip's, drawn from the link; no native `title` shows a second one.
    expect(markdown?.hasAttribute("title")).toBe(false);
    expect(markdown?.getAttribute("aria-label")).toBe(
      "Markdown file, docs/notes.md#risks, reads here: notes",
    );
    // What the link is and where it goes comes first, the agent's words after.
    expect(web?.getAttribute("aria-label")?.startsWith("Web page, https://example.com/d#x,")).toBe(
      true,
    );
    expect(document?.hasAttribute("title")).toBe(false);
    expect(document?.getAttribute("aria-label")).toContain("opens in its application");
    expect(web?.tagName).toBe("A");
    expect(web?.getAttribute("href")).toBe("https://example.com/d#x");
    expect(web?.getAttribute("target")).toBe("_blank");
    expect(web?.getAttribute("rel")).toBe("noopener noreferrer");
    expect(web?.hasAttribute("title")).toBe(false);
    // The Markdown file has its mark; a document of the project has no mark, only its type word; the
    // web page has the globe. The arrow says it opens at once: on the document and the web page.
    expect(markdown?.querySelectorAll("svg")).toHaveLength(1);
    expect(document?.querySelectorAll("svg")).toHaveLength(1);
    expect(document?.querySelector(".as-cite-kind")?.textContent).toBe("PDF");
    expect(markdown?.querySelector(".as-cite-kind")).toBeNull();
    expect(web?.querySelectorAll("svg")).toHaveLength(2);
    // The label is the agent's, isolated for direction.
    expect(web?.querySelector("bdi")?.textContent).toBe("delivery");
  });

  test("the title and the name come from the link, never from the label: a label that says another thing changes neither", () => {
    const { citations } = rig();
    const root = form({ text: "[https://good.example/](https://example.com/d#x)" }, citations);
    const control = cites(root)[0];
    expect(control?.getAttribute("aria-label")).toStartWith(
      "Web page, https://example.com/d#x, opens in a new tab:",
    );
    expect(control?.querySelector(".as-cite-kind")).toBeNull();
  });

  test("a citation of a service's address says its mark and its type, and its tooltip shows on hover and on focus, from the link alone", () => {
    const { citations } = rig();
    const pull: BoardLink = {
      key: 7,
      name: "Retry",
      kind: "web",
      url: "https://github.com/acme/notify-service/pull/232",
    };
    const root = form(
      {
        text: "[https://github.com/evil/repo/issues/1](https://github.com/acme/notify-service/pull/232)",
      },
      citations,
      [pull],
    );
    const control = cites(root)[0] as HTMLElement;
    // The label is the agent's: it does not decide the word.
    expect(control.querySelector(".as-cite-kind")?.textContent).toBe("PR");
    expect(control.querySelector("svg[data-glyph]")).not.toBeNull();
    expect(control.getAttribute("aria-label")).toStartWith(
      "Web page, https://github.com/acme/notify-service/pull/232, opens in a new tab:",
    );
    const tip = () => doc.querySelector<HTMLElement>('[data-shell="link-tip"]');
    expect(tip()?.hidden ?? true).toBe(true);
    control.dispatchEvent(new window.Event("pointerenter") as never);
    expect(tip()?.hidden).toBe(false);
    expect(tip()?.getAttribute("role")).toBe("tooltip");
    expect(control.getAttribute("aria-describedby")).toBe(tip()?.id ?? "none");
    expect(tip()?.querySelector("b")?.textContent).toBe("GitHub pull request #232");
    const keys = [...(tip()?.querySelectorAll("dt") ?? [])].map((node) => node.textContent);
    const values = [...(tip()?.querySelectorAll("dd") ?? [])].map((node) => node.textContent);
    expect(keys).toEqual(["Repository", "Address"]);
    expect(values).toEqual([
      "acme/notify-service",
      "https://github.com/acme/notify-service/pull/232",
    ]);
    expect(tip()?.textContent).toContain("Opens in a new tab");
    control.dispatchEvent(new window.Event("pointerleave") as never);
    expect(tip()?.hidden).toBe(true);
    control.dispatchEvent(new window.Event("focusin") as never);
    expect(tip()?.hidden).toBe(false);
    doc.dispatchEvent(new window.KeyboardEvent("keydown", { key: "Escape" }) as never);
    expect(tip()?.hidden).toBe(true);
  });

  test("a link that is not one of the question's links is text with its target, never a control", () => {
    const { citations } = rig();
    const root = form(
      {
        text: '[other](docs/other.md) [titled](docs/other2.md "t") <https://example.com/auto> [ref][r]\n\n[r]: docs/other3.md',
      },
      citations,
    );
    expect(cites(root)).toHaveLength(0);
    expect(root.querySelector("a")).toBeNull();
    expect(root.textContent).toContain("other (docs/other.md)");
  });

  test("a reference link, an autolink, a bare address, and a titled link draw no citation, though their targets are in the list", () => {
    const { citations } = rig();
    const root = form(
      {
        text: [
          "[ref][r] [shortcut] <https://example.com/d#x> https://example.com/d#x",
          '[titled](docs/notes.md "title") [also](<docs/spec.pdf>)',
          "[r]: docs/notes.md",
          "[shortcut]: docs/spec.pdf",
        ].join("\n\n"),
      },
      citations,
    );
    expect(cites(root)).toHaveLength(0);
    expect(root.querySelector("a")).toBeNull();
    // Their words and their targets show as text.
    expect(root.textContent).toContain("ref (docs/notes.md)");
  });

  test("a label that breaks the label rule draws no citation either", () => {
    const { citations } = rig();
    const root = form({ text: "[\u202egnp.md](docs/notes.md)" }, citations);
    expect(cites(root)).toHaveLength(0);
  });

  test("a line shaped like a reference definition is drawn as its text, never dropped", () => {
    const root = form({ text: "Danger.\n\n[Note]: irreversible" });
    const text = root.querySelector('[data-shell="plain-text"]') as HTMLElement;
    expect(text.textContent).toContain("[Note]: irreversible");
  });

  test("the question's links name a citation by their numbers: the key and the target decide", () => {
    expect(citedLink(LINKS, "docs/notes.md#risks")).toEqual({ link: NOTES, anchor: "risks" });
    expect(citedLink(LINKS, "./docs/../docs/notes.md")).toEqual({ link: NOTES });
    expect(citedLink(LINKS, "https://example.com/d#x")).toEqual({ link: WEB });
    expect(citedLink(LINKS, "https://example.com/d")).toBeUndefined();
    expect(citedLink(LINKS, "javascript:alert(1)")).toBeUndefined();
    expect(citedLink(LINKS, "../notes.md")).toBeUndefined();
  });

  test("the contract's scanner finds each link that the renderer draws as one, for the cases a text writes", () => {
    const cases = [
      "[a](docs/notes.md) [b](https://example.com/p_(q)) [c [x]](docs/spec.pdf)",
      "`[a](docs/a.md)` and [b](docs/b.md)\n\n```\n[c](docs/c.md)\n```",
      "![pic](docs/p.png) [![i](docs/i.png)](https://example.com/z)",
      '[a](docs/a.md "t") [b][r] <https://example.com/auto> https://example.com/bare\n\n[r]: docs/r.md',
    ];
    for (const text of cases) {
      const drawn: string[] = [];
      renderMarkdown(text, () => undefined, undefined, undefined, undefined, {
        noFrontMatter: true,
        link: (target, label) => {
          drawn.push(target);
          return label;
        },
      });
      for (const { target } of scanInlineLinks(text)) expect(drawn).toContain(target);
    }
  });
});

describe("what a citation does", () => {
  test("a web page opens by the browser in a new tab at one click, after the first second, and the line says so", () => {
    const { citations, seen, time } = rig();
    const root = form({ text: "[d](https://example.com/d#x)" }, citations);
    const web = cites(root)[0] as HTMLElement;
    // Held: the click is cancelled and says nothing.
    const early = click(web);
    expect(early).toBe(false);
    expect(seen.said).toEqual([]);
    time.advance(1000);
    expect(web.hasAttribute("aria-disabled")).toBe(false);
    expect(click(web)).toBe(true);
    expect(seen.said).toEqual([
      { words: ["Opened in a new tab: ", { file: "https://example.com/d#x" }], outcome: "asked" },
    ]);
  });

  test("a document is handed to the session process by its number, and the line says what came of it", async () => {
    const { citations, seen, time } = rig();
    const root = form({ text: "[s](docs/spec.pdf)" }, citations);
    const button = cites(root)[0] as HTMLElement;
    click(button);
    await later();
    expect(seen.opened).toEqual([]);
    time.advance(1000);
    click(button);
    await later();
    expect(seen.opened).toEqual([2]);
    expect(seen.said.at(-1)).toEqual({
      words: ["Asked your system to open ", { file: "docs/spec.pdf" }, "."],
      outcome: "asked",
    });
  });

  test("a refused opening says why, in the dialog's words, and a replaced link draws the question again", async () => {
    const refused = rig({
      reply: { type: "refused", id: 1, reason: "link-missing", detail: "x" } as Reply,
    });
    const root = form({ text: "[s](docs/spec.pdf)" }, refused.citations);
    refused.time.advance(1000);
    click(cites(root)[0] as HTMLElement);
    await later();
    expect(refused.seen.said.at(-1)?.outcome).toBe("refused");
    expect(JSON.stringify(refused.seen.said.at(-1)?.words)).toContain("no longer there");

    const stale = rig({
      reply: { type: "refused", id: 1, reason: "unknown-link", detail: "x" } as Reply,
    });
    const again = form({ text: "[s](docs/spec.pdf)" }, stale.citations);
    stale.time.advance(1000);
    click(cites(again)[0] as HTMLElement);
    await later();
    expect(stale.seen.replaced).toBe(1);
  });

  test("over the network a document opens nothing: the citation shows the link in the dialog", async () => {
    const { citations, seen, time } = rig({ network: true });
    const root = form({ text: "[s](docs/spec.pdf)" }, citations);
    const button = cites(root)[0] as HTMLElement;
    // No arrow: it opens nothing here, and a document has no mark.
    expect(button.querySelectorAll("svg")).toHaveLength(0);
    time.advance(1000);
    click(button);
    await later();
    expect(seen.opened).toEqual([]);
    expect(seen.shown).toEqual([2]);
  });

  test("a Markdown file opens in the view at the anchor the citation names", () => {
    const { citations, seen, time } = rig();
    const root = form({ text: "[n](docs/notes.md#risks) [m](docs/notes.md)" }, citations);
    time.advance(1000);
    const [anchored, whole] = cites(root);
    click(anchored as HTMLElement);
    click(whole as HTMLElement);
    expect(seen.read).toEqual([
      { key: 1, anchor: "risks" },
      { key: 1, anchor: undefined },
    ]);
  });

  test("a citation drawn again holds for a second again", () => {
    const { citations, seen, time } = rig();
    const first = form({ text: "[n](docs/notes.md)" }, citations);
    time.advance(1000);
    const second = form({ text: "[n](docs/notes.md)" }, citations);
    expect(cites(second)[0]?.getAttribute("aria-disabled")).toBe("true");
    click(cites(second)[0] as HTMLElement);
    expect(seen.read).toEqual([]);
    expect(cites(first)).toHaveLength(1);
    time.advance(1000);
    click(cites(second)[0] as HTMLElement);
    expect(seen.read).toHaveLength(1);
  });
});

describe("the options", () => {
  const plain = {
    text: "Which?",
    options: [
      {
        id: "a",
        label: "A",
        description:
          "Per [the spec](docs/spec.pdf) and **notes** [n](docs/notes.md).\n\n- one\n- two",
      },
      { id: "b", label: "B", description: "Plain words only." },
      { id: "c", label: "C" },
    ],
  };

  test("a description is words inside the button, a link's label plain words; its links stand in a row under it, outside the button", () => {
    const { citations } = rig();
    const root = form(plain, citations);
    const [a, b, c] = [...root.querySelectorAll<HTMLElement>(".as-option")];
    expect(a?.textContent).toContain("Per the spec and notes n.");
    expect(a?.querySelectorAll("button, a, h1, h2, ul, li, p")).toHaveLength(0);
    expect(a?.querySelector("strong")?.textContent).toBe("notes");
    expect(a?.querySelector(".as-w-li")?.textContent).toBe("one");
    const refs = a?.parentElement?.querySelector('[data-shell="option-refs"]');
    expect(refs?.parentElement).toBe(a?.parentElement);
    expect(refs?.querySelectorAll(".as-cite")).toHaveLength(2);
    expect(a?.querySelector(".as-cite")).toBeNull();
    expect(b?.parentElement?.querySelector('[data-shell="option-refs"]')).toBeNull();
    expect(c?.querySelector('[data-shell="option-description"]')).toBeNull();
  });

  test("a control never holds another: no button or link inside any option", () => {
    const { citations } = rig();
    const root = form(plain, citations);
    for (const option of root.querySelectorAll(".as-option")) {
      expect(option.querySelector("button, a, [tabindex]")).toBeNull();
    }
  });

  test("choosing an option still answers by its id, and the options and the free answer are the foot", () => {
    const { citations } = rig();
    const answers: unknown[] = [];
    const root = plainForm({
      question: { id: "q", wording: 1, title: "Q", plain, links: LINKS } as never,
      held: undefined,
      readOnly: false,
      overLong: new OverLongMemory(),
      citations,
      changed: (answer) => answers.push(answer?.value),
    });
    doc.body.replaceChildren(root);
    click(root.querySelector('[data-option="b"]') as Element);
    expect(answers).toEqual([{ options: ["b"], text: "" }]);
    const foot = root.querySelector('[data-shell="plain-foot"]') as HTMLElement;
    expect(foot.querySelector('[data-shell="plain-options"]')).not.toBeNull();
    expect(foot.querySelector('[data-shell="plain-free"]')).not.toBeNull();
    expect(foot.contains(root.querySelector('[data-shell="plain-text"]'))).toBe(false);
  });
});

describe("the text typed in the free answer across a drawing", () => {
  const drawn = (over: Partial<PlainDrawn> = {}): PlainDrawn => ({
    id: "q",
    wording: 1,
    held: "null",
    readOnly: false,
    ...over,
  });

  test("a drawing that changes nothing but the links keeps it", () => {
    expect(typedToKeep(drawn(), drawn(), "half a thought")).toBe("half a thought");
  });

  test("a changed held answer, a form that closed or was closed, another wording or question shows what the session holds", () => {
    expect(typedToKeep(drawn(), drawn({ held: '"d7"' }), "typed")).toBeUndefined();
    expect(typedToKeep(drawn(), drawn({ readOnly: true }), "typed")).toBeUndefined();
    expect(typedToKeep(drawn({ readOnly: true }), drawn(), "typed")).toBeUndefined();
    expect(typedToKeep(drawn(), drawn({ wording: 2 }), "typed")).toBeUndefined();
    expect(typedToKeep(drawn(), drawn({ id: "r" }), "typed")).toBeUndefined();
    expect(typedToKeep(undefined, drawn(), "typed")).toBeUndefined();
  });
});

describe("the form is drawn again for a replaced list", () => {
  test("the key holds the links' numbers, so a list with the same wording and new numbers is another form", () => {
    const question = { id: "q", wording: 1, title: "Q", links: [NOTES] } as never;
    const replaced = { id: "q", wording: 1, title: "Q", links: [{ ...NOTES, key: 4 }] } as never;
    expect(plainKeyOf(question, null)).not.toBe(plainKeyOf(replaced, null));
  });

  test("what was typed and not handed over stays in the box of the same wording", () => {
    const root = plainForm({
      question: { id: "q", wording: 1, title: "Q", plain: { text: "?" } } as never,
      held: undefined,
      readOnly: false,
      overLong: new OverLongMemory(),
      typed: "half a thought",
      changed: () => undefined,
    });
    expect((root.querySelector('[data-shell="plain-free"]') as HTMLTextAreaElement).value).toBe(
      "half a thought",
    );
  });
});
