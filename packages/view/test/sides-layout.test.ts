import { afterAll, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import { Window } from "happy-dom";
import type { BoardExtras } from "../src/shell/board-extras.ts";
import type { ChatColumn } from "../src/shell/chat.ts";
import type { Links } from "../src/shell/links/index.ts";
import { SidesLayout } from "../src/shell/sides-layout.ts";

// A layout move holds the citations again (Issue #163; threat model, T-16): the pane opening and
// closing, a side collapsing or returning, and the window crossing 700 px.

const window = new Window();
const globals = globalThis as unknown as Record<string, unknown>;
let queryChange: () => void = () => undefined;
beforeAll(() => {
  globals.document = window.document;
  globals.innerWidth = 1000;
  globals.addEventListener = () => undefined;
  globals.matchMedia = () => ({
    matches: false,
    addEventListener: (_type: string, run: () => void) => {
      queryChange = run;
    },
  });
});
afterAll(() => {
  for (const name of ["document", "innerWidth", "addEventListener", "matchMedia"]) {
    delete globals[name];
  }
});

let held: HTMLElement[];
let layout: SidesLayout;
beforeEach(() => {
  window.document.body.innerHTML =
    '<div data-shell="root"><div data-shell="work"></div><div data-shell="chat"></div><div data-shell="page-body"></div></div>';
  held = [];
  const links = {
    citations: { holdIn: (root: HTMLElement) => void held.push(root) },
    view: { widthChanged: () => undefined },
  } as unknown as Links;
  layout = new SidesLayout({
    chat: { collapsed: () => undefined, askChanges: () => undefined } as unknown as ChatColumn,
    extras: () =>
      ({ sidesChanged: () => undefined, overlayClosed: () => undefined }) as unknown as BoardExtras,
    links: () => links,
    select: () => undefined,
    redrawList: () => undefined,
  });
});

describe("the citations are held again", () => {
  test("T-16: when the pane opens and closes, a side collapses or returns, and the width crosses 700 px", () => {
    // A move may hold more than once (the pane collapses sides too); each holds at least once.
    for (const move of [
      () => layout.pane.changed(true),
      () => layout.pane.changed(false),
      () => layout.sides.toggle("list"),
      () => layout.sides.toggle("list"),
      () => queryChange(),
    ]) {
      const before = held.length;
      move();
      expect(held.length).toBeGreaterThan(before);
    }
    expect(held.every((root) => root.getAttribute("data-shell") === "page-body")).toBe(true);
  });
});
