// The output format: the events of an ask's log, which `collect`, `fetch` and push delivery carry.

import type { About } from "../../page/about.ts";
import type { SchemaSet } from "../../versions.ts";
import type { Json } from "../input/index.ts";
import about from "./about.json" with { type: "json" };
import answerEvent from "./answer-event.json" with { type: "json" };
import askState from "./ask-state.json" with { type: "json" };
import chatEvent from "./chat-event.json" with { type: "json" };
import closedEvent from "./closed-event.json" with { type: "json" };
import cursor from "./cursor.json" with { type: "json" };
import declinedEvent from "./declined-event.json" with { type: "json" };
import discardedEvent from "./discarded-event.json" with { type: "json" };
import epoch from "./epoch.json" with { type: "json" };
import event from "./event.json" with { type: "json" };
import noteEvent from "./note-event.json" with { type: "json" };
import postponedEvent from "./postponed-event.json" with { type: "json" };
import questionState from "./question-state.json" with { type: "json" };
import time from "./time.json" with { type: "json" };
import unavailableReason from "./unavailable-reason.json" with { type: "json" };

// 1.1: the chat event's optional `about` (Issue #197). 1.2: the event `note` (Issue #231).
export const OUTPUT_FORMAT_VERSION = "1.2";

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
    questionState,
    unavailableReason,
    about,
    answerEvent,
    declinedEvent,
    postponedEvent,
    chatEvent,
    noteEvent,
    closedEvent,
    discardedEvent,
    event,
  ],
};

export type AskState = "waiting" | "partly-answered" | "answered" | "closed" | "discarded";
export type QuestionState = "open" | "answered" | "declined" | "postponed";
export type UnavailableReason = "remote-host" | "container" | "ci" | "no-browser";
export type DiscardReason = "session-exit" | "board-closed";
/** Why an ask closed: the user or the agent closed it, or its owner, a subagent, finished. */
export type ClosedReason = "user" | "agent" | "agent-finished";

/** What every event the user's act appends carries. */
type UserActEvent = {
  readonly cursor: string;
  readonly who: string;
  readonly when: string;
};

/** The page revision that produced an answer. */
export type PageRef = { readonly file: string; readonly rev: number };

/** Where an answer came from: a page's script, the shell's plain form, or the agent's record. */
export type AnswerSource = "page" | "plain" | "terminal";

export type AnswerEvent = UserActEvent & {
  readonly type: "answer";
  readonly questionId: string;
  readonly value: Json;
  readonly summary: string;
  readonly source: "page" | "plain";
  readonly page?: PageRef;
};
export type DeclinedEvent = UserActEvent & {
  readonly type: "declined";
  readonly questionId: string;
  readonly reason?: string;
};
export type PostponedEvent = UserActEvent & {
  readonly type: "postponed";
  readonly questionId: string;
};
export type ChatEvent = UserActEvent & {
  readonly type: "chat";
  readonly text: string;
  readonly questionId?: string;
  readonly change?: true;
  /** From 1.1: the file the message is about, as the user chose it (Issue #197). */
  readonly about?: About;
};
/**
 * From 1.2: the note the user sent with a Send, after that Send's answers. `questionIds` are the
 * questions the Send answered, in the order sent.
 */
export type NoteEvent = UserActEvent & {
  readonly type: "note";
  readonly text: string;
  readonly questionIds: readonly string[];
};
/** The user closed the ask: the open and postponed questions return as not answered. */
export type UserClosedEvent = UserActEvent & {
  readonly type: "closed";
  readonly by: "user";
  readonly unanswered: readonly string[];
};
/** The owner, a subagent, finished. */
export type FinishedEvent = {
  readonly cursor: string;
  readonly type: "closed";
  readonly reason: "agent-finished";
};
export type ClosedEvent = UserClosedEvent | FinishedEvent;
export type DiscardedEvent = {
  readonly cursor: string;
  readonly type: "discarded";
  readonly reason: DiscardReason;
};

/** An event the user's act appends. */
export type UserEvent =
  | AnswerEvent
  | DeclinedEvent
  | PostponedEvent
  | ChatEvent
  | NoteEvent
  | UserClosedEvent;

export type OutputEvent = UserEvent | FinishedEvent | DiscardedEvent;
