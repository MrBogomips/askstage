// The zoom control's hook (EXPERIENCE.md, section 1, "Page frame"; threat model, T-4): the holds start
// again when the scale changes, once for each change, and never for a press that changes nothing.

import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { Window } from "happy-dom";
import { SHELL_BODY } from "../src/shell/document.ts";
import { PageZoom } from "../src/shell/page-zoom.ts";

const window = new Window();
const globals = globalThis as unknown as Record<string, unknown>;
beforeAll(() => {
  globals.document = window.document;
});
afterAll(() => {
  delete globals.document;
});
const doc = window.document as unknown as Document;
const part = (name: string) => doc.querySelector(`[data-shell="${name}"]`) as HTMLButtonElement;
const press = (name: string) => part(name).dispatchEvent(new window.MouseEvent("click") as never);

const fresh = (file: string) => {
  doc.body.innerHTML = SHELL_BODY;
  let moved = 0;
  const zoom = new PageZoom({
    moved: () => {
      moved += 1;
    },
  });
  zoom.loaded(file);
  return { zoom, moved: () => moved };
};

describe("D13: the hook of a change of scale", () => {
  test("is called once for each change of the percentage", () => {
    const { zoom, moved } = fresh("a.html");
    press("zoom-in");
    expect([zoom.percent, moved()]).toEqual([110, 1]);
    press("zoom-in");
    press("zoom-out");
    expect([zoom.percent, moved()]).toEqual([110, 3]);
    press("zoom-percent");
    expect([zoom.percent, moved()]).toEqual([100, 4]);
    // A fit that lands elsewhere is a change too (the box is 0 here, so the fit is the floor).
    zoom.report({ width: 5000, height: 5000 });
    press("zoom-whole");
    expect([zoom.percent, moved()]).toEqual([40, 5]);
  });

  test("is not called where nothing changes: − at 40%, + at 200%, the percentage at 100%, a fit with no size", () => {
    const { zoom, moved } = fresh("b.html");
    press("zoom-percent");
    press("zoom-width");
    press("zoom-whole");
    expect([zoom.percent, moved()]).toEqual([100, 0]);
    for (let i = 0; i < 20; i += 1) press("zoom-out");
    expect(zoom.percent).toBe(40);
    const atFloor = moved();
    press("zoom-out");
    expect([zoom.percent, moved()]).toEqual([40, atFloor]);
    for (let i = 0; i < 20; i += 1) press("zoom-in");
    expect(zoom.percent).toBe(200);
    const atTop = moved();
    press("zoom-in");
    expect([zoom.percent, moved()]).toEqual([200, atTop]);
  });

  test("a size that arrives is kept and calls nothing", () => {
    const { zoom, moved } = fresh("c.html");
    zoom.report({ width: 1400, height: 2000 });
    zoom.report({ width: 10, height: 10 });
    expect([zoom.percent, moved()]).toEqual([100, 0]);
  });
});
