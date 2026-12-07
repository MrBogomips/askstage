// Validation against the contract's schemas with Ajv, the one validator. The schemas compile once,
// at the first validation.

import Ajv2020, { type ErrorObject } from "ajv/dist/2020";
import { AJV_OPTIONS, schemaErrors } from "./compiled.ts";
import {
  BOARD_PROTOCOL_MESSAGES,
  type BoardMessageDirection,
  boardProtocol,
  type HostMessage,
  type PageMessage,
} from "./schemas/board-protocol/index.ts";
import { majorOf, SCHEMA_SET_OWNERS, type SchemaSet, unsupportedVersion } from "./versions.ts";

/** One problem, at a JSON Pointer into the value. */
export type Problem = { readonly path: string; readonly message: string };

export type Checked<T> =
  | { readonly ok: true; readonly value: T }
  | {
      readonly ok: false;
      /** `version`: a major this receiver does not support; `schema`: anything else. */
      readonly reason: "version" | "schema";
      readonly problems: readonly Problem[];
    };

export { createAjv } from "./compiled.ts";
export {
  type CheckedRequest,
  type CollectWait,
  type RequestProblem,
  toolInputProblems,
  validateAskRequest,
  validateCollectRequest,
  validateFetchRequest,
  validateSnapshotRequest,
  validateUpdateRequest,
} from "./requests.ts";

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

// A problem names the field it is about: an unknown or missing field joins the path, and so does
// the property a discriminator picks a schema by (`type`, `action`).
const problemOf = ({ keyword, instancePath, params, message }: ErrorObject): Problem => {
  if (keyword === "discriminator") {
    const field = String(params.tag);
    const value = params.tagValue;
    const why =
      value === undefined
        ? `missing field "${field}"`
        : `${JSON.stringify(value)} is not a ${field} defined here`;
    return { path: `${instancePath}/${field}`, message: why };
  }
  if (keyword === "additionalProperties") {
    const field = String(params.additionalProperty);
    return { path: `${instancePath}/${field}`, message: `unknown field "${field}"` };
  }
  if (keyword === "required") {
    const field = String(params.missingProperty);
    return { path: `${instancePath}/${field}`, message: `missing field "${field}"` };
  }
  return { path: instancePath || "/", message: message ?? "is invalid" };
};

// An `if` only picks the branch whose own errors follow, and two branches may report the same field:
// each problem is listed once.
const problemsOf = (errors: readonly ErrorObject[]): readonly Problem[] => {
  const seen = new Set<string>();
  return errors
    .filter((error) => error.keyword !== "if")
    .map(problemOf)
    .filter((problem) => {
      const key = `${problem.path}\u0000${problem.message}`;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
};

/** Validates a value against one contract schema, by its `$id`. */
export const validateAgainst = <T = unknown>(id: string, value: unknown): Checked<T> => {
  const errors = schemaErrors(id, value);
  if (errors.length === 0) return { ok: true, value: value as T };
  return { ok: false, reason: "schema", problems: problemsOf(errors) };
};

/** Refuses an unsupported major before the schema runs, saying which version is supported. */
export const validateVersioned = <T>(set: SchemaSet, id: string, value: unknown): Checked<T> => {
  const refusal = unsupportedVersion(set, isRecord(value) ? value.version : undefined);
  if (refusal !== undefined) {
    return { ok: false, reason: "version", problems: [{ path: "/version", message: refusal }] };
  }
  return validateAgainst<T>(id, value);
};

const SENDERS: Record<BoardMessageDirection, string> = {
  toHost: "the board page",
  toPage: "board-host",
};

/**
 * Validates a board-protocol message by its direction: `toHost` for what the board page sends,
 * `toPage` for what `board-host` sends. The version is checked first, then the message's `type`
 * picks its schema.
 */
export function validateBoardMessage(direction: "toHost", value: unknown): Checked<PageMessage>;
export function validateBoardMessage(direction: "toPage", value: unknown): Checked<HostMessage>;
export function validateBoardMessage(
  direction: BoardMessageDirection,
  value: unknown,
): Checked<PageMessage | HostMessage>;
export function validateBoardMessage(
  direction: BoardMessageDirection,
  value: unknown,
): Checked<PageMessage | HostMessage> {
  if (!isRecord(value)) {
    return {
      ok: false,
      reason: "schema",
      problems: [{ path: "/", message: "a board-protocol message is a JSON object" }],
    };
  }
  const refusal = unsupportedVersion(boardProtocol, value.version);
  if (refusal !== undefined) {
    return { ok: false, reason: "version", problems: [{ path: "/version", message: refusal }] };
  }
  // An own property only: an inherited name such as `constructor` names no message.
  const schemas: Readonly<Record<string, string>> = BOARD_PROTOCOL_MESSAGES[direction];
  const id =
    typeof value.type === "string" && Object.hasOwn(schemas, value.type)
      ? schemas[value.type]
      : undefined;
  if (id === undefined) {
    const message = `${JSON.stringify(value.type ?? null)} is not a message ${SENDERS[direction]} sends`;
    return { ok: false, reason: "schema", problems: [{ path: "/type", message }] };
  }
  return validateAgainst<PageMessage | HostMessage>(id, value);
}

const DIALECT = "https://json-schema.org/draft/2020-12/schema";
const messageOf = (error: unknown): string =>
  error instanceof Error ? error.message : String(error);

const setProblems = ({ name, title, owner, version }: SchemaSet): string[] => {
  const problems: string[] = [];
  const expected = Object.hasOwn(SCHEMA_SET_OWNERS, name) ? SCHEMA_SET_OWNERS[name] : undefined;
  if (expected === undefined) {
    problems.push(`${title}: owner ${owner}, but the owners' table has no set "${name}"`);
  } else if (expected !== owner) {
    problems.push(`${title}: owner ${owner}, but the owners' table gives "${name}" to ${expected}`);
  }
  if (majorOf(version) === undefined) {
    problems.push(`${title}: version ${JSON.stringify(version)} is not major.minor`);
  }
  return problems;
};

const shapeProblems = (set: SchemaSet, schema: Record<string, unknown>): string[] => {
  const where = `${set.title}, ${typeof schema.$id === "string" ? schema.$id : "(no $id)"}`;
  const problems: string[] = [];
  if (schema.$schema !== DIALECT) problems.push(`${where}: $schema is not JSON Schema 2020-12`);
  const namespace = `urn:askstage:${set.name}:`;
  if (typeof schema.$id !== "string" || !schema.$id.startsWith(namespace)) {
    problems.push(`${where}: $id outside ${namespace}`);
  }
  return problems;
};

/**
 * The schema sets' consistency checks: every set has the owner the owners' table gives it and a
 * `major.minor` version; every schema is JSON Schema 2020-12 with an `$id` in its set's namespace,
 * and compiles in strict mode with the sets it references.
 */
export const schemaSetProblems = (sets: readonly SchemaSet[]): string[] => {
  const problems = sets.flatMap(setProblems);
  const checker = new Ajv2020({ ...AJV_OPTIONS });
  const compilable: [SchemaSet, Record<string, unknown>][] = [];
  for (const set of sets) {
    for (const schema of set.schemas as Record<string, unknown>[]) {
      const shape = shapeProblems(set, schema);
      problems.push(...shape);
      if (shape.length > 0) continue;
      try {
        checker.addSchema(schema);
        compilable.push([set, schema]);
      } catch (error) {
        problems.push(`${set.title}, ${schema.$id}: cannot be added: ${messageOf(error)}`);
      }
    }
  }
  for (const [set, schema] of compilable) {
    try {
      checker.getSchema(schema.$id as string);
    } catch (error) {
      problems.push(`${set.title}, ${schema.$id}: does not compile: ${messageOf(error)}`);
    }
  }
  return problems;
};

export {
  validateAgentStatus,
  validateClosedEvent,
  validateLocalApi,
  validateLook,
  validateOrigin,
  validatePresence,
  validatePushMessage,
  validateSessionFile,
} from "./push/validate.ts";
export {
  configurationProblem,
  validateConfiguration,
} from "./schemas/configuration/validate.ts";
export {
  type PreferencesFileReading,
  readPreferencesFile,
} from "./schemas/preferences-file/validate.ts";
export { problemOf };
