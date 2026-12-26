import { afterAll, expect, test } from "bun:test";
import { chmodSync, mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createCodexQueue } from "../../src/agent-hosts/index.ts";

const base = realpathSync(mkdtempSync(join(tmpdir(), "askstage-codex-")));
afterAll(() => rmSync(base, { recursive: true, force: true }));

const program = (folder: string) => {
  mkdirSync(join(base, folder), { recursive: true });
  const file = join(base, folder, "codex");
  writeFileSync(file, "#!/bin/sh\n");
  chmodSync(file, 0o755);
  return file;
};

test("a program of the project is never run, even when the call names it (T-17)", async () => {
  const [inside, outside] = [program("project/bin"), program("tools")];
  const ran: string[] = [];
  const queueWith = (path: string) =>
    createCodexQueue({
      env: { PATH: path },
      projectRoot: join(base, "project"),
      run: async (file) => void ran.push(file),
    });
  await queueWith(join(base, "tools"))("thread", inside, "news");
  expect(ran).toEqual([outside]);
  expect(queueWith(join(base, "project/bin"))("thread", inside, "news")).rejects.toThrow();
  expect(ran).toEqual([outside]);
});
