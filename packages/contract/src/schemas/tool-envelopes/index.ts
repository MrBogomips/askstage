// The tool envelopes: the five tools' requests and results.

import type { LinkInput } from "../../page/links.ts";
import type { PlainQuestion } from "../../page/plain.ts";
import type { SchemaSet } from "../../versions.ts";
import type { Json } from "../input/index.ts";
import type {
  AnswerSource,
  AskState,
  OutputEvent,
  PageRef,
  QuestionState,
} from "../output/index.ts";
import { OUTPUT_FORMAT_VERSION, type UnavailableReason } from "../output/index.ts";
import askResult from "./ask-result.json" with { type: "json" };
import askUnavailable from "./ask-unavailable.json" with { type: "json" };
import collectRequest from "./collect-request.json" with { type: "json" };
import collectResult from "./collect-result.json" with { type: "json" };
import fetchOutcome from "./fetch-outcome.json" with { type: "json" };
import fetchRequest from "./fetch-request.json" with { type: "json" };
import fetchResult from "./fetch-result.json" with { type: "json" };
import snapshotOutcome from "./snapshot-outcome.json" with { type: "json" };
import snapshotRequest from "./snapshot-request.json" with { type: "json" };
import snapshotResult from "./snapshot-result.json" with { type: "json" };
import updateOutcome from "./update-outcome.json" with { type: "json" };
import updateResult from "./update-result.json" with { type: "json" };
import versions from "./versions.json" with { type: "json" };

// 1.1: the applied action `feedback`. 1.2: a fetched question's links and the applied action
// `links` (Issue #82).
export const TOOL_ENVELOPES_VERSION = "1.2";

export const toolEnvelopes: SchemaSet = {
  name: "tool-envelopes",
  title: "tool envelopes",
  owner: "mcp-tools",
  version: TOOL_ENVELOPES_VERSION,
  schemas: [
    versions,
    askResult,
    askUnavailable,
    collectRequest,
    collectResult,
    fetchRequest,
    fetchResult,
    fetchOutcome,
    updateResult,
    updateOutcome,
    snapshotRequest,
    snapshotResult,
    snapshotOutcome,
  ],
};

export type ResultVersions = { readonly result: string; readonly output: string };

/** The versions every result names. */
export const RESULT_VERSIONS: ResultVersions = {
  result: TOOL_ENVELOPES_VERSION,
  output: OUTPUT_FORMAT_VERSION,
};

type Head = { readonly versions: ResultVersions; readonly epoch: string; readonly askId: string };
type Unchecked = { readonly unchecked?: true };

/** A warning the `ask` result carries: the session runs without AskStage's hooks. */
export type Warning = { readonly code: "no-hooks"; readonly message: string };

export type AskResult = Head & {
  readonly state: AskState;
  readonly cursor: string;
  readonly board: string;
  readonly warnings?: readonly [Warning, ...Warning[]];
};

export type AskUnavailableResult = Head & {
  readonly outcome: "unavailable";
  readonly reason: UnavailableReason;
  readonly message: string;
};

export type CollectRequest = {
  readonly asks: readonly { readonly askId: string; readonly after: string }[];
  readonly wait?: { readonly askId: string; readonly questionId: string };
};

export type CollectAskEntry = Unchecked & {
  readonly askId: string;
  readonly state: AskState;
  readonly cursor: string;
  readonly events: readonly OutputEvent[];
  /** Who closed the ask, when the user or the agent did. */
  readonly closed?: { readonly by: "user" | "agent" };
};

export type CollectResult = {
  readonly versions: ResultVersions;
  readonly epoch: string;
  readonly asks: readonly CollectAskEntry[];
  readonly more?: true;
  /** Why a waiting collect ended without an event for its question. */
  readonly outcome?: "open" | "postponed" | "closed";
};

export type FetchRequest = { readonly askId: string; readonly questionId: string };

/** One question as the session process holds it now (page contract, section 6.4). */
export type FetchQuestion = {
  readonly id: string;
  readonly wording: number;
  readonly title: string;
  readonly topic?: string;
  readonly plain?: PlainQuestion;
  /** The links as declared (added in 1.2): never a key, a kind or a trace of an opening. */
  readonly links?: readonly LinkInput[];
  readonly status: QuestionState;
  readonly answer?: {
    readonly value: Json;
    readonly summary: string;
    readonly source: AnswerSource;
    readonly page?: PageRef;
    readonly when?: string;
  };
  readonly declined?: { readonly reason?: string; readonly when?: string };
  readonly page?: PageRef & { readonly questions: readonly string[] };
};

export type FetchResult = Head &
  Unchecked & {
    readonly state: AskState;
    readonly question: FetchQuestion;
  };

export type FetchOutcomeResult = Head &
  Unchecked & {
    readonly outcome: "discarded" | "deleted" | "unknown-question";
    readonly questionId?: string;
  };

export type AppliedAction = {
  readonly action:
    | "add"
    | "change"
    | "delete"
    | "page"
    | "links"
    | "answer"
    | "reply"
    | "activity"
    | "close"
    | "feedback";
  readonly questionId?: string;
  readonly wording?: number;
  readonly file?: string;
  readonly rev?: number;
};

export type UpdateResult = Head &
  Unchecked & {
    readonly state: AskState;
    readonly applied: readonly AppliedAction[];
  };

export type UpdateOutcomeResult = Head & { readonly outcome: "closed" | "discarded" };

export type SnapshotRequest = { readonly askId: string };

export type SnapshotResult = Head &
  Unchecked & {
    readonly state: AskState;
    readonly path: string;
  };

export type SnapshotOutcomeResult = Head & { readonly outcome: "discarded" };
