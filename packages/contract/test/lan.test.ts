import { describe, expect, test } from "bun:test";
import { boardLink, checkLan, type LanAccess } from "../src/index.ts";

// LAN access (threat model, T-8): the one address of this machine, and the optional host name for
// it, that the user's file names. `checkLan` refuses what cannot be one listening address and gives
// the forms the listener, the Host check and the board link use.

const ok = (lan: LanAccess) => {
  const checked = checkLan(lan);
  if (!checked.ok) throw new Error(`refused: ${checked.why}`);
  return checked.lan;
};
const why = (lan: LanAccess): string => {
  const checked = checkLan(lan);
  if (checked.ok) throw new Error(`accepted: ${JSON.stringify(lan)}`);
  return checked.why;
};

describe("a LAN address", () => {
  test("an IPv4 literal gives itself, as the Host check and the link name it", () => {
    expect(ok({ address: "192.168.1.20" })).toEqual({
      address: "192.168.1.20",
      hosts: ["192.168.1.20"],
      link: "192.168.1.20",
    });
  });

  test("an IPv6 literal gives its canonical form, in brackets where a Host names it; the link names the name", () => {
    expect(ok({ address: "FD00:0:0:0:0:0:0:ABCD", name: "box.lan" })).toEqual({
      address: "fd00::abcd",
      hosts: ["[fd00::abcd]", "box.lan"],
      link: "box.lan",
    });
  });

  test("an IPv6 literal with no name is refused: a page frame's policy cannot name an IPv6 host", () => {
    expect(why({ address: "fd00::20" })).toContain("name");
    expect(why({ address: "::1" })).toContain("name");
  });

  test("the canonical form is the one a browser sends in `Host`", () => {
    for (const address of [
      "fd00::1",
      "FD00::1",
      "2001:db8:0:0:1:0:0:1",
      "2001:0db8:0000:0000:0001:0000:0000:0001",
      "2001:db8::1:0:0:1",
      "1:2:3:4:5:6:7::",
      "::1",
      "::1.2.3.4",
      "fe80::a:b",
      "1::",
      "0:0:1:0:0:0:0:1",
    ]) {
      expect({ address, host: ok({ address, name: "box.lan" }).hosts[0] }).toEqual({
        address,
        host: new URL(`http://[${address}]:1/`).hostname,
      });
    }
  });

  test("a loopback literal is allowed", () => {
    expect(ok({ address: "127.0.0.1" }).hosts).toEqual(["127.0.0.1"]);
    expect(ok({ address: "::1", name: "box.lan" }).hosts).toEqual(["[::1]", "box.lan"]);
  });

  test("a name is lower-cased and goes first in the link, after the address in the hosts", () => {
    expect(ok({ address: "10.0.0.5", name: "AskStage.LAN" })).toEqual({
      address: "10.0.0.5",
      hosts: ["10.0.0.5", "askstage.lan"],
      link: "askstage.lan",
    });
  });

  test("an unspecified address is refused: it would listen on every interface", () => {
    for (const address of ["0.0.0.0", "0.1.2.3", "::", "0:0:0:0:0:0:0:0", "0::0"]) {
      expect(why({ address })).toContain("unspecified");
    }
  });

  test("a multicast or broadcast address is refused", () => {
    for (const address of [
      "224.0.0.1",
      "239.255.255.250",
      "255.255.255.255",
      "ff02::1",
      "FF00::",
    ]) {
      expect(why({ address })).toMatch(/multicast|broadcast/);
    }
  });

  test("an address that is not an IPv4 or IPv6 literal is refused", () => {
    for (const address of [
      "",
      "localhost",
      "askstage.lan",
      "192.168.1",
      "192.168.1.256",
      "192.168.01.1",
      "0x7f.0.0.1",
      "192.168.1.1.1",
      "192.168.1.1:47300",
      " 192.168.1.1",
      "192.168.1.1\n",
      "[::1]",
      "fd00::1%eth0",
      "fd00::g",
      "fd00:::1",
      "1:2:3:4:5:6:7",
      "1:2:3:4:5:6:7:8:9",
      "1::2::3",
      ":1:2:3:4:5:6:7",
      "1:2:3:4:5:6:7:",
      "12345::1",
      "fd00::1.2.3",
      "1.2.3.4::1",
      "a".repeat(100),
    ]) {
      expect({ address, why: why({ address }) }).toEqual({
        address,
        why: expect.stringContaining("literal"),
      });
    }
  });

  test("an IPv4-mapped IPv6 address is refused: the IPv4 form is the one to give", () => {
    for (const address of ["::ffff:192.168.1.1", "::FFFF:c0a8:101", "0:0:0:0:0:ffff:0:0"]) {
      expect(why({ address })).toContain("IPv4-mapped");
    }
  });
});

describe("a LAN name", () => {
  test.each([
    "askstage.lan",
    "box",
    "my-box.local",
    "a.b.c.d.example",
    "A1.example",
    "x".repeat(63),
    `${"a".repeat(63)}.${"b".repeat(63)}.${"c".repeat(63)}.${"d".repeat(61)}`,
  ])("%s is a plain DNS name", (name) => {
    expect(checkLan({ address: "10.0.0.5", name }).ok).toBe(true);
  });

  test.each([
    "",
    "askstage.lan:47300",
    "[askstage.lan]",
    "[::1]",
    "-box.lan",
    "box-.lan",
    "box..lan",
    ".box",
    "box.lan.",
    "bo_x.lan",
    "bo x.lan",
    "box.lan/path",
    "user@box.lan",
    "bõx.lan",
    "x".repeat(64),
    "1.2.3.4",
    "box.123",
    "127.1",
    "0x7f.1",
    "0x0a000001",
    "board.0x7f000001",
    "board.0X1",
    "board.0x",
    `${"a".repeat(63)}.${"b".repeat(63)}.${"c".repeat(63)}.${"d".repeat(62)}`,
    "box.lan\n",
  ])("%p is not", (name) => {
    expect({ name, why: why({ address: "10.0.0.5", name }) }).toEqual({
      name,
      why: expect.stringContaining("name"),
    });
  });

  test("a good name does not rescue a refused address, nor the reverse", () => {
    expect(checkLan({ address: "0.0.0.0", name: "askstage.lan" }).ok).toBe(false);
    expect(checkLan({ address: "10.0.0.5", name: "a:b" }).ok).toBe(false);
  });
});

describe("the board link", () => {
  const link = { port: 47213, askId: "order-db-choice-x7k2", token: "pV3xK9qLmT2wR7nB4cYh8A" };

  test("names loopback unless it is given a host", () => {
    expect(boardLink(link)).toBe(
      "http://127.0.0.1:47213/b/order-db-choice-x7k2?t=pV3xK9qLmT2wR7nB4cYh8A",
    );
  });

  test("names the host it is given, an IPv6 address in brackets", () => {
    expect(boardLink({ ...link, host: "askstage.lan" })).toBe(
      "http://askstage.lan:47213/b/order-db-choice-x7k2?t=pV3xK9qLmT2wR7nB4cYh8A",
    );
    expect(boardLink({ ...link, host: "[fd00::1]" })).toBe(
      "http://[fd00::1]:47213/b/order-db-choice-x7k2?t=pV3xK9qLmT2wR7nB4cYh8A",
    );
  });
});
