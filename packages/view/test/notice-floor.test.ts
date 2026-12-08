import { describe, expect, test } from "bun:test";
import { Window } from "happy-dom";
import { floorOf, keepNoticeFloor, reasonLinesOf } from "../src/shell/notice-floor.ts";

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

describe("the lines of the reason", () => {
  test("are the whole lines the room holds, from one to three", () => {
    expect(reasonLinesOf(61, 21.75)).toBe(2);
    expect(reasonLinesOf(65.25, 21.75)).toBe(3);
    expect(reasonLinesOf(65, 21.75)).toBe(3);
    expect(reasonLinesOf(400, 21.75)).toBe(3);
    expect(reasonLinesOf(21.75, 21.75)).toBe(1);
    expect(reasonLinesOf(5, 21.75)).toBe(1);
    expect(reasonLinesOf(-40, 21.75)).toBe(1);
  });
});

type Rig = {
  readonly box: HTMLElement;
  readonly bar: HTMLElement;
  readonly sizes: (heights: { box: number; sentence: number; counts: number }) => void;
  readonly keep: () => () => void;
  readonly observed: Element[];
  readonly fire: () => void;
};

const rig = (barHeight: number, observer = true): Rig => {
  const window = new Window();
  const document = window.document as unknown as Document;
  document.body.innerHTML = `<div id="box" style="padding: 12px 14px; border: 1px solid #000; row-gap: 10px; line-height: 21.75px"><p id="notice" style="line-height: 21.75px"><strong id="sentence">Closed.</strong><q id="reason" class="as-notice-reason">Done.</q><span id="counts" style="display: block">Counts.</span><span style="display: none">Short.</span></p><div id="bar"></div></div>`;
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
    sizes: ({ box: boxHeight, sentence, counts }) => {
      box.getBoundingClientRect = () => ({ height: boxHeight }) as DOMRect;
      for (const [id, height] of [
        ["sentence", sentence],
        ["counts", counts],
      ] as const) {
        (document.getElementById(id) as HTMLElement).getBoundingClientRect = () =>
          ({ height }) as DOMRect;
      }
    },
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
    // The countdown's row, which wraps with the width, and the main area, whose room the box shares.
    expect(observed).toEqual([bar, box.parentElement as Element]);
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

  test("sets --notice-lines to the whole lines of the reason the box has room for", () => {
    const { box, keep, sizes, fire } = rig(132);
    // 360 px less the frame (26), the sentence (22), the counts (109), the gap (10) and the row (132).
    sizes({ box: 360, sentence: 22, counts: 109 });
    keep();
    expect(box.style.getPropertyValue("--notice-lines")).toBe("2");
    sizes({ box: 400, sentence: 22, counts: 109 });
    fire();
    expect(box.style.getPropertyValue("--notice-lines")).toBe("3");
    sizes({ box: 300, sentence: 22, counts: 109 });
    fire();
    expect(box.style.getPropertyValue("--notice-lines")).toBe("1");
  });

  test("measures the box with the reason at its three lines, so that a room that grew is used", () => {
    const { box, keep, sizes } = rig(132);
    sizes({ box: 360, sentence: 22, counts: 109 });
    box.style.setProperty("--notice-lines", "1");
    let seen: string | undefined;
    box.getBoundingClientRect = () => {
      seen = box.style.getPropertyValue("--notice-lines");
      return { height: 400 } as DOMRect;
    };
    keep();
    expect(seen).toBe("");
    expect(box.style.getPropertyValue("--notice-lines")).toBe("3");
  });

  test("a notice with no reason sets no lines", () => {
    const { box, keep, sizes } = rig(132);
    sizes({ box: 360, sentence: 22, counts: 109 });
    box.querySelector("q")?.remove();
    keep();
    expect(box.style.getPropertyValue("--notice-lines")).toBe("");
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
