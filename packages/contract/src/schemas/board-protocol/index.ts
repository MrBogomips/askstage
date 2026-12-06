// The board protocol between the board page and `board-host`, over the board's WebSocket. Push
// delivery's presence, origin and agent messages join it from `push/`.

import type { SchemaSet } from "../../versions.ts";
import type { Item, Json } from "../input/index.ts";
import type {
  AnswerEvent,
  AskState,
  ClosedReason,
  DeclinedEvent,
  DiscardReason,
  ItemState,
} from "../output/index.ts";
import act from "./act.json" with { type: "json" };
import answer from "./answer.json" with { type: "json" };
import board from "./board.json" with { type: "json" };
import closed from "./closed.json" with { type: "json" };
import connect from "./connect.json" with { type: "json" };
import discarded from "./discarded.json" with { type: "json" };
import moved from "./moved.json" with { type: "json" };
import refused from "./refused.json" with { type: "json" };
import state from "./state.json" with { type: "json" };
import version from "./version.json" with { type: "json" };

export const BOARD_PROTOCOL_VERSION = "1.0";

export const boardProtocol: SchemaSet = {
  name: "board-protocol",
  title: "board protocol",
  owner: "board-host",
  version: BOARD_PROTOCOL_VERSION,
  schemas: [version, connect, answer, act, board, state, refused, closed, discarded, moved],
};

/** The `$id` of each message's schema, by direction and type. */
export const BOARD_PROTOCOL_MESSAGES = {
  toHost: {
    connect: "urn:askstage:board-protocol:connect",
    answer: "urn:askstage:board-protocol:answer",
    act: "urn:askstage:board-protocol:act",
  },
  toPage: {
    board: "urn:askstage:board-protocol:board",
    state: "urn:askstage:board-protocol:state",
    refused: "urn:askstage:board-protocol:refused",
    closed: "urn:askstage:board-protocol:closed",
    discarded: "urn:askstage:board-protocol:discarded",
    moved: "urn:askstage:board-protocol:moved",
  },
} as const;

export type BoardMessageDirection = keyof typeof BOARD_PROTOCOL_MESSAGES;

type Versioned = { readonly version: string };

export type ConnectMessage = Versioned & { readonly type: "connect"; readonly token: string };

export type AnswerCommand = Versioned & {
  readonly type: "answer";
  readonly itemId: string;
  readonly rev: number;
  readonly value: Json;
  readonly summary?: string;
};

export type ActKind = "decline" | "postpone" | "follow-up";

export type ActCommand = Versioned & {
  readonly type: "act";
  readonly act: ActKind;
  readonly itemId: string;
  readonly rev: number;
  readonly text?: string;
};

export type PageMessage = ConnectMessage | AnswerCommand | ActCommand;

/** The ask as the board shows it. */
export type BoardDocument = {
  readonly askId: string;
  readonly title: string;
  readonly items: readonly { readonly rev: number; readonly content: Item }[];
};

export type BoardMessage = Versioned & { readonly type: "board"; readonly document: BoardDocument };

/** An agent's reply to a follow-up. */
export type ThreadReply = { readonly followUp: string; readonly text: string };

export type ItemStatus = {
  readonly itemId: string;
  readonly rev: number;
  readonly state: ItemState;
  readonly answer?: AnswerEvent | DeclinedEvent;
  /** Whether the agent has received `answer`. */
  readonly delivered?: boolean;
  readonly replies?: readonly ThreadReply[];
};

export type StateMessage = Versioned & {
  readonly type: "state";
  readonly state: AskState;
  readonly items: readonly ItemStatus[];
};

export type RefusalReason =
  | "token"
  | "version"
  | "schema"
  | "unknown-item"
  | "stale-rev"
  | "not-open"
  | "too-large";

export type RefusedMessage = Versioned & {
  readonly type: "refused";
  readonly reason: RefusalReason;
  readonly detail: string;
};

export type ClosedMessage = Versioned & { readonly type: "closed"; readonly reason: ClosedReason };
export type DiscardedMessage = Versioned & {
  readonly type: "discarded";
  readonly reason: DiscardReason;
};
export type MovedMessage = Versioned & { readonly type: "moved" };

export type HostMessage =
  | BoardMessage
  | StateMessage
  | RefusedMessage
  | ClosedMessage
  | DiscardedMessage
  | MovedMessage;
