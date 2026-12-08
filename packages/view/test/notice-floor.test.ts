import { describe, expect, test } from "bun:test";
import { Window } from "happy-dom";
import { floorOf, keepNoticeFloor } from "../src/shell/notice-floor.ts";

// The closing notice's floor (threat model, T-4; docs/shell-seams.md, Layout rule): the least height
// its box may be given, the measured height of what it never gives up, so that the notice gives way
// to one line and no button of the countdown is ever cut (Issue #116).

describe("the floor of the box", () => {
  test("is the box's border and padding, a line of the notice, the row gap and the countdown's row", () => {
    expect(floorOf({ frame: 26, line: 21.75, gap: 10, bar: 132 })).toBe(189.75);
  });

  test("with no countdown row there is no row gap: the border, the padding and one line", () => {
    expect(floorOf({ frame: 26, line: 21.75, gap: 10, bar: 0 })).toBe(47.75);
  });
});

type Rig = {
  readonly box: HTMLElement;
  readonly bar: HTMLElement;
  readonly keep: () => () => void;
  readonly observed: Element[];
  readonly fire: () => void;
};

const rig = (barHeight: number, observer = true): Rig => {
  const window = new Window();
  const document = window.document as unknown as Document;
  document.body.innerHTML = `<div id="box" style="padding: 12px 14px; border: 1px solid #000; row-gap: 10px; line-height: 21.75px"><p id="notice" style="line-height: 21.75px"></p><div id="bar"></div></div>`;
  const box = document.getElementById("box") as HTMLElement;
  const notice = document.getElementById("notice") as HTMLElement;
  const bar = document.getElementById("bar") as HTMLElement;
  bar.getBoundingClientRect = () => ({ height: barHeight }) as DOMRect;
  const observed: Element[] = [];
  let callback: () => void = () => {};
  class Fake {
    constructor(run: () => void) {
      callback = run;
    }
    observe(target: Element): void {
      observed.push(target);
    }
  }
  return {
    box,
    bar,
    observed,
    fire: () => callback(),
    keep: () =>
      keepNoticeFloor(box, notice, bar, {
        style: (element) =>
          window.getComputedStyle(element as never) as unknown as CSSStyleDeclaration,
        observer: observer ? (Fake as never) : undefined,
      }),
  };
};

describe("keeping the floor on the box", () => {
  test("sets --notice-floor from what is measured, and sets it again when the countdown's row changes size", () => {
    const { box, bar, keep, observed, fire } = rig(132);
    keep();
    expect(box.style.getPropertyValue("--notice-floor")).toBe("189.75px");
    expect(observed).toEqual([bar]);
    bar.getBoundingClientRect = () => ({ height: 80 }) as DOMRect;
    fire();
    expect(box.style.getPropertyValue("--notice-floor")).toBe("137.75px");
    bar.getBoundingClientRect = () => ({ height: 0 }) as DOMRect;
    fire();
    expect(box.style.getPropertyValue("--notice-floor")).toBe("47.75px");
  });

  test("returns the measure, for the caller to run when it shows the box", () => {
    const { box, bar, keep } = rig(132);
    const measure = keep();
    bar.getBoundingClientRect = () => ({ height: 50 }) as DOMRect;
    measure();
    expect(box.style.getPropertyValue("--notice-floor")).toBe("107.75px");
  });

  test("without a ResizeObserver it still sets the floor once", () => {
    const { box, keep } = rig(132, false);
    keep();
    expect(box.style.getPropertyValue("--notice-floor")).toBe("189.75px");
  });

  test("a line height that is not a length leaves the floor unset, so the box keeps its own minimum", () => {
    const { box, keep } = rig(132);
    box.querySelector("p")?.setAttribute("style", "line-height: normal");
    keep();
    expect(box.style.getPropertyValue("--notice-floor")).toBe("");
  });
});
