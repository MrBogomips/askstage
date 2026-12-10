import { afterAll, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import { Window } from "happy-dom";
import { SideControls } from "../src/shell/sides.ts";

// The list's rail (Issue #163): one threshold, 480 px, for the getter and for `sides.css`; a window
// that crosses it draws the sides again.

const window = new Window();
const globals = globalThis as unknown as { document?: unknown; innerWidth?: number };
beforeAll(() => {
  globals.document = window.document;
});
afterAll(() => {
  delete globals.document;
  delete globals.innerWidth;
});

let changes: number;
let sides: SideControls;
beforeEach(() => {
  window.document.body.innerHTML =
    '<div data-shell="root"><div data-shell="work"></div><div data-shell="chat"></div></div>';
  globals.innerWidth = 1000;
  changes = 0;
  sides = new SideControls({ changed: () => void changes++, askChanges: () => undefined });
});

describe("the list's rail", () => {
  test("a collapsed list is a rail at 600 px, and the window crossing 480 px draws the sides again", () => {
    sides.toggle("list");
    expect(changes).toBe(1);
    globals.innerWidth = 600;
    sides.refit();
    expect(sides.listCollapsed).toBe(true);
    expect(changes).toBe(1);
    globals.innerWidth = 400;
    sides.refit();
    expect(sides.listCollapsed).toBe(false);
    expect(changes).toBe(2);
    globals.innerWidth = 500;
    sides.refit();
    expect(sides.listCollapsed).toBe(true);
    expect(changes).toBe(3);
  });
});
