import { describe, expect, test } from "bun:test";
import { Window } from "happy-dom";
import { Menu, MenuGroup } from "../src/shell/menu.ts";

// The one behaviour of the board's menus (EXPERIENCE.md, section 5): View and Help use it.

type Rig = {
  readonly window: Window;
  readonly document: Document;
  readonly first: Menu;
  readonly second: Menu;
  readonly button: (n: 1 | 2) => HTMLElement;
  readonly menu: (n: 1 | 2) => HTMLElement;
  readonly items: (n: 1 | 2) => HTMLElement[];
  readonly press: (target: Element, key: string) => KeyboardEvent;
  readonly pointer: (target: Element) => void;
  /** The focus leaves `from` for `to` (none: nowhere the page can name): a `focusout`, then the focus. */
  readonly leave: (from: Element, to: Element | null) => void;
  readonly closed: string[];
  readonly group: MenuGroup;
};

const rig = (): Rig => {
  const window = new Window();
  const document = window.document as unknown as Document;
  document.body.innerHTML = `
    <span id="h1"><button id="b1">One</button>
      <div id="m1" role="menu" hidden>
        <p>Label</p>
        <button role="menuitemradio" id="a1">A</button>
        <button role="menuitem" id="hidden1" hidden>Hidden</button>
        <div role="group"><button role="menuitemradio" id="a2">B</button><button role="menuitemcheckbox" id="a3">C</button></div>
      </div></span>
    <span id="h2"><button id="b2">Two</button>
      <div id="m2" role="menu" hidden><a role="menuitem" href="#x" id="c1">D</a><button role="menuitem" id="c2">E</button></div></span>
    <button id="after">After</button>`;
  const get = (id: string) => document.getElementById(id) as HTMLElement;
  const group = new MenuGroup();
  const closed: string[] = [];
  const make = (n: 1 | 2) =>
    new Menu({
      host: get(`h${n}`),
      button: get(`b${n}`),
      menu: get(`m${n}`),
      group,
      closed: () => closed.push(`m${n}`),
    });
  const first = make(1);
  const second = make(2);
  return {
    window,
    document,
    first,
    second,
    button: (n) => get(`b${n}`),
    menu: (n) => get(`m${n}`),
    items: (n) => [
      ...get(`m${n}`).querySelectorAll<HTMLElement>('[role^="menuitem"]:not([hidden])'),
    ],
    press: (target, key) => {
      const event = new window.KeyboardEvent("keydown", { key, bubbles: true, cancelable: true });
      target.dispatchEvent(event as unknown as Event);
      return event as unknown as KeyboardEvent;
    },
    pointer: (target) => {
      target.dispatchEvent(new window.Event("pointerdown", { bubbles: true }) as unknown as Event);
    },
    leave: (from, to) => {
      from.dispatchEvent(
        new window.FocusEvent("focusout", {
          bubbles: true,
          relatedTarget: to as never,
        }) as unknown as Event,
      );
    },
    closed,
    group,
  };
};

const focused = (r: Rig) => r.document.activeElement?.id;

describe("opening and closing", () => {
  test("a click on the button opens the menu, and another closes it; aria-expanded follows", () => {
    const r = rig();
    expect(r.menu(1).hidden).toBe(true);
    r.button(1).click();
    expect(r.menu(1).hidden).toBe(false);
    expect(r.button(1).getAttribute("aria-expanded")).toBe("true");
    r.button(1).click();
    expect(r.menu(1).hidden).toBe(true);
    expect(r.button(1).getAttribute("aria-expanded")).toBe("false");
  });

  test("opening one menu closes the other", () => {
    const r = rig();
    r.button(1).click();
    r.button(2).click();
    expect(r.menu(1).hidden).toBe(true);
    expect(r.menu(2).hidden).toBe(false);
    expect(r.button(1).getAttribute("aria-expanded")).toBe("false");
    expect(r.closed).toEqual(["m1"]);
  });

  test("a pointer press outside closes it; one inside, on the menu or its button, does not", () => {
    const r = rig();
    r.button(1).click();
    r.pointer(r.menu(1));
    r.pointer(r.button(1));
    expect(r.menu(1).hidden).toBe(false);
    r.pointer(r.document.getElementById("after") as Element);
    expect(r.menu(1).hidden).toBe(true);
  });

  test("the focus leaving the host for something outside it closes the menu, and tells the one who asked", () => {
    const r = rig();
    r.first.open("first");
    r.leave(r.document.activeElement as Element, r.document.getElementById("after"));
    expect(r.menu(1).hidden).toBe(true);
    expect(r.button(1).getAttribute("aria-expanded")).toBe("false");
    expect(r.closed).toEqual(["m1"]);
  });

  test("the focus moving inside the host, from the button to an item or between items, does not", () => {
    const r = rig();
    r.first.open("first");
    r.leave(r.button(1), r.document.getElementById("a1"));
    r.leave(r.document.getElementById("a1") as Element, r.document.getElementById("a2"));
    r.leave(r.document.getElementById("a2") as Element, r.button(1));
    expect(r.menu(1).hidden).toBe(false);
    expect(r.closed).toEqual([]);
  });

  test("a focus that goes nowhere this document can name closes nothing and is not taken back: it may be going into the page's frame", () => {
    const r = rig();
    r.first.open("first");
    (r.document.activeElement as HTMLElement).blur();
    r.leave(r.document.getElementById("a1") as Element, null);
    expect(r.menu(1).hidden).toBe(false);
    expect(focused(r)).not.toBe("m1");
  });

  test("the keys are heard on the menu itself, where a press on a bare part puts the focus", () => {
    const r = rig();
    r.first.open("first");
    r.menu(1).focus();
    expect(focused(r)).toBe("m1");
    r.press(r.menu(1), "Escape");
    expect(r.menu(1).hidden).toBe(true);
    expect(focused(r)).toBe("b1");
  });

  test("the menu takes the focus itself (tabindex -1), so a press on a bare part of it focuses it", () => {
    const r = rig();
    expect(r.menu(1).getAttribute("tabindex")).toBe("-1");
    expect(r.menu(2).getAttribute("tabindex")).toBe("-1");
  });

  test("a focus that goes nowhere while the menu is shut puts the focus nowhere", () => {
    const r = rig();
    r.leave(r.button(1), null);
    expect(focused(r)).not.toBe("m1");
  });

  test("the window losing the focus, into the page's frame, closes the open menu; a shut one is left alone", () => {
    const r = rig();
    r.window.dispatchEvent(new r.window.Event("blur"));
    expect(r.closed).toEqual([]);
    r.first.open("first");
    r.window.dispatchEvent(new r.window.Event("blur"));
    expect(r.menu(1).hidden).toBe(true);
    expect(r.closed).toEqual(["m1"]);
  });

  test("`closeAll` shuts the open menu and says so; with none open it says no and tells nobody", () => {
    const r = rig();
    expect(r.group.closeAll()).toBe(false);
    r.second.open();
    expect(r.group.closeAll()).toBe(true);
    expect(r.menu(2).hidden).toBe(true);
    expect(r.closed).toEqual(["m2"]);
  });

  test("`close` tells the one who asked, once, and only when the menu was open", () => {
    const r = rig();
    r.first.close();
    expect(r.closed).toEqual([]);
    r.first.open();
    r.first.close();
    r.first.close();
    expect(r.closed).toEqual(["m1"]);
  });
});

describe("the keyboard", () => {
  test("Down on the button opens the menu on its first item, Up on its last", () => {
    const r = rig();
    r.button(1).focus();
    const down = r.press(r.button(1), "ArrowDown");
    expect(down.defaultPrevented).toBe(true);
    expect(r.menu(1).hidden).toBe(false);
    expect(focused(r)).toBe("a1");
    r.first.close();
    r.button(1).focus();
    r.press(r.button(1), "ArrowUp");
    expect(focused(r)).toBe("a3");
  });

  test("Down and Up, Right and Left move through the shown items and wrap; a hidden item is passed", () => {
    const r = rig();
    r.button(1).focus();
    r.press(r.button(1), "ArrowDown");
    const walk = (key: string, times: number) => {
      const seen: string[] = [];
      for (let step = 0; step < times; step++) {
        r.press(r.document.activeElement as Element, key);
        seen.push(focused(r) ?? "");
      }
      return seen;
    };
    expect(walk("ArrowDown", 4)).toEqual(["a2", "a3", "a1", "a2"]);
    expect(walk("ArrowUp", 3)).toEqual(["a1", "a3", "a2"]);
    expect(walk("ArrowRight", 2)).toEqual(["a3", "a1"]);
    expect(walk("ArrowLeft", 2)).toEqual(["a3", "a2"]);
  });

  test("Home and End jump to the first and the last item", () => {
    const r = rig();
    r.first.open("first");
    r.press(r.document.activeElement as Element, "End");
    expect(focused(r)).toBe("a3");
    r.press(r.document.activeElement as Element, "Home");
    expect(focused(r)).toBe("a1");
  });

  test("Escape in the menu closes it and gives the focus back to the button, and goes no further", () => {
    const r = rig();
    r.first.open("first");
    const pressed = r.press(r.document.activeElement as Element, "Escape");
    expect(r.menu(1).hidden).toBe(true);
    expect(focused(r)).toBe("b1");
    expect(pressed.defaultPrevented).toBe(false);
    let reached = false;
    r.document.addEventListener("keydown", () => {
      reached = true;
    });
    r.first.open("first");
    r.press(r.document.activeElement as Element, "Escape");
    expect(reached).toBe(false);
  });

  test("Escape with the focus on the button, after a pointer opened the menu, closes it too", () => {
    const r = rig();
    r.button(1).focus();
    r.button(1).click();
    r.press(r.button(1), "Escape");
    expect(r.menu(1).hidden).toBe(true);
    expect(focused(r)).toBe("b1");
  });

  test("Escape with the menu shut is not the menu's: it goes on to whoever wants it", () => {
    const r = rig();
    let reached = false;
    r.document.addEventListener("keydown", () => {
      reached = true;
    });
    r.press(r.button(1), "Escape");
    expect(reached).toBe(true);
  });

  test("Tab closes the menu and leaves the focus to move on", () => {
    const r = rig();
    r.first.open("first");
    const tab = r.press(r.document.activeElement as Element, "Tab");
    expect(r.menu(1).hidden).toBe(true);
    expect(tab.defaultPrevented).toBe(false);
  });

  test("a click that comes from the keyboard opens on the first item; one from the pointer leaves the focus", () => {
    const r = rig();
    r.button(2).focus();
    r.button(2).click();
    expect(focused(r)).toBe("c1");
    r.second.close();
    r.button(2).focus();
    r.button(2).dispatchEvent(
      new r.window.MouseEvent("click", {
        bubbles: true,
        cancelable: true,
        detail: 1,
      }) as unknown as Event,
    );
    expect(r.menu(2).hidden).toBe(false);
    expect(focused(r)).toBe("b2");
  });
});
