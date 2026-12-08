import { describe, expect, test } from "bun:test";
import {
  BOARD_PROTOCOL_VERSION,
  LOOK_LIMITS,
  lookMessage,
  lookMessageFrom,
  PUSH_HOST_MESSAGES,
  PUSH_SCHEMA_IDS,
} from "../src/index.ts";
import { type Checked, validateLook } from "../src/validate.ts";

// board-host's look message: the token files' checked result, once at each connect. The schema is
// strict and every value is as tight as what the look can output, so a message that passes carries
// no value that could close a declaration or a style sheet (threat model, T-14).

const version = BOARD_PROTOCOL_VERSION;
const problemPaths = (result: Checked<unknown>) =>
  result.ok ? [] : result.problems.map((problem) => problem.path);

const colours = {
  ground: "#0A0B0D",
  surface: "#16181d",
  line: "#2a2d36",
  edge: "#6B6B76",
  text: "#FAFAFA",
  body: "#D4D4D8",
  muted: "#A1A1AA",
  warn: "#FBBF24",
  "ink-1": "#f59e0b",
  "on-ink": "#000",
};

const full = {
  version,
  type: "look",
  themes: [
    {
      id: "x-amber",
      name: "Amber",
      dark: { "ink-1": "#F5B942", "on-ink": "#0B0D14" },
      light: { "ink-1": "#8A5A00", "on-ink": "#FFF" },
    },
    { id: "x-sea-green-2", name: "Sea Green-2", dark: {}, light: {} },
  ],
  colours: { dark: colours, light: { "ink-1": "#B45309" } },
  scalars: {
    "font-sans": '"Inter", "Segoe UI", -apple-system, sans-serif',
    "font-mono": '"Spline Sans Mono", ui-monospace, monospace',
    "font-brand": '"Hanken Grotesk", system-ui',
    "radius-control": "4px",
    "radius-panel": "0px",
    "space-1": "4px",
    "space-2": "6.5px",
    "space-3": "12px",
    "space-4": "16px",
    "space-5": "20px",
    "space-6": "24.25px",
  },
  animation: false,
  diagnostics: [
    { source: "user", path: "", message: "The file is not valid JSON, so all of it was ignored." },
    { source: "project", path: "tokens.radius-control", message: "Expected a size." },
  ],
} as const;

const empty = {
  version,
  type: "look" as const,
  themes: [],
  colours: { dark: {}, light: {} },
  scalars: {},
  animation: true,
  diagnostics: [],
};

// biome-ignore lint/suspicious/noExplicitAny: a case edits a copy of the message at any depth
type Loose = any;

// A copy of the full message with `change` applied by `edit`.
const changed = (edit: (copy: Loose) => void): unknown => {
  const copy = JSON.parse(JSON.stringify(full));
  edit(copy);
  return copy;
};

describe("the look message", () => {
  test("is a host message of the board protocol, named by its type and $id", () => {
    expect(PUSH_SCHEMA_IDS.look).toBe("urn:askstage:board-protocol:look");
    expect(PUSH_HOST_MESSAGES.look).toBe(PUSH_SCHEMA_IDS.look);
  });

  test("with every field validates", () => {
    expect(validateLook(full)).toEqual({ ok: true, value: full });
  });

  test("with nothing added validates", () => {
    expect(validateLook(empty)).toEqual({ ok: true, value: empty });
  });

  test("of major 2 is refused naming 1, and one without a version is refused", () => {
    const later = validateLook({ ...empty, version: "2.0" });
    expect(later).toMatchObject({ ok: false, reason: "version" });
    if (!later.ok) expect(later.problems[0]?.message).toContain("supports version 1");
    const { version: _, ...bare } = empty;
    expect(validateLook(bare)).toMatchObject({ ok: false, reason: "version" });
  });

  test("a later minor is accepted as far as the version goes", () => {
    expect(validateLook({ ...empty, version: "1.7" }).ok).toBe(true);
  });

  test.each([
    ["an unknown field", (m: Loose) => (m.cwd = "/x"), "/cwd"],
    ["an unknown field of a theme", (m: Loose) => (m.themes[0].preset = false), "/themes/0/preset"],
    [
      "a ninth theme",
      (m: Loose) => {
        m.themes = Array.from({ length: LOOK_LIMITS.themes + 1 }, (_, i) => ({
          id: `x-t${i}`,
          name: `T${i}`,
          dark: {},
          light: {},
        }));
      },
      "/themes",
    ],
    ["a theme ID that is no ID", (m: Loose) => (m.themes[0].id = "amber"), "/themes/0/id"],
    [
      "a theme name that is not a name",
      (m: Loose) => (m.themes[0].name = "1 up"),
      "/themes/0/name",
    ],
    ["a theme ID with an underscore", (m: Loose) => (m.themes[0].id = "x-a_b"), "/themes/0/id"],
    ["a theme name with an underscore", (m: Loose) => (m.themes[0].name = "A_B"), "/themes/0/name"],
    [
      "a colour written as a word",
      (m: Loose) => (m.colours.dark.text = "red"),
      "/colours/dark/text",
    ],
    ["a colour of two digits", (m: Loose) => (m.colours.dark.text = "#12"), "/colours/dark/text"],
    [
      "a colour with an alpha channel",
      (m: Loose) => (m.colours.dark.text = "#12345678"),
      "/colours/dark/text",
    ],
    [
      "a colour that closes the declaration",
      (m: Loose) => (m.themes[0].dark["ink-1"] = "#fff;}"),
      "/themes/0/dark/ink-1",
    ],
    [
      "a colour with a trailing newline",
      (m: Loose) => (m.colours.dark.text = "#fff\n"),
      "/colours/dark/text",
    ],
    [
      "a colour key that is no token",
      (m: Loose) => (m.colours.dark.accent = "#fff"),
      "/colours/dark/accent",
    ],
    [
      "a theme colour key that is no token",
      (m: Loose) => (m.themes[0].light.line2 = "#fff"),
      "/themes/0/light/line2",
    ],
    ["a mode that is no mode", (m: Loose) => (m.colours.sepia = {}), "/colours/sepia"],
    ["a scalar that is no token", (m: Loose) => (m.scalars["space-7"] = "4px"), "/scalars/space-7"],
    [
      "a scalar value holding ;",
      (m: Loose) => (m.scalars["radius-panel"] = "4px;"),
      "/scalars/radius-panel",
    ],
    [
      "a font that holds url(",
      (m: Loose) => (m.scalars["font-sans"] = "url(//x.example/f)"),
      "/scalars/font-sans",
    ],
    [
      "a font name with a brace",
      (m: Loose) => (m.scalars["font-mono"] = '"A{b}"'),
      "/scalars/font-mono",
    ],
    [
      "a font name with a backslash",
      (m: Loose) => (m.scalars["font-brand"] = '"A\\b"'),
      "/scalars/font-brand",
    ],
    [
      "a font list of nine names",
      (m: Loose) => (m.scalars["font-sans"] = Array(9).fill("serif").join(", ")),
      "/scalars/font-sans",
    ],
    [
      "a font list with a name quoted by '",
      (m: Loose) => (m.scalars["font-sans"] = "'Inter'"),
      "/scalars/font-sans",
    ],
    [
      "a size with a unit other than px",
      (m: Loose) => (m.scalars["space-1"] = "4em"),
      "/scalars/space-1",
    ],
    ["a size of three digits", (m: Loose) => (m.scalars["space-1"] = "100px"), "/scalars/space-1"],
    ["a size that is a number", (m: Loose) => (m.scalars["space-1"] = 4), "/scalars/space-1"],
    ["an animation that is a word", (m: Loose) => (m.animation = "off"), "/animation"],
    [
      "a 111th diagnostic",
      (m: Loose) => {
        m.diagnostics = Array.from({ length: LOOK_LIMITS.diagnostics + 1 }, () => ({
          source: "user",
          path: "",
          message: "x",
        }));
      },
      "/diagnostics",
    ],
    [
      "a diagnostic of another source",
      (m: Loose) => (m.diagnostics[0].source = "theme"),
      "/diagnostics/0/source",
    ],
    [
      "a diagnostic path of 121 characters",
      (m: Loose) => (m.diagnostics[0].path = "p".repeat(121)),
      "/diagnostics/0/path",
    ],
    [
      "a diagnostic message of 301 characters",
      (m: Loose) => (m.diagnostics[0].message = "m".repeat(301)),
      "/diagnostics/0/message",
    ],
    [
      "a diagnostic with its level",
      (m: Loose) => (m.diagnostics[0].level = "ignored"),
      "/diagnostics/0/level",
    ],
    ["no diagnostics", (m: Loose) => delete m.diagnostics, "/diagnostics"],
    ["no scalars", (m: Loose) => delete m.scalars, "/scalars"],
  ])("with %s fails, naming it", (_case, edit, path) => {
    const message = changed(edit);
    const result = validateLook(message);
    expect(result.ok).toBe(false);
    expect(problemPaths(result)).toContain(path);
    expect(lookMessageFrom(message)).toBeUndefined();
  });

  test("the limits at their edge validate", () => {
    const edge = changed((m) => {
      m.themes = Array.from({ length: LOOK_LIMITS.themes }, (_, i) => ({
        id: `x-t${i}`,
        name: `T${i}`,
        dark: {},
        light: {},
      }));
      m.diagnostics = Array.from({ length: LOOK_LIMITS.diagnostics }, () => ({
        source: "project",
        path: "p".repeat(LOOK_LIMITS.pathChars),
        message: "m".repeat(LOOK_LIMITS.messageChars),
      }));
      m.scalars["font-sans"] = Array(8).fill('"A"').join(", ");
      m.scalars["space-1"] = "99.99px";
    });
    expect(validateLook(edge).ok).toBe(true);
    expect(lookMessageFrom(edge)).toEqual(edge as never);
  });

  test("a value that is not an object is refused by both checks", () => {
    for (const value of [null, undefined, 1, "look", [], [full]]) {
      expect(validateLook(value).ok).toBe(false);
      expect(lookMessageFrom(value)).toBeUndefined();
    }
  });
});

// The shell cannot compile a schema under its policy, which admits no eval: it checks with
// `lookMessageFrom`, which reads the same patterns and limits from the schema.
describe("the shell's check of the message", () => {
  test("accepts what the schema accepts, and hands the message back", () => {
    expect(lookMessageFrom(full)).toEqual(full as never);
    expect(lookMessageFrom(empty)).toEqual(empty as never);
  });

  test("refuses a message of another major, or a type that is not look", () => {
    expect(lookMessageFrom({ ...empty, version: "2.0" })).toBeUndefined();
    expect(lookMessageFrom({ ...empty, type: "origin" })).toBeUndefined();
  });

  test("never throws on hostile input", () => {
    const hostile = [
      { ...empty, themes: [null] },
      { ...empty, themes: "x" },
      { ...empty, colours: null },
      { ...empty, scalars: [] },
      { ...empty, diagnostics: [1] },
      { ...empty, colours: { dark: { text: { toString: 1 } }, light: {} } },
      JSON.parse('{"__proto__": {"x": 1}, "version": "1.0", "type": "look"}'),
    ];
    for (const value of hostile) expect(lookMessageFrom(value)).toBeUndefined();
  });
});

// What the session process builds from the look's result.
describe("building the message from the look", () => {
  const preset = { id: "neutral", name: "Neutral", preset: true, dark: {}, light: {} };
  const added = {
    id: "x-amber",
    name: "Amber",
    preset: false,
    dark: { "ink-1": "#F5B942" },
    light: {},
  };

  test("sends the themes the files added, without their flag, and no preset", () => {
    const message = lookMessage({
      look: {
        themes: [preset, added],
        colours: { dark: { text: "#FFF" }, light: {} },
        scalars: { "radius-control": "4px" },
        animation: false,
      },
      diagnostics: [
        { level: "ignored", source: "user", path: "tokens.x", message: "Expected a size." },
      ],
    });
    expect(message).toEqual({
      version,
      type: "look",
      themes: [{ id: "x-amber", name: "Amber", dark: { "ink-1": "#F5B942" }, light: {} }],
      colours: { dark: { text: "#FFF" }, light: {} },
      scalars: { "radius-control": "4px" },
      animation: false,
      diagnostics: [{ source: "user", path: "tokens.x", message: "Expected a size." }],
    });
    expect(validateLook(message).ok).toBe(true);
  });

  test("puts the problems of the files before the look's own diagnostics", () => {
    const message = lookMessage(
      {
        look: { themes: [preset], colours: { dark: {}, light: {} }, scalars: {}, animation: true },
        diagnostics: [{ level: "ignored", source: "project", path: "dark", message: "Two." }],
      },
      [{ level: "ignored", source: "user", path: "", message: "One." }],
    );
    expect(message.diagnostics.map((each) => each.message)).toEqual(["One.", "Two."]);
  });

  test("copies, so the look's own objects never reach the message", () => {
    const look = {
      themes: [preset, added],
      colours: { dark: {}, light: {} },
      scalars: {},
      animation: true,
    };
    const message = lookMessage({ look, diagnostics: [] });
    expect(message.themes[0]?.dark).not.toBe(added.dark);
  });
});
