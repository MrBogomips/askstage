// ask-core: asks, epochs, event logs, cursors, answers and ask states. It imports only `contract`
// and uses no DOM, Node-only or Bun-only API.

export type {
  AskSummary,
  AskUpdateOutcome,
  AskView,
  BoardStatus,
  BoardView,
  LinkLookup,
  PageServed,
  QuestionValue,
  ShellCommand,
  ShellOutcome,
  ShellState,
} from "./ask.ts";
export { canonicalize } from "./canonical.ts";
// The configuration's port and the settings in effect.
export type { Config, FileRead, FolderResult } from "./config/ports.ts";
export type { SettingsInEffect } from "./config/settings.ts";
export {
  AskCore,
  type AskOutcome,
  type CoreEvent,
  type Listener,
  type ReadOutcome,
  replayNotice,
  type ShellCommandOutcome,
  UNKNOWN_USER,
  type UpdateOutcome,
} from "./core.ts";
export type { UpdateRefusal } from "./lifecycle/updates.ts";
export {
  type BoardAddress,
  BoardSetupError,
  type BoardShowing,
  type Clock,
  type CorePorts,
  type Identity,
  type LinkChecks,
  type LinkFileAccess,
  type LinkFileBytes,
  type LinkFileCheck,
  type LinkFilePath,
  type LinkFileRead,
  type LinkFileRefusal,
  type LinkFiles,
  type LinkReadRefusal,
  type PageFileRead,
  type PageFileRefusal,
  type PageFiles,
  type Randomness,
  type Report,
  type Showing,
} from "./ports.ts";
export type { PreferenceStorage } from "./preferences/keeper.ts";
// Who asked, and where, and the agent status: the expected-answerer rule of the context header and
// the background threshold.
export { backgroundThreshold } from "./push/agent-status.ts";
export { expectedAnswerer } from "./push/answerer.ts";
// Push delivery: its ports, what its commands return, and the version gate's diagnostic.
export type {
  AgentRecords,
  AskOverview,
  Binding,
  CallIdentity,
  ClientVersionSource,
  DeliveredOutcome,
  Diagnose,
  HeaderPorts,
  Notice,
  Notices,
  Origin,
  OwnerRefusal,
  PushAskOutcome,
  PushReadOutcome,
  StopAsk,
  StopBlock,
  StopCandidates,
  StopEnd,
  StopFit,
  StopOutcome,
  WhoAsked,
} from "./push/ports.ts";
export { compareVersions, UNKNOWN_VERSION_DIAGNOSTIC } from "./push/version.ts";
// Snapshots: the port `snapshot` implements, its error, its data and the command's outcomes.
export type { SnapshotOutcome } from "./snapshot/command.ts";
export { type OpenAskView, SNAPSHOT_DATA_VERSION, type SnapshotData } from "./snapshot/gather.ts";
export {
  PROJECT_ROOT_VARIABLE,
  SNAPSHOT_NO_PROJECT_ROOT,
  type SnapshotPorts,
  SnapshotWriteError,
  type SnapshotWriter,
} from "./snapshot/writer.ts";
export { cursorOf, EPOCH_LENGTH, isRealUtcTime, parseCursor } from "./text.ts";
