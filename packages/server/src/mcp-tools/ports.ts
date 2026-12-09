// What mcp-tools needs from outside: ask-core, a clock for waits and exits, and a stderr writer.

import type { AskCore } from "../core/index.ts";

/**
 * The part of ask-core the tools use; the waiting `collect`'s report of the agent status is
 * optional, so test fakes may leave it out. `readyPages` is the `update`'s wait for its page files and is required: without it a page written a moment ago is refused.
 */
export type ToolCore = Pick<
  AskCore,
  | "epoch"
  | "ask"
  | "read"
  | "markRead"
  | "board"
  | "subscribe"
  | "discardAll"
  | "update"
  | "question"
  | "bind"
  | "ownerOf"
  | "ownerRefusal"
  | "setClientVersion"
  | "snapshot"
  | "readyPages"
> &
  Partial<Pick<AskCore, "waitStarted" | "takeNotices">>;

/** Runs `run` once after `ms` milliseconds; the returned function cancels it. */
export type Timers = {
  after(ms: number, run: () => void): () => void;
};

/** Diagnostics on stderr: fixed text only, never agent content and never a token. */
export type Diagnostics = {
  write(line: string): void;
};

export type ToolDeps = {
  readonly core: ToolCore;
  readonly timers: Timers;
  readonly diagnostics: Diagnostics;
  /**
   * Whether an owner key is the main conversation's, from the record table: its waits count only
   * until Claude Code's background threshold. Without it, no owner is.
   */
  readonly mainConversation?: (ownerKey: string) => boolean;
};

/** What a tool handler gets from its MCP request. */
export type CallContext = {
  /** Aborted when the client cancels the request. */
  readonly signal: AbortSignal;
  /** Sends a progress notification; absent when the request carries no progress token. */
  readonly progress?: (progress: number, message: string) => Promise<void>;
  /**
   * The request's `_meta["claudecode/toolUseId"]`, which the call's agent record carries too;
   * absent when the request carries none.
   */
  readonly toolUseId?: string;
};

/** The timers of the running process. */
export const systemTimers: Timers = {
  after: (ms, run) => {
    const timer = setTimeout(run, ms);
    return () => clearTimeout(timer);
  },
};
