// The contract: Askstage's versioned schema sets, ID rules and constants for every message that
// crosses a unit boundary at run time. Validation lives in `@askstage/contract/validate`, so a
// unit that cannot compile schemas never loads Ajv.

export {
  ANSWER_VALUE_MAX_CHARS,
  ASK_TITLE_MAX_CHARS,
  BOARD_CLOSE_CODES,
  BOARD_HOST,
  BOARD_MESSAGE_MAX_BYTES,
  BOARD_PORT_RANGE,
  BOARD_TOKEN_BYTES,
  BOARD_TOKEN_MAX_CHARS,
  BOARD_TOKEN_MIN_BITS,
  BOARD_TOKEN_PATTERN,
  type BoardCloseCode,
  COLLECT_ASKS_MAX,
  COLLECT_MAX_WAIT_MS,
  COLLECT_PROGRESS_INTERVAL_MS,
  CURSOR_PATTERN,
  EPOCH_PATTERN,
  ERROR_TEXT_MAX_CHARS,
  GRACE_PERIOD_MS,
  ID_PATTERN,
  ITEM_MAX_CHARS,
  ITEMS_MAX,
  JSON_MAX_DEPTH,
  NAME_MAX_CHARS,
  NOTE_MAX_CHARS,
  REFUSAL_DETAIL_MAX_CHARS,
  REPLIES_MAX,
  RESULT_MAX_CHARS,
  SUMMARY_MAX_CHARS,
  TITLE_MAX_CHARS,
  UPDATE_ACTIONS_MAX,
  UTC_TIME_PATTERN,
} from "./constants.ts";
export {
  ASKSTAGE_FOLDER,
  ASKSTAGE_GITIGNORE,
  ASKSTAGE_SUBFOLDERS,
  SNAPSHOT_FOLDER,
} from "./folders.ts";
export {
  type BoardPageDigests,
  boardPagePolicy,
  cspHashSource,
  SHA256_HEX_PATTERN,
} from "./hash.ts";
export {
  BOARD_RESPONSES,
  BOARD_ROUTES,
  BOARD_TOKEN_QUERY,
  type BoardRoute,
  boardLink,
  boardPath,
  LAUNCH_TICKET_LIFETIME_MS,
  LAUNCH_TICKET_PATTERN,
  launchLink,
  parseBoardRoute,
  socketPath,
} from "./routes.ts";
export {
  type ActCommand,
  type ActKind,
  type AnswerCommand,
  BOARD_PROTOCOL_MESSAGES,
  BOARD_PROTOCOL_VERSION,
  type BoardDocument,
  type BoardMessage,
  type BoardMessageDirection,
  boardProtocol,
  type ClosedMessage,
  type ConnectMessage,
  type DiscardedMessage,
  type HostMessage,
  type ItemStatus,
  type MovedMessage,
  type PageMessage,
  type RefusalReason,
  type RefusedMessage,
  type StateMessage,
  type ThreadReply,
} from "./schemas/board-protocol/index.ts";
export { escapeFileText, quoteFileText } from "./schemas/configuration/file-text.ts";
export {
  CONFIGURATION_DEFAULTS,
  CONFIGURATION_KEYS,
  CONFIGURATION_VERSION,
  type Configuration,
  type ConfigurationKey,
  type ConfigurationValues,
  configurationSet,
  type FileProblem,
  type FileProblemCode,
} from "./schemas/configuration/index.ts";
export {
  type AddAction,
  type AskInput,
  type ChangeAction,
  type CloseAction,
  type DeleteAction,
  INPUT_FORMAT_VERSION,
  type Item,
  inputFormat,
  type Json,
  type ReplyAction,
  type UpdateAction,
  type UpdateInput,
} from "./schemas/input/index.ts";
export {
  type AnswerEvent,
  type AskState,
  type ClosedEvent,
  type ClosedReason,
  type DeclinedEvent,
  type DiscardedEvent,
  type DiscardReason,
  type FollowUpEvent,
  type ItemEvent,
  type ItemState,
  OUTPUT_FORMAT_VERSION,
  type OutputEvent,
  outputFormat,
  type PostponedEvent,
  type UnavailableReason,
} from "./schemas/output/index.ts";
export {
  type AppliedAction,
  type AskResult,
  type AskUnavailableResult,
  type CollectAskEntry,
  type CollectRequest,
  type CollectResult,
  type FetchItem,
  type FetchOutcomeResult,
  type FetchRequest,
  type FetchResult,
  RESULT_VERSIONS,
  type ResultVersions,
  type SnapshotOutcomeResult,
  type SnapshotRequest,
  type SnapshotResult,
  TOOL_ENVELOPES_VERSION,
  toolEnvelopes,
  type UpdateOutcomeResult,
  type UpdateResult,
  type Warning,
} from "./schemas/tool-envelopes/index.ts";
export { SERVER_INSTRUCTIONS } from "./server-instructions.ts";
export { SCHEMA_IDS, SCHEMA_SETS } from "./sets.ts";
export {
  SNAPSHOT_NAME_PATTERN,
  SNAPSHOT_NAME_TRIES,
  SNAPSHOT_RANDOM,
} from "./snapshot/constants.ts";
export { TOOL_DEFINITIONS, type ToolDefinition } from "./tools.ts";
export {
  majorOf,
  SCHEMA_SET_OWNERS,
  type SchemaOwner,
  type SchemaSet,
  unsupportedVersion,
} from "./versions.ts";

// Push delivery: its standalone schemas, which are in no set, and their types and IDs; its
// constants, the session folder's paths and the asking rules.

export { ASKING_RULE_TEXTS, ASKING_RULES, type AskingRule } from "./push/asking-rules.ts";
export {
  BACKGROUND_THRESHOLD_DEFAULT_MS,
  BACKGROUND_THRESHOLD_VARIABLE,
  CLAUDE_CODE_CLIENT_NAME,
  CLAUDE_CODE_MINIMUM,
  HOOK_REQUEST_TIMEOUT_MS,
  LOCAL_API_HOST,
  LOCAL_API_MAX_BYTES,
  LOCAL_API_QUERY,
  LOCAL_API_ROUTES,
  NOTICE_TEXT_MAX_CHARS,
  noticePath,
  POLL_INTERVAL_MS,
  type PollContinuation,
  pollPath,
  RECORD_HOLD_MS,
  RECORD_TIMEOUT_MS,
  RECORDS_HELD_MAX,
  SESSION_TOKEN_BYTES,
  SESSION_TOKEN_HEADER,
  SOCKET_PATH_MAX_BYTES,
  TEAMMATE_NAME_MAX_CHARS,
  WORKING_WINDOW_MS,
} from "./push/constants.ts";
export {
  type AgentRecord,
  type AskNotice,
  type DeliveryReport,
  type EffectiveRule,
  LOCAL_API_MESSAGES,
  LOCAL_API_VERSION,
  type LocalApiAck,
  type LocalApiMessageName,
  type LocalApiMessages,
  type ModHello,
  type PendingAsk,
  type PolledAsk,
  type PolledEvent,
  type PollResponse,
  type StopDecision,
  type StopRequest,
  type TurnReport,
} from "./push/local-api/index.ts";
export {
  type AgentStatus,
  type AgentStatusMessage,
  type OpenAsk,
  type OriginMessage,
  type PresenceMessage,
  PUSH_MESSAGE_PREFACE,
  type PushMessage,
  pushMessageText,
} from "./push/messages.ts";
export { type AgentTextRun, agentTextPiece, agentTextRuns } from "./push/notice-text.ts";
export { originMessage, type WhoAskedFields } from "./push/origin-message.ts";
export { hasReference, REFERENCE_PATTERNS } from "./push/references.ts";
export { PUSH_HOST_MESSAGES, PUSH_SCHEMA_IDS, PUSH_SCHEMAS } from "./push/schemas.ts";
export { SESSION_FILE_FORMAT, type SessionFile } from "./push/session-file/index.ts";
export {
  type SessionEnvironment,
  sessionFilePath,
  sessionFolder,
  socketPathFor,
  socketPathProblem,
} from "./push/session-folder.ts";
