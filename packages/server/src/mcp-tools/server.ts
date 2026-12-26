// The MCP server of the session process: `ask`, `update`, `collect` and `fetch`, in the contract's
// order, as the contract's copy of the approved definitions, with the approved server instructions
// whole. Building it has no side effect: `server/discover`, `initialize` and `tools/list` touch
// nothing.

import {
  CLAUDE_CODE_CLIENT_NAME,
  SERVER_INSTRUCTIONS,
  TOOL_DEFINITIONS,
  type ToolDefinition,
} from "@askstage/contract";
import { inputRequired, Server, type Tool } from "@modelcontextprotocol/server";
import { failure } from "./diagnostics.ts";
import type { CallContext, HostCall, ToolCore, ToolDeps } from "./ports.ts";
import { errorResult, type ToolResult } from "./results.ts";

/** The server's name and the plugin's, which make the full tool names. */
export const SERVER_NAME = "askstage";
const FULL_NAME_PREFIX = `mcp__plugin_${SERVER_NAME}_${SERVER_NAME}__`;
const DEFINITION_MAX_CHARS = 4_096;
const FULL_NAME_MAX_CHARS = 128;

export type ToolHandler = (
  deps: ToolDeps,
  args: unknown,
  context: CallContext,
) => Promise<ToolResult>;

/**
 * The limits on what the tool list loads into every session: each
 * description and the instructions within 4,096 characters, each full tool name within 128.
 */
export const listingProblems = (
  definitions: readonly ToolDefinition[],
  instructions: string,
): string[] => {
  const problems: string[] = [];
  const over = (what: string, length: number, max: number) => {
    if (length > max) problems.push(`${what} ${length} characters, more than ${max}`);
  };
  for (const { name, description } of definitions) {
    over(`the description of ${name} has`, description.length, DEFINITION_MAX_CHARS);
    const full = `${FULL_NAME_PREFIX}${name}`;
    over(`the full name ${full} has`, full.length, FULL_NAME_MAX_CHARS);
  }
  over("the server instructions have", instructions.length, DEFINITION_MAX_CHARS);
  return problems;
};

// "ask, update, collect and fetch": the listed names in order, the last after "and".
const listed = (names: readonly string[]): string =>
  names.length < 2 ? (names[0] ?? "") : `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`;

const TOOL_NAMES = listed(TOOL_DEFINITIONS.map(({ name }) => name));

// Codex tells the session's working folder with each call only to a server that declares this.
const HOST_CAPABILITIES = { "codex/sandbox-state-meta": {} };

/** Where Claude Code names a call's tool use in its `_meta` (spike criterion 14). */
const TOOL_USE_ID_KEY = "claudecode/toolUseId";
/** The longest tool use ID an agent record carries (the local API's records schema). */
const TOOL_USE_ID_MAX_CHARS = 256;
/** The per-request envelope's client information (protocol revision 2026-07-28). */
const CLIENT_INFO_KEY = "io.modelcontextprotocol/clientInfo";
const CLIENT_CAPABILITIES_KEY = "io.modelcontextprotocol/clientCapabilities";

type RequestContext = {
  mcpReq: {
    signal: AbortSignal;
    _meta?: Readonly<Record<string, unknown>>;
    /** The per-request envelope's keys, lifted out of `_meta` by the SDK. */
    envelope?: unknown;
    /** The client's answers to what a previous round of this call asked it. */
    inputResponses?: Record<string, unknown>;
    notify: (notification: { method: string; params: Record<string, unknown> }) => Promise<void>;
  };
};

const isRecord = (value: unknown): value is Readonly<Record<string, unknown>> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const toolUseIdOf = (meta: Readonly<Record<string, unknown>> | undefined): string | undefined => {
  const id = meta?.[TOOL_USE_ID_KEY];
  return typeof id === "string" && id !== "" && id.length <= TOOL_USE_ID_MAX_CHARS ? id : undefined;
};

const contextOf = (ctx: RequestContext): CallContext => {
  const { signal, _meta: meta } = ctx.mcpReq;
  const toolUseId = toolUseIdOf(meta);
  const base: CallContext = toolUseId === undefined ? { signal } : { signal, toolUseId };
  const token = meta?.progressToken;
  if (typeof token !== "string" && typeof token !== "number") return base;
  return {
    ...base,
    progress: (progress, message) =>
      ctx.mcpReq.notify({
        method: "notifications/progress",
        params: { progressToken: token, progress, message },
      }),
  };
};

/**
 * Hands ask-core the Claude Code version the client information names: the per-request
 * envelope's, else the one `initialize` gave. A client of another name sets none.
 */
const noteClient = (core: ToolCore, client: unknown): void => {
  if (!isRecord(client) || client.name !== CLAUDE_CODE_CLIENT_NAME) return;
  if (typeof client.version === "string") core.setClientVersion("client-info", client.version);
};

const clientOf = (server: Server, ctx: RequestContext): unknown => {
  const envelope = isRecord(ctx.mcpReq.envelope) ? ctx.mcpReq.envelope : undefined;
  return envelope?.[CLIENT_INFO_KEY] ?? server.getClientVersion();
};

const capabilitiesOf = (server: Server, ctx: RequestContext) => {
  const envelope = isRecord(ctx.mcpReq.envelope) ? ctx.mcpReq.envelope : undefined;
  const told = envelope?.[CLIENT_CAPABILITIES_KEY] ?? server.getClientCapabilities();
  return isRecord(told) ? told : undefined;
};

/** The key of the workspace folders among what a call asks the client. */
const ROOTS = "roots";

/** The tool server, whose `tools/call` dispatches by name to these handlers. */
export const createToolServer = (
  given: ToolDeps,
  handlers: Readonly<Record<string, ToolHandler>>,
  version = "0.0.0",
): Server => {
  const server = new Server(
    { name: SERVER_NAME, version },
    {
      capabilities: {
        tools: {},
        ...(given.host === undefined ? {} : { experimental: HOST_CAPABILITIES }),
      },
      instructions: SERVER_INSTRUCTIONS,
    },
  );
  // The approved JSON, whose input schemas are objects with JSON values; the contract's tests check
  // them against the tool definitions, so the SDK's narrower type holds.
  const tools = TOOL_DEFINITIONS.map((definition) => ({ ...definition })) as unknown as Tool[];
  server.setRequestHandler("tools/list", async () => ({ tools }));
  server.setRequestHandler("tools/call", async (request, ctx) => {
    const { name, arguments: args } = request.params;
    const client = clientOf(server, ctx);
    const hostCall: HostCall = {
      tool: name,
      args,
      clientName: isRecord(client) ? client.name : undefined,
      meta: ctx.mcpReq._meta,
      roots: ctx.mcpReq.inputResponses?.[ROOTS],
      hasRoots: capabilitiesOf(server, ctx)?.roots !== undefined,
    };
    // The first call of such a host from a project composes the project's own core.
    const start = await given.host?.begin(hostCall);
    if (start?.kind === "needs-roots") {
      return inputRequired({ inputRequests: { [ROOTS]: inputRequired.listRoots() } });
    }
    if (start?.kind === "refused") {
      return server.projectCallToolResult(errorResult(start.text), undefined);
    }
    const project = start?.project;
    const deps =
      project === undefined ? given : { ...given, ...project.deps, woken: project.woken };
    noteClient(deps.core, client);
    const handler = Object.hasOwn(handlers, name) ? handlers[name] : undefined;
    const context = contextOf(ctx);
    let result: ToolResult;
    if (handler === undefined) {
      result = errorResult(
        `AskStage has no tool ${JSON.stringify(name.slice(0, 64))}: it lists ${TOOL_NAMES}.`,
      );
    } else {
      try {
        result = await handler(deps, args, context);
      } catch (error) {
        // `name` is one of the listed tools here, so it is AskStage's own text.
        deps.diagnostics.write(failure(`${name} failed`, error));
        result = errorResult(`AskStage's ${name} failed inside. Send the call again.`);
      }
    }
    // A notice for the agent, such as a replayed launch link, rides on the next result of a call
    // its agent makes, whatever the tool, as a text block of its own after the result's. The core
    // knows the call's agent by the `tool_use_id` the handler bound.
    const told = result.isError === true ? [] : (project?.finish() ?? []);
    const notices = [...(deps.core.takeNotices?.(context.toolUseId) ?? []), ...told].map(
      (text) => ({ type: "text" as const, text }),
    );
    return server.projectCallToolResult(
      { ...result, content: [...result.content, ...notices] },
      undefined,
    );
  });
  return server;
};
