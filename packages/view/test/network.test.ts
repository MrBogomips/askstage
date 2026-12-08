import { describe, expect, test } from "bun:test";
import { SHELL_BODY, shellDocument } from "../src/shell/document.ts";
import { isLoopbackName, NETWORK_TEXT, overNetwork, showNetwork } from "../src/shell/network.ts";

// The shell says when it is reached over the network, in plain HTTP (threat model, T-8; claim C2):
// `data-network="lan"` on the root and "On the network · unencrypted" in the header, for as long as
// the page's host is not a loopback name. The browser test `lan.browser.ts` holds it in Chromium.

describe("a loopback name", () => {
  test.each(["127.0.0.1", "localhost", "LOCALHOST", "[::1]"])("%s is loopback", (name) => {
    expect(isLoopbackName(name)).toBe(true);
  });

  test.each([
    "",
    "askstage.lan",
    "192.168.1.20",
    "[fd00::1]",
    "127.0.0.2",
    "localhost.",
    "localhost.example",
    "127.0.0.1.example",
    "::1",
    "[::2]",
  ])("%p is not", (name) => {
    expect(isLoopbackName(name)).toBe(false);
  });
});

type Root = { dataset: Record<string, string | undefined> };
type Notice = { hidden: boolean; textContent: string | null };
const parts = (): { root: Root; notice: Notice } => ({
  root: { dataset: {} },
  notice: { hidden: true, textContent: "" },
});

describe("the network notice", () => {
  test("says the board is on the network and unencrypted, and marks the root", () => {
    const { root, notice } = parts();
    showNetwork(root as never, notice as never, "askstage.lan");
    expect(root.dataset.network).toBe("lan");
    expect(notice.hidden).toBe(false);
    expect(notice.textContent).toBe("On the network · unencrypted");
    expect(NETWORK_TEXT).toBe("On the network · unencrypted");
  });

  test("shows for an address and an IPv6 address too", () => {
    for (const host of ["192.168.1.20", "[fd00::1]"]) {
      const { root, notice } = parts();
      showNetwork(root as never, notice as never, host);
      expect({ host, network: root.dataset.network, hidden: notice.hidden }).toEqual({
        host,
        network: "lan",
        hidden: false,
      });
    }
  });

  test("is absent on loopback: no mark, nothing shown", () => {
    for (const host of ["127.0.0.1", "localhost", "[::1]"]) {
      const { root, notice } = parts();
      showNetwork(root as never, notice as never, host);
      expect(root.dataset.network).toBeUndefined();
      expect(notice.hidden).toBe(true);
      expect(notice.textContent).toBe("");
    }
  });
});

describe("the document", () => {
  test("has a hidden network part, a status, in the header", () => {
    const header = /<header[\s\S]*?<\/header>/.exec(SHELL_BODY)?.[0] ?? "";
    expect(header).toMatch(/<span data-shell="network" class="as-net" role="status" hidden>/);
  });

  test("the whole document carries it, with the style and the script inline", () => {
    const html = shellDocument(["p{}"], "run()", "1.0.0");
    expect(html).toContain('<span data-shell="network" class="as-net" role="status" hidden>');
    expect(html).toContain("<style>p{}</style>");
    expect(html).toContain("<script>run()</script>");
  });
});

describe("overNetwork", () => {
  test("is true once the root is marked, and not on this machine", () => {
    const { root, notice } = parts();
    expect(overNetwork(root as never)).toBe(false);
    showNetwork(root as never, notice as never, "127.0.0.1");
    expect(overNetwork(root as never)).toBe(false);
    showNetwork(root as never, notice as never, "askstage.lan");
    expect(overNetwork(root as never)).toBe(true);
  });
});
