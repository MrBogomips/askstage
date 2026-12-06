import { describe, expect, test } from "bun:test";
import { gateRefusal, isLoopbackHost } from "../../src/board-host/gate.ts";

// The checks every request passes before any route: a loopback `Host` defeats DNS rebinding, and
// an `Origin` equal to `http://` plus the `Host` defeats cross-site requests and sockets.

describe("a loopback Host", () => {
  test("is a loopback name on any port, in any case", () => {
    for (const host of [
      "127.0.0.1",
      "127.0.0.1:47300",
      "localhost",
      "LOCALHOST:9",
      "[::1]",
      "[::1]:47300",
    ]) {
      expect(isLoopbackHost(host)).toBe(true);
    }
  });

  test("is nothing else, and nothing when it is absent or malformed", () => {
    for (const host of [
      undefined,
      "",
      "127.0.0.2",
      "attacker.example",
      "attacker.example:47300",
      "127.0.0.1.attacker.example",
      "localhost.attacker.example",
      "a:b:c",
      "127.0.0.1:",
      "127.0.0.1:123456",
      "[::2]",
      " 127.0.0.1",
    ]) {
      expect(isLoopbackHost(host)).toBe(false);
    }
  });
});

const gate = (input: Partial<Parameters<typeof gateRefusal>[0]> = {}) =>
  gateRefusal({
    host: "127.0.0.1:47300",
    origin: undefined,
    method: "GET",
    upgrade: false,
    ...input,
  });

describe("the gate", () => {
  test("passes a navigation: GET or HEAD with no Origin", () => {
    expect(gate()).toBeUndefined();
    expect(gate({ method: "HEAD" })).toBeUndefined();
  });

  test("refuses a Host that is not loopback, whatever else the request carries", () => {
    expect(gate({ host: "attacker.example" })).toContain("Host");
    expect(gate({ host: undefined })).toContain("Host");
    expect(
      gate({ host: "attacker.example", origin: "http://attacker.example", upgrade: true }),
    ).toContain("Host");
  });

  test("passes an Origin that is http:// plus the Host, in any case", () => {
    expect(gate({ origin: "http://127.0.0.1:47300" })).toBeUndefined();
    expect(gate({ host: "LocalHost:9", origin: "http://localhost:9" })).toBeUndefined();
  });

  test("refuses an Origin that is not http:// plus the Host", () => {
    for (const origin of [
      "http://attacker.example",
      "https://127.0.0.1:47300",
      "http://localhost:47300",
      "http://127.0.0.1:47301",
      "null",
      "",
    ]) {
      expect(gate({ origin })).toContain("Origin");
    }
  });

  test("needs an Origin on an upgrade and on any method but GET or HEAD", () => {
    expect(gate({ upgrade: true })).toContain("no Origin");
    expect(gate({ method: "POST" })).toContain("no Origin");
    expect(gate({ method: undefined })).toContain("no Origin");
    expect(gate({ upgrade: true, origin: "http://127.0.0.1:47300" })).toBeUndefined();
    expect(gate({ method: "POST", origin: "http://127.0.0.1:47300" })).toBeUndefined();
  });
});
