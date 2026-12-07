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

// LAN access (threat model, T-8): with it on, the configured address and name are added to the
// loopback names, on any port, and nothing else is: not another name, not another address.

const LAN_HOSTS = ["192.168.1.20", "askstage.lan"];
const lanGate = (input: Partial<Parameters<typeof gateRefusal>[0]> = {}) =>
  gateRefusal(
    { host: "askstage.lan:47300", origin: undefined, method: "GET", upgrade: false, ...input },
    LAN_HOSTS,
  );

describe("C3 (LAN half): the gate with LAN access on", () => {
  test("passes the configured address and the configured name, in any case, on any port", () => {
    for (const host of [
      "192.168.1.20",
      "192.168.1.20:47300",
      "askstage.lan",
      "ASKSTAGE.lan:47300",
      "askstage.lan:9",
    ]) {
      expect({ host, refusal: lanGate({ host }) }).toEqual({ host, refusal: undefined });
    }
  });

  test("still passes the loopback names", () => {
    for (const host of ["127.0.0.1:47300", "localhost:47300", "[::1]:47300"]) {
      expect(lanGate({ host })).toBeUndefined();
    }
  });

  test("refuses a name that is not configured: DNS rebinding", () => {
    for (const host of [
      "other.lan:47300",
      "rebind.example",
      "askstage.lan.evil.example",
      "evil.askstage.lan",
      "xaskstage.lan",
      "askstage.lan.",
      "192.168.1.21",
      "192.168.1.2",
      "192.168.1.200",
      "192.168.1.20.evil.example",
      "10.0.0.5:47300",
      "127.0.0.2:47300",
      "0.0.0.0:47300",
      "[::]:47300",
      "[fd00::1]:47300",
      "askstage.lan:",
      "askstage.lan:123456",
      "user@askstage.lan",
      " askstage.lan",
      "",
      undefined,
    ]) {
      expect({ host, refusal: lanGate({ host }) }).toEqual({
        host,
        refusal: expect.stringContaining("Host"),
      });
    }
  });

  test("passes an IPv6 address in the form a browser sends, in brackets", () => {
    const six = (host: string | undefined) =>
      gateRefusal({ host, origin: undefined, method: "GET", upgrade: false }, ["[fd00::1]"]);
    expect(six("[fd00::1]:47300")).toBeUndefined();
    expect(six("[FD00::1]")).toBeUndefined();
    expect(six("[fd00:0:0:0:0:0:0:1]:47300")).toContain("Host");
    expect(six("fd00::1")).toContain("Host");
    expect(six("[fd00::2]:47300")).toContain("Host");
  });

  test("an Origin must be http:// plus the Host the request named", () => {
    expect(lanGate({ origin: "http://askstage.lan:47300" })).toBeUndefined();
    expect(lanGate({ origin: "HTTP://ASKSTAGE.LAN:47300" })).toBeUndefined();
    expect(lanGate({ origin: "http://127.0.0.1:47300" })).toContain("Origin");
    expect(lanGate({ origin: "http://192.168.1.20:47300" })).toContain("Origin");
    expect(lanGate({ origin: "http://other.lan:47300" })).toContain("Origin");
    expect(lanGate({ origin: "https://askstage.lan:47300" })).toContain("Origin");
    expect(lanGate({ origin: "null" })).toContain("Origin");
  });

  test("an upgrade and a state change need that Origin", () => {
    expect(lanGate({ upgrade: true })).toContain("no Origin");
    expect(lanGate({ method: "POST" })).toContain("no Origin");
    expect(lanGate({ upgrade: true, origin: "http://askstage.lan:47300" })).toBeUndefined();
    expect(lanGate({ method: "POST", origin: "http://askstage.lan:47300" })).toBeUndefined();
    expect(lanGate({ upgrade: true, origin: "http://127.0.0.1:47300" })).toContain("Origin");
  });

  test("with LAN access off, neither the address nor the name passes", () => {
    for (const host of ["192.168.1.20:47300", "askstage.lan:47300"]) {
      expect(gate({ host })).toContain("Host");
      expect(gateRefusal({ host, origin: undefined, method: "GET", upgrade: false }, [])).toContain(
        "Host",
      );
    }
  });
});
