import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { PAGE_LIMITS } from "@askstage/contract";
import { Window } from "happy-dom";
import { FREE_PAUSE_MS, plainForm, UNSENT_ATTRIBUTE } from "../src/shell/plain-form.ts";
import { OverLongMemory } from "../src/shell/plain-overlong.ts";

// The built-in plain renderer as drawn (EXPERIENCE.md, section 1, "Page frame"; FR-4): the tag that
// reads "Recommended" and the free answer's visible label.

const window = new Window();
const globals = globalThis as unknown as { document?: unknown };
beforeAll(() => {
  globals.document = window.document;
});
afterAll(() => {
  delete globals.document;
});

type Change = { answer: unknown; key: string };

const form = (
  free?: boolean,
  extra: {
    readOnly?: boolean;
    multiple?: boolean;
    held?: unknown;
    changes?: Change[];
    overLong?: OverLongMemory;
  } = {},
) =>
  plainForm({
    question: {
      id: "q",
      wording: 1,
      title: "Retention",
      plain: {
        text: "How long?",
        options: [
          { id: "a", label: "7 days" },
          { id: "b", label: "30 days", recommended: true },
        ],
        ...(free === undefined ? {} : { free }),
        ...(extra.multiple === true ? { multiple: true } : {}),
      },
    },
    held: extra.held,
    readOnly: extra.readOnly ?? false,
    overLong: extra.overLong ?? new OverLongMemory(),
    changed: (answer, key) => extra.changes?.push({ answer, key }),
  });
const options = (root: HTMLElement) =>
  [...root.querySelectorAll(".as-option")] as HTMLButtonElement[];
const event = (name: string) => new window.Event(name, { bubbles: true }) as unknown as Event;
const part = (root: HTMLElement, name: string) =>
  root.querySelector(`[data-shell="${name}"]`) as HTMLElement;

describe("the plain question", () => {
  test("tags the recommended option 'Recommended', without brackets", () => {
    const root = form();
    expect(part(root, "recommended").textContent).toBe("Recommended");
    expect(root.querySelectorAll('[data-shell="recommended"]')).toHaveLength(1);
  });

  test("gives the free answer a visible label bound to it, in place of an aria-label", () => {
    const root = form();
    const free = part(root, "plain-free");
    const label = part(root, "plain-free-label");
    expect(label.tagName).toBe("LABEL");
    expect(label.className).toBe("as-free-label");
    expect(label.textContent).toBe("Or write your own answer");
    expect(free.id).not.toBe("");
    expect(label.getAttribute("for")).toBe(free.id);
    expect(free.hasAttribute("aria-label")).toBe(false);
    expect(root.querySelector(`#${free.id}`)).toBe(free);
  });

  test("puts the label before the box it names", () => {
    const root = form();
    const label = part(root, "plain-free-label");
    expect(label.nextElementSibling).toBe(part(root, "plain-free"));
  });

  test("has neither label nor box when the agent turned the free answer off", () => {
    const root = form(false);
    expect(root.querySelector('[data-shell="plain-free-label"]')).toBeNull();
    expect(root.querySelector('[data-shell="plain-free"]')).toBeNull();
  });

  test("choosing an option hands its answer over, choosing it again takes it back", () => {
    const changes: Change[] = [];
    const root = form(undefined, { changes });
    const [seven] = options(root);
    seven?.click();
    expect(seven?.getAttribute("aria-pressed")).toBe("true");
    expect(changes.at(-1)?.answer).toMatchObject({ summary: "7 days" });
    seven?.click();
    expect(seven?.getAttribute("aria-pressed")).toBe("false");
    expect(changes.at(-1)?.answer).toBeNull();
  });

  test("a single choice replaces the one before; a multiple one adds", () => {
    const single = form();
    const [a, b] = options(single);
    a?.click();
    b?.click();
    expect([a, b].map((o) => o?.getAttribute("aria-pressed"))).toEqual(["false", "true"]);
    const many = form(undefined, { multiple: true });
    const [c, d] = options(many);
    c?.click();
    d?.click();
    expect([c, d].map((o) => o?.getAttribute("aria-pressed"))).toEqual(["true", "true"]);
  });

  test("a read-only form disables its options and its box", () => {
    const root = form(true, { readOnly: true });
    expect(options(root).every((o) => o.disabled)).toBe(true);
    expect((part(root, "plain-free") as HTMLTextAreaElement).disabled).toBe(true);
  });

  test("text typed in the free answer is handed over when the box loses focus", () => {
    const changes: Change[] = [];
    const root = form(true, { changes });
    const free = part(root, "plain-free") as HTMLTextAreaElement;
    free.value = "my own";
    free.dispatchEvent(event("change"));
    expect(changes.at(-1)?.answer).toMatchObject({ summary: "my own" });
  });

  test("text typed is handed over after a pause while the form is on screen", async () => {
    const changes: Change[] = [];
    const root = form(true, { changes });
    window.document.body.append(root as never);
    const free = part(root, "plain-free") as HTMLTextAreaElement;
    free.value = "later";
    free.dispatchEvent(event("input"));
    expect(changes).toHaveLength(0);
    await new Promise((done) => setTimeout(done, FREE_PAUSE_MS + 100));
    expect(changes.at(-1)?.answer).toMatchObject({ summary: "later" });
    root.remove();
  });

  test("the box says it is unsent from the first key until the session has the answer", async () => {
    let settle: () => void = () => undefined;
    const root = plainForm({
      question: {
        id: "q",
        wording: 1,
        title: "Retention",
        plain: { text: "How long?", free: true },
      },
      held: undefined,
      readOnly: false,
      overLong: new OverLongMemory(),
      changed: () => new Promise<void>((done) => (settle = done)),
    });
    window.document.body.append(root as never);
    expect(root.hasAttribute(UNSENT_ATTRIBUTE)).toBe(false);
    const free = part(root, "plain-free") as HTMLTextAreaElement;
    free.value = "Use Postgres";
    free.dispatchEvent(event("input"));
    expect(root.hasAttribute(UNSENT_ATTRIBUTE)).toBe(true);
    // Handed over after the pause, but with no reply yet: still unsent.
    await new Promise((done) => setTimeout(done, FREE_PAUSE_MS + 100));
    expect(root.hasAttribute(UNSENT_ATTRIBUTE)).toBe(true);
    settle();
    await new Promise((done) => setTimeout(done, 0));
    expect(root.hasAttribute(UNSENT_ATTRIBUTE)).toBe(false);
    root.remove();
  });

  test("text kept across a drawing, not yet handed over, is unsent too", () => {
    const root = plainForm({
      question: { id: "q", wording: 1, title: "Retention", plain: { text: "?", free: true } },
      held: undefined,
      readOnly: false,
      overLong: new OverLongMemory(),
      typed: "half a thought",
      changed: () => undefined,
    });
    expect(root.hasAttribute(UNSENT_ATTRIBUTE)).toBe(true);
  });

  test("an answer over the limit is kept in the box, noted, and handed over as none", () => {
    const changes: Change[] = [];
    const overLong = new OverLongMemory();
    const root = form(true, { changes, overLong });
    const free = part(root, "plain-free") as HTMLTextAreaElement;
    free.value = "x".repeat(PAGE_LIMITS.valueChars + 1);
    free.dispatchEvent(event("change"));
    expect(changes.at(-1)?.answer).toBeNull();
    expect(part(root, "plain-note").hidden).toBe(false);
    expect(overLong.of("q", 1)?.free).toHaveLength(PAGE_LIMITS.valueChars + 1);
    const again = form(true, { overLong });
    expect(part(again, "plain-note").hidden).toBe(false);
    expect((part(again, "plain-free") as HTMLTextAreaElement).value).toHaveLength(
      PAGE_LIMITS.valueChars + 1,
    );
  });

  test("a text with a character that does not show is noted, kept and never handed over; removing it hands it over", () => {
    const changes: Change[] = [];
    const overLong = new OverLongMemory();
    const root = form(true, { changes, overLong });
    window.document.body.append(root as never);
    const free = part(root, "plain-free") as HTMLTextAreaElement;
    free.value = "ok\u200B";
    free.dispatchEvent(event("input"));
    // The line comes with the key, before the pause; nothing is handed over while it stands.
    const note = part(root, "plain-note");
    expect(note.hidden).toBe(false);
    expect(note.textContent).toBe(
      "Holds a character that does not show: \u27E8U+200B\u27E9. Remove it to send.",
    );
    free.dispatchEvent(event("change"));
    expect(changes.map((change) => change.answer)).toEqual([null]);
    expect(free.value).toBe("ok\u200B");
    expect(overLong.of("q", 1)?.free).toBe("ok\u200B");
    free.value = "ok";
    free.dispatchEvent(event("input"));
    expect(note.hidden).toBe(true);
    free.dispatchEvent(event("change"));
    expect(changes.at(-1)?.answer).toMatchObject({ value: { options: [], text: "ok" } });
    expect(overLong.of("q", 1)).toBeUndefined();
    root.remove();
  });

  test("text carried across a drawing with a character that does not show is noted when drawn", () => {
    const root = plainForm({
      question: { id: "q", wording: 1, title: "Retention", plain: { text: "?", free: true } },
      held: { options: [], text: "fine" },
      readOnly: false,
      overLong: new OverLongMemory(),
      typed: "fine\u{E0041}",
      changed: () => undefined,
    });
    expect(part(root, "plain-note").hidden).toBe(false);
    expect(part(root, "plain-note").textContent).toContain("U+E0041");
    expect((part(root, "plain-free") as HTMLTextAreaElement).value).toBe("fine\u{E0041}");
  });

  test("shows the answer held: the option chosen and the text typed", () => {
    const root = form(true, { held: { options: ["b"], text: "plus" } });
    expect(options(root).map((o) => o.getAttribute("aria-pressed"))).toEqual(["false", "true"]);
    expect((part(root, "plain-free") as HTMLTextAreaElement).value).toBe("plus");
  });
});

describe("what an over-long answer leaves in memory", () => {
  test("is kept only for a question still open under its wording", () => {
    const memory = new OverLongMemory();
    memory.set("a", { wording: 1, chosen: [], free: "x" });
    memory.set("b", { wording: 1, chosen: [], free: "y" });
    memory.retain([
      { id: "a", wording: 1 },
      { id: "b", wording: 2 },
    ]);
    expect(memory.of("a", 1)?.free).toBe("x");
    expect(memory.of("b", 2)).toBeUndefined();
    expect(memory.of("b", 1)).toBeUndefined();
  });
});
