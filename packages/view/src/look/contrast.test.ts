import { describe, expect, test } from "bun:test";
import { contrast, findings, isHexColour, PAIRS } from "./contrast.ts";
import { BRAND, BRAND_PAIRS, coloursOf, DEFAULT_LOOK, MODES, PRESETS } from "./tokens.ts";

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

describe("the brand screens", () => {
  test.each(BRAND_PAIRS)("$fore on $back meets $limit:1", ({ fore, back, limit }) => {
    expect(contrast(BRAND[fore], BRAND[back])).toBeGreaterThanOrEqual(limit);
  });

  test("every text colour and every ink is checked on the brand ground", () => {
    const onGround = BRAND_PAIRS.filter((pair) => pair.back === "ground").map((pair) => pair.fore);
    expect(onGround).toEqual(["text", "body", "muted", "violet", "blue", "amber", "highlight"]);
    expect(BRAND_PAIRS).toContainEqual({ fore: "ground", back: "violet", limit: 4.5 });
    // The headline crosses the highlighter stroke under "wrap".
    expect(BRAND_PAIRS).toContainEqual({ fore: "text", back: "highlight", limit: 4.5 });
  });
});
