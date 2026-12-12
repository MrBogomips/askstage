// The message bridge between a page and the shell (page contract, section 5): the four messages,
// and the shell's check of what a page posts. A message that did not come from the page's frame is
// not checked at all: the shell drops it before (`foreign-source`).

import { checkCiteMessage, type PageCite } from "./cite-message.ts";
import { type JsonValueRefusal, readJsonValue } from "./json-value.ts";
import { PAGE_CONTRACT_VERSION, PAGE_LIMITS } from "./limits.ts";
import { checkSizeMessage, type PageSize } from "./size-message.ts";
import { isOneLine } from "./text.ts";

export type QuestionStatus = "open" | "answered" | "postponed" | "declined";

export type ReadyMessage = { readonly askstage: 1; readonly type: "ready" };

export type AnswerMessage = {
  readonly askstage: 1;
  readonly type: "answer";
  readonly question: string;
  readonly value: unknown;
  readonly summary?: string;
};

/** A page asks the shell to show one of its question's declared links, by name (added in 1.5). */
export type CiteMessage = {
  readonly askstage: 1;
  readonly type: "cite";
  readonly link: string;
  readonly anchor?: string;
  readonly lines?: string;
};

/** A page reports the size of its content, in CSS pixels, for the user's "Width" and "Whole page" (added in 1.10). */
export type SizeMessage = {
  readonly askstage: 1;
  readonly type: "size";
  readonly width: number;
  readonly height: number;
};

export type StateQuestion = {
  readonly id: string;
  readonly title: string;
  readonly topic?: string;
  readonly status: QuestionStatus;
  readonly answer?: { readonly value: unknown; readonly summary: string; readonly sent: boolean };
};

export type ClosedBy = { readonly by: "user" | "agent"; readonly reason?: string };

export type StateMessage = {
  readonly askstage: 1;
  readonly type: "state";
  readonly questions: readonly StateQuestion[];
  readonly active: string | null;
  readonly theme: {
    readonly mode: "dark" | "light";
    readonly tokens: Readonly<Record<string, string>>;
  };
  readonly closed: ClosedBy | null;
};

export type ClosedMessage = { readonly askstage: 1; readonly type: "closed" } & ClosedBy;

/** Why the shell refused a page's message (section 5.2); the names are informative. */
export type BridgeRefusal =
  | "foreign-source"
  | "not-a-message"
  | "wrong-version"
  | "unknown-type"
  | "question"
  | "summary"
  | "cite"
  | "size"
  | JsonValueRefusal
  | "not-covered"
  | "locked"
  | "closed"
  | "outdated-page"
  | "outdated-question"
  | "no-user-act"
  | "repeated-answer";

/** A page's message the shell takes: `ready`, a cite, a size, or an answer with its value's JSON text. */
export type PageMessage =
  | { readonly type: "ready" }
  | ({ readonly type: "cite" } & PageCite)
  | ({ readonly type: "size" } & PageSize)
  | {
      readonly type: "answer";
      readonly question: string;
      /** The value as plain JSON, re-read from its own text: nothing of the page's objects is kept. */
      readonly value: unknown;
      readonly summary?: string;
    };

const isPlainObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" &&
  value !== null &&
  !Array.isArray(value) &&
  Object.getPrototypeOf(value) === Object.prototype;

/**
 * Checks a message from the page's own frame against the contract and the page's questions:
 * `covers` says whether a question ID is one of this page's. The shell's own state (sent, closed,
 * outdated) is checked after, by whoever holds it.
 */
export const checkPageMessage = (
  data: unknown,
  covers: (questionId: string) => boolean,
):
  | { readonly ok: true; readonly message: PageMessage }
  | { readonly ok: false; readonly reason: BridgeRefusal } => {
  if (!isPlainObject(data)) return { ok: false, reason: "not-a-message" };
  if (data.askstage !== PAGE_CONTRACT_VERSION) return { ok: false, reason: "wrong-version" };
  if (data.type === "ready") return { ok: true, message: { type: "ready" } };
  if (data.type === "cite") {
    const cite = checkCiteMessage(data);
    return cite.ok
      ? { ok: true, message: { type: "cite", ...cite.cite } }
      : { ok: false, reason: "cite" };
  }
  if (data.type === "size") {
    const size = checkSizeMessage(data);
    return size.ok
      ? { ok: true, message: { type: "size", ...size.size } }
      : { ok: false, reason: "size" };
  }
  if (data.type !== "answer") return { ok: false, reason: "unknown-type" };
  const { question, value, summary } = data;
  if (typeof question !== "string" || question.length === 0 || question.length > 64) {
    return { ok: false, reason: "question" };
  }
  if (!covers(question)) return { ok: false, reason: "not-covered" };
  if (value === null) {
    if (summary !== undefined && !isOneLine(summary, PAGE_LIMITS.summaryChars)) {
      return { ok: false, reason: "summary" };
    }
    return { ok: true, message: { type: "answer", question, value: null } };
  }
  if (!isOneLine(summary, PAGE_LIMITS.summaryChars)) return { ok: false, reason: "summary" };
  const read = readJsonValue(value);
  if (!read.ok) return { ok: false, reason: read.reason };
  return { ok: true, message: { type: "answer", question, value: JSON.parse(read.text), summary } };
};
