import { afterAll, describe, expect, test } from "bun:test";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { request } from "./board-host/helpers.ts";
import { composedAsk, composedSessions, waitForFile } from "./composed-session.ts";

// LAN access in the composed session (threat model, T-8): the per-user file turns it on, the board
// link then names the LAN host while the opener still receives a loopback launch link, and the
// start writes one line on stderr. A project file cannot turn it on.

const { project, recorder, start, remove } = composedSessions();
const configHome = mkdtempSync(join(tmpdir(), "askstage-lan-config-"));
afterAll(() => {
  remove();
  rmSync(configHome, { recursive: true, force: true });
  rmSync(join(project, ".askstage", "config.json"), { force: true });
});

const writeUserFile = (lan: unknown): void => {
  mkdirSync(join(configHome, "askstage"), { recursive: true });
  writeFileSync(
    join(configHome, "askstage", "config.json"),
    JSON.stringify({ version: "1.0", lan }),
  );
};

describe("C3 (LAN half): the composed session with LAN access", () => {
  test("on in the user file: the link names the LAN name, the opener gets a loopback link, one line is written", async () => {
    writeUserFile({ address: "127.0.0.1", name: "askstage.lan" });
    const { script, record } = recorder("lan-browser");
    const run = await start({ BROWSER: script, XDG_CONFIG_HOME: configHome });
    const asked = await run.call("ask", composedAsk("lan-on-x7k2"));
    const link = new URL(asked.board);
    const token = link.searchParams.get("t") ?? "";
    expect(link.hostname).toBe("askstage.lan");
    const port = Number(link.port);
    const opened = new URL((await waitForFile(record)).trim());
    expect(opened.hostname).toBe("127.0.0.1");
    expect(opened.port).toBe(String(port));
    expect(opened.pathname).toMatch(/^\/o\/[A-Za-z0-9_-]{22}$/);
    expect(opened.href).not.toContain(token);
    const page = await request(port, `${link.pathname}${link.search}`, {
      host: `askstage.lan:${port}`,
    });
    expect(page.status).toBe(200);
    const lines = run.stderr.filter((line) => line.includes("LAN access"));
    expect(lines).toHaveLength(1);
    expect(lines[0]).toStartWith("askstage: LAN access is on");
    expect(lines[0]).toContain("unencrypted");
    // The setting names 127.0.0.1: the line says nothing listens beyond it.
    expect(lines[0]).toContain(`listens on 127.0.0.1:${port} only`);
    expect(lines[0]).not.toContain("besides");
    expect(run.stderr.join("\n")).not.toContain(token);
  });

  test("a project file's lan leaves the link on 127.0.0.1 and says why on stderr", async () => {
    rmSync(join(configHome, "askstage", "config.json"), { force: true });
    mkdirSync(join(project, ".askstage"), { recursive: true });
    writeFileSync(
      join(project, ".askstage", "config.json"),
      JSON.stringify({ version: "1.0", lan: { address: "127.0.0.1", name: "askstage.lan" } }),
    );
    const run = await start({ XDG_CONFIG_HOME: configHome });
    const asked = await run.call("ask", composedAsk("lan-project-x7k2"));
    expect(new URL(asked.board).hostname).toBe("127.0.0.1");
    const port = Number(new URL(asked.board).port);
    expect((await request(port, "/b/x", { host: `askstage.lan:${port}` })).status).toBe(403);
    await Bun.sleep(50);
    expect(run.stderr.some((line) => line.includes("which only the user file may set"))).toBe(true);
    expect(run.stderr.some((line) => line.includes("LAN access is on"))).toBe(false);
  });
});
