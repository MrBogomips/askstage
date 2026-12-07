import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { Window } from "happy-dom";
import { say, theirs } from "../src/shell/dom.ts";

// The two helpers that say a text: an agent's text isolated for direction, and a note that shows
// or hides with it.

const window = new Window();
const globals = globalThis as unknown as { document?: unknown };
beforeAll(() => {
  globals.document = window.document;
});
afterAll(() => {
  delete globals.document;
});

describe("dom helpers", () => {
  test("theirs puts a text in a bdi, as text and never as markup", () => {
    const node = theirs("<b>x</b>");
    expect(node.tagName.toLowerCase()).toBe("bdi");
    expect(node.textContent).toBe("<b>x</b>");
    expect(node.children.length).toBe(0);
  });

  test("say shows a note with its text and hides it with none", () => {
    const note = window.document.createElement("p") as unknown as HTMLElement;
    say(note, "Not sent");
    expect([note.hidden, note.textContent]).toEqual([false, "Not sent"]);
    say(note, undefined);
    expect([note.hidden, note.textContent]).toEqual([true, ""]);
  });
});
