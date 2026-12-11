import { describe, expect, test } from "bun:test";
import { ICON_NAMES, iconMarkup, MARK_NAMES, markMarkup } from "../src/shell/icons.ts";

// The board's icon set (DESIGN.md, section 1, "Icons"): fixed markup of the shell's own.

describe("the icon set", () => {
  test("has the states' icons, the controls' icons and the legend's", () => {
    for (const name of [
      "sent",
      "ready",
      "postponed",
      "declined",
      "unanswered",
      "change",
      "send",
      "sliders",
      "help",
      "x",
      "chat",
      "check",
      "sun",
      "moon",
      "system",
      "rail",
      "strip",
      "auto",
      "legend",
      "link",
      "globe",
      "page-lines",
      "page-fold",
    ] as const) {
      expect(ICON_NAMES).toContain(name);
    }
  });

  test("each icon is hidden from a screen reader, classed for the look, and carries no style attribute", () => {
    for (const name of ICON_NAMES) {
      const markup = iconMarkup(name);
      expect(markup).toStartWith('<svg class="as-icon" viewBox="0 0 16 16" aria-hidden="true"');
      expect(markup).toEndWith("</svg>");
      // The board's policy admits no inline style attribute, and an icon needs none.
      expect(markup).not.toMatch(/\sstyle=/);
      expect(markup).not.toContain("<script");
    }
  });

  test("the links' icons are four drawings of their own: the head's chain, and one for each kind", () => {
    const drawn = new Set(
      (["link", "globe", "page-lines", "page-fold"] as const).map((name) => iconMarkup(name)),
    );
    expect(drawn.size).toBe(4);
    for (const markup of drawn) expect(markup).toContain("<path");
  });

  test("a small icon says so by an attribute the look reads", () => {
    expect(iconMarkup("check", "s")).toContain('class="as-icon" data-size="s"');
    expect(iconMarkup("check")).not.toContain("data-size");
  });

  test("the marks of the services are filled shapes of their own, with no style, script or address, drawn in the text's colour", () => {
    expect([...MARK_NAMES].sort() as string[]).toEqual(
      [
        "bitbucket",
        "confluence",
        "devops",
        "github",
        "gitlab",
        "googledocs",
        "googlesheets",
        "googleslides",
        "icloud",
        "jira",
        "linear",
        "markdown",
        "office",
      ].sort(),
    );
    const seen = new Set<string>();
    for (const name of MARK_NAMES) {
      const markup = markMarkup(name);
      expect(markup).toStartWith(
        '<svg class="as-icon" data-glyph="" viewBox="0 0 24 24" aria-hidden="true"',
      );
      expect(markup).toContain("<path");
      expect(markup).not.toMatch(/\s(style|href|fill|stroke)=(?!"?evenodd)|<script|<image|<use/);
      seen.add(markup);
    }
    expect(seen.size).toBe(MARK_NAMES.length);
    expect(markMarkup("github", "s")).toContain('data-size="s"');
  });
});
