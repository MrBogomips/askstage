import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { findings } from "./contrast.ts";
import { type Diagnostic, lookFrom } from "./token-file.ts";
import { themeId, themeNameCheck } from "./token-values.ts";
import { COLOUR_TOKENS, coloursOf, DEFAULT_LOOK, PRESETS } from "./tokens.ts";

const json = JSON.stringify;
const user = (value: unknown) => lookFrom({ user: json(value) });
const both = (a: unknown, b: unknown) => lookFrom({ user: json(a), project: json(b) });
const tokenOf = (key: string, value: unknown) => user({ tokens: { [key]: value } });
const addedThemes = (look: { themes: readonly { preset: boolean; id: string }[] }) =>
  look.themes.filter((theme) => !theme.preset).map((theme) => theme.id);

/** No diagnostic names the rejected text, in its message or in its path. */
const never = (diagnostics: Diagnostic[], text: string) => {
  // a value of under 3 characters is a substring of any sentence ("px", ","): only longer ones count
  if (text.length < 3) return;
  for (const d of diagnostics) {
    expect(d.message.includes(text)).toBe(false);
    expect(d.path.includes(text)).toBe(false);
  }
};

const EXAMPLE = {
  tokens: { "radius-control": "4px", animation: "off" },
  dark: { "ink-1": "#F59E0B" },
  light: { "ink-1": "#B45309" },
  themes: {
    Amber: {
      dark: { "ink-1": "#F5B942", "on-ink": "#0B0D14" },
      light: { "ink-1": "#8A5A00", "on-ink": "#FFFFFF" },
    },
  },
};

// Every ASCII character and some Unicode edge cases, in six positions, and the lengths 1 to 26: the
// names the tests that tie the copies of the theme-name rule together run over (Issues #44, #68).
const nameSweep = (): Set<string> => {
  const characters = [
    ...Array.from({ length: 0x7f }, (_, code) => String.fromCharCode(code)),
    "é",
    "ß",
    "٣",
    "\u00a0",
    "\u2028",
    "\u200b",
    "\uff3f",
    "\u{1d7d8}",
  ];
  const names = new Set<string>();
  for (const c of characters) {
    for (const name of [c, `A${c}`, `${c}A`, `A${c}A`, `Ab${c}${c}Ab`, `A${c.repeat(22)}A`]) {
      names.add(name);
    }
  }
  for (let length = 1; length <= 26; length += 1) {
    names.add("A".repeat(length));
    names.add(`A${" ".repeat(Math.max(0, length - 2))}${length > 1 ? "A" : ""}`);
    names.add(`A${"-".repeat(Math.max(0, length - 1))}`);
  }
  return names;
};

describe("lookFrom: no files and the example", () => {
  test("no file gives the defaults and no diagnostics", () => {
    const { look, diagnostics } = lookFrom({});
    expect(look).toEqual(DEFAULT_LOOK);
    expect(diagnostics).toEqual([]);
  });

  test("an empty object is a file that changes nothing", () => {
    const { look, diagnostics } = user({});
    expect(look).toEqual(DEFAULT_LOOK);
    expect(diagnostics).toEqual([]);
  });

  test("the example of DESIGN.md parses cleanly and Amber comes last", () => {
    const { look, diagnostics } = user(EXAMPLE);
    expect(diagnostics).toEqual([]);
    expect(look.themes.map((t) => t.id)).toEqual([...PRESETS.map((p) => p.id), "x-amber"]);
    const amber = look.themes.at(-1);
    expect(amber).toEqual({
      id: "x-amber",
      name: "Amber",
      preset: false,
      dark: { "ink-1": "#F5B942", "on-ink": "#0B0D14" },
      light: { "ink-1": "#8A5A00", "on-ink": "#FFFFFF" },
    });
    expect(look.animation).toBe(false);
    expect(look.scalars).toEqual({ "radius-control": "4px" });
    expect(look.colours).toEqual({ dark: { "ink-1": "#F59E0B" }, light: { "ink-1": "#B45309" } });
  });

  test("the result is frozen", () => {
    const { look } = user(EXAMPLE);
    expect(Object.isFrozen(look)).toBe(true);
    expect(Object.isFrozen(look.themes)).toBe(true);
    expect(Object.isFrozen(look.scalars)).toBe(true);
    expect(Object.isFrozen(look.colours.dark)).toBe(true);
    expect(Object.isFrozen(look.themes.at(-1))).toBe(true);
  });
});

describe("a file as a whole", () => {
  test.each([
    ["not JSON", "not json"],
    ["empty", ""],
    ["truncated", '{"tokens": {'],
    ["an array", "[]"],
    ["null", "null"],
    ["a string", '"tokens"'],
    ["a number", "42"],
    ["a boolean", "true"],
  ])("%s: ignored with one diagnostic, the look unchanged", (_name, text) => {
    for (const source of ["user", "project"] as const) {
      const { look, diagnostics } = lookFrom({ [source]: text });
      expect(look).toEqual(DEFAULT_LOOK);
      expect(diagnostics).toHaveLength(1);
      expect(diagnostics[0]).toMatchObject({ level: "ignored", source, path: "" });
    }
  });

  test("a bad user file does not stop a good project file", () => {
    const { look, diagnostics } = lookFrom({
      user: "{",
      project: json({ tokens: { "space-1": "5px" } }),
    });
    expect(look.scalars).toEqual({ "space-1": "5px" });
    expect(diagnostics).toEqual([expect.objectContaining({ source: "user", path: "" })]);
  });

  test("an unknown top-level key is ignored and named, the rest applies", () => {
    const { look, diagnostics } = user({ colours: {}, tokens: { "space-2": "9px" } });
    expect(look.scalars).toEqual({ "space-2": "9px" });
    expect(diagnostics).toEqual([
      expect.objectContaining({ level: "ignored", source: "user", path: "colours" }),
    ]);
  });

  test("a key that is not plainly safe shows as its position, never as itself", () => {
    const key = "<script>alert(1)</script>";
    const { diagnostics } = user({ [key]: 1 });
    expect(diagnostics).toEqual([expect.objectContaining({ path: "#0" })]);
    never(diagnostics, key);
  });

  test.each(["tokens", "dark", "light", "themes"])(
    "`%s` that is not an object is ignored",
    (section) => {
      for (const value of [[], null, "x", 3, true]) {
        const { look, diagnostics } = lookFrom({ user: json({ [section]: value }) });
        expect(look).toEqual(DEFAULT_LOOK);
        expect(diagnostics).toEqual([expect.objectContaining({ level: "ignored", path: section })]);
      }
    },
  );

  test("the rest of a file applies when one section is bad", () => {
    const { look } = user({ tokens: [], dark: { ground: "#101010" } });
    expect(look.colours.dark).toEqual({ ground: "#101010" });
  });
});

describe("the size limit", () => {
  const padded = (bytes: number) => {
    const base = '{"tokens":{"animation":"off"}}';
    return base + " ".repeat(bytes - base.length);
  };

  test("64 KiB exactly is read", () => {
    const { look, diagnostics } = lookFrom({ user: padded(65536) });
    expect(look.animation).toBe(false);
    expect(diagnostics).toEqual([]);
  });

  test("one byte more is ignored whole", () => {
    const { look, diagnostics } = lookFrom({ user: padded(65537) });
    expect(look).toEqual(DEFAULT_LOOK);
    expect(diagnostics).toEqual([expect.objectContaining({ level: "ignored", path: "" })]);
  });

  test.each([
    ["é", 2],
    ["€", 3],
    ["😀", 4],
  ])("bytes are counted, not characters: %s is %d bytes", (char, size) => {
    const frame = (n: number) => `{"x":"${char.repeat(n)}"}`;
    const fits = Math.floor((65536 - 8) / size);
    const exact = lookFrom({ user: frame(fits) });
    expect(exact.diagnostics.map((d) => d.path)).toEqual(["x"]); // read: only the key is unknown
    const over = lookFrom({ user: frame(fits + 1) });
    expect(over.diagnostics.map((d) => d.path)).toEqual([""]); // 65536 - 8 is a multiple of 2 and 4, not of 3
  });
});

describe("colours", () => {
  const ACCEPTED = ["#fff", "#FFF", "#a1b2c3", "#A1B2C3", "#000"];
  // biome-ignore format: a table of cases, packed
  const REJECTED = [
    "red", "#ffff", "#ffffff80", "#12", "#GGGGGG", "rgb(0,0,0)", "transparent",
    "red; background: url(http://x)", "#fff}body{display:none", "</style><script>",
    "expression(1)", "var(--x)", "#fff\n", "#fff\u0000", " #fff",
  ];
  test.each(ACCEPTED)("%s is accepted, as written, in both modes", (value) => {
    // `line` draws borders only: no pair of the board depends on it.
    const { look, diagnostics } = user({ dark: { line: value }, light: { line: value } });
    expect(diagnostics).toEqual([]);
    expect(look.colours).toEqual({ dark: { line: value }, light: { line: value } });
  });

  test.each(REJECTED)("%p is ignored and not echoed", (value) => {
    for (const mode of ["dark", "light"]) {
      const { look, diagnostics } = user({ [mode]: { "ink-1": value, line: "#111111" } });
      expect(look.colours[mode as "dark"]).toEqual({ line: "#111111" });
      expect(diagnostics.filter((d) => d.level === "ignored")).toEqual([
        expect.objectContaining({ source: "user", path: `${mode}.ink-1` }),
      ]);
      // "red" is a word of every message ("ignored"): a longer value is the real check
      if (value !== "red") never(diagnostics, value);
    }
  });

  test.each([[1], [true], [null], [{}], [[]], [["#fff"]]])(
    "a non-string value %p is ignored",
    (value) => {
      const { look, diagnostics } = user({ dark: { ground: value } });
      expect(look.colours.dark).toEqual({});
      expect(diagnostics).toHaveLength(1);
    },
  );

  test("an unknown colour name, and a scalar token inside dark, are ignored", () => {
    const { look, diagnostics } = user({ dark: { shadow: "#fff", "radius-control": "4px" } });
    expect(look.colours.dark).toEqual({});
    expect(look.scalars).toEqual({});
    expect(diagnostics.map((d) => d.path)).toEqual(["dark.shadow", "dark.radius-control"]);
  });

  test("a colour token inside `tokens` is ignored", () => {
    const { look, diagnostics } = tokenOf("ground", "#fff");
    expect(look.colours.dark).toEqual({});
    expect(look.scalars).toEqual({});
    expect(diagnostics.map((d) => d.path)).toEqual(["tokens.ground"]);
  });
});

describe("fonts", () => {
  test.each([
    ["Inter", '"Inter"'],
    [
      'Inter, system-ui, -apple-system, "Segoe UI", sans-serif',
      '"Inter", system-ui, -apple-system, "Segoe UI", sans-serif',
    ],
    ["'Hanken Grotesk'", '"Hanken Grotesk"'],
    ["  Spline Sans Mono  ,monospace", '"Spline Sans Mono", monospace'],
    ["SERIF", "serif"],
    ["Sans-Serif", "sans-serif"],
    ["-APPLE-SYSTEM", "-apple-system"],
    ['"serif"', "serif"],
    ["ui-monospace, SFMono-Regular, Menlo", 'ui-monospace, "SFMono-Regular", "Menlo"'],
    ["my_font-2", '"my_font-2"'],
    ["A".repeat(64), `"${"A".repeat(64)}"`],
    ["a, b, c, d, e, f, g, h", '"a", "b", "c", "d", "e", "f", "g", "h"'],
  ])("%p is stored as %p", (input, stored) => {
    for (const token of ["font-sans", "font-mono", "font-brand"]) {
      const { look, diagnostics } = tokenOf(token, input);
      expect(look.scalars).toEqual({ [token]: stored });
      expect(diagnostics).toEqual([]);
    }
  });

  test("the shell's own default font lists are accepted", () => {
    const { look, diagnostics } = user({
      tokens: {
        "font-sans": 'Inter, system-ui, -apple-system, "Segoe UI", sans-serif',
        "font-mono": '"Spline Sans Mono", ui-monospace, SFMono-Regular, Menlo, monospace',
        "font-brand": '"Hanken Grotesk", system-ui, sans-serif',
      },
    });
    expect(diagnostics).toEqual([]);
    expect(Object.keys(look.scalars)).toHaveLength(3);
  });

  // biome-ignore format: a table of cases, packed
  const BAD_FONTS = [
    '"Inter"; }', "Inter, url(x)", "Inter; color: red", "</style><script>", "expression(1)",
    "var(--x)", "Inter}body{display:none", "Inter\\ Bold", "Inter/Bold", "Inter\nBold",
    "Inter\n", "Inter\u0000", "Inter\t", '"In"ter"', "'Inter\"", '"Inter', "Inter'", "Inter,",
    ",Inter", "Inter,,Inter", "1Inter", "_Inter", "-Inter", ' "" ', "''", "Ünï", "Inter.Bold",
    "url(http://x/f.woff2)", "A".repeat(65), `"${"A".repeat(65)}"`,
    "a, b, c, d, e, f, g, h, i", `${"a, ".repeat(400)}z`,
  ];

  test.each(BAD_FONTS)("%p is ignored and not echoed", (value) => {
    const { look, diagnostics } = tokenOf("font-sans", value);
    expect(look.scalars).toEqual({});
    expect(diagnostics).toEqual([
      expect.objectContaining({ level: "ignored", path: "tokens.font-sans" }),
    ]);
    never(diagnostics, value);
  });

  test("an empty string and a non-string are ignored", () => {
    for (const value of ["", 12, true, null, ["Inter"], { a: 1 }]) {
      const { look, diagnostics } = tokenOf("font-mono", value);
      expect(look.scalars).toEqual({});
      expect(diagnostics).toHaveLength(1);
    }
  });

  test("a long run of spaces is not slow", () => {
    const started = performance.now();
    const { look } = tokenOf("font-sans", `${" ".repeat(900)}x${" ".repeat(90)}`.replace("x", "9"));
    expect(look.scalars).toEqual({});
    expect(performance.now() - started).toBeLessThan(200);
  });
});

describe("sizes", () => {
  test.each([
    ["radius-control", ["0px", "4px", "24px", "12.5px", "0.25px", "24.00px", "9.99px"]],
    ["radius-panel", ["0px", "8px", "24px", "1.5px"]],
    ["space-1", ["0px", "4px", "6px", "5.99px"]],
    ["space-6", ["24px", "36.00px"]],
  ])("%s accepts %p as written", (token, values) => {
    for (const value of values) {
      const { look, diagnostics } = tokenOf(token, value);
      expect(look.scalars).toEqual({ [token]: value });
      expect(diagnostics).toEqual([]);
    }
  });

  // biome-ignore format: a table of cases, packed
  const GRAMMAR = [
    "-1px", "1e3px", "10 px", "10PX", "10Px", "10", ".5px", "5.px", "1.234px", "100px", "10em",
    "10%", "calc(1px)", "var(--x)", "10px; color: red", "10px}", "10px\n", "\n10px",
    "10px\u0000", "1 px", "０px", "",
  ];

  test.each(GRAMMAR)("radius and space reject %p", (value) => {
    for (const token of ["radius-control", "radius-panel", "space-1", "space-4"]) {
      const { look, diagnostics } = tokenOf(token, value);
      expect(look.scalars).toEqual({});
      expect(diagnostics).toEqual([
        expect.objectContaining({ level: "ignored", path: `tokens.${token}` }),
      ]);
      if (value.length > 2) never(diagnostics, value);
    }
  });

  test.each(["24.01px", "25px", "30.5px", "64px"])("a radius rejects %p, over 24px", (value) => {
    for (const token of ["radius-control", "radius-panel"]) {
      expect(tokenOf(token, value).look.scalars).toEqual({});
    }
    expect(tokenOf("space-1", value).look.scalars).toEqual({});
  });

  test.each(["18.01px", "19px", "64px", "99px"])(
    "a space rejects %p, over one and a half times its default",
    (value) => {
      expect(tokenOf("space-3", value).look.scalars).toEqual({});
    },
  );

  test("each space has its own limit, said in its message", () => {
    expect(tokenOf("space-1", "6.01px").diagnostics[0]?.message).toBe(
      "Expected a size from 0px to 6px, so the value was ignored.",
    );
    expect(tokenOf("space-6", "36px").look.scalars).toEqual({ "space-6": "36px" });
    expect(tokenOf("space-6", "36.01px").look.scalars).toEqual({});
  });

  test.each([[10], [0], [true], [null], [{}], [["4px"]]])(
    "a non-string size %p is ignored",
    (value) => {
      expect(tokenOf("space-2", value).look.scalars).toEqual({});
    },
  );

  test("an unknown token is ignored and named", () => {
    const { look, diagnostics } = tokenOf("space-7", "4px");
    expect(look.scalars).toEqual({});
    expect(diagnostics).toEqual([expect.objectContaining({ path: "tokens.space-7" })]);
  });
});

describe("animation", () => {
  test.each([
    ["on", true],
    ["off", false],
  ])("%p sets it to %p", (value, expected) => {
    const { look, diagnostics } = tokenOf("animation", value);
    expect(look.animation).toBe(expected);
    expect(diagnostics).toEqual([]);
  });

  test.each(["ON", "Off", "true", "yes", "", " on", "on\n", true, false, 1, null, {}])(
    "%p is ignored and animation stays on",
    (value) => {
      const { look, diagnostics } = tokenOf("animation", value);
      expect(look.animation).toBe(true);
      expect(diagnostics).toEqual([expect.objectContaining({ path: "tokens.animation" })]);
      if (typeof value === "string" && value !== "") never(diagnostics, value);
    },
  );
});

describe("themes", () => {
  const theme = (dark?: unknown, light?: unknown) => ({ dark, light });

  test("a theme is added with an ID made from its name", () => {
    const { look, diagnostics } = user({
      themes: { "My Theme": theme({ "ink-1": "#A5B4FC" }, { "ink-1": "#3730A3" }) },
    });
    expect(diagnostics.filter((d) => d.level === "ignored")).toEqual([]);
    expect(look.themes.at(-1)).toEqual({
      id: "x-my-theme",
      name: "My Theme",
      preset: false,
      dark: { "ink-1": "#A5B4FC" },
      light: { "ink-1": "#3730A3" },
    });
  });

  test("the added themes follow the presets, in file order", () => {
    const { look } = user({ themes: { Zed: {}, Alpha: {}, "mid one": {} } });
    expect(look.themes.map((t) => t.name)).toEqual([
      ...PRESETS.map((p) => p.name),
      "Zed",
      "Alpha",
      "mid one",
    ]);
  });

  test.each([
    ["A", "x-a"],
    ["a".repeat(24), `x-${"a".repeat(24)}`],
    ["x-y-z", "x-x-y-z"],
    ["Two  Spaces", "x-two--spaces"],
    ["Blue 2", "x-blue-2"],
    ["Neutral-2", "x-neutral-2"],
  ])("the name %p is accepted, with ID %p", (name, id) => {
    const { look, diagnostics } = user({ themes: { [name]: {} } });
    expect(diagnostics).toEqual([]);
    expect(addedThemes(look)).toEqual([id]);
  });

  // biome-ignore format: a table of cases, packed
  const BAD_NAMES = [
    "", "a".repeat(25), " lead", "trail ", "_x", "-x", "9 lives", "7", "a.b", "a/b", "a;b", "<b>",
    "</style><script>", "été", "line\nbreak", "nul\u0000", "__proto__", "constructor",
    "prototype", "My_Theme", "x_y-z", "a_", "a b_c",
  ];

  test.each(BAD_NAMES)("the name %p is ignored and not echoed", (name) => {
    const { look, diagnostics } = user({ themes: { [name]: theme({ "ink-1": "#112233" }) } });
    expect(addedThemes(look)).toEqual([]);
    expect(diagnostics).toEqual([expect.objectContaining({ level: "ignored", path: "themes.#0" })]);
    if (name !== "") never(diagnostics, name);
  });

  test("a name with _ is ignored and said under Token files, naming what a name may hold", () => {
    const { look, diagnostics } = user({ themes: { My_Theme: theme({ "ink-1": "#F5B942" }) } });
    expect(addedThemes(look)).toEqual([]);
    expect(diagnostics).toEqual([
      {
        source: "user",
        level: "ignored",
        path: "themes.#0",
        message:
          "Expected a theme name of 1 to 24 letters, digits, spaces and - that starts with a letter, so the theme was ignored.",
      },
    ]);
    never(diagnostics, "My_Theme");
  });

  // The header's selector lists what a file adds, and a choice goes to the session as a preference:
  // a name the look accepts that the preference refuses would be listed and could not be chosen.
  test("every name the look accepts is a name the kept preference accepts", () => {
    const { pattern } = JSON.parse(
      readFileSync(
        join(import.meta.dir, "../../../contract/src/schemas/board-protocol/preference-theme.json"),
        "utf8",
      ),
    ) as { pattern: string };
    const preference = new RegExp(pattern, "u");
    const names = nameSweep();
    const accepted = [...names].filter((name) => themeNameCheck(name) === "ok");
    // Not vacuous: the limits and the edge characters are among the accepted ones.
    expect(accepted).toContain("A");
    expect(accepted).toContain("A".repeat(24));
    expect(accepted).toContain(`A${"-".repeat(23)}`);
    expect(accepted).toContain("A A");
    expect(accepted).not.toContain("A".repeat(25));
    expect(accepted.length).toBeGreaterThan(50);
    for (const name of accepted) {
      expect(
        preference.test(name),
        `${JSON.stringify(name)} passes the look but not the preference`,
      ).toBe(true);
    }
  });

  // The look message's schema is the third copy of the rule (Issue #68): over the whole sweep it
  // admits only what the preference admits, and agrees with the view's check except on the bare
  // object keys that are well-formed names (constructor, prototype), which only the view refuses;
  // every id the view derives passes its id pattern.
  test("the look message's schema admits a theme name only where the preference and the look do", () => {
    const read = (path: string) => JSON.parse(readFileSync(join(import.meta.dir, path), "utf8"));
    const preference = new RegExp(
      (
        read("../../../contract/src/schemas/board-protocol/preference-theme.json") as {
          pattern: string;
        }
      ).pattern,
      "u",
    );
    const { name: namePattern, id: idPattern } = (
      read("../../../contract/src/push/look.json") as {
        $defs: { theme: { properties: { name: { pattern: string }; id: { pattern: string } } } };
      }
    ).$defs.theme.properties;
    const schema = new RegExp(namePattern.pattern, "u");
    const id = new RegExp(idPattern.pattern, "u");
    const bareKeys = new Set(["constructor", "prototype"]);
    const names = nameSweep();
    for (const key of [...bareKeys, "__proto__"]) names.add(key);
    const admitted = [...names].filter((name) => schema.test(name));
    // Not vacuous: the limits are among the admitted names, and the sweep holds what the rule refuses.
    expect(admitted).toContain("A".repeat(24));
    expect(admitted).toContain(`A${"-".repeat(23)}`);
    expect(admitted).not.toContain("A_B");
    expect(admitted).not.toContain("A.A");
    expect(names.size - admitted.length).toBeGreaterThan(200);
    for (const name of names) {
      const admits = schema.test(name);
      if (admits) {
        expect(
          preference.test(name),
          `${JSON.stringify(name)} passes the schema, not the preference`,
        ).toBe(true);
      }
      const view = bareKeys.has(name) || themeNameCheck(name) !== "form";
      expect(admits, `${JSON.stringify(name)} differs from the look's check`).toBe(view);
    }
    for (const name of admitted) {
      expect(id.test(themeId(name)), `the id of ${JSON.stringify(name)}`).toBe(true);
    }
    // The id pattern holds x- and 1 to 24 of a-z, 0-9 and -, and nothing else.
    const idBodies = [...names].map((name) => `x-${name}`);
    for (const each of idBodies) {
      expect(id.test(each), each).toBe(/^x-[a-z0-9-]{1,24}$/u.test(each));
    }
  });

  test.each(["Neutral", "violet", "BLUE", "Green", "rOsE"])(
    "the preset name %p is ignored",
    (name) => {
      const { look, diagnostics } = user({ themes: { [name]: {} } });
      expect(addedThemes(look)).toEqual([]);
      expect(diagnostics).toEqual([expect.objectContaining({ path: `themes.${name}` })]);
    },
  );

  test.each([[[]], [null], ["x"], [3], [true]])("a theme whose value is %p is ignored", (value) => {
    const { look, diagnostics } = user({ themes: { Odd: value, Fine: {} } });
    expect(addedThemes(look)).toEqual(["x-fine"]);
    expect(diagnostics).toEqual([
      expect.objectContaining({ level: "ignored", path: "themes.Odd" }),
    ]);
  });

  test("a theme with no valid colour is still added, and shows the neutral greys", () => {
    const { look, diagnostics } = user({
      themes: { Bare: theme({ "ink-1": "red" }, { shadow: "#fff" }) },
    });
    expect(addedThemes(look)).toEqual(["x-bare"]);
    expect(diagnostics.map((d) => d.path)).toEqual([
      "themes.Bare.dark.ink-1",
      "themes.Bare.light.shadow",
    ]);
    expect(coloursOf(look, "x-bare", "dark")["ink-1"]).toBe(
      coloursOf(DEFAULT_LOOK, "neutral", "dark")["ink-1"],
    );
  });

  test("an invalid colour drops that colour only", () => {
    const { look } = user({
      themes: { T: theme({ "ink-1": "nope", "on-ink": "#000000", text: "#fff" }) },
    });
    expect(look.themes.at(-1)?.dark).toEqual({ "on-ink": "#000000", text: "#fff" });
  });

  test("only `dark` and `light` are keys of a theme", () => {
    const { look, diagnostics } = user({
      themes: { T: { tokens: { "space-1": "1px" }, themes: {}, dark: { ground: "#101010" } } },
    });
    expect(look.themes.at(-1)?.dark).toEqual({ ground: "#101010" });
    expect(look.scalars).toEqual({});
    expect(diagnostics.map((d) => d.path)).toEqual(["themes.T.tokens", "themes.T.themes"]);
  });

  test("a theme's mode that is not an object is ignored", () => {
    const { look, diagnostics } = user({ themes: { T: theme("x", [1]) } });
    expect(addedThemes(look)).toEqual(["x-t"]);
    expect(diagnostics.map((d) => d.path)).toEqual(["themes.T.dark", "themes.T.light"]);
  });

  test("two names with the same ID in one file: the later is ignored", () => {
    for (const second of ["my theme", "MY THEME", "my-theme"]) {
      const { look, diagnostics } = user({
        themes: {
          "My Theme": theme({ ground: "#111111" }),
          [second]: theme({ ground: "#222222" }),
        },
      });
      expect(look.themes.at(-1)).toMatchObject({ name: "My Theme", dark: { ground: "#111111" } });
      expect(addedThemes(look)).toEqual(["x-my-theme"]);
      expect(diagnostics).toEqual([expect.objectContaining({ path: `themes.${second}` })]);
    }
  });

  test("a theme keeps its own colours over what the files set for every theme", () => {
    const { look } = user({
      dark: { "ink-1": "#EEEEEE", ground: "#0A0A0A" },
      themes: { Own: theme({ "ink-1": "#DDDDDD" }) },
    });
    expect(coloursOf(look, "x-own", "dark")["ink-1"]).toBe("#DDDDDD");
    expect(coloursOf(look, "x-own", "dark").ground).toBe("#0A0A0A");
    expect(coloursOf(look, "violet", "dark")["ink-1"]).toBe("#EEEEEE");
  });
});

describe("merging the user file and the project file", () => {
  test("scalars merge key by key, the project wins per key", () => {
    const { look, diagnostics } = both(
      { tokens: { "radius-control": "4px", "space-1": "6px", "font-sans": "Inter" } },
      { tokens: { "radius-control": "2px", "radius-panel": "10px", "font-sans": "serif" } },
    );
    expect(diagnostics).toEqual([]);
    expect(look.scalars).toEqual({
      "radius-control": "2px",
      "radius-panel": "10px",
      "space-1": "6px",
      "font-sans": "serif",
    });
  });

  test("the colours of each mode merge key by key", () => {
    const { look } = both(
      { dark: { "ink-1": "#EEEEEE", ground: "#0A0A0A" }, light: { text: "#202020" } },
      { dark: { ground: "#0B0B0B", surface: "#151515" }, light: { text: "#303030" } },
    );
    expect(look.colours.dark).toEqual({
      "ink-1": "#EEEEEE",
      ground: "#0B0B0B",
      surface: "#151515",
    });
    expect(look.colours.light).toEqual({ text: "#303030" });
  });

  test("an invalid project value does not unset the user's", () => {
    const { look } = both({ tokens: { "space-1": "6px" } }, { tokens: { "space-1": "huge" } });
    expect(look.scalars).toEqual({ "space-1": "6px" });
  });

  test.each([
    [{ animation: "off" }, {}, false],
    [{ animation: "off" }, { animation: "on" }, true],
    [{ animation: "on" }, { animation: "off" }, false],
    [{ animation: "off" }, { animation: "maybe" }, false],
    [{}, { animation: "off" }, false],
    [{}, {}, true],
  ])("animation: user %p, project %p gives %p", (a, b, expected) => {
    expect(both({ tokens: a }, { tokens: b }).look.animation).toBe(expected);
  });

  test("diagnostics carry the file they come from", () => {
    const { diagnostics } = both({ tokens: { "space-1": "x" } }, { tokens: { "space-2": "y" } });
    expect(diagnostics).toEqual([
      expect.objectContaining({ source: "user", path: "tokens.space-1" }),
      expect.objectContaining({ source: "project", path: "tokens.space-2" }),
    ]);
  });

  test("themes: user themes, then project themes, in file order", () => {
    const { look } = both({ themes: { A: {}, B: {} } }, { themes: { C: {}, D: {} } });
    expect(addedThemes(look)).toEqual(["x-a", "x-b", "x-c", "x-d"]);
  });

  test("a project theme replaces the user's of the same ID, in its position", () => {
    const { look, diagnostics } = both(
      {
        themes: {
          A: { dark: { ground: "#111111" } },
          "B b": { dark: { ground: "#111111" } },
          C: {},
        },
      },
      { themes: { D: {}, "b B": { light: { ground: "#FAFAFA" } } } },
    );
    expect(diagnostics.filter((d) => d.level === "ignored")).toEqual([]);
    expect(addedThemes(look)).toEqual(["x-a", "x-b-b", "x-c", "x-d"]);
    // replaced whole: the user's dark colours are gone, the project's name stands
    expect(look.themes.find((t) => t.id === "x-b-b")).toEqual({
      id: "x-b-b",
      name: "b B",
      preset: false,
      dark: {},
      light: { ground: "#FAFAFA" },
    });
  });

  test("at most 8 themes in all: the ones beyond are ignored, one diagnostic each", () => {
    const names = (prefix: string, n: number) =>
      Object.fromEntries(Array.from({ length: n }, (_, i) => [`${prefix}${i}`, {}]));
    const { look, diagnostics } = both({ themes: names("u", 5) }, { themes: names("p", 5) });
    expect(addedThemes(look)).toEqual([
      "x-u0",
      "x-u1",
      "x-u2",
      "x-u3",
      "x-u4",
      "x-p0",
      "x-p1",
      "x-p2",
    ]);
    expect(diagnostics).toEqual([
      expect.objectContaining({ source: "project", level: "ignored", path: "themes.p3" }),
      expect.objectContaining({ source: "project", level: "ignored", path: "themes.p4" }),
    ]);
  });

  test("the cap applies to one file alone", () => {
    const themes = Object.fromEntries(Array.from({ length: 10 }, (_, i) => [`T${i}`, {}]));
    const { look, diagnostics } = user({ themes });
    expect(addedThemes(look)).toHaveLength(8);
    expect(diagnostics.map((d) => d.path)).toEqual(["themes.T8", "themes.T9"]);
  });

  test("a replacement does not count against the cap, and a ninth theme still does not fit", () => {
    const eight = Object.fromEntries(Array.from({ length: 8 }, (_, i) => [`U${i}`, {}]));
    const { look, diagnostics } = both({ themes: eight }, { themes: { u3: {}, Extra: {} } });
    expect(addedThemes(look)).toEqual([
      "x-u0",
      "x-u1",
      "x-u2",
      "x-u3",
      "x-u4",
      "x-u5",
      "x-u6",
      "x-u7",
    ]);
    expect(look.themes.find((t) => t.id === "x-u3")?.name).toBe("u3");
    expect(diagnostics).toEqual([
      expect.objectContaining({ source: "project", path: "themes.Extra" }),
    ]);
  });
});

describe("cost", () => {
  test("five thousand themes in one file are read in a blink", () => {
    const themes = Object.fromEntries(Array.from({ length: 5000 }, (_, i) => [`T${i}`, {}]));
    const text = json({ themes });
    expect(text.length).toBeLessThan(65536);
    const started = performance.now();
    const { look, diagnostics } = lookFrom({ user: text });
    expect(performance.now() - started).toBeLessThan(500);
    expect(addedThemes(look)).toHaveLength(8);
    expect(diagnostics).toHaveLength(51);
  });
});

describe("keys that could pollute", () => {
  const TEXT = `{
    "__proto__": {"polluted": "yes"},
    "tokens": {"__proto__": "x", "constructor": "y", "prototype": "z", "toString": "w"},
    "dark": {"__proto__": "#fff", "constructor": "#fff"},
    "light": {"prototype": "#fff"},
    "themes": {"__proto__": {"dark": {"ink-1": "#fff"}}, "constructor": {}, "Ok": {"__proto__": {"x": 1}}}
  }`;

  test("they are unknown keys: ignored, named, never assigned", () => {
    const { look, diagnostics } = lookFrom({ user: TEXT, project: TEXT });
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();
    expect(Object.keys(Object.prototype)).toEqual([]);
    expect(Object.getPrototypeOf(look.scalars)).toBe(Object.prototype);
    expect(Object.keys(look.scalars)).toEqual([]);
    expect(Object.keys(look.colours.dark)).toEqual([]);
    expect(Object.keys(look.colours.light)).toEqual([]);
    expect(addedThemes(look)).toEqual(["x-ok"]);
    expect(look.themes.at(-1)).toEqual({
      id: "x-ok",
      name: "Ok",
      preset: false,
      dark: {},
      light: {},
    });
    expect(diagnostics.every((d) => d.level === "ignored")).toBe(true);
    // per file: the key at the top, four in tokens, two in dark, one in light, two themes, one in Ok
    expect(diagnostics.filter((d) => d.source === "user")).toHaveLength(11);
  });

  test("a result is fresh: later calls share nothing mutable with earlier ones", () => {
    const first = user({ tokens: { "space-1": "5px" } }).look;
    const second = user({ tokens: { "space-1": "6px" } }).look;
    expect(first.scalars).toEqual({ "space-1": "5px" });
    expect(second.scalars).toEqual({ "space-1": "6px" });
    expect(DEFAULT_LOOK.scalars).toEqual({});
  });
});

describe("the cap on diagnostics", () => {
  const manyKeys = (n: number) =>
    Object.fromEntries(Array.from({ length: n }, (_, i) => [`k${i}`, 1]));

  test("a file with thousands of bad keys gives 50 diagnostics and one note", () => {
    const { diagnostics } = user({ tokens: manyKeys(5000) });
    expect(diagnostics).toHaveLength(51);
    expect(diagnostics.at(-1)).toMatchObject({ level: "ignored", source: "user", path: "" });
    expect(diagnostics.at(-1)?.message).toContain("not listed");
    expect(diagnostics.slice(0, 50).every((d) => d.path.startsWith("tokens.k"))).toBe(true);
  });

  test("exactly 50 problems have no note", () => {
    expect(user({ tokens: manyKeys(50) }).diagnostics).toHaveLength(50);
    expect(user({ tokens: manyKeys(51) }).diagnostics).toHaveLength(51);
  });

  test("the cap is per file", () => {
    const { diagnostics } = both({ tokens: manyKeys(100) }, { tokens: manyKeys(100) });
    expect(diagnostics.filter((d) => d.source === "user")).toHaveLength(51);
    expect(diagnostics.filter((d) => d.source === "project")).toHaveLength(51);
  });

  test("themes and colours count too", () => {
    const themes = Object.fromEntries(Array.from({ length: 200 }, (_, i) => [`<${i}>`, {}]));
    const { diagnostics } = user({ themes });
    expect(diagnostics).toHaveLength(51);
  });
});

describe("colours that would bring a pair under its limit (T-4, T-8, NFR-10)", () => {
  const SURFACE = "#18181B";
  const pass = (look: Parameters<typeof coloursOf>[0]) => {
    for (const theme of look.themes) {
      for (const mode of ["dark", "light"] as const) {
        expect(findings(coloursOf(look, theme.id, mode))).toEqual([]);
      }
    }
  };

  test("the defaults give no diagnostic", () => {
    expect(lookFrom({ user: "{}", project: "{}" }).diagnostics).toEqual([]);
  });

  test("a project file cannot hide the shell's marks: the colours of that mode are ignored whole", () => {
    const hostile = {
      dark: { warn: SURFACE, muted: SURFACE, text: "#FFFFFF" },
      light: { muted: "#5F5F68" },
    };
    const { look, diagnostics } = lookFrom({ project: json(hostile) });
    expect(look.colours.dark).toEqual({});
    expect(look.colours.light).toEqual({ muted: "#5F5F68" });
    expect(diagnostics).toEqual([
      {
        level: "ignored",
        source: "project",
        path: "dark",
        message: expect.stringMatching(
          /^muted on ground would be 1\.1\d:1 in the Neutral theme, under 4\.5:1, so these colours were ignored\.$/,
        ),
      },
    ]);
    pass(look);
  });

  test("the same holds for the per-user file", () => {
    const { look, diagnostics } = user({ light: { muted: "#CCCCCC" } });
    expect(look.colours.light).toEqual({});
    expect(diagnostics).toHaveLength(1);
    expect(diagnostics[0]).toMatchObject({ source: "user", path: "light" });
  });

  test("a colour that fails in one preset only is named with that preset", () => {
    // Passes on Neutral's ink, fails as the text on Violet's.
    const { look, diagnostics } = user({ dark: { "on-ink": "#8A8A8A" } });
    expect(look.colours.dark).toEqual({});
    expect(diagnostics[0]?.message).toMatch(
      /^on-ink on ink-1 would be .* in the \w+ theme, under 4\.5:1/,
    );
  });

  test("a ratio is cut, never rounded up", () => {
    // #777777 on white is 4.478:1
    const { diagnostics } = user({ light: { muted: "#777777", surface: "#FFFFFF" } });
    expect(diagnostics[0]?.message).toContain("would be 4.47:1");
  });

  test("the border of a field is held to 3:1", () => {
    const { diagnostics } = user({ dark: { edge: "#222222" } });
    expect(diagnostics[0]?.message).toMatch(/^edge on ground would be .*under 3:1/);
  });

  test("a theme's failing mode falls back to the shared colours; its other mode stands", () => {
    const { look, diagnostics } = user({
      themes: {
        Pale: { dark: { "ink-1": "#F5B942", "on-ink": "#0B0D14" }, light: { "ink-1": "#EEEEEE" } },
      },
    });
    const pale = look.themes.at(-1);
    expect(pale).toMatchObject({ id: "x-pale", dark: { "ink-1": "#F5B942" }, light: {} });
    expect(diagnostics).toEqual([
      expect.objectContaining({ level: "ignored", path: "themes.Pale.light" }),
    ]);
    expect(diagnostics[0]?.message).toContain("in the Pale theme");
    pass(look);
  });

  test("a project file's colours are checked against the themes the user file added", () => {
    const mine = { themes: { Mine: { light: { "ink-1": "#6E6E77", "on-ink": "#FFFFFF" } } } };
    const { look, diagnostics } = both(mine, { light: { surface: "#E0E0E0" } });
    expect(look.colours.light).toEqual({});
    expect(diagnostics).toEqual([expect.objectContaining({ source: "project", path: "light" })]);
    pass(look);
  });

  test("a project file may change what the user file set, when the result stands", () => {
    const { look, diagnostics } = both(
      { light: { muted: "#5F5F68" } },
      { light: { muted: "#555555" } },
    );
    expect(diagnostics).toEqual([]);
    expect(look.colours.light).toEqual({ muted: "#555555" });
  });

  test("whatever two files hold, every theme of the result keeps every pair", () => {
    const wild = (seed: number) => {
      const colour = (n: number) =>
        `#${((seed * 2654435761 * (n + 1)) >>> 8).toString(16).padStart(6, "0").slice(-6)}`;
      const block = (n: number) =>
        Object.fromEntries(
          COLOUR_TOKENS.filter((_, i) => (seed + i + n) % 3 === 0).map((t, i) => [
            t,
            colour(n + i),
          ]),
        );
      return {
        dark: block(1),
        light: block(2),
        themes: { [`T${seed}`]: { dark: block(3), light: block(4) } },
      };
    };
    for (let seed = 1; seed <= 200; seed++) pass(both(wild(seed), wild(seed + 1000)).look);
  });
});
