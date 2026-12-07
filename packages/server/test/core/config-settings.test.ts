import { describe, expect, test } from "bun:test";
import { CONFIGURATION_DEFAULTS, escapeFileText, quoteFileText } from "@askstage/contract";
import { foldersFailed } from "../../src/core/config/diagnostics.ts";
import { AskCore } from "../../src/core/index.ts";
import {
  configCoreWith,
  type FakeFile,
  fakeConfig,
  PROJECT_PATH,
  USER_PATH,
} from "./config-fakes.ts";
import { askOf, fakePorts } from "./fakes.ts";

// The configuration: both files are read the first time a setting is needed, once, and each key
// comes from the project file, else the user file, else its default. A file that fails its check
// applies no key; diagnostics are one line each and show no file text raw.

const v = "1.0";

const read = async (user: FakeFile, project: FakeFile) => {
  const fakes = fakeConfig({ user, project });
  const { core, reported } = configCoreWith(fakes);
  return { core, reported, settings: await core.settings(), diagnosed: fakes.diagnosed };
};

describe("reading the configuration once, on first use", () => {
  test("nothing is read before the first call that needs a setting", async () => {
    const fakes = fakeConfig({ user: { version: v, askingRule: "always" } });
    const { core } = configCoreWith(fakes);
    expect(fakes.calls).toEqual([]);
    await core.settings();
    expect([...fakes.calls].sort()).toEqual(["project", "user"]);
  });

  test("an ask does not read the files: only the project folders are created", async () => {
    const fakes = fakeConfig({ user: { version: v, askingRule: "always" } });
    const { core } = configCoreWith(fakes);
    await core.ask(askOf());
    expect(fakes.calls).toEqual(["folders"]);
  });

  test("both files are read once, however many calls and asks follow", async () => {
    const fakes = fakeConfig({ user: { version: v, askingRule: "always" } });
    const { core } = configCoreWith(fakes);
    const all = await Promise.all([core.settings(), core.settings(), core.settings()]);
    await core.ask(askOf());
    await core.ask(askOf({ askId: "second-ask" }));
    expect(await core.settings()).toBe(all[0] as never);
    expect(new Set(all).size).toBe(1);
    expect([...fakes.calls].sort()).toEqual(["folders", "project", "user"]);
  });

  test("a change to a file after the first read applies from the next session", async () => {
    let text = JSON.stringify({ version: v, askingRule: "always" });
    const fakes = fakeConfig();
    const { core } = configCoreWith(undefined, {
      config: { ...fakes.config, userFile: async () => ({ kind: "read", text }) },
    });
    expect((await core.settings()).values.askingRule).toBe("always");
    text = JSON.stringify({ version: v, askingRule: "none" });
    expect((await core.settings()).values.askingRule).toBe("always");
  });
});

describe("merging key by key", () => {
  test("the project's asking rule wins over the user's", async () => {
    const { settings } = await read(
      { version: v, askingRule: "none" },
      { version: v, askingRule: "always" },
    );
    expect(settings.values.askingRule).toBe("always");
  });

  test("keys from both files combine, and every other key takes its default", async () => {
    const { settings } = await read(
      { version: v, askingRule: "with-references" },
      { version: v, snapshotFolder: "docs/snaps" },
    );
    expect(settings.values).toEqual({
      askingRule: "with-references",
      snapshotFolder: "docs/snaps",
    });
  });

  test("a file with only its version leaves every default", async () => {
    const { settings, diagnosed } = await read({ version: v }, { version: "1.7" });
    expect(settings.values).toEqual(CONFIGURATION_DEFAULTS);
    expect(diagnosed).toEqual([]);
  });

  test("the settings keep only the keys the configuration defines", async () => {
    const { settings } = await read({ version: v, askingRule: "always", fontSize: 14 }, undefined);
    expect(Object.keys(settings.values).sort()).toEqual(["askingRule", "snapshotFolder"]);
  });
});

describe("the rule and folder read without waiting", () => {
  test("before the settings are read, the asking rule is `none`", async () => {
    const fakes = fakeConfig({ user: { version: v, askingRule: "always" } });
    const { core } = configCoreWith(fakes);
    expect(core.askingRule()).toBe("none");
    await core.settings();
    expect(core.askingRule()).toBe("always");
  });

  test("a project's rule is the one in effect", async () => {
    const { core } = await read(
      { version: v, askingRule: "always" },
      { version: v, askingRule: "with-references" },
    );
    expect(core.askingRule()).toBe("with-references");
  });
});

describe("without the configuration port", () => {
  test("every key takes its default, nothing is diagnosed and no file is read", async () => {
    const core = new AskCore(fakePorts().ports);
    const settings = await core.settings();
    expect(settings.values).toEqual(CONFIGURATION_DEFAULTS);
    expect(settings.diagnostics).toEqual([]);
    expect(core.askingRule()).toBe("none");
    expect(core.snapshotFolder()).toBe(".askstage/snapshots");
  });
});

describe("a file that fails its check applies nothing", () => {
  test("one bad value voids the whole project file; the rule comes from the user file", async () => {
    const { core, settings, diagnosed } = await read(
      { version: v, askingRule: "with-references" },
      { version: v, askingRule: "sometimes", snapshotFolder: "mine" },
    );
    expect(settings.values).toEqual({
      askingRule: "with-references",
      snapshotFolder: CONFIGURATION_DEFAULTS.snapshotFolder,
    });
    expect(core.snapshotFolder()).toBe(".askstage/snapshots");
    expect(diagnosed).toEqual([
      `AskStage: ${PROJECT_PATH} is not applied: schema at "/askingRule" (enum); none of its keys count.`,
    ]);
  });

  test.each([
    ["not JSON", "{ askingRule: always", "not-json"],
    ["of a newer major", { version: "2.0", askingRule: "always" }, 'version at "/version"'],
    ["without a version", { askingRule: "always" }, 'version at "/version"'],
    ["a JSON array", "[]", 'version at "/version"'],
    ["a value out of its range", { version: v, askingRule: 5 }, 'schema at "/askingRule" (enum)'],
    [
      "a folder that is too long",
      { version: v, snapshotFolder: "x".repeat(2000) },
      'schema at "/snapshotFolder" (maxLength)',
    ],
    ["unreadable", { kind: "unreadable", code: "EISDIR" }, "unreadable (EISDIR)"],
  ] as const)("a user file %s applies no key", async (_, user, problem) => {
    const { settings, diagnosed } = await read(user as FakeFile, undefined);
    expect(settings.values).toEqual(CONFIGURATION_DEFAULTS);
    expect(diagnosed).toEqual([
      `AskStage: ${USER_PATH} is not applied: ${problem}; none of its keys count.`,
    ]);
  });

  test("a file that is absent is not a problem, and says nothing", async () => {
    const { diagnosed } = await read({ kind: "absent" }, undefined);
    expect(diagnosed).toEqual([]);
  });

  test("a read that rejects counts as unreadable, and the error is reported", async () => {
    const failure = new Error("the adapter broke");
    const fakes = fakeConfig({ user: { version: v, askingRule: "always" } });
    const { core, reported } = configCoreWith(fakes, {
      config: { ...fakes.config, userFile: () => Promise.reject(failure) },
    });
    const settings = await core.settings();
    expect(settings.values.askingRule).toBe("none");
    expect(fakes.diagnosed).toEqual([
      `AskStage: ${USER_PATH} is not applied: unreadable (EIO); none of its keys count.`,
    ]);
    expect(reported).toEqual([failure]);
  });
});

describe("an unknown key", () => {
  test("is a warning naming it, and the file still applies", async () => {
    const { settings, diagnosed } = await read(
      { version: v, askingRule: "always", fontSize: 14 },
      undefined,
    );
    expect(settings.values.askingRule).toBe("always");
    expect(diagnosed).toEqual([
      `AskStage: ${USER_PATH} holds the unknown key "fontSize", which is ignored.`,
    ]);
  });

  test("each unknown key is named, in the file's order, and the user file's lines come first", async () => {
    const { diagnosed } = await read(
      { version: v, zeta: 1, alpha: 2 },
      { version: v, theme: "dark" },
    );
    expect(diagnosed).toEqual([
      `AskStage: ${USER_PATH} holds the unknown key "zeta", which is ignored.`,
      `AskStage: ${USER_PATH} holds the unknown key "alpha", which is ignored.`,
      `AskStage: ${PROJECT_PATH} holds the unknown key "theme", which is ignored.`,
    ]);
  });

  test("without the path of a file, the line names it by its role", async () => {
    const fakes = fakeConfig({ user: { version: v, extra: 1 }, paths: {} });
    const { core } = configCoreWith(fakes);
    await core.settings();
    expect(fakes.diagnosed).toEqual([
      'AskStage: the user file holds the unknown key "extra", which is ignored.',
    ]);
  });

  test("the version key is not an unknown key", async () => {
    const { diagnosed } = await read({ version: "1.3" }, undefined);
    expect(diagnosed).toEqual([]);
  });
});

describe("diagnostics", () => {
  test("are written once per session, however often the settings are asked for", async () => {
    const { core, diagnosed } = await read("not json", "nor this");
    await core.settings();
    await core.settings();
    expect(diagnosed).toHaveLength(2);
  });

  test("a clean configuration writes none", async () => {
    const { diagnosed } = await read(
      { version: v, askingRule: "always" },
      { version: v, snapshotFolder: "docs/snaps" },
    );
    expect(diagnosed).toEqual([]);
  });

  test("without a diagnose port the settings still come, and nothing is reported", async () => {
    const fakes = fakeConfig({ user: "not json" });
    const { core, reported } = configCoreWith(fakes, { diagnose: false });
    const settings = await core.settings();
    expect(settings.diagnostics).toHaveLength(1);
    expect(fakes.diagnosed).toEqual([]);
    expect(reported).toEqual([]);
  });
});

// Every configuration diagnostic is one line and shows no file text raw: a pointer, a key, a value
// and a path come from a file or the environment, which an agent can write, so each goes through
// `quoteFileText` or `escapeFileText`.
describe("file text on stderr is escaped", () => {
  // ESC, CR, LF, U+0085, U+009B, U+2028 and U+202E, built from code points: a formatter writes the
  // escape of U+2028 in a source file back as the raw character.
  const HOSTILE = String.fromCodePoint(0x1b, 0x0d, 0x0a, 0x85, 0x9b, 0x2028, 0x202e);
  const NAME = `k${HOSTILE}z`;

  // What no line may hold raw: C0, DEL, C1, U+2028, U+2029, bidirectional controls.
  const isForbidden = (code: number): boolean =>
    code < 0x20 ||
    (code >= 0x7f && code <= 0x9f) ||
    code === 0x2028 ||
    code === 0x2029 ||
    (code >= 0x202a && code <= 0x202e) ||
    (code >= 0x2066 && code <= 0x2069);

  const forbiddenIn = (line: string): string[] =>
    Array.from(line)
      .map((point) => point.codePointAt(0) as number)
      .filter(isForbidden)
      .map((code) => `U+${code.toString(16).padStart(4, "0")}`);

  const oneCleanLine = (lines: readonly string[]): string => {
    expect(lines).toHaveLength(1);
    const [line] = lines as [string];
    expect(forbiddenIn(line)).toEqual([]);
    return line;
  };

  test("an unknown key with controls is quoted", async () => {
    const { diagnosed } = await read({ version: v, [NAME]: 1 }, undefined);
    expect(oneCleanLine(diagnosed)).toContain(`unknown key ${quoteFileText(NAME)}`);
  });

  test("a control character in a key shows as an escape", async () => {
    const { diagnosed } = await read({ version: v, "a\u001b[31mb": 1 }, undefined);
    expect(diagnosed[0]).not.toContain("\u001b");
    expect(diagnosed[0]).toContain("\\u001b");
  });

  test("a bidirectional control and a paragraph separator in a key", async () => {
    const key = String.fromCodePoint(0x2029, 0x2066, 0x2069, 0x061c, 0x7f);
    const { diagnosed } = await read({ version: v, [key]: 1 }, undefined);
    expect(oneCleanLine(diagnosed)).toContain(quoteFileText(key));
  });

  test("a snapshot folder that leaves the project is quoted", async () => {
    const value = `../${HOSTILE}`;
    const { diagnosed } = await read({ version: v, snapshotFolder: value }, undefined);
    expect(oneCleanLine(diagnosed)).toContain(`sets snapshotFolder to ${quoteFileText(value)}`);
  });

  test("a file's path with controls splits no line, and is escaped without quotes", async () => {
    const path = `/home/u/.config${HOSTILE}/askstage/config.json`;
    const fakes = fakeConfig({
      user: { version: v, fontSize: 14 },
      project: "not json",
      paths: { user: path, project: PROJECT_PATH },
    });
    const { core } = configCoreWith(fakes);
    await core.settings();
    expect(fakes.diagnosed).toHaveLength(2);
    for (const line of fakes.diagnosed) expect(forbiddenIn(line)).toEqual([]);
    expect(fakes.diagnosed[0]).toStartWith(`AskStage: ${escapeFileText(path)} holds`);
    expect(fakes.diagnosed[1]).toStartWith(`AskStage: ${PROJECT_PATH} is not applied`);
  });

  test("the project folder's path in the folders line is quoted, whatever it holds", () => {
    const path = `/work/app${HOSTILE}/.askstage`;
    const line = oneCleanLine([foldersFailed({ kind: "failed", path, code: "EACCES" })]);
    expect(line).toBe(
      `AskStage: .askstage/ could not be created at ${quoteFileText(path)} (EACCES); the ask goes on without it.`,
    );
    for (const code of [0x1b, 0x0d, 0x0a, 0x85, 0x9b, 0x2028, 0x202e]) {
      const single = `/p${String.fromCodePoint(code)}q`;
      const text = oneCleanLine([foldersFailed({ kind: "failed", path: single, code: "EIO" })]);
      expect(text).toContain(quoteFileText(single));
    }
  });
});
