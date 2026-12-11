// The input format: what the agent sends to `ask` and `update` (page contract, sections 3 and 6.2).

import type { FeedbackDraft } from "../../feedback.ts";
import type { LinkInput } from "../../page/links.ts";
import type { PlainQuestion } from "../../page/plain.ts";
import type { SchemaSet } from "../../versions.ts";
import ask from "./ask.json" with { type: "json" };
import id from "./id.json" with { type: "json" };
import link from "./link.json" with { type: "json" };
import page from "./page.json" with { type: "json" };
import plain from "./plain.json" with { type: "json" };
import question from "./question.json" with { type: "json" };
import update from "./update.json" with { type: "json" };

// 1.1: the update action `feedback`. 1.2: links on the ask and on a question, and the update action
// `links` (Issue #82). 1.3: the `reply` action's optional `thread` (Issue #197).
export const INPUT_FORMAT_VERSION = "1.3";

export const inputFormat: SchemaSet = {
  name: "input",
  title: "input format",
  owner: "contract",
  version: INPUT_FORMAT_VERSION,
  schemas: [id, plain, link, question, page, ask, update],
};

/** A JSON value, as an answer's value holds. */
export type Json =
  | null
  | boolean
  | number
  | string
  | readonly Json[]
  | { readonly [key: string]: Json };

export type QuestionInput = {
  readonly id: string;
  readonly title: string;
  readonly topic?: string;
  readonly plain?: PlainQuestion;
  /** Added in 1.2: at most 10, counted inside the question's 12,000 characters. */
  readonly links?: readonly LinkInput[];
};

export type PageInput = { readonly file: string; readonly questions: readonly string[] };

export type AskInput = {
  readonly askId: string;
  readonly title?: string;
  readonly agentName?: string;
  readonly expectedUser?: string;
  readonly questions: readonly [QuestionInput, ...QuestionInput[]];
  readonly pages?: readonly PageInput[];
  /** Added in 1.2: at most 20. */
  readonly links?: readonly LinkInput[];
};

export type AddAction = {
  readonly action: "add";
  readonly question: QuestionInput;
  readonly after?: string;
};
export type ChangeAction = {
  readonly action: "change";
  readonly questionId: string;
  readonly title?: string;
  readonly topic?: string;
  readonly plain?: PlainQuestion;
};
export type DeleteAction = { readonly action: "delete"; readonly questionId: string };
export type PageAction = {
  readonly action: "page";
  readonly file: string;
  readonly questions: readonly string[];
};
/** Replaces the links of the ask, or of one question (added in 1.2). */
export type LinksAction = {
  readonly action: "links";
  readonly links: readonly LinkInput[];
  readonly questionId?: string;
};
export type TerminalAnswerAction = {
  readonly action: "answer";
  readonly questionId: string;
  readonly value: Json;
  readonly summary: string;
};
export type ReplyAction = {
  readonly action: "reply";
  readonly text: string;
  readonly questionId?: string;
  readonly to?: string;
  /** From 1.3: the thread of a user's question about a file that this reply answers (Issue #197). */
  readonly thread?: string;
};
export type ActivityAction = { readonly action: "activity"; readonly text: string };
export type CloseAction = { readonly action: "close"; readonly reason: string };
/** The drafted Issue for the shell's feedback dialog (added in 1.1). */
export type FeedbackAction = { readonly action: "feedback" } & FeedbackDraft;

export type UpdateAction =
  | AddAction
  | ChangeAction
  | DeleteAction
  | PageAction
  | LinksAction
  | TerminalAnswerAction
  | ReplyAction
  | ActivityAction
  | CloseAction
  | FeedbackAction;

export type UpdateInput = {
  readonly askId: string;
  readonly actions: readonly [UpdateAction, ...UpdateAction[]];
};
