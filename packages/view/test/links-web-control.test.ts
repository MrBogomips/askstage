import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { Window } from "happy-dom";
import { webAddressOf, webControl } from "../src/shell/links/web-control.ts";

// The control that opens a web address (EXPERIENCE.md, "Links", 3; threat model, T-16): made only
// from an address that passes the contract's check and that the browser reads as the host written.

const window = new Window();
const globals = globalThis as unknown as { document?: unknown };
beforeAll(() => {
  globals.document = window.document;
});
afterAll(() => {
  delete globals.document;
});

describe("webAddressOf: the address the control may be made from", () => {
  test("an address that passes the check and keeps its host is taken", () => {
    for (const address of [
      "https://example.com/a?b=c#d",
      "http://example.com",
      "https://sub.example.co.uk:8443/path",
      "http://127.0.0.1:3000/x",
      "https://xn--bcher-kva.example/",
      "http://localhost:4000",
      "https://example.com./",
    ]) {
      expect(webAddressOf(address)).toEqual({ ok: true, address });
    }
  });

  test("the default port the browser drops is the same host as written", () => {
    expect(webAddressOf("http://example.com:80/x")).toEqual({
      ok: true,
      address: "http://example.com:80/x",
    });
    expect(webAddressOf("https://example.com:443/x").ok).toBe(true);
    // The other scheme's default is a port like any other.
    expect(webAddressOf("http://example.com:443/x").ok).toBe(true);
    expect(webAddressOf("https://example.com:80/x").ok).toBe(true);
  });

  test("an address the browser reads as another host is refused as another host", () => {
    for (const address of [
      "http://0x7f.1/",
      "http://127.1/",
      "http://2130706433/",
      "http://017700000001/",
      "http://0x7f000001/",
    ]) {
      expect(webAddressOf(address)).toEqual({ ok: false, why: "host" });
    }
  });

  test("a port written with a leading zero, or over 65535, is refused by the contract's check, not read as another host or thrown", () => {
    for (const address of [
      "https://example.com:0443/",
      "https://example.com:00080/",
      "http://example.com:080/",
      "http://example.com:99999/",
    ]) {
      expect(webAddressOf(address)).toEqual({ ok: false, why: "address" });
    }
  });

  test("an address the contract's check refuses is refused whatever the browser makes of it", () => {
    for (const address of [
      "javascript:alert(1)",
      "data:text/html,<b>x</b>",
      "mailto:a@b.c",
      "ftp://example.com/",
      "//example.com/",
      "HTTP://example.com/",
      "https://user:pw@example.com/",
      "https://example.com/a b",
      "https://exämple.com/",
      "https://example.com\\@evil.test/",
      "",
      "/relative/path.md",
      "#section",
    ]) {
      expect(webAddressOf(address)).toEqual({ ok: false, why: "address" });
    }
  });
});

describe("webControl", () => {
  test("is an a element with the address as written, a new tab, no opener and no referrer", () => {
    const address = "https://example.com/a?b=c#d";
    const link = webControl(address);
    expect(link.tagName).toBe("A");
    expect(link.getAttribute("href")).toBe(address);
    expect(link.getAttribute("target")).toBe("_blank");
    expect(link.getAttribute("rel")).toBe("noopener noreferrer");
    expect(link.getAttribute("referrerpolicy")).toBe("no-referrer");
    expect(link.classList.contains("as-btn")).toBe(true);
  });

  test("says what it does in words, with the out arrow, and holds nothing of the address as text", () => {
    const link = webControl("https://example.com/");
    expect(link.textContent?.trim()).toBe("Open in a new tab");
    expect(link.querySelector("svg.as-icon")).not.toBeNull();
    expect(link.querySelector("svg")?.getAttribute("aria-hidden")).toBe("true");
  });

  test("an address kept as given: no parser rewrites it", () => {
    const address = "http://example.com:80/a%20b/../c";
    expect(webControl(address).getAttribute("href")).toBe(address);
  });
});
