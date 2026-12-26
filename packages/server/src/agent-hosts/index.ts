// AskStage in Codex and Antigravity: the project's folder and the waking of an idle agent, which in
// Claude Code come from `CLAUDE_PROJECT_DIR` and the mod. The first call tells the folder, and the
// project is composed over it (`bind`); an ask remembers who made it, and the doorbell rings there.
// Codex's background server runs one session process for all its sessions, whatever their folders:
// each folder has a core of its own.

import type { AskCore } from "../core/index.ts";
import type { AgentHost, HostCall, HostProject, HostStart } from "../mcp-tools/index.ts";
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

/** What the session gives once it is composed over a project's folder. */
export type HostParts = {
  readonly deps: HostProject["deps"];
  readonly core: Pick<AskCore, "subscribe" | "overview" | "discardAll">;
  readonly queue: QueueMessage;
  readonly bells: BellFiles;
  readonly close: () => Promise<void>;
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
type Bound = {
  readonly parts: HostParts;
  readonly doorbell: Doorbell;
  /** Who made each ask: where Codex's bell rings. */
  readonly callers: Map<string, Caller>;
};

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

export const createAgentHost = (
  options: AgentHostOptions,
): AgentHost & { close: () => Promise<void> } => {
  const { bind, startScript, report, now = Date.now, after = systemAfter } = options;
  const projects = new Map<string, Promise<Bound>>();
  const bound: Bound[] = [];

  const ringer = (kind: HostKind, parts: HostParts, callers: Bound["callers"]) =>
    kind === "antigravity"
      ? (askId: string, seq: number) => {
          try {
            parts.bells.ring(askId, seq);
          } catch (error) {
            report(error);
          }
        }
      : (askId: string) => {
          const caller = callers.get(askId);
          if (caller === undefined) return;
          parts.queue(caller.thread, caller.program, codexMessage(askId)).catch(report);
        };

  const compose = async (kind: HostKind, root: string): Promise<Bound> => {
    const parts = await bind(root);
    const callers: Bound["callers"] = new Map();
    const doorbell = createDoorbell({
      core: parts.core,
      ring: ringer(kind, parts, callers),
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
    const made = { parts, doorbell, callers };
    bound.push(made);
    return made;
  };

  const projectOf = (kind: HostKind, root: string): Promise<Bound> => {
    const known = projects.get(root);
    if (known !== undefined) return known;
    const made = compose(kind, root);
    projects.set(root, made);
    // A folder that could not be composed is tried again by the next call.
    made.catch(() => projects.delete(root));
    return made;
  };

  const told = (kind: HostKind, { parts, doorbell, callers }: Bound, call: HostCall): string[] =>
    askIdsOf(call.tool, call.args).flatMap((askId) => {
      const ask = openAsk(parts, askId);
      if (ask === undefined || ask.state === "closed" || ask.state === "discarded") {
        if (ask?.unreceived.length === 0) parts.bells.remove(askId);
        return [];
      }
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
        // Also at a collect, when the bell could not be written before.
        if (!parts.bells.has(askId)) parts.bells.ring(askId, seq);
      } catch (error) {
        report(error);
        return [];
      }
      doorbell.watch(askId);
      return [waitInstruction(startScript, parts.bells.pathOf(askId), askId, seq)];
    });

  // Antigravity runs a session process for each session, opened on one workspace: once is enough.
  let workspace: string | undefined;
  const begin = async (call: HostCall): Promise<HostStart> => {
    const kind = hostOf(call.clientName);
    if (kind === undefined) return { kind: "ready" };
    if (kind === "antigravity" && workspace === undefined) {
      if (call.roots === undefined && call.hasRoots) return { kind: "needs-roots" };
      workspace = rootFolder(call.roots);
    }
    const root = kind === "codex" ? codexFolder(call.meta) : workspace;
    if (root === undefined) return { kind: "refused", text: NO_PROJECT };
    const project = await projectOf(kind, root);
    return {
      kind: "ready",
      project: {
        deps: project.parts.deps,
        woken: kind === "codex" ? codexThread(call.meta) !== undefined : startScript !== undefined,
        finish: () => told(kind, project, call),
      },
    };
  };

  return {
    begin,
    discardAll: () =>
      bound.reduce((count, { parts }) => count + parts.core.discardAll("session-exit"), 0),
    close: async () => {
      for (const { doorbell, parts } of bound) {
        doorbell.close();
        parts.bells.close();
      }
      await Promise.all(bound.map(({ parts }) => parts.close()));
    },
  };
};

const openAsk = (parts: HostParts, askId: string) =>
  parts.core.overview().find((ask) => ask.askId === askId);
