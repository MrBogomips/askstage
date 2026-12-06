// Every standalone schema of push delivery, grouped as the sets they will join. No group is in
// `SCHEMA_SETS`; the follow-up that joins them moves each group there.

import type { SchemaSet } from "../versions.ts";
import { localApiSchemas } from "./local-api/index.ts";
import { pushBoardProtocolSchemas, pushOutputSchemas } from "./messages.ts";
import { sessionFileSchemas } from "./session-file/index.ts";

export const PUSH_SCHEMA_GROUPS: readonly SchemaSet[] = [
  localApiSchemas,
  sessionFileSchemas,
  pushOutputSchemas,
  pushBoardProtocolSchemas,
];

/**
 * The JSON schema objects, for a build that generates standalone validators: add them to an Ajv
 * made by `createAjv`, which holds the output format's and board protocol's schemas they reference.
 */
export const PUSH_SCHEMAS: readonly object[] = PUSH_SCHEMA_GROUPS.flatMap((group) => group.schemas);

/** The `$id` of each standalone schema outside the local API. */
export const PUSH_SCHEMA_IDS = {
  sessionFile: "urn:askstage:session-file:session-file",
  pushMessage: "urn:askstage:output:push-message",
  closedEvent: "urn:askstage:output:closed-event",
  presence: "urn:askstage:board-protocol:presence",
  origin: "urn:askstage:board-protocol:origin",
  agent: "urn:askstage:board-protocol:agent",
  look: "urn:askstage:board-protocol:look",
} as const;

/**
 * The board protocol's host messages push delivery adds, by type, with their `$id`s, as
 * `BOARD_PROTOCOL_MESSAGES.toPage` names its own: for the board page's validators.
 */
export const PUSH_HOST_MESSAGES = {
  origin: PUSH_SCHEMA_IDS.origin,
  agent: PUSH_SCHEMA_IDS.agent,
  look: PUSH_SCHEMA_IDS.look,
} as const;
