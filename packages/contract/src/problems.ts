// Problems in a tool request, worded for the agent that must fix it: each names its field,
// the question it is in when that question has a usable ID, and the expected shape, and the problems of a
// request come in document order, so the first problems come first.

import type { ErrorObject } from "ajv/dist/2020";
import { PAGE_LIMITS } from "./page/limits.ts";
import type { Problem } from "./validate.ts";

/** A problem in a tool request. */
export type RequestProblem = Problem & {
  /** The question the problem is in, when it has a usable ID. */
  readonly questionId?: string;
  /** The field: from the question when `questionId` is set, else from the request. */
  readonly field: string;
  /** The shape the field must have, in words. */
  readonly expected: string;
};

export type Segments = readonly string[];

/** Where a schema error points, and whether it is about an unknown or a missing field. */
export type Located = {
  readonly segments: Segments;
  readonly kind: "unknown" | "missing" | "invalid";
};

/** How a request's problems are worded. */
export type Wording = {
  /** The field name of the whole request. */
  readonly root: string;
  /** The expected shape of each field, by key (`actions[].question.id`). */
  readonly expected: Readonly<Record<string, string>>;
  /** What each object holds, by key, for a field it does not define. */
  readonly fields: Readonly<Record<string, string>>;
  /** The question a path is in, with the path from it, when it has a usable ID. */
  readonly questionOf?: (value: unknown, segments: Segments) => QuestionPath | undefined;
  /** The key of a path in `expected` and `fields`, when it depends on the value; `keyOf` otherwise. */
  readonly keyOf?: (value: unknown, segments: Segments) => string;
};

export type QuestionPath = {
  readonly questionId: string;
  readonly rest: Segments;
};

export const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const isIndex = (segment: string): boolean => /^(0|[1-9][0-9]*)$/.test(segment);

export const pointer = (segments: Segments): string =>
  segments.length === 0
    ? "/"
    : segments.map((part) => `/${part.replaceAll("~", "~0").replaceAll("/", "~1")}`).join("");

/** The segments of a JSON Pointer; none for the whole value. */
export const segmentsOf = (path: string): string[] =>
  path === "" || path === "/"
    ? []
    : path
        .slice(1)
        .split("/")
        .map((part) => part.replaceAll("~1", "/").replaceAll("~0", "~"));

const joined = (segments: Segments, index: (part: string) => string): string =>
  segments.map((part, at) => (isIndex(part) ? index(part) : at === 0 ? part : `.${part}`)).join("");

/** `actions[1].item` from ["actions", "1", "item"]. */
const fieldOf = (segments: Segments): string => joined(segments, (part) => `[${part}]`);

/** The key of a field in a wording's tables: `actions[].item`. */
export const keyOf = (segments: Segments): string => joined(segments, () => "[]");

// The key of a path in a wording's tables, by the wording's own rule when it has one.
const keyIn = (wording: Wording, value: unknown, segments: Segments): string =>
  wording.keyOf === undefined ? keyOf(segments) : wording.keyOf(value, segments);

export const located = (error: ErrorObject): Located => {
  const segments = segmentsOf(error.instancePath);
  // A discriminator picks a schema by a property, `type` or `action`: its error is that property's.
  if (error.keyword === "discriminator") {
    const kind = error.params.tagValue === undefined ? "missing" : "invalid";
    return { segments: [...segments, String(error.params.tag)], kind };
  }
  if (error.keyword === "additionalProperties") {
    return { segments: [...segments, String(error.params.additionalProperty)], kind: "unknown" };
  }
  if (error.keyword === "required") {
    return { segments: [...segments, String(error.params.missingProperty)], kind: "missing" };
  }
  return { segments, kind: "invalid" };
};

/**
 * A problem at a field. `message` may hold `{where}`, which becomes the field, preceded by its
 * question when the question has a usable ID.
 */
export const problemAt = (
  wording: Wording,
  value: unknown,
  segments: Segments,
  message: string,
  expected: string,
): RequestProblem => {
  const item = wording.questionOf?.(value, segments);
  const field = item
    ? fieldOf(item.rest)
    : segments.length === 0
      ? wording.root
      : fieldOf(segments);
  const where = item ? `question "${item.questionId}", ${field}` : field;
  return {
    path: pointer(segments),
    ...(item ? { questionId: item.questionId } : {}),
    field,
    expected,
    message: message.replace("{where}", where),
  };
};

/** The expected shape of a field in a wording, by its path in `value`. */
export const expectedAt = (wording: Wording, segments: Segments, value?: unknown): string =>
  wording.expected[keyIn(wording, value, segments)] ?? "a value the contract defines";

/** A schema error, worded. */
export const schemaProblem = (
  wording: Wording,
  value: unknown,
  { segments, kind }: Located,
): RequestProblem => {
  if (kind === "unknown") {
    const parent = keyIn(wording, value, segments.slice(0, -1));
    const allowed = wording.fields[parent] ?? "the field is not defined";
    return problemAt(wording, value, segments, `{where} is not accepted: ${allowed}`, allowed);
  }
  const expected = expectedAt(wording, segments, value);
  if (kind === "missing") {
    return problemAt(wording, value, segments, `{where} is required: ${expected}`, expected);
  }
  if (segments.length === 0) {
    const message = `${wording.root} must be ${expected}`;
    return problemAt(wording, value, segments, message, expected);
  }
  return problemAt(wording, value, segments, `{where} must be ${expected}`, expected);
};

// Each JSON Pointer of the value down to `ORDER_DEPTH` levels, in document order. The walk keeps
// its own stack and stops at that depth, so a value nested deeper than the call stack allows is
// still ordered in linear time, never thrown on: a problem below it sorts at its ancestor there.
const ORDER_DEPTH = PAGE_LIMITS.valueDepth + 1;

const documentOrder = (value: unknown): Map<string, number> => {
  const order = new Map<string, number>();
  const stack: [unknown, string[]][] = [[value, []]];
  for (let next = stack.pop(); next !== undefined; next = stack.pop()) {
    const [node, segments] = next;
    order.set(pointer(segments), order.size);
    if (segments.length >= ORDER_DEPTH) continue;
    const children: [string | number, unknown][] = Array.isArray(node)
      ? [...node.entries()]
      : isRecord(node)
        ? Object.entries(node)
        : [];
    for (let i = children.length - 1; i >= 0; i -= 1) {
      const [key, child] = children[i] as [string | number, unknown];
      stack.push([child, [...segments, String(key)]]);
    }
  }
  return order;
};

/**
 * The problems without repeats, in document order: a problem sorts at its field, or at the nearest
 * field above it that the request holds, as for a missing field.
 */
export const inDocumentOrder = (value: unknown, problems: readonly RequestProblem[]) => {
  const order = documentOrder(value);
  const rank = (path: string): number => {
    const segments = segmentsOf(path);
    for (let length = segments.length; length > 0; length -= 1) {
      const index = order.get(pointer(segments.slice(0, length)));
      if (index !== undefined) return index;
    }
    return 0;
  };
  const seen = new Set<string>();
  return (
    problems
      // One problem per field: the schema's and a check of the same rule word it differently.
      .filter(({ path }) => {
        if (seen.has(path)) return false;
        seen.add(path);
        return true;
      })
      .map((entry, position) => ({ entry, position, rank: rank(entry.path) }))
      .sort((a, b) => a.rank - b.rank || a.position - b.position)
      .map(({ entry }) => entry)
  );
};
