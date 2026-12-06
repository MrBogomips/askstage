// The `fetch` tool: one item of an open or closed ask as ask-core holds it now, whole. An item and
// its answer are each bounded, so one result always holds them. It raises no `received`. A
// discarded ask, and one this epoch does not hold, is a typed result, never an error; so is an item
// the agent deleted, and an ID the ask never held.

import { type FetchOutcomeResult, type FetchResult, RESULT_VERSIONS } from "@askstage/contract";
import { validateFetchRequest } from "@askstage/contract/validate";
import type { FullValue } from "../core/index.ts";
import { ownerCheck, uncheckedMark } from "./owner-refusal.ts";
import { jsonResult, problemsResult, type ToolResult } from "./results.ts";
import type { ToolHandler } from "./server.ts";

const REFUSED = "The fetch request was refused. Fix these problems and send it again:";

const OUTCOMES = { discarded: "discarded", deleted: "deleted", missing: "unknown-item" } as const;

const resultOf = (
  epoch: string,
  value: FullValue,
  unchecked: { readonly unchecked?: true },
): ToolResult => {
  if (value.kind === "item") {
    const result: FetchResult = {
      versions: RESULT_VERSIONS,
      epoch,
      askId: value.askId,
      state: value.state,
      item: value.item,
      ...unchecked,
    };
    return jsonResult(result);
  }
  const typed: FetchOutcomeResult = {
    versions: RESULT_VERSIONS,
    epoch,
    askId: value.askId,
    outcome: OUTCOMES[value.kind],
    ...(value.kind === "discarded" ? {} : { itemId: value.itemId, ...unchecked }),
  };
  return jsonResult(typed);
};

/** `fetch`: validates the request, checks the owner, then returns the item whole. */
export const handleFetch: ToolHandler = async ({ core }, args, context) => {
  const checked = validateFetchRequest(args ?? {});
  if (!checked.ok) return problemsResult(REFUSED, checked.problems);
  const refused = await ownerCheck(core, "fetch", args, context);
  if (refused !== undefined) return refused;
  const { askId, itemId } = checked.value;
  return resultOf(core.epoch, core.fullValue(askId, itemId), uncheckedMark(core, askId));
};
