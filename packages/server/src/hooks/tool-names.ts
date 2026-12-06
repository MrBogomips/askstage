// Askstage's tool names as Claude Code gives them to hooks (Consistency Conventions, MCP names):
// `mcp__plugin_askstage_askstage__<tool>` from the plugin, and `mcp__askstage__<tool>` from an MCP
// configuration that names the server `askstage`.

/** The two prefixes of Askstage's full tool names. */
export const ASKSTAGE_TOOL_PREFIXES = [
  "mcp__plugin_askstage_askstage__",
  "mcp__askstage__",
] as const;

/** The tool Claude Code asks the user with, which the asking rule may send to Askstage. */
export const ASK_USER_QUESTION = "AskUserQuestion";

/** The Askstage tool a full name names, such as `ask`; undefined for any other tool. */
export const askstageTool = (toolName: unknown): string | undefined => {
  if (typeof toolName !== "string") return undefined;
  for (const prefix of ASKSTAGE_TOOL_PREFIXES) {
    if (toolName.startsWith(prefix) && toolName.length > prefix.length) {
      return toolName.slice(prefix.length);
    }
  }
  return undefined;
};
