// What a live ask holds besides its event log: the questions at their wordings, the pages at their
// revisions, the drafts, the thread, the activity line and the closing. An update and a shell
// command change a copy and keep it only when it is whole; records are replaced, never changed, so a
// copy shares them safely, page bytes included.

import {
  type About,
  type AnswerSource,
  type BoardFeedback,
  type Json,
  type LinkInput,
  PAGE_LIMITS,
  type PageRef,
  type PlainQuestion,
  type QuestionInput,
  type QuestionState,
} from "@askstage/contract";
import { declaredLinks, deriveLinks, type LinkRecord, mintLinks } from "./links.ts";

/** An answer the session holds: sent by the user, or recorded by the agent (`terminal`). */
export type HeldAnswer = {
  readonly value: Json;
  readonly summary: string;
  readonly source: AnswerSource;
  readonly page?: PageRef;
  readonly when: string;
  /** The `seq` of its event; none for an answer the agent recorded, which is no event. */
  readonly seq?: number;
};

export type QuestionRecord = {
  readonly id: string;
  /** The number of this wording of the ID: one more at each `change`, and at a re-add. */
  readonly wording: number;
  readonly title: string;
  readonly topic?: string;
  readonly plain?: PlainQuestion;
  /**
   * The question's links as the shell shows them, with the numbers the ask's counter gave them: the
   * one set derived from its text, its options' descriptions and its declared links (page contract,
   * 3.1).
   */
  readonly links?: readonly LinkRecord[];
  /** The links the agent declared, as it wrote them: what `fetch` returns and the size counts. */
  readonly declared?: readonly LinkInput[];
  readonly status: QuestionState;
  readonly answer?: HeldAnswer;
  readonly declined?: { readonly reason?: string; readonly when: string; readonly seq: number };
};

export type PageRecord = {
  readonly file: string;
  readonly rev: number;
  readonly questions: readonly string[];
  /** The file as read when it was declared at this revision. */
  readonly bytes: Uint8Array;
};

/** An unsent answer. Only the shell's view reads it; no tool returns it. */
export type Draft = {
  /** Counts the ask's drafts: Send names the number the user was shown. */
  readonly number: number;
  readonly value: Json;
  readonly summary: string;
  readonly source: "page" | "plain";
  readonly page?: PageRef;
};

export type ThreadRecord = {
  readonly from: "user" | "agent";
  readonly text: string;
  readonly when: string;
  readonly questionId?: string;
  readonly change?: true;
  /** A user's message about a file (Issue #197): the file, the lines or heading, the passage and the thread. */
  readonly about?: About;
  /** An agent's reply: the thread it answers (Issue #197). */
  readonly thread?: string;
  /** A user's message: the `seq` of its event, for its cursor and whether the agent read it. */
  readonly seq?: number;
  /** An agent's reply: the cursor of the message it answers. */
  readonly to?: string;
  /** The agent's reason for closing. */
  readonly closing?: true;
};

export type Closing = {
  readonly by: "user" | "agent" | "askstage";
  readonly reason?: string;
  readonly discardedDrafts: number;
};

export type Body = {
  /** The ask's own links. */
  links: LinkRecord[];
  /** The last number given to a link of the ask or of its questions: never given twice. */
  linkCount: number;
  questions: QuestionRecord[];
  pages: PageRecord[];
  /** The last wording number given to each question ID, kept after a delete: never given twice. */
  wordings: Map<string, number>;
  /** The last revision given to each page file, kept after the page goes: never given twice. */
  revisions: Map<string, number>;
  /** The IDs deleted and not added again. */
  deleted: Set<string>;
  drafts: Map<string, Draft>;
  draftCount: number;
  thread: ThreadRecord[];
  activity: string;
  /** The agent's latest drafted Issue, for the feedback dialog. */
  feedback?: BoardFeedback;
  closing?: Closing;
};

/** The thread messages a live ask keeps; the shell shows the latest `THREAD_WINDOW` of them. */
export const THREAD_KEPT = 1_000;

/** A copy whose lists and maps are its own; records are shared, since they are never changed. */
export const copyBody = (body: Body): Body => ({
  ...body,
  links: [...body.links],
  questions: [...body.questions],
  pages: [...body.pages],
  wordings: new Map(body.wordings),
  revisions: new Map(body.revisions),
  deleted: new Set(body.deleted),
  drafts: new Map(body.drafts),
  thread: [...body.thread],
});

/** A question at the next wording number of its ID. */
export const newQuestion = (body: Body, input: QuestionInput): QuestionRecord => {
  const wording = (body.wordings.get(input.id) ?? 0) + 1;
  body.wordings.set(input.id, wording);
  body.deleted.delete(input.id);
  const links = mintDerived(body, input.plain, input.links);
  return {
    id: input.id,
    wording,
    title: input.title,
    ...(input.topic === undefined ? {} : { topic: input.topic }),
    ...(input.plain === undefined ? {} : { plain: input.plain }),
    ...(links.length === 0 ? {} : { links }),
    ...(input.links === undefined || input.links.length === 0 ? {} : { declared: input.links }),
    status: "open",
  };
};

/**
 * The links a question shows, derived from its plain form and its declared links and given new
 * numbers. A question that does not derive (the contract refused it before it got here) shows its
 * declared links alone, so nothing cited is ever shown that did not pass.
 */
export const mintDerived = (
  counter: { linkCount: number },
  plain: QuestionInput["plain"],
  declared: readonly LinkInput[] | undefined,
): readonly LinkRecord[] => {
  const derived = deriveLinks(plain, declared);
  return mintLinks(counter, derived.ok ? derived.links : declared);
};

/** A page at the next revision of its file. */
export const newPage = (
  body: Body,
  file: string,
  questions: readonly string[],
  bytes: Uint8Array,
): PageRecord => {
  const rev = (body.revisions.get(file) ?? 0) + 1;
  body.revisions.set(file, rev);
  return { file, rev, questions: [...questions], bytes };
};

export const questionOf = (body: Body, id: unknown): QuestionRecord | undefined =>
  typeof id === "string" ? body.questions.find((question) => question.id === id) : undefined;

export const pageOf = (body: Body, questionId: string): PageRecord | undefined =>
  body.pages.find((page) => page.questions.includes(questionId));

/** Replaces a question's record with a changed copy. */
export const replaceQuestion = (body: Body, next: QuestionRecord): void => {
  body.questions = body.questions.map((question) => (question.id === next.id ? next : question));
};

/** A sent answer and a decline are final, for the user and for the agent. */
export const isFinal = (question: QuestionRecord): boolean =>
  question.status === "answered" || question.status === "declined";

/** Where a question is answered: its page's file, or the plain form. */
export const shownBy = (body: Body, questionId: string): string =>
  pageOf(body, questionId)?.file ?? "plain";

/** Takes questions off every page but `but`; a page left with no question goes. */
export const takeOff = (body: Body, ids: readonly string[], but?: string): void => {
  body.pages = body.pages
    .map((page) =>
      page.file === but || !page.questions.some((id) => ids.includes(id))
        ? page
        : { ...page, questions: page.questions.filter((id) => !ids.includes(id)) },
    )
    .filter((page) => page.questions.length > 0);
};

/** Keeps the thread within `THREAD_KEPT` messages, dropping the oldest. */
export const pushThread = (body: Body, entry: ThreadRecord): void => {
  body.thread = [...body.thread, entry].slice(-THREAD_KEPT);
};

/** A question's declaration as JSON text, as its size is counted: its links as declared inside it. */
export const declarationOf = (question: QuestionRecord): QuestionInput => ({
  id: question.id,
  title: question.title,
  ...(question.topic === undefined ? {} : { topic: question.topic }),
  ...(question.plain === undefined ? {} : { plain: question.plain }),
  ...declaredLinks(question.declared),
});

/** What a question's declaration takes, in characters of JSON text. */
export const declarationSize = (question: QuestionRecord): number =>
  JSON.stringify(declarationOf(question)).length;

/**
 * Every question answered in exactly one way: listed by exactly one page, or with a plain form.
 * Returns the first problem, as a sentence the agent acts on, or undefined.
 */
export const coverageProblem = (body: Body): string | undefined => {
  const shown = new Map<string, string>();
  for (const page of body.pages) {
    for (const id of page.questions) {
      const other = shown.get(id);
      if (other !== undefined) {
        return `the question "${id}" is listed by the pages "${other}" and "${page.file}"; a question is answered by one page only`;
      }
      shown.set(id, page.file);
    }
  }
  for (const question of body.questions) {
    const paged = shown.has(question.id);
    if (paged && question.plain !== undefined) {
      return `the question "${question.id}" has a plain form and is listed by the page "${shown.get(question.id)}"; a question is answered in exactly one way`;
    }
    if (!paged && question.plain === undefined) {
      return `the question "${question.id}" has neither a plain form nor a page that lists it; give it a plain form, or list it in a page`;
    }
  }
  return undefined;
};

/** The limits an update may not pass, after each action. */
export const sizeProblem = (body: Body): string | undefined => {
  if (body.questions.length === 0) return "an ask keeps at least one question: close it instead";
  if (body.questions.length > PAGE_LIMITS.questions)
    return `an ask holds at most ${PAGE_LIMITS.questions} questions`;
  if (body.pages.length > PAGE_LIMITS.pages)
    return `an ask holds at most ${PAGE_LIMITS.pages} pages`;
  return undefined;
};
