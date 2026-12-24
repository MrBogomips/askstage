import { describe, expect, test } from "bun:test";
import { join } from "node:path";
import { contrast, findings, isHexColour, PAIRS } from "./contrast.ts";
import {
  BRAND,
  BRAND_PAIRS,
  coloursOf,
  DEFAULT_LOOK,
  MODES,
  PRESETS,
  WALL,
  WALL_PAIRS,
} from "./tokens.ts";

describe("contrast", () => {
  test("black on white is 21:1, in either order", () => {
    expect(contrast("#000000", "#FFFFFF")).toBeCloseTo(21, 5);
    expect(contrast("#FFFFFF", "#000000")).toBeCloseTo(21, 5);
  });

  test("a colour on itself is 1:1", () => {
    expect(contrast("#18181B", "#18181B")).toBe(1);
  });

  test("the short form reads as the long one", () => {
    expect(contrast("#FFF", "#000")).toBeCloseTo(21, 5);
    expect(contrast("#abc", "#AABBCC")).toBe(1);
  });

  test("a known pair: #767676 on white is the 4.5:1 boundary grey", () => {
    expect(contrast("#767676", "#FFFFFF")).toBeGreaterThanOrEqual(4.5);
    expect(contrast("#777777", "#FFFFFF")).toBeLessThan(4.5);
  });

  test.each(["#12", "#12345", "#GGGGGG", "red", "#1234567", "", "rgb(0,0,0)", "#FFFFFF80"])(
    "%p is not a colour",
    (value) => {
      expect(isHexColour(value)).toBe(false);
      expect(() => contrast(value, "#000000")).toThrow();
    },
  );
});

describe("every theme, dark and light (NFR-10)", () => {
  const cases = PRESETS.flatMap((theme) =>
    MODES.map((mode) => [theme.name, mode, theme.id] as const),
  );

  test("five presets, each in two modes", () => {
    expect(PRESETS.map((theme) => theme.name)).toEqual([
      "Neutral",
      "Violet",
      "Blue",
      "Green",
      "Rose",
    ]);
    expect(cases).toHaveLength(10);
  });

  test.each(cases)("%s %s: every text pair meets 4.5:1 and every edge 3:1", (_name, mode, id) => {
    const colours = coloursOf(DEFAULT_LOOK, id, mode);
    expect(findings(colours)).toEqual([]);
    for (const pair of PAIRS) {
      expect(contrast(colours[pair.fore], colours[pair.back])).toBeGreaterThanOrEqual(pair.limit);
    }
  });

  test("the pairs name every text colour on both surfaces, and the text of the primary button", () => {
    const named = PAIRS.map((pair) => `${pair.fore} on ${pair.back}`);
    for (const fore of ["text", "body", "muted", "warn", "ink-1", "edge"]) {
      expect(named).toContain(`${fore} on ground`);
      expect(named).toContain(`${fore} on surface`);
    }
    expect(named).toContain("on-ink on ink-1");
    expect(PAIRS.filter((pair) => pair.limit === 3).map((pair) => pair.fore)).toEqual([
      "edge",
      "edge",
    ]);
  });

  test("the lowest text pairs are the ones DESIGN.md names", () => {
    const light = coloursOf(DEFAULT_LOOK, "green", "light");
    expect(contrast(light["ink-1"], light.surface).toFixed(2)).toBe("4.56");
    expect(contrast(light.muted, light.surface).toFixed(2)).toBe("4.59");
  });

  test("a failing pair is reported with its ratio", () => {
    const colours = { ...coloursOf(DEFAULT_LOOK, "neutral", "dark"), muted: "#52525B" };
    const found = findings(colours);
    expect(found.map((f) => `${f.fore} on ${f.back}`)).toEqual([
      "muted on ground",
      "muted on surface",
    ]);
    expect(found[0]?.ratio).toBeLessThan(4.5);
  });
});

describe("what is pointed at (NFR-10, DESIGN.md section 1)", () => {
  const cases = PRESETS.flatMap((theme) =>
    MODES.map((mode) => [theme.name, mode, theme.id] as const),
  );
  const folder = join(import.meta.dir, "css");

  test("a list item and a value of a segmented choice take `ground`, flat, in the sheets", async () => {
    const list = await Bun.file(join(folder, "list.css")).text();
    const menus = await Bun.file(join(folder, "menus.css")).text();
    expect(list).toMatch(
      /\.as-question:hover,\n\.as-step:hover \{\n {2}background: var\(--ground\);\n\}/,
    );
    expect(menus).toMatch(/\.as-seg > button:hover \{\n {2}background: var\(--ground\);\n\}/);
  });

  // The text of a list item or a value is `text`, `body`, `muted` or `ink-1` (the current one): the pairs
  // above hold them on `ground` in every theme and mode, and that is where they sit when pointed at.
  test.each(cases)(
    "%s %s: every text colour of a pointed-at item is checked on ground",
    (_n, mode, id) => {
      const colours = coloursOf(DEFAULT_LOOK, id, mode);
      for (const fore of ["text", "body", "muted", "ink-1"] as const) {
        expect(PAIRS.some((pair) => pair.fore === fore && pair.back === "ground")).toBe(true);
        expect(contrast(colours[fore], colours.ground)).toBeGreaterThanOrEqual(4.5);
      }
    },
  );

  // A quiet button keeps `line` at 55% over the frame: `body` is its text (DESIGN.md: 8.7:1 light, 11:1 dark).
  test.each(MODES)(
    "%s: a quiet button's `body` on `line` at 55% over `surface` keeps its ratio",
    (mode) => {
      const colours = coloursOf(DEFAULT_LOOK, "neutral", mode);
      const mix = (a: string, b: string): string => {
        const value = (hex: string, at: number): number =>
          Number.parseInt(
            hex
              .slice(1)
              .padStart(6, "0")
              .slice(at, at + 2),
            16,
          );
        return `#${[0, 2, 4]
          .map((at) =>
            Math.round(value(a, at) * 0.55 + value(b, at) * 0.45)
              .toString(16)
              .padStart(2, "0"),
          )
          .join("")}`;
      };
      const ground = mix(colours.line, colours.surface);
      expect(contrast(colours.body, ground)).toBeGreaterThanOrEqual(mode === "light" ? 8.5 : 10.5);
    },
  );
});

describe("the brand screens", () => {
  test.each(BRAND_PAIRS)("$fore on $back meets $limit:1", ({ fore, back, limit }) => {
    expect(contrast(BRAND[fore], BRAND[back])).toBeGreaterThanOrEqual(limit);
  });

  test("every text colour and every ink is checked on the brand ground", () => {
    const onGround = BRAND_PAIRS.filter((pair) => pair.back === "ground").map((pair) => pair.fore);
    expect(onGround).toEqual(["text", "body", "muted", "violet", "blue", "amber"]);
    expect(BRAND_PAIRS).toContainEqual({ fore: "ground", back: "violet", limit: 4.5 });
  });

  test.each(WALL_PAIRS)("on the wall, $fore on $back meets $limit:1", ({ fore, back, limit }) => {
    expect(contrast(WALL[fore], WALL[back])).toBeGreaterThanOrEqual(limit);
  });

  test("the least readable text of the closing screen is the one DESIGN.md names", () => {
    expect(contrast(WALL.chalk, WALL.wall).toFixed(2)).toBe("8.02");
  });
});
