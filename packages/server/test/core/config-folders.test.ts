import { describe, expect, test } from "bun:test";
import type { FolderResult } from "../../src/core/index.ts";
import { configCoreWith, fakeConfig } from "./config-fakes.ts";
import { askOf, type FakeOptions } from "./fakes.ts";

// The first accepted ask creates `.askstage/` once; a failure is said on stderr and the ask stands.

const settled = () => new Promise((resolve) => setTimeout(resolve, 0));

const withFolders = (folders?: FolderResult, options: FakeOptions = {}) => {
  const fakes = fakeConfig(folders === undefined ? {} : { folders });
  const fixture = configCoreWith(fakes, options);
  const folderCalls = () => fakes.calls.filter((call) => call === "folders");
  // The version gate says its own line at the first ask.
  const diagnosed = () => fakes.diagnosed.filter((line) => line.includes(".askstage"));
  return { ...fixture, folderCalls, diagnosed };
};

describe("the project folders at the first ask", () => {
  test("created once, at the first accepted ask, and not before", async () => {
    const { core, folderCalls } = withFolders();
    await core.settings();
    expect(folderCalls()).toEqual([]);
    expect((await core.ask(askOf())).kind).toBe("created");
    expect(folderCalls()).toEqual(["folders"]);
    await core.ask(askOf({ askId: "second-ask-p4n2" }));
    await core.ask(askOf());
    expect(folderCalls()).toEqual(["folders"]);
  });

  test("never for a refused ask", async () => {
    const { core, folderCalls } = withFolders(undefined, {
      showing: { showable: false, reason: "ci", detail: "CI is set and BROWSER is not" },
    });
    expect((await core.ask({ askId: "x" })).kind).toBe("invalid");
    expect((await core.ask(askOf())).kind).toBe("unavailable");
    expect(folderCalls()).toEqual([]);
  });

  test("a failure is said on stderr, naming .askstage/ and the path, and the ask stands", async () => {
    const { core, diagnosed, reported } = withFolders({
      kind: "failed",
      path: "/work/app/.askstage",
      code: "EACCES",
    });
    expect((await core.ask(askOf())).kind).toBe("created");
    await settled();
    expect(diagnosed()).toEqual([
      'AskStage: .askstage/ could not be created at "/work/app/.askstage" (EACCES); the ask goes on without it.',
    ]);
    expect(reported).toEqual([]);
  });

  test("a call that rejects is reported, and the ask stands", async () => {
    const fakes = fakeConfig();
    const failure = new Error("the adapter broke");
    const { core, reported } = configCoreWith(undefined, {
      config: { ...fakes.config, ensureProjectFolders: () => Promise.reject(failure) },
    });
    expect((await core.ask(askOf())).kind).toBe("created");
    await settled();
    expect(reported).toEqual([failure]);
  });

  test("without a diagnose port, a failure is reported", async () => {
    const fakes = fakeConfig({
      folders: { kind: "failed", path: "/p/.askstage", code: "ENOTDIR" },
    });
    const { core, reported } = configCoreWith(fakes, { diagnose: false });
    await core.ask(askOf());
    await settled();
    expect(reported).toHaveLength(1);
    expect(String(reported[0])).toContain(".askstage/ could not be created");
  });

  test("ready or no project says nothing", async () => {
    for (const folders of [
      { kind: "ready", created: [".askstage"] },
      { kind: "no-project" },
    ] as const) {
      const { core, diagnosed, reported } = withFolders(folders);
      await core.ask(askOf());
      await settled();
      expect([...diagnosed(), ...reported]).toEqual([]);
    }
  });

  test("a core without the configuration port creates no folders and says nothing", async () => {
    const { core, reported } = configCoreWith(undefined);
    expect((await core.ask(askOf())).kind).toBe("created");
    await settled();
    expect(reported).toEqual([]);
  });
});
