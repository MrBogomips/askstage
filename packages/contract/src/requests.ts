// Validation of tool requests against the contract. The server validates every request here. Checks
// a schema cannot express report like schema errors: in an ask or an update, item IDs unique and
// each item within the size and depth bounds; in a collect, cursors and each ask once.

import { schemaErrors } from "./compiled.ts";
import {
  COLLECT_ASKS_MAX,
  CURSOR_PATTERN,
  ITEM_MAX_CHARS,
  ITEMS_MAX,
  JSON_MAX_DEPTH,
  UPDATE_ACTIONS_MAX,
} from "./constants.ts";
import {
  expectedAt,
  inDocumentOrder,
  isRecord,
  located,
  problemAt,
  type RequestProblem,
  type Segments,
  schemaProblem,
  type Wording,
} from "./problems.ts";
import type { AskInput, UpdateInput } from "./schemas/input/index.ts";
import type {
  CollectRequest,
  FetchRequest,
  SnapshotRequest,
} from "./schemas/tool-envelopes/index.ts";
import { SCHEMA_IDS } from "./sets.ts";
import type { ToolDefinition } from "./tools.ts";

export type { RequestProblem } from "./problems.ts";

export type CheckedRequest<T> =
  | { readonly ok: true; readonly value: T }
  | {
      readonly ok: false;
      readonly reason: "schema";
      readonly problems: readonly RequestProblem[];
    };

/** A waiting collect's target: an item of one of the asks it passes. */
export type CollectWait = NonNullable<CollectRequest["wait"]>;

const ID_SHAPE = "an ID of 1 to 64 characters from A-Z, a-z, 0-9, _ and -";
const ITEM_SHAPE = `an object {id, ...} of at most ${ITEM_MAX_CHARS} characters of JSON, nested at most ${JSON_MAX_DEPTH} levels`;
const CURSOR = new RegExp(CURSOR_PATTERN);

// Whether `value` nests no deeper than `maxDepth` levels of objects and arrays, walked with an
// explicit stack so that a deep value is answered, never thrown on.
const nestsWithin = (value: unknown, maxDepth: number): boolean => {
  const stack: { readonly value: unknown; readonly depth: number }[] = [{ value, depth: 0 }];
  for (let next = stack.pop(); next !== undefined; next = stack.pop()) {
    const { value: at, depth } = next;
    if (typeof at !== "object" || at === null) continue;
    if (depth >= maxDepth) return false;
    for (const child of Object.values(at)) stack.push({ value: child, depth: depth + 1 });
  }
  return true;
};

/**
 * Why a JSON value is too large or too deep for Askstage to hold, or undefined when it fits. Used
 * for items and for answers' values alike.
 */
export const jsonSizeProblem = (value: unknown, maxChars: number): string | undefined => {
  if (!nestsWithin(value, JSON_MAX_DEPTH)) {
    return `it is nested deeper than ${JSON_MAX_DEPTH} levels`;
  }
  const size = JSON.stringify(value).length;
  return size <= maxChars
    ? undefined
    : `it takes ${size} characters of JSON, more than the ${maxChars} allowed`;
};

const usableId = (value: unknown): string | undefined =>
  isRecord(value) && typeof value.id === "string" && /^[A-Za-z0-9_-]{1,64}$/.test(value.id)
    ? value.id
    : undefined;

// The item a path into an ask is in: `items/<n>/...`.
const askItemOf = (value: unknown, segments: Segments) => {
  const [list, index, ...rest] = segments;
  if (list !== "items" || index === undefined || !isRecord(value)) return undefined;
  const items = Array.isArray(value.items) ? value.items : [];
  const itemId = usableId(items[Number(index)]);
  return itemId === undefined ? undefined : { itemId, rest };
};

const ASK: Wording = {
  root: "(the request)",
  expected: {
    "": "an ask: an object {askId, title?, agentName?, expectedUser?, items}",
    askId: ID_SHAPE,
    title: "a text of 1 to 256 characters",
    agentName: "a text of 1 to 256 characters",
    expectedUser: "a text of 1 to 256 characters",
    items: `a list of 1 to ${ITEMS_MAX} items`,
    "items[]": ITEM_SHAPE,
    "items[].id": ID_SHAPE,
    id: ID_SHAPE,
  },
  fields: { "": "an ask takes only askId, title, agentName, expectedUser and items" },
  itemOf: askItemOf,
};

const worded = (wording: Wording, id: string, value: unknown): RequestProblem[] =>
  schemaErrors(id, value)
    .map(located)
    .map((entry) => schemaProblem(wording, value, entry));

const checked = <T>(value: unknown, problems: readonly RequestProblem[]): CheckedRequest<T> =>
  problems.length === 0
    ? { ok: true, value: value as T }
    : { ok: false, reason: "schema", problems: inDocumentOrder(value, problems) };

// Each item too large or too deep, at its place in the request.
const itemSizeProblems = (
  wording: Wording,
  request: unknown,
  placed: readonly { readonly item: unknown; readonly segments: Segments }[],
): RequestProblem[] =>
  placed.flatMap(({ item, segments }) => {
    const why = isRecord(item) ? jsonSizeProblem(item, ITEM_MAX_CHARS) : undefined;
    if (why === undefined) return [];
    const expected = expectedAt(wording, segments);
    return [problemAt(wording, request, segments, `{where} is refused: ${why}`, expected)];
  });

// Each item ID used twice, at its second place.
const repeatedIdProblems = (
  wording: Wording,
  request: unknown,
  placed: readonly { readonly item: unknown; readonly segments: Segments }[],
): RequestProblem[] => {
  const seen = new Set<string>();
  return placed.flatMap(({ item, segments }) => {
    const id = usableId(item);
    if (id === undefined) return [];
    if (!seen.has(id)) {
      seen.add(id);
      return [];
    }
    const at = [...segments, "id"];
    const message = `{where}: the ID ${JSON.stringify(id)} is used twice; every item ID is unique in the ask`;
    return [problemAt(wording, request, at, message, expectedAt(wording, at))];
  });
};

const askItems = (request: unknown) =>
  (isRecord(request) && Array.isArray(request.items) ? request.items : []).map((item, index) => ({
    item,
    segments: ["items", String(index)],
  }));

/** Validates an `ask` request: its schema, then unique item IDs and each item's size and depth. */
export const validateAskRequest = (value: unknown): CheckedRequest<AskInput> => {
  const placed = askItems(value);
  return checked(value, [
    ...worded(ASK, SCHEMA_IDS.ask, value),
    ...repeatedIdProblems(ASK, value, placed),
    ...itemSizeProblems(ASK, value, placed),
  ]);
};

const UPDATE: Wording = {
  root: "(the request)",
  expected: {
    "": "an update: an object {askId, actions}",
    askId: ID_SHAPE,
    actions: `a list of 1 to ${UPDATE_ACTIONS_MAX} actions`,
    "actions[]":
      "an action: {action: add, item, after?}, {action: change, item}, {action: delete, itemId}, {action: reply, itemId, followUp, text} or {action: close}",
    "actions[].action": '"add", "change", "delete", "reply" or "close"',
    "actions[].item": ITEM_SHAPE,
    "actions[].item.id": ID_SHAPE,
    "actions[].after": "the ID of the item to add after",
    "actions[].itemId": "the ID of an item of the ask",
    "actions[].followUp": "the cursor of the follow-up event you reply to",
    "actions[].text": "a text of 1 to 2000 characters",
  },
  fields: {
    "": "an update takes only askId and actions",
    "actions[]": "each action takes only the fields its kind names",
  },
};

const updateItems = (request: unknown) =>
  (isRecord(request) && Array.isArray(request.actions) ? request.actions : []).flatMap(
    (action, index) =>
      isRecord(action) && isRecord(action.item)
        ? [{ item: action.item, segments: ["actions", String(index), "item"] }]
        : [],
  );

/** Validates an `update` request: its schema, then each added or changed item's size and depth. */
export const validateUpdateRequest = (value: unknown): CheckedRequest<UpdateInput> =>
  checked(value, [
    ...worded(UPDATE, SCHEMA_IDS.update, value),
    ...itemSizeProblems(UPDATE, value, updateItems(value)),
  ]);

const COLLECT: Wording = {
  root: "(the request)",
  expected: {
    "": "a collect request: an object {asks, wait?}",
    asks: `a non-empty list of {askId, after}, one entry per ask, at most ${COLLECT_ASKS_MAX}`,
    "asks[]": "an entry {askId, after}",
    "asks[].askId": ID_SHAPE,
    "asks[].after": "the latest cursor <epoch>.<seq> you received for that ask",
    wait: "{askId, itemId}: the ask and the item to wait for",
    "wait.askId": "the ID of one of the asks you pass",
    "wait.itemId": "the ID of an item of that ask",
  },
  fields: {
    "": "collect takes only asks and wait",
    "asks[]": "an entry holds only askId and after",
    wait: "wait holds only askId and itemId",
  },
};

const isCursor = (value: string): boolean =>
  CURSOR.test(value) && Number.isSafeInteger(Number(value.slice(value.indexOf(".") + 1)));

const entryProblems = (request: unknown): RequestProblem[] => {
  const asks = isRecord(request) && Array.isArray(request.asks) ? request.asks : [];
  const problems: RequestProblem[] = [];
  if (asks.length > COLLECT_ASKS_MAX) {
    const message = `{where}: ${asks.length} asks, but a collect takes at most ${COLLECT_ASKS_MAX} asks; collect the others in another call`;
    problems.push(problemAt(COLLECT, request, ["asks"], message, expectedAt(COLLECT, ["asks"])));
  }
  const seen = new Set<string>();
  asks.forEach((entry, index) => {
    if (!isRecord(entry)) return;
    const { askId, after } = entry;
    if (typeof after === "string" && !isCursor(after)) {
      const segments = ["asks", String(index), "after"];
      const expected = expectedAt(COLLECT, segments);
      problems.push(problemAt(COLLECT, request, segments, `{where} must be ${expected}`, expected));
    }
    if (typeof askId !== "string") return;
    if (seen.has(askId)) {
      const segments = ["asks", String(index), "askId"];
      const message = `{where}: the ask ${JSON.stringify(askId)} is passed twice; pass each ask once, with the latest cursor you received for it`;
      problems.push(problemAt(COLLECT, request, segments, message, expectedAt(COLLECT, ["asks"])));
    }
    seen.add(askId);
  });
  return problems;
};

const waitProblems = (request: unknown): RequestProblem[] => {
  const wait = isRecord(request) ? request.wait : undefined;
  if (!isRecord(wait) || typeof wait.askId !== "string") return [];
  const asks = isRecord(request) && Array.isArray(request.asks) ? request.asks : [];
  const passed = new Set(asks.map((entry) => (isRecord(entry) ? entry.askId : undefined)));
  if (passed.has(wait.askId)) return [];
  const segments = ["wait", "askId"];
  const expected = expectedAt(COLLECT, segments);
  return [problemAt(COLLECT, request, segments, `{where} must be ${expected}`, expected)];
};

/**
 * Validates a `collect` request against its envelope, then checks each cursor's shape, that each
 * ask is passed once and that a wait names one of the asks passed.
 */
export const validateCollectRequest = (value: unknown): CheckedRequest<CollectRequest> =>
  checked(value, [
    ...worded(COLLECT, SCHEMA_IDS.collectRequest, value),
    ...entryProblems(value),
    ...waitProblems(value),
  ]);

const FETCH: Wording = {
  root: "(the request)",
  expected: {
    "": "a fetch request: an object {askId, itemId}",
    askId: ID_SHAPE,
    itemId: "the ID of an item of the ask",
  },
  fields: { "": "fetch takes only askId and itemId" },
};

/** Validates a `fetch` request against its envelope. */
export const validateFetchRequest = (value: unknown): CheckedRequest<FetchRequest> =>
  checked(value, worded(FETCH, SCHEMA_IDS.fetchRequest, value));

const SNAPSHOT: Wording = {
  root: "(the request)",
  expected: { "": "a snapshot request: an object {askId}", askId: ID_SHAPE },
  fields: { "": "snapshot takes only askId" },
};

/** Validates a `snapshot` request against its envelope. */
export const validateSnapshotRequest = (value: unknown): CheckedRequest<SnapshotRequest> =>
  checked(value, worded(SNAPSHOT, SCHEMA_IDS.snapshotRequest, value));

const PROPERTY_NAME = /^[A-Za-z0-9_.-]{1,64}$/;
const ROOT_COMBINATORS = ["oneOf", "anyOf", "allOf"];

/**
 * The rule on tool inputs: an object input schema with no root `anyOf`, `oneOf` or `allOf`, whose
 * top-level property names are 1 to 64 characters from `[A-Za-z0-9_.-]`.
 */
export const toolInputProblems = (definitions: readonly ToolDefinition[]): string[] =>
  definitions.flatMap(({ name, inputSchema }) => {
    const problems: string[] = [];
    if (inputSchema.type !== "object") {
      problems.push(
        `${name}: the input schema has type ${JSON.stringify(inputSchema.type)}, not "object"`,
      );
    }
    for (const keyword of ROOT_COMBINATORS) {
      if (keyword in inputSchema) problems.push(`${name}: root ${keyword} in the input schema`);
    }
    const properties = isRecord(inputSchema.properties) ? Object.keys(inputSchema.properties) : [];
    for (const property of properties) {
      if (PROPERTY_NAME.test(property)) continue;
      problems.push(
        `${name}: the top-level property name ${JSON.stringify(property)} is not 1 to 64 characters from A-Z, a-z, 0-9, _, . and -`,
      );
    }
    return problems;
  });
