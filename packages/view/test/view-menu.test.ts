import { afterAll, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import { Window } from "happy-dom";
import { DEFAULT_LOOK, type Look } from "../src/look/index.ts";
import { HEADER_MARKUP } from "../src/shell/header-markup.ts";
import { MenuGroup } from "../src/shell/menu.ts";
import {
  DEFAULT_PREFERENCES,
  type PreferencePatch,
  type Preferences,
} from "../src/shell/preferences.ts";
import { ViewMenu, type ViewState } from "../src/shell/view-menu.ts";

// The View menu (EXPERIENCE.md, section 1, "View"; DESIGN.md, section 1, "Menus and chosen values"):
// the themes, the mode, the question list and the animation, each choice applied at once through
// the preferences, the menu staying open.

const window = new Window();
const globals = globalThis as unknown as { document?: unknown };
beforeAll(() => {
  globals.document = window.document;
});
afterAll(() => {
  delete globals.document;
});

const doc = window.document as unknown as Document;
const part = (name: string) => doc.querySelector(`[data-shell="${name}"]`) as HTMLElement;
const all = (selector: string) => [...doc.querySelectorAll<HTMLElement>(selector)];
const checked = (selector: string) =>
  all(selector).filter((item) => item.getAttribute("aria-checked") === "true");

const swatchOf = (item: HTMLElement | undefined): string =>
  (item?.querySelector(".as-swatch") as HTMLElement | null)?.style.getPropertyValue("--swatch") ??
  "";

const state = (
  preferences: Partial<Preferences> = {},
  extra: Partial<ViewState> = {},
): ViewState => ({
  preferences: { ...DEFAULT_PREFERENCES, ...preferences },
  look: DEFAULT_LOOK,
  mode: "dark",
  form: "rail",
  ...extra,
});

let sets: PreferencePatch[];
let menu: ViewMenu;
let overlays: number;
beforeEach(() => {
  doc.body.innerHTML = `<div data-shell="root">${HEADER_MARKUP}</div>`;
  sets = [];
  overlays = 0;
  menu = new ViewMenu({
    group: new MenuGroup(),
    set: (patch) => void sets.push(patch),
    closed: () => void overlays++,
  });
  menu.draw(state());
});

describe("what a screen reader hears of the menu", () => {
  test("each group is a group named by its label", () => {
    for (const name of ["theme", "mode", "list-form"]) {
      const group = part(name);
      expect(group.getAttribute("role")).toBe("group");
      const label = doc.getElementById(group.getAttribute("aria-labelledby") ?? "");
      expect(label?.getAttribute("class")).toBe("as-menu-label");
    }
  });

  test("the Auto item is described by the note that says what Auto does and which form it took now", () => {
    const note = part("list-note");
    expect(note.id).not.toBe("");
    const auto = doc.querySelector('[data-list="auto"]') as HTMLElement;
    expect(auto.getAttribute("aria-describedby")).toBe(note.id);
    for (const other of ["rail", "strip"]) {
      expect(doc.querySelector(`[data-list="${other}"]`)?.hasAttribute("aria-describedby")).toBe(
        false,
      );
    }
  });
});

describe("what the menu shows", () => {
  test("the five themes, each a radio with a dot of its ink in the mode shown, the kept one checked", () => {
    const items = all('[data-shell="theme-item"]');
    expect(items.map((item) => item.getAttribute("data-theme"))).toEqual([
      "Neutral",
      "Violet",
      "Blue",
      "Green",
      "Rose",
    ]);
    expect(items.every((item) => item.getAttribute("role") === "menuitemradio")).toBe(true);
    expect(items.map((item) => item.textContent)).toEqual([
      "Neutral",
      "Violet",
      "Blue",
      "Green",
      "Rose",
    ]);
    expect(checked('[data-shell="theme-item"]').map((item) => item.dataset.theme)).toEqual([
      "Neutral",
    ]);
    const dot = (name: string) => swatchOf(items.find((item) => item.dataset.theme === name));
    expect(dot("Violet")).toBe("#A78BFA");
    expect(dot("Neutral")).toBe("#FAFAFA");
    menu.draw(state({}, { mode: "light" }));
    expect(dot("Violet")).toBe("#6D28D9");
  });

  test("a theme a token file adds is shown last, with its own ink", () => {
    const look: Look = {
      ...DEFAULT_LOOK,
      themes: [
        ...DEFAULT_LOOK.themes,
        { id: "amber", name: "Amber", preset: false, dark: { "ink-1": "#F5B942" }, light: {} },
      ],
    };
    menu.draw(state({ theme: "Amber" }, { look }));
    const items = all('[data-shell="theme-item"]');
    expect(items.at(-1)?.dataset.theme).toBe("Amber");
    expect(swatchOf(items.at(-1))).toBe("#F5B942");
    expect(checked('[data-shell="theme-item"]').map((item) => item.dataset.theme)).toEqual([
      "Amber",
    ]);
  });

  test("a theme the look does not know shows the first one checked, as the board does", () => {
    menu.draw(state({ theme: "Gone" }));
    expect(checked('[data-shell="theme-item"]').map((item) => item.dataset.theme)).toEqual([
      "Neutral",
    ]);
  });

  test("the mode has Light, Dark and System, the kept preference checked: System can be kept again", () => {
    expect(all('[data-shell="mode-item"]').map((item) => item.dataset.mode)).toEqual([
      "light",
      "dark",
      "system",
    ]);
    expect(checked('[data-shell="mode-item"]').map((item) => item.dataset.mode)).toEqual([
      "system",
    ]);
    menu.draw(state({ mode: "dark" }));
    expect(checked('[data-shell="mode-item"]').map((item) => item.dataset.mode)).toEqual(["dark"]);
  });

  test("the question list has Side, Top and Auto, the kept preference checked, and a note", () => {
    const items = all('[data-shell="list-form-item"]');
    expect(items.map((item) => [item.dataset.list, item.textContent])).toEqual([
      ["rail", "Side"],
      ["strip", "Top"],
      ["auto", "Auto"],
    ]);
    expect(checked('[data-shell="list-form-item"]').map((item) => item.dataset.list)).toEqual([
      "auto",
    ]);
    expect(part("list-note").textContent).toBe(
      "Auto: on top for a short list, at the side for a long one. Now at the side.",
    );
    menu.draw(state({ list: "strip" }, { form: "strip" }));
    expect(checked('[data-shell="list-form-item"]').map((item) => item.dataset.list)).toEqual([
      "strip",
    ]);
    expect(part("list-note").textContent).toBe(
      "Auto: on top for a short list, at the side for a long one.",
    );
  });

  test("Animation is a checkbox, checked while the preference is on", () => {
    expect(part("animation").getAttribute("role")).toBe("menuitemcheckbox");
    expect(part("animation").getAttribute("aria-checked")).toBe("true");
    menu.draw(state({ animation: "off" }));
    expect(part("animation").getAttribute("aria-checked")).toBe("false");
  });

  test("Next question after an answer is a checkbox, checked by default, unchecked while the preference is off (Issues #91, #230)", () => {
    expect(part("advance").getAttribute("role")).toBe("menuitemcheckbox");
    expect(part("advance").textContent).toContain("Next question after an answer");
    expect(part("advance").getAttribute("aria-checked")).toBe("true");
    menu.draw(state({ advance: "off" }));
    expect(part("advance").getAttribute("aria-checked")).toBe("false");
    menu.draw(state({ advance: "on" }));
    expect(part("advance").getAttribute("aria-checked")).toBe("true");
  });

  test("the button's name says the theme and the mode", () => {
    expect(part("view").getAttribute("aria-label")).toBe("View: Neutral theme, system mode");
    menu.draw(state({ theme: "Rose", mode: "light" }));
    expect(part("view").getAttribute("aria-label")).toBe("View: Rose theme, light mode");
  });
});

describe("a choice", () => {
  test("applies at once through the preferences, one value for one click, and the menu stays open", () => {
    part("view").click();
    expect(part("view-menu").hidden).toBe(false);
    all('[data-shell="theme-item"]')[2]?.click();
    all('[data-shell="mode-item"]')[1]?.click();
    all('[data-shell="list-form-item"]')[0]?.click();
    all('[data-shell="list-form-item"]')[2]?.click();
    part("animation").click();
    expect(sets).toEqual([
      { theme: "Blue" },
      { mode: "dark" },
      { list: "rail" },
      { list: "auto" },
      { animation: "off" },
    ]);
    expect(part("view-menu").hidden).toBe(false);
  });

  test("with Animation off a click turns it on", () => {
    menu.draw(state({ animation: "off" }));
    part("animation").click();
    expect(sets).toEqual([{ animation: "on" }]);
  });

  test("Next question after an answer, on by default, turns off with a click, and on with the next", () => {
    part("advance").click();
    menu.draw(state({ advance: "off" }));
    part("advance").click();
    expect(sets).toEqual([{ advance: "off" }, { advance: "on" }]);
  });

  test("a redraw after the choice keeps the items, so the focus stays and the arrow keys go on from it", () => {
    part("view").click();
    const items = all('[data-shell="theme-item"]');
    items[1]?.focus();
    items[1]?.click();
    menu.draw(state({ theme: "Violet" }));
    expect(all('[data-shell="theme-item"]')[1]).toBe(items[1] as HTMLElement);
    expect(doc.activeElement).toBe(items[1] as unknown as Element);
    expect(checked('[data-shell="theme-item"]').map((item) => item.dataset.theme)).toEqual([
      "Violet",
    ]);
    const down = new window.KeyboardEvent("keydown", {
      key: "ArrowDown",
      bubbles: true,
      cancelable: true,
    });
    items[1]?.dispatchEvent(down as unknown as Event);
    expect(doc.activeElement).toBe(items[2] as unknown as Element);
  });

  test("the markup carries no style attribute: a dot's colour is set through the CSSOM, whatever the page then holds", () => {
    expect(HEADER_MARKUP).not.toMatch(/\sstyle=/);
    menu.draw(state({}));
    const dots = all('[data-shell="theme-item"]').map((item) =>
      item.querySelector<HTMLElement>(".as-swatch"),
    );
    expect(dots).toHaveLength(5);
    for (const dot of dots) {
      expect(dot?.style.getPropertyValue("--swatch")).toMatch(/^#[0-9A-F]{6}$/i);
    }
  });
});

describe("what the menu covered", () => {
  test("tells the board each time the menu closes, so the holds start again", () => {
    part("view").click();
    expect(overlays).toBe(0);
    part("view").click();
    expect(overlays).toBe(1);
    part("view").click();
    part("view-menu").dispatchEvent(
      new window.KeyboardEvent("keydown", { key: "Escape", bubbles: true }) as unknown as Event,
    );
    expect(overlays).toBe(2);
  });
});
