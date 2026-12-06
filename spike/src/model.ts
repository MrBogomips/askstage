// The state one ask holds in the session process, and the input shapes the contract defines.
// The spike validates by hand; the product uses its schema library.

import { ID_PATTERN, LIMITS } from "./policy.ts";

export interface PlainOption {
  readonly id: string;
  readonly label: string;
  readonly description?: string;
  readonly recommended?: boolean;
}

/** The built-in renderer's input: text, options, a free answer. */
export interface PlainQuestion {
  readonly text: string;
  readonly options?: readonly PlainOption[];
  readonly multiple?: boolean;
  readonly free?: boolean;
}

export interface QuestionInput {
  readonly id: string;
  readonly title: string;
  readonly topic?: string;
  readonly plain?: PlainQuestion;
}

export interface PageInput {
  readonly file: string;
  readonly questions: readonly string[];
}

export interface AskInput {
  readonly askId: string;
  readonly title?: string;
  readonly agentName?: string;
  readonly questions: readonly QuestionInput[];
  readonly pages?: readonly PageInput[];
}

export type QuestionStatus = "open" | "answered" | "postponed" | "declined";
export type AnswerSource = "page" | "plain" | "terminal";

/** The page revision that produced an answer. */
export interface PageRef {
  readonly file: string;
  readonly rev: number;
}

export interface Answer {
  readonly value: unknown;
  readonly summary: string;
  readonly source: AnswerSource;
  /** Set when a page produced the value: which file, at which revision. */
  readonly page?: PageRef;
}

/** An unsent answer, as the session holds it for the shell. */
export interface Draft extends Answer {
  /** Counts the unsent answers of the ask: "Send" names the one the user was shown. */
  readonly rev: number;
}

export interface Question {
  id: string;
  /** The number of the question's wording: 1 at first, one more at each `change`. */
  rev: number;
  title: string;
  topic: string;
  plain?: PlainQuestion;
  status: QuestionStatus;
  answer?: Answer;
  declineReason?: string;
}

export interface Page {
  file: string;
  questions: string[];
  rev: number;
  bytes: Uint8Array;
}

export interface ThreadEntry {
  readonly from: "user" | "agent";
  readonly text: string;
  readonly when: string;
  readonly questionId?: string;
  readonly change?: boolean;
  /** Set on a user's message: the cursor of its event. */
  readonly cursor?: string;
  /** Set on an agent's reply: the cursor of the message it answers. */
  readonly to?: string;
}

export type AskEvent =
  | { readonly type: "answer"; readonly questionId: string; readonly value: unknown; readonly summary: string; readonly source: AnswerSource; readonly page?: PageRef }
  | { readonly type: "declined"; readonly questionId: string; readonly reason?: string }
  | { readonly type: "postponed"; readonly questionId: string }
  | { readonly type: "chat"; readonly text: string; readonly questionId?: string; readonly change?: boolean }
  | { readonly type: "closed"; readonly by: "user"; readonly unanswered: readonly string[] };

export interface LoggedEvent {
  readonly seq: number;
  readonly when: string;
  readonly event: AskEvent;
}

export interface Closing {
  readonly by: "user" | "agent";
  readonly reason?: string;
  readonly discardedDrafts: number;
}

export interface Ask {
  askId: string;
  title: string;
  agentName: string;
  token: string;
  questions: Question[];
  pages: Page[];
  events: LoggedEvent[];
  /** The highest sequence number a tool result has returned to the agent. */
  received: number;
  thread: ThreadEntry[];
  /** Unsent answers. No tool reads this record. */
  drafts: Map<string, Draft>;
  draftCount: number;
  /** The last revision number given to each page file, kept when the page is removed: a number is never used twice. */
  revisions: Map<string, number>;
  /** The last wording number given to each question ID, kept when the question is deleted, for the same reason. */
  wordings: Map<string, number>;
  activity: string;
  closed: Closing | null;
}

export type Problems = string[];

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

/** Refuses any key the shape does not name, so a retired field such as `delivery` fails loudly. */
export function onlyKeys(value: Record<string, unknown>, allowed: readonly string[], at: string, problems: Problems): void {
  for (const key of Object.keys(value)) if (!allowed.includes(key)) problems.push(`${at}.${key}: unknown field`);
}

export function isText(value: unknown, maxChars: number): value is string {
  return typeof value === "string" && value.length > 0 && value.length <= maxChars;
}

/**
 * Characters that do not show, or that change how the text around them reads: the control
 * characters (C0, DEL, C1), every format character (the direction controls, the zero-width
 * characters, the tag characters), the line and paragraph separators, lone surrogates, private-use
 * code points, and whatever else Unicode marks as ignorable when shown.
 * The shell holds the same pattern: keep the two alike.
 */
export const HIDDEN = /[\p{Cc}\p{Cf}\p{Zl}\p{Zp}\p{Cs}\p{Co}\p{Default_Ignorable_Code_Point}]/u;

/** Let through in one-line text, because honest text needs them: the zero-width non-joiner and joiner, the emoji variation selector. */
const NEEDED = /[\u200c\u200d\ufe0f]/g;

/** Characters that are symbols or letters by category and show nothing: the braille blank, the Hangul fillers, the object replacement, the null notehead. */
const BLANK = /[\u2800\u3164\u115f\u1160\uffa0\ufffc\u{1d159}]/gu;

/** Something to see: a letter, a digit, a punctuation mark or a symbol. A mark alone, or white space, is not. */
const SHOWS = /[\p{L}\p{N}\p{P}\p{S}]/u;

/** One line of text for the shell to show beside its own words: nothing hidden in it, and something to see. */
export function isOneLine(value: unknown, maxChars: number): value is string {
  if (!isText(value, maxChars)) return false;
  const rest = value.replace(NEEDED, "");
  return !HIDDEN.test(rest) && SHOWS.test(rest.replace(BLANK, ""));
}

/**
 * The value of an answer given in the plain form: `{ options, text }`, the IDs of the options chosen in the
 * order of the declaration and the free answer as typed. Returns it in that order, or null for any other shape.
 */
export function plainValueOf(plain: PlainQuestion, value: unknown): { options: string[]; text: string } | null {
  if (!isRecord(value) || Object.keys(value).sort().join() !== "options,text") return null;
  const { options, text } = value;
  if (!Array.isArray(options) || typeof text !== "string") return null;
  const declared = (plain.options ?? []).map((option) => option.id);
  if (options.some((id) => typeof id !== "string" || !declared.includes(id)) || new Set(options).size !== options.length) return null;
  if (options.length > 1 && plain.multiple !== true) return null;
  if (text !== "" && plain.free === false) return null;
  if (options.length === 0 && text.trim() === "") return null;
  return { options: declared.filter((id) => options.includes(id)), text };
}

function checkPlain(value: unknown, at: string, problems: Problems): void {
  if (!isRecord(value)) return void problems.push(`${at}: must be an object`);
  onlyKeys(value, ["text", "options", "multiple", "free"], at, problems);
  if (!isText(value.text, LIMITS.plainTextChars)) problems.push(`${at}.text: text of at most ${LIMITS.plainTextChars} characters`);
  for (const flag of ["multiple", "free"]) {
    if (value[flag] !== undefined && typeof value[flag] !== "boolean") problems.push(`${at}.${flag}: must be a boolean`);
  }
  if (value.options === undefined) return;
  if (!Array.isArray(value.options) || value.options.length > LIMITS.options) {
    return void problems.push(`${at}.options: at most ${LIMITS.options} options`);
  }
  const seen = new Set<string>();
  value.options.forEach((option, index) => {
    const here = `${at}.options[${index}]`;
    if (!isRecord(option)) return void problems.push(`${here}: must be an object`);
    onlyKeys(option, ["id", "label", "description", "recommended"], here, problems);
    if (typeof option.id !== "string" || !ID_PATTERN.test(option.id) || seen.has(option.id)) problems.push(`${here}.id: a unique identifier`);
    else seen.add(option.id);
    if (!isOneLine(option.label, LIMITS.optionChars)) problems.push(`${here}.label: one line of at most ${LIMITS.optionChars} characters`);
    if (option.description !== undefined && !isText(option.description, LIMITS.plainTextChars)) problems.push(`${here}.description: text`);
    if (option.recommended !== undefined && typeof option.recommended !== "boolean") problems.push(`${here}.recommended: must be a boolean`);
  });
}

export function checkQuestion(value: unknown, at: string, problems: Problems): value is QuestionInput {
  const before = problems.length;
  if (!isRecord(value)) {
    problems.push(`${at}: must be an object`);
    return false;
  }
  onlyKeys(value, ["id", "title", "topic", "plain"], at, problems);
  if (typeof value.id !== "string" || !ID_PATTERN.test(value.id)) problems.push(`${at}.id: 1 to ${LIMITS.idChars} characters of A-Z a-z 0-9 _ -`);
  if (!isOneLine(value.title, LIMITS.titleChars)) problems.push(`${at}.title: one line of at most ${LIMITS.titleChars} characters`);
  if (value.topic !== undefined && !isOneLine(value.topic, LIMITS.topicChars)) problems.push(`${at}.topic: one line of at most ${LIMITS.topicChars} characters`);
  if (value.plain !== undefined) checkPlain(value.plain, `${at}.plain`, problems);
  // A question travels whole in one tool result, beside its answer.
  if (problems.length === before && JSON.stringify(value).length > LIMITS.questionChars) problems.push(`${at}: at most ${LIMITS.questionChars} characters as JSON text`);
  return problems.length === before;
}

export function checkPageInput(value: unknown, at: string, problems: Problems): value is PageInput {
  const before = problems.length;
  if (!isRecord(value)) {
    problems.push(`${at}: must be an object`);
    return false;
  }
  onlyKeys(value, ["file", "questions"], at, problems);
  if (typeof value.file !== "string") problems.push(`${at}.file: a path under .askstage/pages`);
  const ids = value.questions;
  if (!Array.isArray(ids) || ids.length === 0 || ids.some((id) => typeof id !== "string") || new Set(ids).size !== ids.length) {
    problems.push(`${at}.questions: at least one question ID, none twice`);
  }
  return problems.length === before;
}

export function checkAskInput(value: unknown, problems: Problems): value is AskInput {
  if (!isRecord(value)) {
    problems.push("input: must be an object");
    return false;
  }
  onlyKeys(value, ["askId", "title", "agentName", "questions", "pages"], "input", problems);
  if (typeof value.askId !== "string" || !ID_PATTERN.test(value.askId)) problems.push("input.askId: an identifier");
  if (value.title !== undefined && !isOneLine(value.title, LIMITS.titleChars)) problems.push("input.title: one line");
  if (value.agentName !== undefined && !isOneLine(value.agentName, LIMITS.topicChars)) problems.push("input.agentName: one line");
  if (!Array.isArray(value.questions) || value.questions.length === 0 || value.questions.length > LIMITS.questions) {
    problems.push(`input.questions: 1 to ${LIMITS.questions} questions`);
  } else {
    value.questions.forEach((question, index) => checkQuestion(question, `input.questions[${index}]`, problems));
  }
  if (value.pages !== undefined) {
    if (!Array.isArray(value.pages) || value.pages.length > LIMITS.pages) problems.push(`input.pages: at most ${LIMITS.pages} pages`);
    else value.pages.forEach((page, index) => checkPageInput(page, `input.pages[${index}]`, problems));
  }
  return problems.length === 0;
}

/**
 * A value is plain JSON within the size and depth limits. Returns its canonical text, or a reason.
 * The walk stops at the first excess, so a hostile value costs at most the limit.
 */
export function readJsonValue(value: unknown): { ok: true; text: string } | { ok: false; reason: string } {
  let budget = LIMITS.valueChars;
  const spend = (text: string): string => {
    budget -= text.length;
    if (budget < 0) throw new Error("too-large");
    return text;
  };
  const write = (node: unknown, depth: number): string => {
    if (depth > LIMITS.valueDepth) throw new Error("too-deep");
    if (node === null || typeof node === "boolean") return spend(String(node));
    if (typeof node === "number") {
      if (!Number.isFinite(node)) throw new Error("not-json");
      return spend(JSON.stringify(node));
    }
    if (typeof node === "string") return spend(JSON.stringify(node));
    // Every character of the text is counted, brackets and colons too: nesting alone must not pass the limit.
    // Array.from visits the holes of a sparse array, which are not JSON; map would skip them.
    if (Array.isArray(node)) return `${spend("[")}${Array.from(node, (item, index) => (index ? spend(",") : "") + write(item, depth + 1)).join("")}${spend("]")}`;
    if (typeof node === "object" && Object.getPrototypeOf(node) === Object.prototype) {
      const record = node as Record<string, unknown>;
      const parts = Object.keys(record).map((key, index) => `${index ? spend(",") : ""}${spend(JSON.stringify(key))}${spend(":")}${write(record[key], depth + 1)}`);
      return `${spend("{")}${parts.join("")}${spend("}")}`;
    }
    throw new Error("not-json");
  };
  try {
    return { ok: true, text: write(value, 0) };
  } catch (error) {
    return { ok: false, reason: error instanceof Error ? error.message : "not-json" };
  }
}

export function askStateOf(ask: Ask): "waiting" | "partly-answered" | "answered" | "closed" {
  if (ask.closed) return "closed";
  const settled = ask.questions.filter((question) => question.status === "answered" || question.status === "declined");
  const touched = ask.questions.some((question) => question.status !== "open");
  if (!touched) return "waiting";
  const pending = ask.questions.some((question) => question.status === "open");
  return !pending && settled.length > 0 ? "answered" : "partly-answered";
}

export function pageOf(ask: Ask, questionId: string): Page | undefined {
  return ask.pages.find((page) => page.questions.includes(questionId));
}

/** Every question has exactly one way to be answered: a page, or the built-in renderer. */
export function coverageProblems(ask: Ask): Problems {
  const problems: Problems = [];
  const ids = new Set(ask.questions.map((question) => question.id));
  if (ids.size !== ask.questions.length) problems.push("questions: an ID is used twice");
  const covered = new Map<string, string>();
  for (const page of ask.pages) {
    for (const id of page.questions) {
      if (!ids.has(id)) problems.push(`page ${page.file}: question "${id}" is not declared`);
      else if (covered.has(id)) problems.push(`question "${id}": covered by two pages`);
      else covered.set(id, page.file);
    }
  }
  for (const question of ask.questions) {
    if (covered.has(question.id) && question.plain) problems.push(`question "${question.id}": has a page and a plain form; choose one`);
    if (!covered.has(question.id) && !question.plain) problems.push(`question "${question.id}": needs a page or a plain form`);
  }
  return problems;
}
