// Every page under examples/ passes the page contract's checks, with the ask beside it
// (`<name>.ask.json`) that declares it: what an agent copies must be right.
import { describe, expect, test } from "bun:test";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { exampleProblems, openPage, stateOf, THEME } from "./check-page.ts";

const EXAMPLES = join(import.meta.dir, "../../examples");
const files = readdirSync(EXAMPLES);
const pages = files.filter((file) => file.endsWith(".html")).sort();

describe("examples", () => {
  test("every page has its ask, and every ask its page", () => {
    expect(pages.length).toBeGreaterThan(0);
    for (const page of pages) expect(files).toContain(page.replace(/\.html$/, ".ask.json"));
    for (const ask of files.filter((file) => file.endsWith(".ask.json"))) {
      expect(files).toContain(ask.replace(/\.ask\.json$/, ".html"));
    }
    expect(files.filter((file) => !file.endsWith(".html") && !file.endsWith(".ask.json"))).toEqual(
      [],
    );
  });

  for (const page of pages) {
    test(`${page} passes the page contract`, async () => {
      const html = readFileSync(join(EXAMPLES, page), "utf8");
      const ask = JSON.parse(
        readFileSync(join(EXAMPLES, page.replace(/\.html$/, ".ask.json")), "utf8"),
      );
      expect(await exampleProblems(page, html, ask)).toEqual([]);
    });
  }

  // A font token may hold one family the frame does not have (the shell's own fonts are not in it):
  // the generic family stands outside `var()`, where a token's value cannot replace it.
  test("every use of a font token ends its stack with a generic family", () => {
    const use = /var\(--font-(?:sans|mono|brand)[^)]*\)([^;}]*)/g;
    for (const page of pages) {
      const html = readFileSync(join(EXAMPLES, page), "utf8");
      const tails = [...html.matchAll(use)].map((match) => `${page}: ${(match[1] ?? "").trim()}`);
      expect(tails.length).toBeGreaterThan(0);
      for (const tail of tails) expect(tail).toMatch(/: ,\s*(?:sans-serif|monospace|serif)$/);
    }
  });

  // A token a later `state` leaves out goes back to the page's CSS fallback, not to its old value.
  for (const page of pages) {
    test(`${page} drops a token the latest state leaves out`, async () => {
      const html = readFileSync(join(EXAMPLES, page), "utf8");
      const ask = JSON.parse(
        readFileSync(join(EXAMPLES, page.replace(/\.html$/, ".ask.json")), "utf8"),
      );
      const questions = (ask.questions as { id: string; title: string }[]).map(({ id, title }) => ({
        id,
        title,
      }));
      const { "space-4": _left, ...rest } = THEME.tokens;
      const root = (p: Awaited<ReturnType<typeof openPage>>) => p.document.documentElement.style;
      const loaded = await openPage(html);
      try {
        await loaded.say(stateOf(questions));
        expect(root(loaded).getPropertyValue("--space-4")).toBe("16px");
        await loaded.say({ ...stateOf(questions), theme: { ...THEME, tokens: rest } });
        expect(root(loaded).getPropertyValue("--space-4")).toBe("");
        expect(root(loaded).getPropertyValue("--space-3")).toBe("12px");
      } finally {
        await loaded.close();
      }
    });
  }

  test("document-review.html keeps the comments typed before the decision", async () => {
    const html = readFileSync(join(EXAMPLES, "document-review.html"), "utf8");
    const questions = [{ id: "adr-0007", title: "Approve ADR 0007", topic: "Review" }];
    const page = await openPage(html);
    try {
      await page.say(stateOf(questions));
      const field = page.document.querySelector("textarea") as unknown as {
        focus(): void;
        blur(): void;
        value: string;
        dispatchEvent(event: unknown): boolean;
      };
      field.focus();
      field.value = "A neutral comment.";
      field.dispatchEvent(new page.window.Event("input", { bubbles: true }));
      field.blur();
      field.dispatchEvent(new page.window.Event("change", { bubbles: true }));
      await page.settle();
      (
        page.document.querySelector("[data-decision=approve]") as unknown as { click(): void }
      ).click();
      await page.settle();
      const last = page.answers().at(-1)?.data as {
        value?: { comments?: unknown[] };
        summary?: string;
      };
      expect(last?.value?.comments).toHaveLength(1);
      expect(last?.summary).toBe("Approved, 1 comment");
    } finally {
      await page.close();
    }
  });

  // The change handler of a comment redraws from `state`: the echo of the last answer may not have
  // arrived yet, and the comment typed meanwhile must stay.
  test("document-review.html keeps a comment typed while an echo is pending", async () => {
    const html = readFileSync(join(EXAMPLES, "document-review.html"), "utf8");
    const questions = [{ id: "adr-0007", title: "Approve ADR 0007", topic: "Review" }];
    const page = await openPage(html);
    try {
      // The shell holds an earlier answer; the echo of the next one has not come.
      const held = {
        value: { decision: "approve", comments: [] },
        summary: "Approved, 0 comments",
        sent: false,
      };
      await page.say(stateOf(questions, () => ({ answer: held })));
      const field = page.document.querySelector("textarea") as unknown as {
        focus(): void;
        blur(): void;
        value: string;
        dispatchEvent(event: unknown): boolean;
      };
      field.focus();
      field.value = "Typed before the echo.";
      field.dispatchEvent(new page.window.Event("input", { bubbles: true }));
      field.blur();
      field.dispatchEvent(new page.window.Event("change", { bubbles: true }));
      await page.settle();
      expect(field.value).toBe("Typed before the echo.");
    } finally {
      await page.close();
    }
  });

  // A comment typed must not stay on show once the question is final.
  describe("document-review.html shows what the shell holds once the question is final", () => {
    const questions = [{ id: "adr-0007", title: "Approve ADR 0007", topic: "Review" }];
    const old = {
      value: { decision: "approve", comments: [] },
      summary: "Approved, 0 comments",
      sent: false,
    };
    type Field = {
      focus(): void;
      blur(): void;
      value: string;
      dispatchEvent(event: unknown): boolean;
    };
    const typed = async (after: (page: Awaited<ReturnType<typeof openPage>>) => Promise<void>) => {
      const html = readFileSync(join(EXAMPLES, "document-review.html"), "utf8");
      const page = await openPage(html);
      try {
        await page.say(stateOf(questions, () => ({ answer: old })));
        const field = page.document.querySelector("textarea") as unknown as Field;
        field.focus();
        field.value = "Typed.";
        field.dispatchEvent(new page.window.Event("input", { bubbles: true }));
        field.blur();
        field.dispatchEvent(new page.window.Event("change", { bubbles: true }));
        await page.settle();
        expect(field.value).toBe("Typed.");
        await after(page);
        return (page.document.querySelector("textarea") as unknown as Field).value;
      } finally {
        await page.close();
      }
    };

    test("a state that answers it with the old answer", async () => {
      const shown = await typed((page) =>
        page.say(stateOf(questions, () => ({ answer: old, status: "answered" }))),
      );
      expect(shown).toBe("");
    });

    // A comment typed is not an answer until the user presses a decision: while the question is open
    // `state` does not take it away, whatever answer it holds.
    test("a state that still holds the old answer, open, leaves the comment the user typed", async () => {
      const shown = await typed((page) => page.say(stateOf(questions, () => ({ answer: old }))));
      expect(shown).toBe("Typed.");
    });

    test("a closed session", async () => {
      const shown = await typed((page) =>
        page.say({ askstage: 1, type: "closed", by: "user", reason: "done" }),
      );
      expect(shown).toBe("");
    });
  });
});
