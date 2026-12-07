// The board protocol between the shell and `board-host`, over the board's WebSocket. Push
// delivery's presence, origin and agent messages join it from `push/`. Every request of the shell
// carries an `id`, which `done`, `issued` or `refused` names.

import type { PlainQuestion } from "../../page/plain.ts";
import type { SchemaSet } from "../../versions.ts";
import type { Json } from "../input/index.ts";
import type {
  AnswerSource,
  AskState,
  DiscardReason,
  PageRef,
  QuestionState,
} from "../output/index.ts";
import board from "./board.json" with { type: "json" };
import chat from "./chat.json" with { type: "json" };
import close from "./close.json" with { type: "json" };
import closed from "./closed.json" with { type: "json" };
import connect from "./connect.json" with { type: "json" };
import decline from "./decline.json" with { type: "json" };
import discarded from "./discarded.json" with { type: "json" };
import done from "./done.json" with { type: "json" };
import draft from "./draft.json" with { type: "json" };
import issued from "./issued.json" with { type: "json" };
import moved from "./moved.json" with { type: "json" };
import postpone from "./postpone.json" with { type: "json" };
import refused from "./refused.json" with { type: "json" };
import send from "./send.json" with { type: "json" };
import state from "./state.json" with { type: "json" };
import ticket from "./ticket.json" with { type: "json" };
import version from "./version.json" with { type: "json" };

export const BOARD_PROTOCOL_VERSION = "1.1";

/** The latest chat messages a `state` message carries. */
export const THREAD_WINDOW = 50;

export const boardProtocol: SchemaSet = {
  name: "board-protocol",
  title: "board protocol",
  owner: "board-host",
  version: BOARD_PROTOCOL_VERSION,
  schemas: [
    version,
    connect,
    ticket,
    draft,
    send,
    postpone,
    decline,
    chat,
    close,
    board,
    state,
    issued,
    done,
    refused,
    closed,
    discarded,
    moved,
  ],
};

/** The `$id` of each message's schema, by direction and type. */
export const BOARD_PROTOCOL_MESSAGES = {
  toHost: {
    connect: "urn:askstage:board-protocol:connect",
    ticket: "urn:askstage:board-protocol:ticket",
    draft: "urn:askstage:board-protocol:draft",
    send: "urn:askstage:board-protocol:send",
    postpone: "urn:askstage:board-protocol:postpone",
    decline: "urn:askstage:board-protocol:decline",
    chat: "urn:askstage:board-protocol:chat",
    close: "urn:askstage:board-protocol:close",
  },
  toPage: {
    board: "urn:askstage:board-protocol:board",
    state: "urn:askstage:board-protocol:state",
    issued: "urn:askstage:board-protocol:issued",
    done: "urn:askstage:board-protocol:done",
    refused: "urn:askstage:board-protocol:refused",
    closed: "urn:askstage:board-protocol:closed",
    discarded: "urn:askstage:board-protocol:discarded",
    moved: "urn:askstage:board-protocol:moved",
  },
} as const;

export type BoardMessageDirection = keyof typeof BOARD_PROTOCOL_MESSAGES;

type Versioned = { readonly version: string };
type Request = Versioned & { readonly id: number };

export type ConnectMessage = Versioned & { readonly type: "connect"; readonly token: string };
export type TicketRequest = Request & { readonly type: "ticket"; readonly file: string };
export type DraftRequest = Request & {
  readonly type: "draft";
  readonly questionId: string;
  readonly wording: number;
  readonly page?: PageRef;
  readonly value: Json;
  readonly summary?: string;
};
export type SendRequest = Request & {
  readonly type: "send";
  readonly answers: readonly { readonly questionId: string; readonly draft: number }[];
};
export type PostponeRequest = Request & { readonly type: "postpone"; readonly questionId: string };
export type DeclineRequest = Request & {
  readonly type: "decline";
  readonly questionId: string;
  readonly reason?: string;
};
export type ChatRequest = Request & {
  readonly type: "chat";
  readonly text: string;
  readonly questionId?: string;
  readonly change?: true;
};
export type CloseRequest = Request & { readonly type: "close" };

/** A request of the shell, after `connect`. */
export type ShellRequest =
  | TicketRequest
  | DraftRequest
  | SendRequest
  | PostponeRequest
  | DeclineRequest
  | ChatRequest
  | CloseRequest;

export type PageMessage = ConnectMessage | ShellRequest;

/** A question as the shell shows it: its declaration at its wording. */
export type BoardQuestion = {
  readonly id: string;
  readonly wording: number;
  readonly title: string;
  readonly topic?: string;
  readonly plain?: PlainQuestion;
};

/** A page as the shell shows it. */
export type BoardPage = PageRef & { readonly questions: readonly string[] };

/** The ask's declaration as the shell shows it. */
export type BoardDocument = {
  readonly askId: string;
  readonly title: string;
  readonly agentName: string;
  readonly questions: readonly BoardQuestion[];
  readonly pages: readonly BoardPage[];
};

export type BoardMessage = Versioned & { readonly type: "board"; readonly document: BoardDocument };

/** An answer the session holds for a question: sent by the user, or recorded by the agent. */
export type HeldAnswer = {
  readonly value: Json;
  readonly summary: string;
  readonly source: AnswerSource;
  readonly page?: PageRef;
  /** Whether the agent has received it. */
  readonly delivered: boolean;
};

/** A draft as the shell shows it: `number` is what Send names. */
export type ShownDraft = {
  readonly number: number;
  readonly value: Json;
  readonly summary: string;
  readonly source: "page" | "plain";
  readonly page?: PageRef;
  /** Made by an earlier revision of its page. */
  readonly outdated?: true;
};

export type QuestionStatusView = {
  readonly id: string;
  readonly status: QuestionState;
  readonly answer?: HeldAnswer;
  readonly draft?: ShownDraft;
  readonly declined?: { readonly reason?: string };
};

export type ThreadEntry = {
  readonly from: "user" | "agent";
  readonly text: string;
  readonly when: string;
  readonly questionId?: string;
  readonly change?: true;
  /** A user's message: the cursor of its event. */
  readonly cursor?: string;
  /** An agent's reply: the cursor of the message it answers. */
  readonly to?: string;
  /** A user's message: whether the agent has received it. */
  readonly read?: boolean;
  /** The agent's reason for closing. */
  readonly closing?: true;
};

export type ClosedBy = "user" | "agent" | "askstage";

export type BoardClosing = {
  readonly by: ClosedBy;
  readonly reason?: string;
  /** How many drafts the closing discarded. */
  readonly discardedDrafts: number;
};

export type StateMessage = Versioned & {
  readonly type: "state";
  readonly state: AskState;
  readonly questions: readonly QuestionStatusView[];
  readonly thread: readonly ThreadEntry[];
  readonly activity: string;
  /** The agent's latest drafted Issue (added in 1.1). */
  readonly feedback?: BoardFeedback;
  readonly closed?: BoardClosing;
};

/** The agent's drafted Issue as the feedback dialog opens it. */
export type BoardFeedback = {
  /** Goes up with each draft of the ask: a dialog shows a revision once. */
  readonly rev: number;
  readonly kind: "bug" | "feedback";
  /** With its `[bug]` or `[feedback]` prefix. */
  readonly title: string;
  /** In the fixed format, Session and Pictures included. */
  readonly body: string;
};

export type IssuedMessage = Versioned & {
  readonly type: "issued";
  readonly id: number;
  readonly file: string;
  readonly rev: number;
  readonly path: string;
};

export type DoneMessage = Versioned & {
  readonly type: "done";
  readonly id: number;
  readonly sent?: readonly string[];
};

/** Why the session refused a message of the shell. */
export type RefusalReason =
  | "token"
  | "version"
  | "schema"
  | "unknown-question"
  | "unknown-page"
  | "locked"
  | "closed"
  | "outdated-question"
  | "outdated-page"
  | "summary"
  | "not-json"
  | "too-deep"
  | "too-large"
  | "value"
  | "no-draft"
  | "stale"
  | "repeated"
  | "text"
  | "reason"
  | "change-needs-question"
  | "too-many-tickets";

export type RefusedMessage = Versioned & {
  readonly type: "refused";
  readonly id?: number;
  readonly reason: RefusalReason;
  readonly detail: string;
};

export type ClosedMessage = Versioned & {
  readonly type: "closed";
  readonly by: ClosedBy;
  readonly reason?: string;
};
export type DiscardedMessage = Versioned & {
  readonly type: "discarded";
  readonly reason: DiscardReason;
};
export type MovedMessage = Versioned & { readonly type: "moved" };

export type HostMessage =
  | BoardMessage
  | StateMessage
  | IssuedMessage
  | DoneMessage
  | RefusedMessage
  | ClosedMessage
  | DiscardedMessage
  | MovedMessage;
