// The session process as the entry point starts it: Claude Code's stdio, this process's identity
// and environment, and the shell `@askstage/view` built. The shell comes in through a Bun macro: Bun
// runs `shellAssets` while it bundles the server, so the Node bundle holds the shell as plain
// strings (docs/spine.md). The look's own check of the token files, `lookFrom`, is a plain import:
// it joins the Node bundle as ordinary code and reaches the session process as an option.

import { release } from "node:os";
import { lookFrom } from "@askstage/view/look";
import { shellAssets } from "@askstage/view/shell-bundle" with { type: "macro" };
import serverPackage from "../package.json" with { type: "json" };
import { callerFolder } from "./caller-folder.ts";
import { processOf } from "./mcp-tools/index.ts";
import { startSessionProcess } from "./session-process.ts";

/** Starts the session process on this process's stdio. */
export const startEntryPoint = (): void => {
  startSessionProcess({
    env: process.env,
    platform: process.platform,
    release: release(),
    cwd: callerFolder(process.env, process.cwd()),
    version: serverPackage.version,
    process: processOf(process),
    pid: process.pid,
    parentPid: process.ppid,
    // macOS and Linux, where every process has a user ID.
    uid: process.getuid?.() ?? 0,
    stderr: (line) => process.stderr.write(`${line}\n`),
    shell: shellAssets(),
    checkTokens: lookFrom,
  });
};
