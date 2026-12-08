import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { Window } from "happy-dom";
import { drawClosedNotice, longCounts, shortCounts } from "../src/shell/closed-notice.ts";

// The notice of a closed session (EXPERIENCE.md, "Closing by the agent"; docs/shell-seams.md,
// section 2): the shell's sentence, the agent's reason in quotes, and the counts, long and short.

const window = new Window();
const globals = globalThis as unknown as { document?: unknown };
beforeAll(() => {
  globals.document = window.document;
});
afterAll(() => {
  delete globals.document;
});

const host = () => window.document.createElement("p") as unknown as HTMLElement;
const found = (root: HTMLElement, selector: string) => root.querySelector(selector) as HTMLElement;

describe("the counts", () => {
  test("say what was received and what was discarded, each in the singular for one", () => {
    expect(longCounts(3, 2)).toBe(
      "3 answers were received. 2 answers were not sent and are discarded: the agent will not see them. The page is read-only.",
    );
    expect(longCounts(1, 1)).toBe(
      "1 answer was received. 1 answer was not sent and is discarded: the agent will not see it. The page is read-only.",
    );
    expect(longCounts(0, 0)).toBe("0 answers were received. The page is read-only.");
  });

  test("are short in a small window: the discarded clause only when there is one", () => {
    expect(shortCounts(3, 2)).toBe("3 answers received · 2 unsent answers discarded.");
    expect(shortCounts(1, 1)).toBe("1 answer received · 1 unsent answer discarded.");
    expect(shortCounts(0, 0)).toBe("0 answers received.");
  });
});

describe("the notice the agent closed", () => {
  const spec = { by: "agent", reason: "I have what I need.", received: 3, discarded: 2 } as const;

  test("holds the sentence in strong, the reason in a q with a bdi, and the counts long and short", () => {
    const notice = host();
    drawClosedNotice(notice, spec);
    expect(found(notice, "strong").textContent).toBe("The agent closed this session.");
    const reason = found(notice, "q.as-notice-reason");
    expect(reason.children).toHaveLength(1);
    expect(found(reason, "bdi").textContent).toBe("I have what I need.");
    expect(found(notice, ".as-notice-long").textContent).toBe(longCounts(3, 2));
    expect(found(notice, ".as-notice-short").textContent).toBe(shortCounts(3, 2));
    expect([...notice.children].map((child) => child.tagName)).toEqual([
      "STRONG",
      "Q",
      "SPAN",
      "SPAN",
    ]);
  });

  test("sets the reason as text: markup in it is never markup, and it is in no attribute", () => {
    const notice = host();
    drawClosedNotice(notice, { ...spec, reason: '<img src=x onerror="1">' });
    expect(found(notice, "img")).toBeNull();
    expect(found(notice, "bdi").textContent).toBe('<img src=x onerror="1">');
    for (const node of notice.querySelectorAll("*")) {
      expect([...node.attributes].map((attribute) => attribute.name)).not.toContain("title");
      expect([...node.attributes].map((attribute) => attribute.name)).not.toContain("aria-label");
    }
  });

  test("with no reason there is no quote", () => {
    const notice = host();
    drawClosedNotice(notice, { by: "agent", received: 1, discarded: 0 });
    expect(found(notice, "q")).toBeNull();
    expect(found(notice, "strong").textContent).toBe("The agent closed this session.");
    expect(found(notice, ".as-notice-long").textContent).toBe(longCounts(1, 0));
  });

  test("is drawn again over what it held", () => {
    const notice = host();
    drawClosedNotice(notice, spec);
    drawClosedNotice(notice, { ...spec, received: 4 });
    expect(notice.querySelectorAll("strong")).toHaveLength(1);
    expect(found(notice, ".as-notice-long").textContent).toBe(longCounts(4, 2));
  });
});

describe("the notice of a session the user or AskStage closed", () => {
  test("keeps its own words and has no long or short counts", () => {
    const user = host();
    drawClosedNotice(user, { by: "user", received: 3, discarded: 2 });
    expect(user.textContent).toBe(
      "You closed this session. 2 unsent answers were discarded. The page is read-only.",
    );
    expect(found(user, ".as-notice-long")).toBeNull();
    const askstage = host();
    drawClosedNotice(askstage, { by: "askstage", received: 0, discarded: 1 });
    expect(askstage.textContent).toBe(
      "This session closed: the agent that asked has finished. 1 unsent answer was discarded. The page is read-only.",
    );
  });
});
