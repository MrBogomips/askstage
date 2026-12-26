// Codex's bell: `codex queue --thread <id> --message <text>` starts a turn in an idle session, and
// waits for the running turn's end in a busy one. The command line can be read by other accounts of
// the machine, so the message is a fixed sentence that names the ask and never carries content.

import { execFile } from "node:child_process";
import { childPathOf, type Environment, findOnPath, programOutside } from "../notifier/index.ts";

const QUEUE_TIMEOUT_MS = 20_000;

export type RunQueue = (
  program: string,
  args: readonly string[],
  options: { readonly env: Record<string, string>; readonly cwd: string },
) => Promise<void>;

const runQueue: RunQueue = (program, args, { env, cwd }) =>
  new Promise((resolve, reject) => {
    execFile(program, [...args], { env, cwd, timeout: QUEUE_TIMEOUT_MS, shell: false }, (error) =>
      error === null ? resolve() : reject(error),
    );
  });

/** Codex was not found, so its session cannot be woken. */
export class NoCodexError extends Error {
  override readonly name = "NoCodexError";
  readonly code = "NO_CODEX";
}

export type CodexQueueOptions = {
  readonly env: Environment;
  readonly projectRoot: string;
  readonly run?: RunQueue;
};

/** Queues a message in a Codex thread, with the program that made the call or the one on `PATH`. */
export const createCodexQueue =
  ({ env, projectRoot, run = runQueue }: CodexQueueOptions) =>
  async (thread: string, program: string | undefined, message: string): Promise<void> => {
    // A program of the project, which the agent can write, is never run, even when the host names it.
    const named = program === undefined ? undefined : programOutside(program, projectRoot);
    const found = named ?? findOnPath(env, "codex", true, projectRoot);
    if (found === undefined) throw new NoCodexError("codex is not on PATH");
    const kept: Record<string, string> = {};
    for (const [name, value] of Object.entries(env)) if (value !== undefined) kept[name] = value;
    kept.PATH = childPathOf(env, projectRoot);
    // Never started in the project, whose own configuration Codex would read.
    await run(found, ["queue", "--thread", thread, "--message", message], { env: kept, cwd: "/" });
  };
