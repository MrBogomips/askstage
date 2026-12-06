// The output format: the events of an ask's log, which `collect`, `fetch` and push delivery carry.

import type { SchemaSet } from "../../versions.ts";
import type { Json } from "../input/index.ts";
import answerEvent from "./answer-event.json" with { type: "json" };
import askState from "./ask-state.json" with { type: "json" };
import closedEvent from "./closed-event.json" with { type: "json" };
import cursor from "./cursor.json" with { type: "json" };
import declinedEvent from "./declined-event.json" with { type: "json" };
import discardedEvent from "./discarded-event.json" with { type: "json" };
import epoch from "./epoch.json" with { type: "json" };
import event from "./event.json" with { type: "json" };
import followUpEvent from "./follow-up-event.json" with { type: "json" };
import itemState from "./item-state.json" with { type: "json" };
import postponedEvent from "./postponed-event.json" with { type: "json" };
import time from "./time.json" with { type: "json" };
import unavailableReason from "./unavailable-reason.json" with { type: "json" };

export const OUTPUT_FORMAT_VERSION = "1.0";

export const outputFormat: SchemaSet = {
  name: "output",
  title: "output format",
  owner: "contract",
  version: OUTPUT_FORMAT_VERSION,
  schemas: [
    epoch,
    cursor,
    time,
    askState,
    itemState,
    unavailableReason,
    answerEvent,
    declinedEvent,
    postponedEvent,
    followUpEvent,
    closedEvent,
    discardedEvent,
    event,
  ],
};

export type AskState = "waiting" | "partly-answered" | "answered" | "closed" | "discarded";
export type ItemState = "open" | "answered" | "declined" | "postponed";
export type UnavailableReason = "remote-host" | "container" | "ci" | "no-browser";
export type DiscardReason = "session-exit" | "board-closed";
/** Why an ask closed: the agent closed it, or its owner, a subagent, finished. */
export type ClosedReason = "agent" | "agent-finished";

/** What every event the user's act appends carries. */
type UserActEvent = {
  readonly cursor: string;
  readonly itemId: string;
  readonly rev: number;
  readonly who: string;
  readonly when: string;
};

export type AnswerEvent = UserActEvent & {
  readonly type: "answer";
  readonly value: Json;
  readonly summary?: string;
};
export type DeclinedEvent = UserActEvent & { readonly type: "declined"; readonly note?: string };
export type PostponedEvent = UserActEvent & { readonly type: "postponed" };
export type FollowUpEvent = UserActEvent & { readonly type: "follow-up"; readonly text: string };
export type ClosedEvent = {
  readonly cursor: string;
  readonly type: "closed";
  readonly reason: "agent-finished";
};
export type DiscardedEvent = {
  readonly cursor: string;
  readonly type: "discarded";
  readonly reason: DiscardReason;
};

/** An event the user's act on an item appends. */
export type ItemEvent = AnswerEvent | DeclinedEvent | PostponedEvent | FollowUpEvent;

export type OutputEvent = ItemEvent | ClosedEvent | DiscardedEvent;
