import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { createHash } from "node:crypto";
import { BOARD_RESPONSES, boardPagePolicy, cspHashSource } from "@askstage/contract";
import { PLAIN_POLICY } from "../../src/board-host/pages.ts";
import { shellPolicy } from "../../src/board-host/shell.ts";
import { freeRange, request, startHost, type TestHost } from "./helpers.ts";
import { TEST_SHELL } from "./test-shell.ts";

const BOARD_PAGE = TEST_SHELL.html;
// The policy as the host gives it for a request whose Host is this listener's loopback address.
const policyAt = (port: number) =>
  boardPagePolicy({
    scripts: TEST_SHELL.scripts,
    styles: TEST_SHELL.styles,
    origin: `http://127.0.0.1:${port}`,
  });

// The board page and its policy: the shell document the host was given, with the status and type of
// the contract's answer for it, and the policy that admits only its own inline script and style and
// frames only this listener's page tickets.

let fixture: TestHost;
let port: number;
let token: string;
let askId: string;

beforeAll(async () => {
  fixture = startHost({ ports: await freeRange(1) });
  ({ port, token, askId } = await fixture.ask());
});

afterAll(async () => {
  await fixture.host.close();
});

const directives = (policy: string): Map<string, string[]> =>
  new Map(
    policy.split(";").map((part) => {
      const [name = "", ...values] = part.trim().split(/\s+/);
      return [name, values];
    }),
  );

// The content of every element of the page named `tag`, as the browser hashes it.
const inlineContents = (html: string, tag: "script" | "style"): string[] =>
  [...html.matchAll(new RegExp(`<${tag}>([\\s\\S]*?)</${tag}>`, "g"))].map(
    (match) => match[1] ?? "",
  );

const sha256 = (text: string): string => createHash("sha256").update(text, "utf8").digest("hex");

describe("the board page", () => {
  test("is served as HTML with the contract's status and type", async () => {
    const answer = await request(port, `/b/${askId}?t=${token}`);
    expect(answer.status).toBe(BOARD_RESPONSES.boardPage.status);
    expect(answer.headers["content-type"]).toBe(BOARD_RESPONSES.boardPage.contentType);
    expect(answer.body).toBe(BOARD_PAGE);
  });

  test("is the same page for every ask: the ask comes over the socket", async () => {
    const other = await fixture.ask("another-ask");
    const answer = await request(other.port, `/b/${other.askId}?t=${other.token}`);
    expect(answer.body).toBe(BOARD_PAGE);
    expect(answer.body).not.toContain("another-ask");
    expect(answer.body).not.toContain(other.token);
  });

  test("carries no referrer, no sniffing and no caching", async () => {
    const answer = await request(port, `/b/${askId}?t=${token}`);
    expect(answer.headers["referrer-policy"]).toBe("no-referrer");
    expect(answer.headers["x-content-type-options"]).toBe("nosniff");
    expect(answer.headers["cache-control"]).toBe("no-store");
    expect(answer.headers["set-cookie"]).toBeUndefined();
  });

  test("HEAD gives the same headers and no body", async () => {
    const get = await request(port, `/b/${askId}?t=${token}`);
    const head = await request(port, `/b/${askId}?t=${token}`, { method: "HEAD" });
    expect(head.status).toBe(200);
    expect(head.body).toBe("");
    expect(head.headers["content-security-policy"]).toBe(get.headers["content-security-policy"]);
    expect(head.headers["content-length"]).toBe(get.headers["content-length"]);
    expect(head.headers["cache-control"]).toBe("no-store");
  });
});

describe("the board page's policy", () => {
  test("is the contract's policy for the page's own script and style", async () => {
    const answer = await request(port, `/b/${askId}?t=${token}`);
    const policy = String(answer.headers["content-security-policy"]);
    expect(policy).toBe(policyAt(port));
    const scripts = inlineContents(answer.body, "script").map(sha256);
    const styles = inlineContents(answer.body, "style").map(sha256);
    expect(scripts).toHaveLength(1);
    expect(styles).toHaveLength(1);
    expect(policy).toBe(boardPagePolicy({ scripts, styles, origin: `http://127.0.0.1:${port}` }));
  });

  test("names the hash of each inline script and style the served page holds, and no other source", async () => {
    const answer = await request(port, `/b/${askId}?t=${token}`);
    const parts = directives(String(answer.headers["content-security-policy"]));
    const hashes = (tag: "script" | "style") =>
      inlineContents(answer.body, tag).map((text) => cspHashSource(sha256(text)));
    expect(parts.get("script-src")).toEqual(hashes("script"));
    expect(parts.get("style-src")).toEqual(hashes("style"));
  });

  test("loads nothing else, allows no framing, no form post and no other base", async () => {
    const answer = await request(port, `/b/${askId}?t=${token}`);
    const policy = String(answer.headers["content-security-policy"]);
    const parts = directives(policy);
    expect(policy).not.toContain("unsafe-");
    expect(parts.get("default-src")).toEqual(["'none'"]);
    expect(parts.get("connect-src")).toEqual(["'self'"]);
    expect(parts.get("base-uri")).toEqual(["'none'"]);
    expect(parts.get("form-action")).toEqual(["'none'"]);
    expect(parts.get("frame-ancestors")).toEqual(["'none'"]);
  });

  test("B5: frames only this listener's page tickets, at the origin the request named", async () => {
    const at = async (host: string) => {
      const answer = await request(port, `/b/${askId}?t=${token}`, { host });
      return directives(String(answer.headers["content-security-policy"])).get("frame-src");
    };
    expect(await at(`127.0.0.1:${port}`)).toEqual([`http://127.0.0.1:${port}/p/`]);
    expect(await at(`localhost:${port}`)).toEqual([`http://localhost:${port}/p/`]);
    expect(await at(`[::1]:${port}`)).toEqual([`http://[::1]:${port}/p/`]);
  });

  test("the page holds its script and style inline, with no external source", () => {
    expect(BOARD_PAGE).not.toMatch(/<script[^>]*\ssrc=/);
    expect(BOARD_PAGE).not.toMatch(/<link\b/);
    expect(BOARD_PAGE).not.toMatch(/\son[a-z]+=/);
  });

  test("the invalid-link page carries the plain policy: nothing loads", async () => {
    const answer = await request(port, `/b/${askId}`);
    const policy = String(answer.headers["content-security-policy"]);
    expect(policy).toBe(PLAIN_POLICY);
    const parts = directives(policy);
    expect(parts.get("default-src")).toEqual(["'none'"]);
    expect(parts.get("base-uri")).toEqual(["'none'"]);
    expect(parts.get("frame-ancestors")).toEqual(["'none'"]);
    expect(parts.has("script-src")).toBe(false);
  });
});

describe("any other path", () => {
  test("answers 404 as plain text, with the plain policy", async () => {
    for (const path of [
      "/",
      "/nowhere",
      "/m",
      "/c/ABC",
      "/b/",
      "/b/bad%20id?t=x",
      `/ws/${askId}`,
      "//127.0.0.1/b",
      "/b/x/",
      "/favicon.ico",
    ]) {
      const answer = await request(port, path);
      expect(answer.status).toBe(BOARD_RESPONSES.notFound.status);
      expect(answer.headers["content-type"]).toBe(BOARD_RESPONSES.notFound.contentType);
      expect(answer.headers["content-security-policy"]).toBe(PLAIN_POLICY);
    }
  });

  test("an absolute-form request target names no route", async () => {
    const answer = await request(port, `http://127.0.0.1:${port}/b/${askId}?t=${token}`);
    expect(answer.status).toBe(BOARD_RESPONSES.notFound.status);
    expect(answer.body).not.toContain("Askstage board");
  });
});

describe("the shell's policy for a Host it cannot name", () => {
  test("frames nothing: no frame-src, so the default refuses every frame", () => {
    const policy = shellPolicy(TEST_SHELL, "evil host");
    expect(policy).not.toContain("frame-src");
    expect(policy).toBe(
      boardPagePolicy({ scripts: TEST_SHELL.scripts, styles: TEST_SHELL.styles }),
    );
    expect(shellPolicy(TEST_SHELL, undefined)).not.toContain("frame-src");
  });
});
