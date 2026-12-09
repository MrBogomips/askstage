// The `update` tool: the agent's changes to an ask it sent, applied through ask-core in order, all
// or none. It returns at once, with no cursor, so the agent's cursor still covers every event it has
// not collected. A closed or discarded ask, and one this epoch does not hold, is a typed result,
// never an error.

import { RESULT_VERSIONS, type UpdateOutcomeResult, type UpdateResult } from "@askstage/contract";
import type { UpdateOutcome } from "../core/index.ts";
import { ownerCheck, uncheckedMark } from "./owner-refusal.ts";
import { errorResult, jsonResult, problemsResult, type ToolResult } from "./results.ts";
import type { ToolHandler } from "./server.ts";

const INVALID = "The update was not applied. Fix these problems and send it again:";

type Refused = Extract<UpdateOutcome, { kind: "refused" }>;

/**
 * A refusal as one line the agent acts on: the action's index and its question, or the check that
 * runs after every action, and why.
 */
export const refusalText = ({ index, questionId, detail }: Refused): string => {
  const where = index === undefined ? "after the actions" : `actions[${index}]`;
  const question = questionId === undefined ? "" : ` on "${questionId}"`;
  return `The update was refused and nothing was changed: ${where}${question}: ${detail}.`;
};

const resultOf = (
  epoch: string,
  outcome: UpdateOutcome,
  unchecked: { readonly unchecked?: true },
): ToolResult => {
  switch (outcome.kind) {
    case "invalid":
      return problemsResult(INVALID, outcome.problems);
    case "refused":
      return errorResult(refusalText(outcome));
    case "closed":
    case "discarded": {
      const typed: UpdateOutcomeResult = {
        versions: RESULT_VERSIONS,
        epoch,
        askId: outcome.askId,
        outcome: outcome.kind,
      };
      return jsonResult(typed);
    }
    default: {
      const result: UpdateResult = {
        versions: RESULT_VERSIONS,
        epoch,
        askId: outcome.askId,
        state: outcome.state,
        applied: outcome.applied,
        ...unchecked,
      };
      return jsonResult(result);
    }
  }
};

/**
 * `update`: only the owner's call goes on; ask-core validates the request with the contract, then
 * applies it.
 */
export const handleUpdate: ToolHandler = async ({ core }, args, context) => {
  const refused = await ownerCheck(core, "update", args, context);
  if (refused !== undefined) return refused;
  // A page written a moment ago is waited for here, without stopping the process; the update itself
  // is then applied in one synchronous step.
  const pages = await core.readyPages?.(args ?? {});
  const outcome = core.update(args ?? {}, pages);
  return resultOf(
    core.epoch,
    outcome,
    "askId" in outcome ? uncheckedMark(core, outcome.askId) : {},
  );
};
