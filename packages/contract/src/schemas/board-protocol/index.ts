// The board protocol between the shell and `board-host`, over the board's WebSocket. Push
// delivery's presence, origin and agent messages join it from `push/`. Every request of the shell
// carries an `id`, which `done`, `issued` or `refused` names.

import type { About, AboutRequest } from "../../page/about.ts";
import type { LinkKind } from "../../page/links.ts";
import type { PlainQuestion } from "../../page/plain.ts";
import type { PreferencePatch, Preferences } from "../../preferences.ts";
import type { AgentStatus } from "../../push/messages.ts";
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
import document from "./document.json" with { type: "json" };
import done from "./done.json" with { type: "json" };
import draft from "./draft.json" with { type: "json" };
import issued from "./issued.json" with { type: "json" };
import link from "./link.json" with { type: "json" };
import moved from "./moved.json" with { type: "json" };
import open from "./open.json" with { type: "json" };
import picture from "./picture.json" with { type: "json" };
import pictureMessage from "./picture-message.json" with { type: "json" };
import postpone from "./postpone.json" with { type: "json" };
import preferenceAdvance from "./preference-advance.json" with { type: "json" };
import preferenceAnimation from "./preference-animation.json" with { type: "json" };
import preferenceChatWidth from "./preference-chat-width.json" with { type: "json" };
import preferenceList from "./preference-list.json" with { type: "json" };
import preferenceMode from "./preference-mode.json" with { type: "json" };
import preferenceRailWidth from "./preference-rail-width.json" with { type: "json" };
import preferenceTheme from "./preference-theme.json" with { type: "json" };
import preferenceValues from "./preference-values.json" with { type: "json" };
import preferences from "./preferences.json" with { type: "json" };
import read from "./read.json" with { type: "json" };
import refused from "./refused.json" with { type: "json" };
import reveal from "./reveal.json" with { type: "json" };
import send from "./send.json" with { type: "json" };
import state from "./state.json" with { type: "json" };
import ticket from "./ticket.json" with { type: "json" };
import version from "./version.json" with { type: "json" };

// 1.1: the state's draft. 1.2: the preferences, the agent's status, `startedAt`, `invalid`. 1.3: the
// `advance` preference (Issue #91) and links (Issue #82): the board document's links, the requests
// `read` and `open`, the message `document` and the refusals of a link. 1.4: what a document names
// (Issue #124): `read` takes `via`, `document` names its `file`, the request `picture` and the message
// `picture`, and the refusals `link-not-named`, `link-target`, `link-picture` and `link-busy`. 1.5: showing
// a saved session picture (Issue #92): the request `reveal` and the refusals `unknown-picture` and
// `picture-missing`. 1.6: the opening state's optional `activation` (Issue #171). 1.7: the link kind `source` (Issue #163). 1.8: the chat
// request's optional `about` and the thread entries' `about` and `thread` (Issue #197). 1.9: the
// send request's optional `note` and the refusal `note` (Issue #231). 1.10: the opening state's optional
// `update`, what the plugin versions already on the machine say of the one that runs (Issue #229).
export const BOARD_PROTOCOL_VERSION = "1.10";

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
    // Minor 1.2: the preferences (Issue #2).
    preferences,
    preferenceValues,
    preferenceTheme,
    preferenceMode,
    preferenceList,
    preferenceRailWidth,
    preferenceChatWidth,
    preferenceAnimation,
    // Minor 1.3: the `advance` preference (Issue #91).
    preferenceAdvance,
    // Minor 1.3: links (Issue #82).
    link,
    read,
    open,
    document,
    // Minor 1.4: what a document names (Issue #124).
    picture,
    pictureMessage,
    // Minor 1.5: showing a saved session picture (Issue #92).
    reveal,
  ],
};

/** The `$id` of the schema that checks each preference by itself, by key (`widths.rail`). */
export const PREFERENCE_SCHEMA_IDS = {
  theme: "urn:askstage:board-protocol:preference-theme",
  mode: "urn:askstage:board-protocol:preference-mode",
  list: "urn:askstage:board-protocol:preference-list",
  "widths.rail": "urn:askstage:board-protocol:preference-rail-width",
  "widths.chat": "urn:askstage:board-protocol:preference-chat-width",
  animation: "urn:askstage:board-protocol:preference-animation",
  advance: "urn:askstage:board-protocol:preference-advance",
} as const;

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
    // Minor 1.2.
    preferences: "urn:askstage:board-protocol:preferences",
    // Minor 1.3.
    read: "urn:askstage:board-protocol:read",
    open: "urn:askstage:board-protocol:open",
    // Minor 1.4.
    picture: "urn:askstage:board-protocol:picture",
    // Minor 1.5.
    reveal: "urn:askstage:board-protocol:reveal",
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
    // Minor 1.3.
    document: "urn:askstage:board-protocol:document",
    // Minor 1.4. The one type that goes both ways: the request is `picture`, the answer
    // `picture-message`, so that no `$id` is held twice.
    picture: "urn:askstage:board-protocol:picture-message",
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
  /** Minor 1.9: the user's note for the agent, which goes with these answers. */
  readonly note?: string;
};
/**
 * What a postpone or a decline applies to: the questions with the wording each was shown at, or,
 * in the form of version 1.0, one question with no wording to hold it to. Exactly one of the two.
 */
export type SettleTarget =
  | {
      readonly questions: readonly { readonly questionId: string; readonly wording: number }[];
      readonly questionId?: undefined;
    }
  | { readonly questionId: string; readonly questions?: undefined };
export type PostponeRequest = Request & { readonly type: "postpone" } & SettleTarget;
export type DeclineRequest = Request & {
  readonly type: "decline";
  readonly reason?: string;
} & SettleTarget;
export type ChatRequest = Request & {
  readonly type: "chat";
  readonly text: string;
  readonly questionId?: string;
  readonly change?: true;
  /** Minor 1.8: the message is about a file the ask declared a link to (Issue #197). */
  readonly about?: AboutRequest;
};
export type CloseRequest = Request & { readonly type: "close" };
/** Minor 1.2: any non-empty subset of the six preferences (`advance` from minor 1.3). */
export type PreferencesRequest = Request & {
  readonly type: "preferences";
  readonly set: PreferencePatch;
};

/**
 * Minor 1.3: the text of the Markdown file the link `key` names, read now. Minor 1.4: with `via`
 * (1 to 8 targets, each as the document before it writes it), the text of the file the documents
 * on the way lead to, from the link's own file.
 */
export type ReadRequest = Request & {
  readonly type: "read";
  readonly key: number;
  readonly via?: readonly string[];
};
/** Minor 1.3: the file the link `key` names, opened in the system's application. */
export type OpenRequest = Request & { readonly type: "open"; readonly key: number };

/**
 * Minor 1.4: a picture the document at the end of `via` (the link's own file without it) names with
 * `target`, as that document writes it.
 */
export type PictureRequest = Request & {
  readonly type: "picture";
  readonly key: number;
  readonly via?: readonly string[];
  readonly target: string;
};

/**
 * Minor 1.5: the session picture the feedback dialog saved, shown in the system's file manager.
 * `picture` is the number the picture route answered with (`PictureSavedBody`), never a path.
 */
export type RevealRequest = Request & { readonly type: "reveal"; readonly picture: number };

/** A request of the shell, after `connect`. */
export type ShellRequest =
  | TicketRequest
  | DraftRequest
  | SendRequest
  | PostponeRequest
  | DeclineRequest
  | ChatRequest
  | CloseRequest
  | PreferencesRequest
  | ReadRequest
  | OpenRequest
  | PictureRequest
  | RevealRequest;

export type PageMessage = ConnectMessage | ShellRequest;

/**
 * A link as the shell shows it (minor 1.3): `key` is the number the session process gave it, never
 * used twice in an ask, by which the shell names it; `kind` comes from the target.
 */
export type BoardLink = {
  readonly key: number;
  readonly name: string;
  readonly kind: LinkKind;
  readonly url?: string;
  readonly file?: string;
};

/** A question as the shell shows it: its declaration at its wording. */
export type BoardQuestion = {
  readonly id: string;
  readonly wording: number;
  readonly title: string;
  readonly topic?: string;
  readonly plain?: PlainQuestion;
  /** Minor 1.3: left out when the question has none. */
  readonly links?: readonly BoardLink[];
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
  /** Minor 1.3: the ask's own links; left out when it has none. */
  readonly links?: readonly BoardLink[];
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
  /** Minor 1.8, a user's message: the file it is about; with a `thread`, the passage it is pinned to. */
  readonly about?: About;
  /** Minor 1.8, an agent's reply: the thread it answers. */
  readonly thread?: string;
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
  /** Minor 1.2: the user's preferences, complete. */
  readonly preferences: Preferences;
  /** Minor 1.2: the ask's agent status, `working` when the session has none. */
  readonly agent: AgentStatus;
  /** Minor 1.2: when the ask was created. */
  readonly startedAt: string;
  /** Minor 1.6, optional: on a board's opening state, whether the activation screen shows. */
  readonly activation?: boolean;
  /**
   * Minor 1.10, optional: on a board's opening state, whether a newer version of the plugin is already
   * on this machine. Absent when it could not be told.
   */
  readonly update?: PluginUpdate;
};

/** What the plugin versions already on this machine say of the one that runs (minor 1.10). */
export type PluginUpdate =
  | { readonly status: "current" }
  | { readonly status: "newer"; readonly version: string };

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

/**
 * Minor 1.3: the text of the file a `read` named, as the file is now. Minor 1.4: `file`, its path
 * from the project's root, given when the request had a `via`.
 */
export type DocumentMessage = Versioned & {
  readonly type: "document";
  readonly id: number;
  readonly key: number;
  readonly text: string;
  readonly file?: string;
};

/** The media types of a picture the view shows (minor 1.4). */
export type PictureMime = "image/png" | "image/jpeg" | "image/gif" | "image/webp";

/** Minor 1.4: the bytes of the picture a `picture` request named, in base64, and its size. */
export type PictureMessage = Versioned & {
  readonly type: "picture";
  readonly id: number;
  readonly key: number;
  readonly mime: PictureMime;
  readonly data: string;
  /** The picture's size in pixels, from its header: 1 to `LINK_PICTURE_SIDE` each. */
  readonly width: number;
  readonly height: number;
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
  | "too-many-tickets"
  | "invalid"
  // Minor 1.3: a link's requests. The number is not one of the ask's links now (the agent replaced
  // them, or it never was).
  | "unknown-link"
  // The file is no longer there, or no longer a plain file of the project with one name and no
  // symbolic link on its path.
  | "link-missing"
  // The file is over what the view reads.
  | "link-too-large"
  // The file is not UTF-8 text.
  | "link-not-text"
  // The link is not of the kind the request needs: a read of what is not Markdown, an open of an address.
  | "link-kind"
  // An open request on a connection that did not come to a loopback address.
  | "not-local"
  // Nothing on this machine can open files for AskStage.
  | "no-opener"
  // The system's opener could not start an application for the file.
  | "open-failed"
  // Another opening is in progress, or came less than a second ago.
  | "open-busy"
  // The file's path holds a character this system's opener cannot be handed.
  | "link-name"
  // Minor 1.4: a document on the way does not write the target as an address, as it is now.
  | "link-not-named"
  // Minor 1.4: a target does not resolve to a file of the project of the kind asked for.
  | "link-target"
  // Minor 1.4: the file is not a picture of its type, or declares more pixels than the view shows.
  | "link-picture"
  // Minor 1.4: the ask asked for linked files faster than the session process answers them.
  | "link-busy"
  // Issue #196: an `open` of a Numbers, Pages or Keynote file that is no ZIP archive, as every
  // single-file iWork document is (a `.key` file may be a private key).
  | "link-not-iwork"
  // Minor 1.5: the number is not one of the pictures this ask saved in this run.
  | "unknown-picture"
  // Minor 1.5: the picture is no longer there, or no longer a plain file under the media folder.
  | "picture-missing"
  // Minor 1.9: the Send's note is not 1 to 2,000 characters that show something and hide nothing.
  | "note";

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
  | MovedMessage
  | DocumentMessage
  | PictureMessage;
