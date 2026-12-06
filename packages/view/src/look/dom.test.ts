import { describe, expect, test } from "bun:test";
import { clockOf, el, svg } from "./dom.ts";
import { type FakeElem, fakeDoc } from "./testing/fake.ts";

describe("building elements", () => {
  test("attributes are set and children appended; text stays text", () => {
    const doc = fakeDoc();
    const inner = el(doc, "b", {}, "<i>not markup</i>");
    const outer = el(doc, "p", { class: "x", "data-k": "v" }, "a ", inner) as FakeElem;
    expect(outer.tag).toBe("p");
    expect(Object.fromEntries(outer.attributes)).toEqual({ class: "x", "data-k": "v" });
    expect(outer.children).toEqual(["a ", inner as FakeElem]);
    expect((inner as FakeElem).children).toEqual(["<i>not markup</i>"]);
  });

  test("an SVG element is made in the SVG namespace", () => {
    const shape = svg(fakeDoc(), "rect", { x: "0" }) as FakeElem;
    expect(shape.namespace).toBe("http://www.w3.org/2000/svg");
    expect(shape.attributes.get("x")).toBe("0");
  });
});

describe("a window's time as a clock", () => {
  test("each call goes to the window, with the window as its receiver", () => {
    const calls: unknown[][] = [];
    const win = {
      performance: { now: () => 42 },
      setTimeout(this: unknown, callback: () => void, ms: number) {
        calls.push(["setTimeout", this === win, ms]);
        callback();
        return 7;
      },
      clearTimeout(this: unknown, handle: unknown) {
        calls.push(["clearTimeout", this === win, handle]);
      },
      requestAnimationFrame(this: unknown, callback: () => void) {
        calls.push(["requestAnimationFrame", this === win]);
        callback();
        return 9;
      },
      cancelAnimationFrame(this: unknown, handle: unknown) {
        calls.push(["cancelAnimationFrame", this === win, handle]);
      },
    };
    const clock = clockOf(win);
    let ran = 0;
    expect(clock.now()).toBe(42);
    expect(clock.setTimeout(() => ran++, 30)).toBe(7);
    expect(clock.requestAnimationFrame(() => ran++)).toBe(9);
    clock.clearTimeout(7);
    clock.cancelAnimationFrame(9);
    expect(ran).toBe(2);
    expect(calls).toEqual([
      ["setTimeout", true, 30],
      ["requestAnimationFrame", true],
      ["clearTimeout", true, 7],
      ["cancelAnimationFrame", true, 9],
    ]);
  });
});
