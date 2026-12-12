import { describe, expect, test } from "bun:test";
import {
  applyPreferencePatch,
  BOARD_PROTOCOL_VERSION,
  DEFAULT_PREFERENCES,
  mergePreferenceFile,
  mergePreferencePatches,
  PREFERENCE_LIMITS,
  type PreferencePatch,
} from "../src/index.ts";
import { type Checked, readPreferencesFile, validateBoardMessage } from "../src/validate.ts";

// Issue #2: the preferences the session process keeps (docs/shell-seams.md, section 7): their
// values, the `preferences` request, the file `preferences.json` and the pure rules both share.

const version = BOARD_PROTOCOL_VERSION;
const request = (set: unknown, extra: Record<string, unknown> = {}) => ({
  version,
  type: "preferences",
  id: 7,
  set,
  ...extra,
});
const accepts = (set: unknown) => validateBoardMessage("toHost", request(set)).ok;
const paths = (result: Checked<unknown>) =>
  result.ok ? [] : result.problems.map((problem) => problem.path);
const L = PREFERENCE_LIMITS;

describe("the board protocol's minor 1.3", () => {
  test("is past 1.3: the `advance` key is an addition of it (Issue #91)", () => {
    expect(BOARD_PROTOCOL_VERSION).toBe("1.10");
  });
});

describe("the defaults and the limits", () => {
  test("the defaults are section 7.1's", () => {
    expect(DEFAULT_PREFERENCES).toEqual({
      theme: "Neutral",
      mode: "system",
      list: "auto",
      widths: { rail: 280, chat: 330 },
      animation: "on",
      advance: "off",
    });
  });

  test("the limits are section 7.1's", () => {
    expect(L.mode).toEqual(["dark", "light", "system"]);
    expect(L.list).toEqual(["rail", "strip", "auto"]);
    expect(L.animation).toEqual(["on", "off"]);
    expect(L.advance).toEqual(["on", "off"]);
    expect(L.widths).toEqual({ rail: { min: 190, max: 480 }, chat: { min: 230, max: 560 } });
    expect(L.theme.maxChars).toBe(40);
  });

  test("the defaults are within the limits and are what the request accepts", () => {
    expect(accepts(DEFAULT_PREFERENCES)).toBe(true);
  });

  test("the defaults and the limits cannot be changed", () => {
    expect(Object.isFrozen(DEFAULT_PREFERENCES)).toBe(true);
    expect(Object.isFrozen(DEFAULT_PREFERENCES.widths)).toBe(true);
    expect(Object.isFrozen(L)).toBe(true);
  });
});

describe("the preferences request", () => {
  test("takes any non-empty subset of the six keys", () => {
    for (const set of [
      { mode: "dark" },
      { theme: "Violet" },
      { list: "strip" },
      { animation: "off" },
      { advance: "on" },
      { advance: "off" },
      { widths: { chat: 360 } },
      { widths: { rail: 300, chat: 360 } },
      { mode: "dark", widths: { chat: 360 } },
      DEFAULT_PREFERENCES,
    ]) {
      expect(accepts(set)).toBe(true);
    }
  });

  test.each([
    ["an empty set", {}, "/set"],
    ["no set", undefined, "/set"],
    ["a set that is no object", "dark", "/set"],
    ["a key that is not one of the six", { askingRule: "none" }, "/set/askingRule"],
    ["a folder", { snapshotFolder: "x" }, "/set/snapshotFolder"],
    ["a mode that is not defined", { mode: "dim" }, "/set/mode"],
    ["a mode that is not text", { mode: 1 }, "/set/mode"],
    ["a list that is not defined", { list: "grid" }, "/set/list"],
    ["an animation that is not defined", { animation: "slow" }, "/set/animation"],
    ["an advance that is not defined", { advance: "maybe" }, "/set/advance"],
    ["an advance that is a boolean", { advance: true }, "/set/advance"],
    ["an empty widths", { widths: {} }, "/set/widths"],
    ["a width that is not an integer", { widths: { rail: 280.5 } }, "/set/widths/rail"],
    ["a width that is text", { widths: { rail: "280" } }, "/set/widths/rail"],
    ["an unknown width", { widths: { main: 300 } }, "/set/widths/main"],
    ["an empty theme", { theme: "" }, "/set/theme"],
    ["a theme with a symbol", { theme: "Violet!" }, "/set/theme"],
    ["a theme with a new line", { theme: "Vio\nlet" }, "/set/theme"],
    ["a theme of 41 characters", { theme: "a".repeat(41) }, "/set/theme"],
  ])("a request with %s is refused, naming the field", (_case, set, path) => {
    const result = validateBoardMessage("toHost", request(set));
    expect(result).toMatchObject({ ok: false, reason: "schema" });
    expect(paths(result)).toEqual([path]);
  });

  test("names its id and takes no other field", () => {
    const { id: _, ...bare } = request({ mode: "dark" });
    expect(paths(validateBoardMessage("toHost", bare))).toEqual(["/id"]);
    expect(paths(validateBoardMessage("toHost", request({ mode: "dark" }, { x: 1 })))).toEqual([
      "/x",
    ]);
  });

  test("a theme is 1 to 40 letters, digits, spaces and hyphens, any script", () => {
    for (const theme of ["N", "a".repeat(40), "Night 2-b", "Forêt", "夜", "Ünï 9", " ", "-"]) {
      expect(accepts({ theme })).toBe(true);
    }
  });

  test("the ranges are the limits': each end accepts, one past it is refused", () => {
    for (const key of ["rail", "chat"] as const) {
      const { min, max } = L.widths[key];
      expect(accepts({ widths: { [key]: min } })).toBe(true);
      expect(accepts({ widths: { [key]: max } })).toBe(true);
      expect(accepts({ widths: { [key]: min - 1 } })).toBe(false);
      expect(accepts({ widths: { [key]: max + 1 } })).toBe(false);
    }
    for (const mode of L.mode) expect(accepts({ mode })).toBe(true);
    for (const list of L.list) expect(accepts({ list })).toBe(true);
    for (const animation of L.animation) expect(accepts({ animation })).toBe(true);
    for (const advance of L.advance) expect(accepts({ advance })).toBe(true);
  });
});

describe("the state's preferences, agent and start", () => {
  const state = {
    version,
    type: "state",
    state: "waiting",
    questions: [],
    thread: [],
    activity: "",
    preferences: DEFAULT_PREFERENCES,
    agent: "working",
    startedAt: "2026-10-29T09:41:27Z",
  };
  const pagePaths = (message: unknown) => paths(validateBoardMessage("toPage", message as never));

  test("carries all three", () => {
    expect(validateBoardMessage("toPage", state as never).ok).toBe(true);
    expect(validateBoardMessage("toPage", { ...state, agent: "waiting" } as never).ok).toBe(true);
  });

  test.each([
    ["no preferences", (({ preferences: _, ...rest }) => rest)(state), "/preferences"],
    ["no agent", (({ agent: _, ...rest }) => rest)(state), "/agent"],
    ["no start", (({ startedAt: _, ...rest }) => rest)(state), "/startedAt"],
    ["an agent state not defined", { ...state, agent: "asleep" }, "/agent"],
    ["a start that is no time", { ...state, startedAt: "yesterday" }, "/startedAt"],
    [
      "preferences without a key",
      { ...state, preferences: { ...DEFAULT_PREFERENCES, mode: undefined } },
      "/preferences/mode",
    ],
    [
      "preferences without the advance key",
      { ...state, preferences: { ...DEFAULT_PREFERENCES, advance: undefined } },
      "/preferences/advance",
    ],
    [
      "preferences with an advance that is not defined",
      { ...state, preferences: { ...DEFAULT_PREFERENCES, advance: "yes" } },
      "/preferences/advance",
    ],
    [
      "preferences with another key",
      { ...state, preferences: { ...DEFAULT_PREFERENCES, askingRule: "none" } },
      "/preferences/askingRule",
    ],
    [
      "a width out of range",
      { ...state, preferences: { ...DEFAULT_PREFERENCES, widths: { rail: 100, chat: 330 } } },
      "/preferences/widths/rail",
    ],
    [
      "a width missing",
      { ...state, preferences: { ...DEFAULT_PREFERENCES, widths: { rail: 280 } } },
      "/preferences/widths/chat",
    ],
  ])("a state with %s is refused, naming the field", (_case, message, path) => {
    expect(pagePaths(message)).toEqual([path]);
  });
});

describe("the refusal reason invalid", () => {
  test("is one a refusal may carry", () => {
    const refusal = { version, type: "refused", id: 7, reason: "invalid", detail: "mode" };
    expect(validateBoardMessage("toPage", refusal as never).ok).toBe(true);
  });
});

describe("the preferences file", () => {
  const file = (extra: Record<string, unknown> = {}) => ({ version: "1.0", ...extra });

  test("a missing key takes no value: the file's reading holds only what it names", () => {
    expect(readPreferencesFile(file())).toEqual({ applies: true, values: {}, ignored: [] });
  });

  test("a complete file reads as it is", () => {
    const text: PreferencePatch = {
      theme: "Violet",
      mode: "dark",
      list: "rail",
      widths: { rail: 300, chat: 360 },
      animation: "off",
      advance: "on",
    };
    expect(readPreferencesFile(file(text))).toEqual({ applies: true, values: text, ignored: [] });
  });

  test("a bad key is ignored and named, and the rest applies", () => {
    expect(
      readPreferencesFile(
        file({ theme: "Violet!", mode: "dark", list: 3, widths: { rail: 100, chat: 360 } }),
      ),
    ).toEqual({
      applies: true,
      values: { mode: "dark", widths: { chat: 360 } },
      ignored: ["theme", "list", "widths.rail"],
    });
  });

  test("widths that are no object, or a mode of the wrong type, are ignored", () => {
    expect(readPreferencesFile(file({ widths: 300, mode: ["dark"] }))).toEqual({
      applies: true,
      values: {},
      ignored: ["widths", "mode"],
    });
  });

  test("an advance that is not on or off is ignored and named; a valid one applies", () => {
    expect(readPreferencesFile(file({ advance: "yes", mode: "dark" }))).toEqual({
      applies: true,
      values: { mode: "dark" },
      ignored: ["advance"],
    });
    expect(readPreferencesFile(file({ advance: "on" }))).toEqual({
      applies: true,
      values: { advance: "on" },
      ignored: [],
    });
  });

  test("a key this version does not define is neither ignored nor named", () => {
    expect(readPreferencesFile(file({ density: "tight", mode: "light" }))).toEqual({
      applies: true,
      values: { mode: "light" },
      ignored: [],
    });
  });

  test("a minor of the same major applies", () => {
    expect(readPreferencesFile({ version: "1.7", mode: "light" })).toMatchObject({
      applies: true,
    });
  });

  test.each<[string, unknown, "version" | "schema"]>([
    ["another major", { version: "2.0", mode: "light" }, "version"],
    ["no version", { mode: "light" }, "version"],
    ["a version that is no version", { version: 1 }, "version"],
    ["an array", [], "version"],
    ["text", "mode", "version"],
    ["null", null, "version"],
  ])("a file with %s does not apply", (_case, value, reason) => {
    expect(readPreferencesFile(value)).toEqual({ applies: false, reason });
  });
});

describe("applying and merging", () => {
  test("a patch changes the keys it names, widths key by key, and nothing else", () => {
    const patch: PreferencePatch = { mode: "dark", widths: { chat: 360 } };
    expect(applyPreferencePatch(DEFAULT_PREFERENCES, patch)).toEqual({
      ...DEFAULT_PREFERENCES,
      mode: "dark",
      widths: { rail: 280, chat: 360 },
    });
    expect(DEFAULT_PREFERENCES.mode).toBe("system");
  });

  test("two patches merge with the later value of each key winning", () => {
    expect(
      mergePreferencePatches(
        { mode: "dark", widths: { rail: 300, chat: 340 } },
        { mode: "light", widths: { chat: 360 }, list: "rail" },
      ),
    ).toEqual({ mode: "light", list: "rail", widths: { rail: 300, chat: 360 } });
    expect(mergePreferencePatches({}, {})).toEqual({});
  });

  test("the file takes a patch, keeps every other key, and names version 1.0 when it names none", () => {
    expect(
      mergePreferenceFile(
        { version: "1.3", theme: "Violet", density: "tight", widths: { rail: 300, chat: 340 } },
        { mode: "dark", widths: { chat: 360 } },
      ),
    ).toEqual({
      version: "1.3",
      theme: "Violet",
      density: "tight",
      mode: "dark",
      widths: { rail: 300, chat: 360 },
    });
    expect(mergePreferenceFile(undefined, { mode: "dark" })).toEqual({
      version: "1.0",
      mode: "dark",
    });
    expect(mergePreferenceFile({ version: "2.0", mode: "light" }, { list: "rail" })).toEqual({
      version: "1.0",
      list: "rail",
    });
  });

  test("a widths that is no object is replaced by the patch's", () => {
    expect(mergePreferenceFile({ version: "1.0", widths: 3 }, { widths: { rail: 300 } })).toEqual({
      version: "1.0",
      widths: { rail: 300 },
    });
  });
});
