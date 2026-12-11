import { describe, expect, test } from "bun:test";
import { Arming } from "../src/shell/send-arming.ts";

// When the silent Send is armed (threat model, T-4, Rules and R-15): only by the user's own act in
// the shell, never by the focus a page moved into it, and never again once a page has the focus
// back. The listeners that feed it are tried on the real board (review.browser.ts).

describe("the arming of the silent Send", () => {
  test("starts unarmed; a pointer press or the focus on a real control arms it", () => {
    const arming = new Arming();
    expect(arming.armed).toBe(false);
    arming.pointerDown();
    expect(arming.armed).toBe(true);
    const other = new Arming();
    other.focusIn(true);
    expect(other.armed).toBe(true);
  });

  test("the focus on no control (the body a page's parent.focus() leaves it on) arms nothing", () => {
    const arming = new Arming();
    arming.focusIn(false);
    expect(arming.armed).toBe(false);
  });

  test("a page taking the focus disarms it, and arming again needs a new act", () => {
    const arming = new Arming();
    arming.pointerDown();
    arming.disarm();
    expect(arming.armed).toBe(false);
    arming.focusIn(true);
    expect(arming.armed).toBe(true);
  });

  test("a key pressed with the focus on the body does not arm by the focus it moves, until it settles", () => {
    const arming = new Arming();
    arming.keyOnBody();
    arming.focusIn(true);
    expect(arming.armed).toBe(false);
    arming.settled();
    arming.focusIn(true);
    expect(arming.armed).toBe(true);
  });

  test("a focus the shell moved for a page's citation arms nothing, until a pointer press", () => {
    const arming = new Arming();
    arming.pointerDown();
    arming.pageMovedFocus();
    expect(arming.armed).toBe(false);
    arming.focusIn(true);
    expect(arming.armed).toBe(false);
    arming.pointerDown();
    expect(arming.armed).toBe(true);
  });
});
