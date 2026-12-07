import { describe, expect, test } from "bun:test";
import { CONFIGURATION_DEFAULTS, quoteFileText } from "@askstage/contract";
import {
  configCoreWith,
  type FakeFile,
  fakeConfig,
  PROJECT_PATH,
  USER_PATH,
} from "./config-fakes.ts";

// LAN access (threat model, T-8) comes from the per-user file only. The project file, which an agent
// can write and a repository can ship, never turns it on: its `lan` is ignored with a warning. A
// value that cannot be one listening address leaves LAN off, with a warning that names it.

const v = "1.0";
const LAN = { address: "192.168.1.20", name: "askstage.lan" };

const read = async (user: FakeFile, project: FakeFile) => {
  const fakes = fakeConfig({ user, project });
  const { core } = configCoreWith(fakes);
  return { settings: await core.settings(), diagnosed: fakes.diagnosed };
};

describe("lan from the user file", () => {
  test("turns LAN access on, as the file writes it", async () => {
    const { settings, diagnosed } = await read({ version: v, lan: LAN }, undefined);
    expect(settings.values.lan).toEqual(LAN);
    expect(diagnosed).toEqual([]);
  });

  test("an address alone is enough", async () => {
    const { settings } = await read({ version: v, lan: { address: "10.0.0.5" } }, undefined);
    expect(settings.values.lan).toEqual({ address: "10.0.0.5" });
  });

  test("a loopback literal is accepted", async () => {
    const { settings } = await read({ version: v, lan: { address: "127.0.0.1" } }, undefined);
    expect(settings.values.lan).toEqual({ address: "127.0.0.1" });
  });

  test("without the key, LAN access is off", async () => {
    const { settings } = await read({ version: v, askingRule: "always" }, undefined);
    expect(settings.values.lan).toBeUndefined();
    expect(settings.values).toEqual({ ...CONFIGURATION_DEFAULTS, askingRule: "always" });
  });

  test("the other keys of the file still apply", async () => {
    const { settings } = await read({ version: v, lan: LAN, askingRule: "always" }, undefined);
    expect(settings.values).toMatchObject({ lan: LAN, askingRule: "always" });
  });
});

describe("lan in the project file", () => {
  test("never turns LAN access on, and the warning says why", async () => {
    const { settings, diagnosed } = await read(undefined, { version: v, lan: LAN });
    expect(settings.values.lan).toBeUndefined();
    expect(diagnosed).toEqual([
      `AskStage: ${PROJECT_PATH} sets lan, which only the user file may set (a project file can be written by an agent or shipped by a repository): it is ignored.`,
    ]);
  });

  test("never replaces the user file's value", async () => {
    const { settings, diagnosed } = await read(
      { version: v, lan: LAN },
      { version: v, lan: { address: "10.9.9.9" } },
    );
    expect(settings.values.lan).toEqual(LAN);
    expect(diagnosed).toHaveLength(1);
  });

  test("is ignored even when it is not a valid address, and its other keys still apply", async () => {
    const { settings, diagnosed } = await read(undefined, {
      version: v,
      lan: { address: "0.0.0.0" },
      askingRule: "always",
    });
    expect(settings.values.lan).toBeUndefined();
    expect(settings.values.askingRule).toBe("always");
    expect(diagnosed).toEqual([expect.stringContaining("which only the user file may set")]);
  });

  test("a project file that is not applied says only that it is not applied", async () => {
    const { settings, diagnosed } = await read(undefined, { version: v, lan: "yes" });
    expect(settings.values.lan).toBeUndefined();
    expect(diagnosed).toEqual([
      `AskStage: ${PROJECT_PATH} is not applied: schema at "/lan" (type); none of its keys count.`,
    ]);
  });
});

describe("a lan value that cannot be one listening address", () => {
  test.each([
    ["an unspecified IPv4 address", { address: "0.0.0.0" }, "the address is unspecified"],
    ["an unspecified IPv6 address", { address: "::" }, "the address is unspecified"],
    ["a multicast address", { address: "224.0.0.1" }, "the address is a multicast address"],
    ["the broadcast address", { address: "255.255.255.255" }, "the address is the broadcast"],
    ["a host name as the address", { address: "askstage.lan" }, "the address is not an IPv4"],
    ["a malformed literal", { address: "192.168.1" }, "the address is not an IPv4"],
    ["a bracketed address", { address: "[fd00::1]" }, "the address is not an IPv4"],
    [
      "an IPv6 address with no name",
      { address: "fd00::1" },
      "the address is an IPv6 literal with no name",
    ],
    [
      "a name with a port",
      { address: "10.0.0.5", name: "box.lan:47300" },
      "the name is not a plain",
    ],
    ["a name in brackets", { address: "10.0.0.5", name: "[::1]" }, "the name is not a plain"],
    ["an empty name", { address: "10.0.0.5", name: "" }, "the name is not a plain"],
    [
      "a name that is an address",
      { address: "10.0.0.5", name: "1.2.3.4" },
      "the name is not a plain",
    ],
  ])("%s leaves LAN off and is named", async (_what, lan, why) => {
    const { settings, diagnosed } = await read(
      { version: v, lan, askingRule: "always" },
      undefined,
    );
    expect(settings.values.lan).toBeUndefined();
    expect(settings.values.askingRule).toBe("always");
    const [line, ...more] = diagnosed;
    expect(more).toEqual([]);
    const lead = `AskStage: ${USER_PATH} sets lan to ${quoteFileText(JSON.stringify(lan))}, but ${why}`;
    expect(line?.startsWith(lead)).toBe(true);
    expect(line?.endsWith(": LAN access stays off.")).toBe(true);
  });

  test("a bad name does not leave the address on: the whole setting is refused", async () => {
    const { settings } = await read(
      { version: v, lan: { address: "10.0.0.5", name: "a b" } },
      undefined,
    );
    expect(settings.values.lan).toBeUndefined();
  });

  test("the value is quoted, so a control character in it cannot split the line", async () => {
    const { diagnosed } = await read(
      { version: v, lan: { address: "10.0.0.5", name: "bad\nname‮" } },
      undefined,
    );
    expect(diagnosed).toHaveLength(1);
    expect(diagnosed[0]).not.toMatch(/[\n‮]/);
  });
});
