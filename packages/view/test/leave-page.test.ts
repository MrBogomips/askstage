import { afterEach, describe, expect, test } from "bun:test";
import { leavePage } from "../src/shell/leave-page.ts";

// T-4 and T-16: a modal dialog gives the focus back, when it closes, to the element that held it as it
// opened (Firefox, measured); the shell moves the focus off the page's frame first, so a click on Close
// never hands the page the focus together with a live activation.

type Fake = { tagName: string; focus: () => void; blur: () => void };

const stage = (frameFocused: boolean, controlTakesFocus = true) => {
  const frame: Fake = { tagName: "IFRAME", focus: () => {}, blur: () => {} };
  const body: Fake = { tagName: "BODY", focus: () => {}, blur: () => {} };
  const control: Fake = { tagName: "BUTTON", focus: () => {}, blur: () => {} };
  const links: Fake = { tagName: "BUTTON", focus: () => {}, blur: () => {} };
  const doc = { activeElement: frameFocused ? frame : control } as { activeElement: Fake };
  frame.blur = () => {
    if (doc.activeElement === frame) doc.activeElement = body;
  };
  links.focus = () => {
    if (controlTakesFocus) doc.activeElement = links;
  };
  Object.assign(doc, { querySelector: () => links });
  (globalThis as { document?: unknown }).document = doc;
  return { doc, frame, body, control, links };
};

afterEach(() => {
  (globalThis as { document?: unknown }).document = undefined;
});

describe("leavePage: the focus is off the page's frame before a modal dialog opens", () => {
  test("moves the focus from the frame to the head's Links control", () => {
    const { doc, links } = stage(true);
    leavePage();
    expect(doc.activeElement).toBe(links);
  });

  test("blurs the frame when the control cannot take the focus", () => {
    const { doc, body } = stage(true, false);
    leavePage();
    expect(doc.activeElement).toBe(body);
  });

  test("leaves the focus alone when it is elsewhere in the shell", () => {
    const { doc, control } = stage(false);
    leavePage();
    expect(doc.activeElement).toBe(control);
  });
});
