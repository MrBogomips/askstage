// The `ask` tool: validates through ask-core and returns at once, without waiting for
// the user: the board link and first cursor, `unavailable` when no board can be shown, or an error
// the agent must fix.

import {
  type AskResult,
  type AskUnavailableResult,
  RESULT_VERSIONS,
  type UnavailableReason,
  type Warning,
} from "@askstage/contract";
import { type AskOutcome, BoardSetupError, type CallIdentity } from "../core/index.ts";
import { failure } from "./diagnostics.ts";
import { ownerRefusalText } from "./owner-refusal.ts";
import type { CallContext } from "./ports.ts";
import { errorResult, jsonResult, problemsResult } from "./results.ts";
import type { ToolHandler } from "./server.ts";

/**
 * An ask that arrived with no agent record is unchecked, which means its session runs without
 * AskStage's hooks: its `ask` result says so. An ask bound to a record does not.
 */
export const NO_HOOKS_WARNING: Warning = {
  code: "no-hooks",
  message:
    "This session runs without AskStage's hooks: answers are not pushed to you, ownership is not checked and there is no stop guard. Collect this ask's answers with collect before you finish.",
};

const WHY: Readonly<Record<UnavailableReason, string>> = {
  "remote-host": "Claude Code runs on a remote host",
  container: "Claude Code runs in a container, where AskStage opens no board",
  ci: "Claude Code runs on a CI runner and BROWSER is not set",
  "no-browser": "no browser opener was found",
};

const DETAIL_MAX_CHARS = 200;

const unavailable = (
  epoch: string,
  outcome: Extract<AskOutcome, { kind: "unavailable" }>,
): AskUnavailableResult => ({
  versions: RESULT_VERSIONS,
  epoch,
  askId: outcome.askId,
  outcome: "unavailable",
  reason: outcome.reason,
  message: `No board can be shown: ${WHY[outcome.reason]} (${outcome.detail.slice(0, DETAIL_MAX_CHARS)}). Ask through AskUserQuestion instead; a subagent ends its turn and returns the question to its caller.`,
});

const FAILED_INSIDE =
  "AskStage failed inside and created nothing for this ask. Send it again, or ask through AskUserQuestion.";

// Resending cannot help: every ask fails the same way until AskStage is rebuilt or reinstalled.
const SETUP_FAILED =
  "AskStage cannot show boards: its installation is damaged, so nothing was created for this ask. Do not send it again: ask through AskUserQuestion, and tell the user to rebuild or reinstall AskStage.";

// The call as its agent record names it: its tool use, the tool and the ask ID
// the arguments give, read before ask-core validates them.
const identityOf = (args: unknown, context: CallContext): CallIdentity => {
  const askId =
    typeof args === "object" && args !== null ? (args as { askId?: unknown }).askId : undefined;
  const askIds = typeof askId === "string" ? [askId] : [];
  const { toolUseId } = context;
  return toolUseId === undefined ? { tool: "ask", askIds } : { toolUseId, tool: "ask", askIds };
};

export const handleAsk: ToolHandler = async (deps, args, context) => {
  const { core, diagnostics } = deps;
  let outcome: AskOutcome;
  try {
    outcome = await core.ask(args ?? {}, identityOf(args, context));
  } catch (error) {
    diagnostics.write(failure("ask failed", error));
    return errorResult(error instanceof BoardSetupError ? SETUP_FAILED : FAILED_INSIDE);
  }
  switch (outcome.kind) {
    case "invalid":
      return problemsResult(
        "The ask was not created. Fix these problems and send it again:",
        outcome.problems,
      );
    case "in-use":
      return errorResult(
        `The ask ID "${outcome.askId}" is in use in this session: give a new ask a new ID, or send the identical request again to get this ask's board.`,
      );
    case "unavailable":
      return jsonResult(unavailable(core.epoch, outcome));
    case "ending":
      return errorResult(
        "The session is ending: AskStage takes no new ask. Ask through AskUserQuestion instead.",
      );
    case "other-owner":
    case "no-record":
      return errorResult(ownerRefusalText(outcome.kind, outcome.askId, "ask"));
    case "unsupported-version":
      return errorResult(
        `AskStage needs Claude Code ${outcome.minimum} or later, and this session runs ${outcome.version}: nothing was created. Ask through AskUserQuestion instead, and tell the user to update Claude Code.`,
      );
    default: {
      // A host AskStage wakes by itself needs no hooks.
      const unhooked = core.ownerOf(outcome.ask.askId) === undefined && deps.host?.wakes() !== true;
      const result: AskResult = {
        versions: RESULT_VERSIONS,
        epoch: core.epoch,
        ...outcome.ask,
        ...(unhooked ? { warnings: [NO_HOOKS_WARNING] } : {}),
      };
      return jsonResult(result);
    }
  }
};
