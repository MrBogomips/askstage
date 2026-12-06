// The session process as the entry point starts it: Claude Code's stdio, this process's identity
// and environment.

import serverPackage from "../package.json" with { type: "json" };
import { callerFolder } from "./caller-folder.ts";
import { processOf } from "./mcp-tools/index.ts";
import { startSessionProcess } from "./session-process.ts";

/** Starts the session process on this process's stdio. */
export const startEntryPoint = (): void => {
  startSessionProcess({
    env: process.env,
    platform: process.platform,
    cwd: callerFolder(process.env, process.cwd()),
    version: serverPackage.version,
    process: processOf(process),
    pid: process.pid,
    parentPid: process.ppid,
    // macOS and Linux, where every process has a user ID.
    uid: process.getuid?.() ?? 0,
    stderr: (line) => process.stderr.write(`${line}\n`),
  });
};
