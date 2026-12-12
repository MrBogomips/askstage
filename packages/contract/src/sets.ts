// Every schema set the contract holds. A set added later joins this list, so the schema checks and
// the validator cover it.

import { BOARD_PROTOCOL_MESSAGES, boardProtocol } from "./schemas/board-protocol/index.ts";
import { configurationSet } from "./schemas/configuration/index.ts";
import { inputFormat } from "./schemas/input/index.ts";
import { outputFormat } from "./schemas/output/index.ts";
import { preferencesFileSet } from "./schemas/preferences-file/index.ts";
import { toolEnvelopes } from "./schemas/tool-envelopes/index.ts";
import type { SchemaSet } from "./versions.ts";

export const SCHEMA_SETS: readonly SchemaSet[] = [
  inputFormat,
  outputFormat,
  toolEnvelopes,
  boardProtocol,
  configurationSet,
  preferencesFileSet,
];

/** The `$id` of each schema that a unit validates against by name. */
export const SCHEMA_IDS = {
  id: "urn:askstage:input:id",
  question: "urn:askstage:input:question",
  plain: "urn:askstage:input:plain",
  link: "urn:askstage:input:link",
  page: "urn:askstage:input:page",
  ask: "urn:askstage:input:ask",
  update: "urn:askstage:input:update",
  epoch: "urn:askstage:output:epoch",
  cursor: "urn:askstage:output:cursor",
  askState: "urn:askstage:output:ask-state",
  questionState: "urn:askstage:output:question-state",
  event: "urn:askstage:output:event",
  answerEvent: "urn:askstage:output:answer-event",
  declinedEvent: "urn:askstage:output:declined-event",
  postponedEvent: "urn:askstage:output:postponed-event",
  chatEvent: "urn:askstage:output:chat-event",
  noteEvent: "urn:askstage:output:note-event",
  closedEvent: "urn:askstage:output:closed-event",
  discardedEvent: "urn:askstage:output:discarded-event",
  unavailableReason: "urn:askstage:output:unavailable-reason",
  askResult: "urn:askstage:tool-envelopes:ask-result",
  askUnavailable: "urn:askstage:tool-envelopes:ask-unavailable",
  collectRequest: "urn:askstage:tool-envelopes:collect-request",
  collectResult: "urn:askstage:tool-envelopes:collect-result",
  fetchRequest: "urn:askstage:tool-envelopes:fetch-request",
  fetchResult: "urn:askstage:tool-envelopes:fetch-result",
  fetchOutcome: "urn:askstage:tool-envelopes:fetch-outcome",
  updateResult: "urn:askstage:tool-envelopes:update-result",
  updateOutcome: "urn:askstage:tool-envelopes:update-outcome",
  snapshotRequest: "urn:askstage:tool-envelopes:snapshot-request",
  snapshotResult: "urn:askstage:tool-envelopes:snapshot-result",
  snapshotOutcome: "urn:askstage:tool-envelopes:snapshot-outcome",
  // `picture` goes both ways; the host's names the request, the page's is `pictureMessage`.
  ...BOARD_PROTOCOL_MESSAGES.toPage,
  ...BOARD_PROTOCOL_MESSAGES.toHost,
  pictureMessage: BOARD_PROTOCOL_MESSAGES.toPage.picture,
  configuration: "urn:askstage:configuration:config",
  preferencesFile: "urn:askstage:preferences-file:file",
} as const;
