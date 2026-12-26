// AskStage in Codex and Antigravity: the project's folder and the waking of an idle agent, which in
// Claude Code come from `CLAUDE_PROJECT_DIR` and the mod. The first call tells the folder, and the
// session is composed over it (`bind`); an ask remembers who made it, and the doorbell rings there.

import type { AskCore } from "../core/index.ts";
import type { AgentHost, HostCall, HostStart } from "../mcp-tools/index.ts";
import type { BellFiles } from "./bell-files.ts";
import { createDoorbell, type Doorbell, receivedSeq } from "./doorbell.ts";
import {
  codexFolder,
  codexProgram,
  codexThread,
  type HostKind,
  hostOf,
  rootFolder,
} from "./identify.ts";

export { createBellFiles } from "./bell-files.ts";
export { createCodexQueue } from "./codex-queue.ts";
export { CODEX_FOLDER_CAPABILITY, hostOf } from "./identify.ts";

export type QueueMessage = (
  thread: string,
  program: string | undefined,
  message: string,
) => Promise<void>;

/** What the session gives once it is composed over the project's folder. */
export type HostParts = {
  readonly core: Pick<AskCore, "subscribe" | "overview">;
  readonly queue: QueueMessage;
  readonly bells: BellFiles;
};

export type AgentHostOptions = {
  /** Composes the session over the project's folder. */
  readonly bind: (projectRoot: string) => Promise<HostParts>;
  /** The plugin's start script, whose `wait` mode Antigravity's agent leaves in the background. */
  readonly startScript: string | undefined;
  readonly report: (error: unknown) => void;
  readonly now?: () => number;
  readonly after?: (ms: number, run: () => void) => () => void;
};

export const NO_PROJECT =
  "AskStage cannot tell which project folder this session works in, so it opens no board: nothing was created. Ask the user another way.";

const otherProject = (root: string): string =>
  `This AskStage session works in ${JSON.stringify(root)}, and this call comes from another folder: nothing was done. Make the call from an agent working in that folder, or ask the user another way.`;

const CODEX_WAKES =
  "AskStage wakes this session with a message when the user answers or writes on the board. When you have nothing else to do, end your turn: do not poll, and do not call collect with a wait. On that message, call collect with your latest cursor.";

/** Codex's bell: fixed words and the ask's ID, whose characters the contract limits. */
export const codexMessage = (askId: string): string =>
  `AskStage: there is news on the board of the ask "${askId}". Call collect for it with your latest cursor and no wait, act on what it returns, reply in the board's chat if the user wrote there, then end your turn: the next news wakes you again.`;

const quoted = (text: string): string => `'${text.replaceAll("'", `'\\''`)}'`;

/** What Antigravity's agent is told to leave running, from the last event it received. */
export const waitInstruction = (script: string, bell: string, askId: string, seq: number): string =>
  `To be woken when the user answers or writes on the board of the ask "${askId}", run this in the background before you end your turn, unless it is already running, then end the turn without waiting for it or polling it:\nsh ${quoted(script)} wait ${quoted(bell)} ${seq}\nWhen it ends, call collect with your latest cursor; collect gives the next command to run.`;

type Caller = { readonly thread: string; readonly program: string | undefined };
type Bound = { readonly root: string; readonly parts: HostParts; readonly doorbell: Doorbell };

const systemAfter = (ms: number, run: () => void) => {
  const timer = setTimeout(run, ms);
  return () => clearTimeout(timer);
};

const askIdsOf = (tool: string, args: unknown): string[] => {
  const given = typeof args === "object" && args !== null ? (args as Record<string, unknown>) : {};
  if (tool === "ask") return typeof given.askId === "string" ? [given.askId] : [];
  if (tool !== "collect" || !Array.isArray(given.asks)) return [];
  return given.asks.flatMap((ask: { askId?: unknown } | null) =>
    typeof ask?.askId === "string" ? [ask.askId] : [],
  );
};

export const createAgentHost = (options: AgentHostOptions): AgentHost & { close: () => void } => {
  const { bind, startScript, report, now = Date.now, after = systemAfter } = options;
  const callers = new Map<string, Caller>();
  let kind: HostKind | undefined;
  let binding: Promise<Bound> | undefined;
  let bound: Bound | undefined;

  const ringWith = (parts: HostParts) => (askId: string, seq: number) => {
    if (kind === "antigravity") {
      try {
        parts.bells.ring(askId, seq);
      } catch (error) {
        report(error);
      }
      return;
    }
    const caller = callers.get(askId);
    if (caller === undefined) return;
    parts.queue(caller.thread, caller.program, codexMessage(askId)).catch(report);
  };

  const compose = async (root: string): Promise<Bound> => {
    const parts = await bind(root);
    const doorbell = createDoorbell({
      core: parts.core,
      ring: ringWith(parts),
      repeats: kind === "antigravity",
      now,
      after,
    });
    // An ask the agent closed leaves no news: its waiting command ends.
    parts.core.subscribe((event) => {
      if (event.type === "closed" && openAsk(parts, event.askId)?.unreceived.length === 0) {
        parts.bells.remove(event.askId);
      }
    });
    bound = { root, parts, doorbell };
    return bound;
  };

  const begin = async (call: HostCall): Promise<HostStart> => {
    const host = hostOf(call.clientName);
    if (host === undefined) return { kind: "ready" };
    kind = host;
    const known = binding === undefined ? undefined : await binding;
    let root = host === "codex" ? codexFolder(call.meta) : known?.root;
    if (host === "antigravity" && known === undefined) {
      if (call.roots === undefined) return { kind: "needs-roots" };
      root = rootFolder(call.roots);
    }
    if (root === undefined) return { kind: "refused", text: NO_PROJECT };
    binding ??= compose(root);
    const { root: held } = await binding;
    return held === root ? { kind: "ready" } : { kind: "refused", text: otherProject(held) };
  };

  // What an ask needs to be rung, and what its agent is told, after a call that went well.
  const finish = (call: HostCall): string[] => {
    if (bound === undefined || kind === undefined) return [];
    const { parts, doorbell } = bound;
    return askIdsOf(call.tool, call.args).flatMap((askId) => {
      const ask = openAsk(parts, askId);
      if (ask === undefined || ask.state === "closed" || ask.state === "discarded") return [];
      if (kind === "codex") {
        const thread = codexThread(call.meta);
        if (call.tool !== "ask" || thread === undefined) return [];
        callers.set(askId, { thread, program: codexProgram(call.meta) });
        doorbell.watch(askId);
        return [CODEX_WAKES];
      }
      const seq = receivedSeq(parts.core, askId);
      if (startScript === undefined || seq === undefined) return [];
      try {
        if (call.tool === "ask") parts.bells.ring(askId, seq);
      } catch (error) {
        report(error);
        return [];
      }
      doorbell.watch(askId);
      return [waitInstruction(startScript, parts.bells.pathOf(askId), askId, seq)];
    });
  };

  return {
    begin,
    finish,
    wakes: () => bound !== undefined,
    close: () => {
      bound?.doorbell.close();
      bound?.parts.bells.close();
    },
  };
};

const openAsk = (parts: HostParts, askId: string) =>
  parts.core.overview().find((ask) => ask.askId === askId);
