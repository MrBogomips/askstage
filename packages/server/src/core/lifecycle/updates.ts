// The agent's `update`: every action applied in order to a copy of the ask's body, kept only when
// all apply and every question is still answered in exactly one way. It appends no event. A sent
// answer and a decline are final: no action rewords, deletes, re-pages or answers them.

import {
  type AppliedAction,
  type ChangeAction,
  type LinksAction,
  PAGE_LIMITS,
  type PageAction,
  readJsonValue,
  type UpdateAction,
} from "@askstage/contract";
import type { LinkChecks, PageFiles } from "../ports.ts";
import {
  type Body,
  copyBody,
  coverageProblem,
  declarationSize,
  isFinal,
  mintDerived,
  newPage,
  newQuestion,
  pushThread,
  questionOf,
  replaceQuestion,
  shownBy,
  sizeProblem,
  takeOff,
} from "./body.ts";
import { draftIssue } from "./feedback.ts";
import { deriveLinks, firstCitedProblem, firstFileProblem, mintLinks } from "./links.ts";

/** Which notifications an applied update owes the subscribers. */
export type UpdateEffects = {
  /** The declaration changed: a question or a page was added, changed or removed. */
  readonly document: boolean;
  /** What the shell's state shows changed: an answer, a draft, the thread or the activity line. */
  readonly state: boolean;
  /** The update closes the ask. */
  readonly closed: boolean;
};

export type UpdateRefusal = {
  /** The index of the action that refused the whole update, or none for the final check. */
  readonly index?: number;
  readonly questionId?: string;
  readonly detail: string;
};

export type AppliedUpdate =
  | {
      readonly ok: true;
      readonly body: Body;
      readonly applied: readonly AppliedAction[];
      readonly effects: UpdateEffects;
    }
  | ({ readonly ok: false } & UpdateRefusal);

export type UpdateContext = {
  readonly pages: PageFiles;
  /** The link files' check; none when the session has no project root. */
  readonly links?: LinkChecks;
  /** The core's time, which a recorded answer and a reply carry. */
  readonly when: string;
  /** Whether a cursor is that of a user's chat message of this ask. */
  readonly isChatCursor: (cursor: string) => boolean;
  /** Whether an ID is the thread of a user's message about a file in this ask (Issue #197). */
  readonly isThread: (thread: string) => boolean;
};

type Step =
  | { readonly ok: true; readonly applied: AppliedAction; readonly document: boolean }
  | { readonly ok: false; readonly questionId?: string; readonly detail: string };

const refused = (detail: string, questionId?: string): Step => ({
  ok: false,
  detail,
  ...(questionId === undefined ? {} : { questionId }),
});
const done = (applied: AppliedAction, document: boolean): Step => ({ ok: true, applied, document });

const FINAL = "the user answered or declined it, which is final";
const READ_FAILED: Record<string, string> = {
  "invalid-path": "is not a path under the pages folder",
  "not-found": "does not exist",
  "not-a-file": "is not a regular file of the pages folder with one name, reached through no link",
  "too-large": `is larger than ${PAGE_LIMITS.pageBytes} bytes`,
  "not-text": "is not UTF-8 text",
};

const KEPT_CHANGING =
  "kept changing while it was read, or its change time is ahead of the clock: write the file once, then declare it again";

/**
 * Why a page file cannot be read, for the agent. A `changing` refusal keeps the reason
 * `not-a-file` and says what happened and what to do (Issue #128); the others are worded by reason.
 */
export const pageReadDetail = (
  file: string,
  read: { readonly reason: string; readonly changing?: boolean },
): string =>
  `the page file "${file}" ${read.changing === true ? KEPT_CHANGING : (READ_FAILED[read.reason] ?? "cannot be read")}`;

const missing = (body: Body, id: string): Step =>
  refused(
    body.deleted.has(id) ? `the question "${id}" was deleted` : `the ask has no question "${id}"`,
    id,
  );

// Why a question's one set of links is refused: a link its text writes that breaks a rule, more than
// ten links, or a cited file that is not there. The declared links' own files are looked at apart.
const derivationProblem = (
  context: UpdateContext,
  plain: Parameters<typeof deriveLinks>[0],
  declared: Parameters<typeof deriveLinks>[1],
): string | undefined => {
  const derived = deriveLinks(plain, declared);
  return derived.ok ? firstCitedProblem(context.links, derived, declared) : derived.detail;
};

const add = (
  body: Body,
  action: Extract<UpdateAction, { action: "add" }>,
  context: UpdateContext,
): Step => {
  const { question, after } = action;
  if (questionOf(body, question.id) !== undefined) {
    return refused(`the ask already holds a question "${question.id}"`, question.id);
  }
  const unlinked = firstFileProblem(context.links, question.links);
  if (unlinked !== undefined) return refused(`${unlinked.field}: ${unlinked.detail}`, question.id);
  const underived = derivationProblem(context, question.plain, question.links);
  if (underived !== undefined) return refused(underived, question.id);
  const at =
    after === undefined
      ? body.questions.length
      : body.questions.findIndex((each) => each.id === after) + 1;
  if (at === 0) return refused(`the ask has no question "${after}" to add after`, question.id);
  const record = newQuestion(body, question);
  body.questions = [...body.questions.slice(0, at), record, ...body.questions.slice(at)];
  return done({ action: "add", questionId: record.id, wording: record.wording }, true);
};

const change = (body: Body, action: ChangeAction, context: UpdateContext): Step => {
  const question = questionOf(body, action.questionId);
  if (question === undefined) return missing(body, action.questionId);
  if (isFinal(question)) return refused(`it cannot be changed: ${FINAL}`, question.id);
  // A new plain form is a new text: the links its text and descriptions cite are derived again,
  // with new numbers, and the old numbers are retired (F7).
  if (action.plain !== undefined) {
    const underived = derivationProblem(context, action.plain, question.declared);
    if (underived !== undefined) return refused(underived, question.id);
  }
  const wording = (body.wordings.get(question.id) ?? question.wording) + 1;
  body.wordings.set(question.id, wording);
  const links =
    action.plain === undefined
      ? question.links
      : mintDerived(body, action.plain, question.declared);
  const { links: _, ...kept } = question;
  const next = {
    ...kept,
    wording,
    title: action.title ?? question.title,
    ...(action.topic === undefined ? {} : { topic: action.topic }),
    ...(action.plain === undefined ? {} : { plain: action.plain }),
    ...(links === undefined || links.length === 0 ? {} : { links }),
  };
  const size = declarationSize(next);
  if (size > PAGE_LIMITS.questionChars) {
    return refused(
      `the changed question takes ${size} characters as JSON text, more than the ${PAGE_LIMITS.questionChars} allowed`,
      question.id,
    );
  }
  // A plain form given to a question a page shows takes it off that page.
  if (action.plain !== undefined) takeOff(body, [question.id]);
  replaceQuestion(body, next);
  // The draft was made for the earlier wording.
  body.drafts.delete(question.id);
  return done({ action: "change", questionId: question.id, wording }, true);
};

const remove = (body: Body, questionId: string): Step => {
  const question = questionOf(body, questionId);
  if (question === undefined) return missing(body, questionId);
  // Deleting and adding again under the ID would reword an answer or answer a decline.
  if (isFinal(question)) return refused(`it cannot be deleted: ${FINAL}`, questionId);
  body.questions = body.questions.filter((each) => each.id !== questionId);
  body.deleted.add(questionId);
  body.drafts.delete(questionId);
  takeOff(body, [questionId]);
  return done({ action: "delete", questionId }, true);
};

const page = (body: Body, action: PageAction, paged: Set<string>, context: UpdateContext): Step => {
  for (const id of action.questions) {
    const listed = questionOf(body, id);
    if (listed === undefined) return missing(body, id);
    if (paged.has(id)) {
      return refused(`the question "${id}" is listed by two page actions of this update`, id);
    }
    // The form is the wording under a sent answer or a decline: it stays.
    if (listed.plain !== undefined && isFinal(listed)) {
      return refused(`it cannot leave its plain form: ${FINAL}`, id);
    }
    paged.add(id);
    if (listed.plain !== undefined) {
      // Its text is gone, and the links it cited with it: what is left is the declared ones, again
      // with new numbers (F7).
      const { plain: _, links: __, ...withoutForm } = listed;
      const links = mintDerived(body, undefined, listed.declared);
      replaceQuestion(body, links.length === 0 ? withoutForm : { ...withoutForm, links });
    }
  }
  const read = context.pages.read(action.file);
  if (!read.ok) return refused(pageReadDetail(action.file, read));
  // The page takes the questions it lists from wherever they were shown.
  takeOff(body, action.questions, action.file);
  const record = newPage(body, action.file, action.questions, read.bytes);
  const known = body.pages.some((each) => each.file === action.file);
  body.pages = known
    ? body.pages.map((each) => (each.file === action.file ? record : each))
    : [...body.pages, record];
  return done({ action: "page", file: record.file, rev: record.rev }, true);
};

// The links action: the whole list of the ask, or of one question, replaced by new links with new
// numbers. It is no new wording: the question keeps its wording number and its draft.
const links = (body: Body, action: LinksAction, context: UpdateContext): Step => {
  const { questionId } = action;
  const question = questionId === undefined ? undefined : questionOf(body, questionId);
  if (questionId !== undefined && question === undefined) return missing(body, questionId);
  if (question !== undefined && isFinal(question)) {
    return refused(`its links cannot be replaced: ${FINAL}`, question.id);
  }
  const unlinked = firstFileProblem(context.links, action.links);
  if (unlinked !== undefined) return refused(`${unlinked.field}: ${unlinked.detail}`, questionId);
  if (question === undefined) {
    body.links = [...mintLinks(body, action.links)];
    return done({ action: "links" }, true);
  }
  // The question's one set: what its text cites, then these links not cited (F7: new numbers).
  const underived = derivationProblem(context, question.plain, action.links);
  if (underived !== undefined) return refused(underived, question.id);
  const minted = mintDerived(body, question.plain, action.links);
  const { links: _, declared: __, ...bare } = question;
  const declared = action.links.length === 0 ? {} : { declared: action.links };
  const next = { ...bare, ...(minted.length === 0 ? {} : { links: minted }), ...declared };
  const size = declarationSize(next);
  if (size > PAGE_LIMITS.questionChars) {
    return refused(
      `the question with these links takes ${size} characters as JSON text, more than the ${PAGE_LIMITS.questionChars} allowed`,
      question.id,
    );
  }
  replaceQuestion(body, next);
  return done({ action: "links", questionId: question.id }, true);
};

const answer = (
  body: Body,
  action: Extract<UpdateAction, { action: "answer" }>,
  when: string,
): Step => {
  const question = questionOf(body, action.questionId);
  if (question === undefined) return missing(body, action.questionId);
  if (isFinal(question)) return refused(`it cannot be answered again: ${FINAL}`, question.id);
  const read = readJsonValue(action.value);
  if (!read.ok) return refused(`the value is refused: ${read.reason}`, question.id);
  replaceQuestion(body, {
    ...question,
    status: "answered",
    answer: { value: JSON.parse(read.text), summary: action.summary, source: "terminal", when },
  });
  body.drafts.delete(question.id);
  return done({ action: "answer", questionId: question.id }, false);
};

const reply = (
  body: Body,
  action: Extract<UpdateAction, { action: "reply" }>,
  context: UpdateContext,
): Step => {
  const { questionId, to, text, thread } = action;
  if (questionId !== undefined && questionOf(body, questionId) === undefined) {
    return missing(body, questionId);
  }
  if (to !== undefined && !context.isChatCursor(to)) {
    return refused(`to: "${to}" is not the cursor of a chat message of this ask`);
  }
  if (thread !== undefined && !context.isThread(thread)) {
    return refused(`thread: "${thread}" is not the thread of a message about a file in this ask`);
  }
  pushThread(body, {
    from: "agent",
    text,
    when: context.when,
    ...(questionId === undefined ? {} : { questionId }),
    ...(to === undefined ? {} : { to }),
    ...(thread === undefined ? {} : { thread }),
  });
  return done({ action: "reply", ...(questionId === undefined ? {} : { questionId }) }, false);
};

const close = (body: Body, reason: string, when: string): Step => {
  body.closing = { by: "agent", reason, discardedDrafts: body.drafts.size };
  body.drafts = new Map();
  pushThread(body, { from: "agent", text: reason, when, closing: true });
  return done({ action: "close" }, false);
};

const step = (
  body: Body,
  action: UpdateAction,
  paged: Set<string>,
  context: UpdateContext,
): Step => {
  switch (action.action) {
    case "add":
      return add(body, action, context);
    case "change":
      return change(body, action, context);
    case "delete":
      return remove(body, action.questionId);
    case "page":
      return page(body, action, paged, context);
    case "links":
      return links(body, action, context);
    case "answer":
      return answer(body, action, context.when);
    case "reply":
      return reply(body, action, context);
    case "activity":
      body.activity = action.text;
      return done({ action: "activity" }, false);
    case "close":
      return close(body, action.reason, context.when);
    case "feedback": {
      const drafted = draftIssue(body, action);
      if (!drafted.ok) return refused(drafted.detail);
      body.feedback = drafted.feedback;
      return done({ action: "feedback" }, false);
    }
  }
};

/** Applies every action to a copy of `current`, in order; the copy is returned only when whole. */
export const applyActions = (
  current: Body,
  actions: readonly UpdateAction[],
  context: UpdateContext,
): AppliedUpdate => {
  const body = copyBody(current);
  const paged = new Set<string>();
  const applied: AppliedAction[] = [];
  let document = false;
  for (const [index, action] of actions.entries()) {
    if (body.closing !== undefined) {
      return { ok: false, index, detail: "nothing may follow close in the same update" };
    }
    const result = step(body, action, paged, context);
    if (!result.ok) {
      const { ok: _, ...refusal } = result;
      return { ok: false, index, ...refusal };
    }
    const limit = sizeProblem(body);
    if (limit !== undefined) return { ok: false, index, detail: limit };
    applied.push(result.applied);
    document ||= result.document;
  }
  const uncovered = coverageProblem(body);
  if (uncovered !== undefined) return { ok: false, detail: uncovered };
  // A draft does not follow its question to another page, or between a page and the plain form.
  for (const questionId of [...body.drafts.keys()]) {
    if (shownBy(current, questionId) !== shownBy(body, questionId)) body.drafts.delete(questionId);
  }
  const closed = body.closing !== undefined;
  return { ok: true, body, applied, effects: { document, state: true, closed } };
};
