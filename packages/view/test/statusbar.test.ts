import { afterAll, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import { Window } from "happy-dom";
import { SHELL_BODY } from "../src/shell/document.ts";
import { fillVersion } from "../src/shell/feedback/markup.ts";
import { CHECKED_WORDS, StatusBar, UPDATE_WORDS } from "../src/shell/statusbar.ts";

// The status bar (EXPERIENCE.md, section 1, "Status bar"; Issue #229): where the board is reached, the
// version and the update state the session process found, and the popover with its two links.

const window = new Window();
const globals = globalThis as unknown as { document?: unknown; window?: unknown };
beforeAll(() => {
  globals.document = window.document;
  globals.window = window;
});
afterAll(() => {
  delete globals.document;
  delete globals.window;
});

const doc = window.document as unknown as Document;
const part = (name: string) => doc.querySelector(`[data-shell="${name}"]`) as HTMLElement;
const words = (node: HTMLElement) => node.textContent?.replace(/\s+/g, " ").trim();

let overlays: number;
const draw = (hostname = "127.0.0.1") => {
  doc.body.innerHTML = fillVersion(SHELL_BODY, "1.4.0");
  overlays = 0;
  return new StatusBar({ hostname, overlayClosed: () => void overlays++ });
};
beforeEach(() => draw());

describe("the status bar", () => {
  test("says where the board is reached and which version runs", () => {
    expect(words(part("statusbar-where"))).toBe("127.0.0.1 · local");
    expect(words(part("version"))).toBe("AskStage 1.4.0");
    expect(part("update").hidden).toBe(true);
  });

  test("over the network it says the notice's words", () => {
    draw("192.168.1.20");
    expect(words(part("statusbar-where"))).toBe("On the network · unencrypted");
  });

  test("a newer version on the machine says to restart, in the warning state", () => {
    const bar = draw();
    bar.update({ status: "newer", version: "1.5.0" });
    expect(part("update").hidden).toBe(false);
    expect(part("update").dataset.state).toBe("newer");
    expect(words(part("update"))).toBe(`● ${UPDATE_WORDS.restart("1.5.0")}`);
    expect(words(part("update"))).toBe("● 1.5.0 installed · restart the session");
    expect(part("version-how").textContent).toBe(CHECKED_WORDS.compared);
    // The popover says it whole, for a bar that cuts it.
    expect(part("version-newer").hidden).toBe(false);
    expect(part("version-newer").textContent).toBe(
      "Version 1.5.0 is installed on this machine. Restart the session to run it.",
    );
  });

  test("nothing newer says up to date, with the tooltip", () => {
    const bar = draw();
    bar.update({ status: "current" });
    expect(words(part("update"))).toBe("up to date");
    expect(part("update").dataset.state).toBe("current");
    expect(part("update").title).toBe("Nothing newer on this machine");
    expect(part("version-how").textContent).toBe(CHECKED_WORDS.compared);
  });

  test("an unknown check shows no state and says so in the popover", () => {
    const bar = draw();
    bar.update({ status: "current" });
    bar.update(undefined);
    expect(part("update").hidden).toBe(true);
    expect(part("update").textContent).toBe("");
    expect(part("version-newer").hidden).toBe(true);
    expect(part("version-how").textContent).toBe(
      "Not checked: the plugin's folder could not be read.",
    );
  });

  test("a click on the version opens the popover with the version and two links; Escape closes it and gives the focus back", () => {
    const button = part("version");
    const menu = part("version-menu");
    expect(menu.hidden).toBe(true);
    button.click();
    expect(menu.hidden).toBe(false);
    expect(button.getAttribute("aria-expanded")).toBe("true");
    expect(words(menu.querySelector(".as-menu-about") as HTMLElement)).toBe("AskStage 1.4.0");
    const links = [...menu.querySelectorAll<HTMLAnchorElement>("a")];
    expect(links.map((link) => link.getAttribute("href"))).toEqual([
      "https://github.com/MrBogomips/askstage/releases/tag/v1.4.0",
      "https://github.com/MrBogomips/askstage/releases",
    ]);
    expect(links.map((link) => words(link))).toEqual([
      "Release notes (opens a new tab)",
      "Check for updates (opens a new tab)",
    ]);
    for (const link of links) {
      expect(link.getAttribute("target")).toBe("_blank");
      expect(link.getAttribute("rel")).toBe("noopener noreferrer");
    }
    button.focus();
    part("version-host").dispatchEvent(
      new window.KeyboardEvent("keydown", { key: "Escape", bubbles: true }) as unknown as Event,
    );
    expect(menu.hidden).toBe(true);
    expect(overlays).toBe(1);
    expect(doc.activeElement).toBe(button);
  });
});
