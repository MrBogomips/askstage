import { describe, expect, test } from "bun:test";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { Window } from "happy-dom";
import { SCALARS } from "../src/look/tokens.ts";
import {
  BOARD_FACE,
  domMeasure,
  HEADER_PHRASES,
  HEADER_WORDS,
  keepHeaderFit,
  type Measure,
  scaleOf,
  widestDigit,
} from "../src/shell/header-fit.ts";

// The header's type in a small window (threat model, T-4; docs/shell-seams.md, Layout rule): a face
// whose words are wider than the board's is drawn smaller by the ratio of their widths; a face whose
// words are narrower keeps its size (Issue #117).

describe("the scale of the header's type", () => {
  test("is the board's width over the face's when the face is wider", () => {
    expect(scaleOf(800, 1000)).toBe(0.8);
    expect(scaleOf(840, 1493)).toBeCloseTo(0.5626, 4);
  });

  test("is 1 for the board's own face and for a face that is narrower", () => {
    expect(scaleOf(800, 800)).toBe(1);
    expect(scaleOf(800, 640)).toBe(1);
    expect(scaleOf(800, 799.99)).toBe(1);
  });

  test("is 1 when a width is not a length: a document with no layout, a face that did not draw", () => {
    expect(scaleOf(0, 0)).toBe(1);
    expect(scaleOf(800, 0)).toBe(1);
    expect(scaleOf(0, 800)).toBe(1);
    expect(scaleOf(Number.NaN, 800)).toBe(1);
    expect(scaleOf(800, Number.POSITIVE_INFINITY)).toBe(1);
  });

  test("is measured against the look's own face", () => {
    expect(BOARD_FACE).toBe(SCALARS["font-sans"]);
  });
});

type Rig = {
  readonly header: HTMLElement;
  readonly adjust: () => string;
  readonly run: () => void;
  readonly loaded: () => void;
  readonly face: (name: string) => void;
};

/** A header whose words measure `widths[family]` and whose digits are `chs[family]` of the size. */
const rig = (widths: Record<string, number>, chs: Record<string, number>): Rig => {
  const document = new Window().document as unknown as Document;
  const header = document.createElement("header");
  document.body.append(header);
  let family = "token";
  const measure: Measure = {
    width: (name, text) =>
      text === HEADER_WORDS ? (widths[name === BOARD_FACE ? "board" : name] ?? 0) : 0,
    ch: (name) => chs[name] ?? 0,
  };
  let done: () => void = () => {};
  const run = keepHeaderFit(header, {
    measure,
    family: () => family,
    fonts: {
      addEventListener: (_type: string, listener: unknown) => {
        done = listener as () => void;
      },
    },
  });
  return {
    header,
    adjust: () => header.style.getPropertyValue("--header-adjust"),
    run,
    loaded: () => done(),
    face: (name) => {
      family = name;
    },
  };
};

describe("keeping the header's fit", () => {
  test("a wider face is drawn at the scale that makes its words as wide as the board's", () => {
    const { adjust } = rig({ board: 840, token: 1500 }, { token: 1 });
    // The face's digits are 1 em; the scale 0.56 makes them 0.56 em.
    expect(adjust()).toBe("ch-width 0.5600");
  });

  test("the scale applies to the face's own digit width", () => {
    const { adjust } = rig({ board: 800, token: 1000 }, { token: 0.5 });
    expect(adjust()).toBe("ch-width 0.4000");
  });

  test("a narrower face, and the board's own, keep their size: nothing is set", () => {
    expect(rig({ board: 800, token: 640 }, { token: 0.45 }).adjust()).toBe("");
    expect(rig({ board: 800, token: 800 }, { token: 0.63 }).adjust()).toBe("");
  });

  test("nothing is set when the face has no digit width to scale by, or nothing was measured", () => {
    expect(rig({ board: 800, token: 1000 }, { token: 0 }).adjust()).toBe("");
    expect(rig({}, {}).adjust()).toBe("");
  });

  test("measuring again after the look changes the face sets, and removes, the property", () => {
    const widths = { board: 800, token: 1000, other: 700 };
    const chs = { token: 1, other: 0.5 };
    const test_ = rig(widths, chs);
    expect(test_.adjust()).toBe("ch-width 0.8000");
    test_.face("other");
    test_.run();
    expect(test_.adjust()).toBe("");
    test_.face("token");
    test_.run();
    expect(test_.adjust()).toBe("ch-width 0.8000");
  });

  test("measures again when the fonts have loaded", () => {
    const widths: Record<string, number> = { board: 800, token: 800 };
    const test_ = rig(widths, { token: 1 });
    expect(test_.adjust()).toBe("");
    widths.token = 1600;
    test_.loaded();
    expect(test_.adjust()).toBe("ch-width 0.5000");
  });
});

describe("the widest digit of the face (Issue #132)", () => {
  const digits = (wide: Record<string, number>): Measure => ({
    width: (_family, text) => wide[text] ?? 10,
    ch: () => 0,
  });

  test("is the digit that measures widest, and 8 when they tie or nothing measures", () => {
    expect(widestDigit(digits({ "1": 15, "2": 15.5 }), "f")).toBe("2");
    expect(widestDigit(digits({ "8": 12, "3": 12 }), "f")).toBe("8");
    expect(widestDigit({ width: () => 0, ch: () => 0 }, "f")).toBe("8");
    expect(widestDigit({ width: () => Number.NaN, ch: () => 0 }, "f")).toBe("8");
  });

  test("the Send button's sizer is three of them, and is not set while 8 is the widest", () => {
    const set = (wide: Record<string, number>) => {
      const page = new Window().document as unknown as Document;
      const header = page.createElement("header");
      page.body.append(header);
      keepHeaderFit(header, { measure: digits(wide), family: () => "f" });
      return header.style.getPropertyValue("--send-sizer");
    };
    expect(set({ "1": 15 })).toBe('"Review and send (111)"');
    expect(set({ "8": 12 })).toBe("");
  });

  test("is unset again when a later look makes 8 the widest", () => {
    const page = new Window().document as unknown as Document;
    const header = page.createElement("header");
    page.body.append(header);
    let wide: Record<string, number> = { "1": 15 };
    const measure: Measure = { width: (f, t) => digits(wide).width(f, t), ch: () => 0 };
    const run = keepHeaderFit(header, { measure, family: () => "f" });
    expect(header.style.getPropertyValue("--send-sizer")).toBe('"Review and send (111)"');
    wide = { "8": 15 };
    run();
    expect(header.style.getPropertyValue("--send-sizer")).toBe("");
  });
});

describe("the measure in a document", () => {
  const document = () => new Window().document as unknown as Document;

  test("sets a hidden span in each family, with no sizing of the shell, and takes it away", () => {
    const page = document();
    const seen: string[] = [];
    const original = page.body.append.bind(page.body);
    page.body.append = ((...nodes: Node[]) => {
      for (const node of nodes) {
        const span = node as HTMLElement;
        seen.push(
          `${span.style.getPropertyValue("font-family")}|${span.style.getPropertyValue("font-size-adjust")}|${span.style.getPropertyValue("width")}|${span.textContent}`,
        );
      }
      original(...nodes);
    }) as typeof page.body.append;
    const measure = domMeasure(page);
    // A document with no layout measures 0: the scale is then 1, and nothing is set.
    expect(measure.width("Webdings", "Help")).toBe(0);
    expect(measure.ch("Webdings")).toBe(0);
    expect(seen).toEqual(["Webdings|none|auto|Help", "Webdings|none|100ch|"]);
    expect(page.body.children.length).toBe(0);
  });

  test("a header in a document with no layout keeps its type, and listens for the fonts", () => {
    const page = document();
    const header = page.createElement("header");
    page.body.append(header);
    const heard: string[] = [];
    keepHeaderFit(header, {
      fonts: { addEventListener: (type: string) => heard.push(type) },
    });
    expect(header.style.getPropertyValue("--header-adjust")).toBe("");
    expect(heard).toEqual(["loadingdone"]);
  });
});

describe("the words the header is measured on", () => {
  const sources = (dir: string, extension: string): string[] =>
    readdirSync(dir, { recursive: true, withFileTypes: true })
      .filter(
        (entry) =>
          entry.isFile() &&
          entry.name.endsWith(extension) &&
          !entry.name.endsWith(".test.ts") &&
          entry.name !== "header-fit.ts",
      )
      .map((entry) => readFileSync(join(entry.parentPath, entry.name), "utf8"));
  const text = [
    ...sources(join(import.meta.dir, "../src/shell"), ".ts"),
    ...sources(join(import.meta.dir, "../src/look/css"), ".css"),
  ].join("\n");

  test("each phrase is in the shell's own sources, so a word that changes is noticed here", () => {
    for (const phrase of HEADER_PHRASES)
      expect([phrase, text.includes(phrase)]).toEqual([phrase, true]);
  });

  test("the measured string is the phrases, one space between them", () => {
    expect(HEADER_WORDS).toBe(HEADER_PHRASES.join(" "));
    expect(HEADER_PHRASES.length).toBeGreaterThan(0);
  });
});
