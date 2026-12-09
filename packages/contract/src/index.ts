// The contract: AskStage's versioned schema sets, ID rules and constants for every message that
// crosses a unit boundary at run time. Validation lives in `@askstage/contract/validate`, so a
// unit that cannot compile schemas never loads Ajv.

export {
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
  NAME_MAX_CHARS,
  REFUSAL_DETAIL_MAX_CHARS,
  RESULT_MAX_CHARS,
  TITLE_MAX_CHARS,
  UTC_TIME_PATTERN,
} from "./constants.ts";
// The drafted Issue (feedback): its own block, so that the siblings' rebases stay mechanical.
export {
  DOCS_URL,
  draftLeak,
  FEEDBACK_LIMITS,
  type FeedbackDraft,
  hidesCharacters,
  ISSUE_NEW_URL,
  ISSUE_SECTIONS,
  type IssueCounts,
  type IssueKind,
  issueAddress,
  issueBody,
  issueTitle,
  type PictureSavedBody,
  picturesLine,
  type RevealAs,
  SOURCE_URL,
  sessionLine,
  withPictures,
} from "./feedback.ts";
export {
  ASKSTAGE_FOLDER,
  ASKSTAGE_GITIGNORE,
  ASKSTAGE_SUBFOLDERS,
  MEDIA_FOLDER,
  SNAPSHOT_FOLDER,
} from "./folders.ts";
export {
  type BoardPageDigests,
  boardPagePolicy,
  cspHashSource,
  SHA256_HEX_PATTERN,
} from "./hash.ts";
export { checkLan, type LanAccess, type LanCheck, type LanHost } from "./lan.ts";
export * from "./page/index.ts";
export {
  applyPreferencePatch,
  DEFAULT_PREFERENCES,
  mergePreferenceFile,
  mergePreferencePatches,
  PREFERENCE_LIMITS,
  type PreferencePatch,
  type Preferences,
} from "./preferences.ts";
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
  PICTURE_TOKEN_HEADER,
  pagePath,
  parseBoardRoute,
  picturePath,
  socketPath,
} from "./routes.ts";
export {
  BOARD_PROTOCOL_MESSAGES,
  BOARD_PROTOCOL_VERSION,
  type BoardClosing,
  type BoardDocument,
  type BoardFeedback,
  type BoardLink,
  type BoardMessage,
  type BoardMessageDirection,
  type BoardPage,
  type BoardQuestion,
  boardProtocol,
  type ChatRequest,
  type ClosedBy,
  type ClosedMessage,
  type CloseRequest,
  type ConnectMessage,
  type DeclineRequest,
  type DiscardedMessage,
  type DocumentMessage,
  type DoneMessage,
  type DraftRequest,
  type HeldAnswer,
  type HostMessage,
  type IssuedMessage,
  type MovedMessage,
  type OpenRequest,
  type PageMessage,
  type PictureMessage,
  type PictureMime,
  type PictureRequest,
  type PostponeRequest,
  type PreferencesRequest,
  type QuestionStatusView,
  type ReadRequest,
  type RefusalReason,
  type RefusedMessage,
  type RevealRequest,
  type SendRequest,
  type ShellRequest,
  type ShownDraft,
  type StateMessage,
  THREAD_WINDOW,
  type ThreadEntry,
  type TicketRequest,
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
  type ActivityAction,
  type AddAction,
  type AskInput,
  type ChangeAction,
  type CloseAction,
  type DeleteAction,
  type FeedbackAction,
  INPUT_FORMAT_VERSION,
  inputFormat,
  type Json,
  type LinksAction,
  type PageAction,
  type PageInput,
  type QuestionInput,
  type ReplyAction,
  type TerminalAnswerAction,
  type UpdateAction,
  type UpdateInput,
} from "./schemas/input/index.ts";
export {
  type AnswerEvent,
  type AnswerSource,
  type AskState,
  type ChatEvent,
  type ClosedEvent,
  type ClosedReason,
  type DeclinedEvent,
  type DiscardedEvent,
  type DiscardReason,
  type FinishedEvent,
  OUTPUT_FORMAT_VERSION,
  type OutputEvent,
  outputFormat,
  type PageRef,
  type PostponedEvent,
  type QuestionState,
  type UnavailableReason,
  type UserClosedEvent,
  type UserEvent,
} from "./schemas/output/index.ts";
export {
  PREFERENCES_FILE_VERSION,
  preferencesFileSet,
} from "./schemas/preferences-file/index.ts";
export {
  type AppliedAction,
  type AskResult,
  type AskUnavailableResult,
  type CollectAskEntry,
  type CollectRequest,
  type CollectResult,
  type FetchOutcomeResult,
  type FetchQuestion,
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
// The look message (token files): its types, its builder and the shell's check.
export {
  LOOK_LIMITS,
  type LookChecked,
  lookMessage,
  lookMessageFrom,
} from "./push/look-message.ts";
export type {
  LookDiagnostic,
  LookMessage,
  LookScalars,
  LookTheme,
} from "./push/messages.ts";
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
