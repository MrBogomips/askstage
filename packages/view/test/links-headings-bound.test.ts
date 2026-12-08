import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { Window } from "happy-dom";
import { renderMarkdown } from "../src/shell/links/markdown.ts";
import { Headings } from "../src/shell/links/slug.ts";

// The builder numbers headings that share a slug (`a`, `a-1`, `a-2`) in the order of the document;
// it did so by trying each number from 1, so 87,000 headings of one text, which 512 KiB holds, took
// minutes to build (threat model, T-16, R-13).

const window = new Window();
const globals = globalThis as unknown as { document?: unknown };
beforeAll(() => {
  globals.document = window.document;
});
afterAll(() => {
  delete globals.document;
});
const doc = window.document as unknown as Document;
const fill = (unit: string, bytes = 512 * 1024) =>
  unit.repeat(Math.ceil(bytes / unit.length)).slice(0, bytes);

describe("headings that share a slug do not make the document slow to build", () => {
  test("10,000 headings of one text take well under a second, and are named in document order", () => {
    const headings = new Headings();
    const elements = Array.from({ length: 10_000 }, () => doc.createElement("h1"));
    const started = performance.now();
    for (const element of elements) headings.add("a", element);
    expect(performance.now() - started).toBeLessThan(1_000);
    expect(headings.find("#a")).toBe(elements[0]);
    expect(headings.find("#a-1")).toBe(elements[1]);
    expect(headings.find("#a-9999")).toBe(elements[9_999]);
    expect(headings.size).toBe(10_000);
  });

  test("a heading whose own slug is a later one's is still never overwritten", () => {
    const headings = new Headings();
    const [first, second, literal, third] = ["h1", "h1", "h1", "h1"].map((name) =>
      doc.createElement(name),
    ) as [HTMLElement, HTMLElement, HTMLElement, HTMLElement];
    headings.add("a", first);
    headings.add("a", second);
    headings.add("a 2", literal);
    headings.add("a", third);
    expect(headings.find("#a")).toBe(first);
    expect(headings.find("#a-1")).toBe(second);
    expect(headings.find("#a-2")).toBe(literal);
    expect(headings.find("#a-3")).toBe(third);
  });

  test("a file of 512 KiB of one heading repeated, blank lines between, is built in under five seconds", () => {
    const box = doc.createElement("div");
    const started = performance.now();
    box.append(...renderMarkdown(fill("# a\n\n"), () => undefined).nodes);
    expect(performance.now() - started).toBeLessThan(5_000);
  }, 10_000);
});
