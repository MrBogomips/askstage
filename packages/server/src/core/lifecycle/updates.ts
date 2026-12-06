// The agent's `update`: every action applied in order to a copy of the items, all or none. It
// appends no event. A change or delete is refused while the item holds an answer or a decline the
// agent has not received, so the agent never overwrites what it has not read.

import type { AppliedAction, UpdateAction } from "@askstage/contract";
import type { ItemModel, ItemRefusal } from "./items.ts";
import type { EventLog } from "./log.ts";
import { itemStatus } from "./states.ts";

/** Which notifications an applied update owes the subscribers. */
export type UpdateEffects = {
  /** The board document changed: an item was added, changed or deleted. */
  readonly document: boolean;
  /** What the board's state shows changed: a delete or a reply. */
  readonly state: boolean;
  /** The update closes the ask. */
  readonly closed: boolean;
};

export type UpdateRefusal = {
  /** The index of the action that refused the whole update. */
  readonly index: number;
  readonly itemId?: string;
  readonly detail: string;
  /** The cursor of the unreceived answer that stops it, when there is one. */
  readonly cursor?: string;
};

export type AppliedUpdate =
  | {
      readonly ok: true;
      readonly applied: readonly AppliedAction[];
      readonly effects: UpdateEffects;
    }
  | ({ readonly ok: false } & UpdateRefusal);

export type UpdateContext = {
  readonly model: ItemModel;
  readonly log: EventLog;
  /** The ask's `received` watermark. */
  readonly received: number;
};

// The cursor of an answer or decline at the item's current revision the agent has not received.
const unreceivedAnswer = (
  { model, log, received }: UpdateContext,
  itemId: string,
): string | undefined => {
  const record = model.get(itemId);
  if (record === undefined) return undefined;
  const { entry } = itemStatus(record.rev, log.ofItem(itemId));
  if (entry === undefined || entry.event.type === "postponed" || entry.seq <= received)
    return undefined;
  return entry.event.cursor;
};

const unreadRefusal = (index: number, itemId: string, cursor: string): UpdateRefusal => ({
  index,
  itemId,
  cursor,
  detail: `the user answered "${itemId}" at cursor ${cursor}, which you have not collected; collect it first`,
});

// The follow-up a reply names must be one the user asked on that item.
const isFollowUpOf = (log: EventLog, itemId: string, cursor: string): boolean =>
  log.ofItem(itemId).some(({ event }) => event.type === "follow-up" && event.cursor === cursor);

type Step = { readonly applied: AppliedAction; readonly refusal?: ItemRefusal | UpdateRefusal };

const stepOf = (context: UpdateContext, action: UpdateAction, index: number): Step => {
  const { model, log } = context;
  switch (action.action) {
    case "add": {
      const refusal = model.add(action.item, action.after);
      return {
        applied: { action: "add", itemId: action.item.id, rev: 1 },
        ...(refusal && { refusal }),
      };
    }
    case "change": {
      const { id } = action.item;
      const cursor = unreceivedAnswer(context, id);
      if (cursor !== undefined)
        return { applied: { action: "change" }, refusal: unreadRefusal(index, id, cursor) };
      const refusal = model.change(action.item);
      const rev = model.get(id)?.rev;
      return {
        applied: { action: "change", itemId: id, ...(rev === undefined ? {} : { rev }) },
        ...(refusal && { refusal }),
      };
    }
    case "delete": {
      const { itemId } = action;
      const cursor = unreceivedAnswer(context, itemId);
      if (cursor !== undefined)
        return { applied: { action: "delete" }, refusal: unreadRefusal(index, itemId, cursor) };
      const refusal = model.delete(itemId);
      return { applied: { action: "delete", itemId }, ...(refusal && { refusal }) };
    }
    case "reply": {
      const { itemId, followUp, text } = action;
      if (model.get(itemId) !== undefined && !isFollowUpOf(log, itemId, followUp)) {
        return {
          applied: { action: "reply" },
          refusal: {
            detail: `${followUp} is not the cursor of a follow-up the user asked on "${itemId}"`,
          },
        };
      }
      const refusal = model.reply(itemId, { followUp, text });
      return { applied: { action: "reply", itemId }, ...(refusal && { refusal }) };
    }
    case "close":
      return { applied: { action: "close" } };
  }
};

const itemOf = (action: UpdateAction): string | undefined => {
  if (action.action === "add" || action.action === "change") return action.item.id;
  if (action.action === "delete" || action.action === "reply") return action.itemId;
  return undefined;
};

/** Applies the actions in order to `context.model`, a copy the caller keeps only on success. */
export const applyActions = (
  context: UpdateContext,
  actions: readonly UpdateAction[],
): AppliedUpdate => {
  const applied: AppliedAction[] = [];
  const effects = { document: false, state: false, closed: false };
  for (const [index, action] of actions.entries()) {
    if (effects.closed) {
      return { ok: false, index, detail: "no action may follow close in the same update" };
    }
    const step = stepOf(context, action, index);
    if (step.refusal !== undefined) {
      const itemId = itemOf(action);
      return { ok: false, index, ...(itemId === undefined ? {} : { itemId }), ...step.refusal };
    }
    applied.push(step.applied);
    if (action.action === "add" || action.action === "change" || action.action === "delete") {
      effects.document = true;
    }
    if (action.action === "delete" || action.action === "reply") effects.state = true;
    if (action.action === "close") effects.closed = true;
  }
  return { ok: true, applied, effects };
};
