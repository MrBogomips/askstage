// What the shell does for the user, each command reached only with the board's token: keep a draft,
// send drafts, postpone, decline, chat and close. Every check runs before anything changes, so a
// refused command changes nothing. Only "Send" turns a draft into an answer the agent receives.

import {
  type About,
  type AboutRequest,
  aboutProblem,
  isOneLine,
  type Json,
  kindReadsHere,
  noteProblem,
  PAGE_LIMITS,
  type PlainValue,
  plainValueOf,
  type RefusalReason,
  readJsonValue,
  type UserEvent,
  userTextProblem,
} from "@askstage/contract";
import {
  type Body,
  copyBody,
  type Draft,
  isFinal,
  pageOf,
  pushThread,
  questionOf,
  replaceQuestion,
} from "./body.ts";
import type { LinkRecord } from "./links.ts";

/**
 * What a postpone or a decline applies to: the questions named with the wording each was shown at
 * (board protocol 1.2), or one question alone with no wording to hold it to, the form of 1.0. The
 * board protocol's schema holds that exactly one of the two is given.
 */
export type Settled = {
  readonly questions?: readonly { readonly questionId: string; readonly wording: number }[];
  readonly questionId?: string;
};

/** A command of the shell, as board-host hands it over after `connect`. */
export type ShellCommand =
  | {
      readonly kind: "draft";
      readonly questionId: string;
      readonly wording: number;
      readonly page?: { readonly file: string; readonly rev: number };
      /** `null` withdraws the draft. */
      readonly value: Json;
      readonly summary?: string;
    }
  | {
      readonly kind: "send";
      readonly answers: readonly { readonly questionId: string; readonly draft: number }[];
      /** The user's note for the agent, which goes with the answers (board protocol 1.9). */
      readonly note?: string;
    }
  | ({ readonly kind: "postpone" } & Settled)
  | ({ readonly kind: "decline"; readonly reason?: string } & Settled)
  | {
      readonly kind: "chat";
      readonly text: string;
      readonly questionId?: string;
      readonly change?: true;
      /** The file the message is about, by the link's number (Issue #197). */
      readonly about?: AboutRequest;
    }
  | { readonly kind: "close" };

/** An event to log, before it gets its cursor. */
export type Unlogged = UserEvent extends infer E
  ? E extends unknown
    ? Omit<E, "cursor">
    : never
  : never;

export type ShellRefusal = { readonly reason: RefusalReason; readonly detail: string };

/**
 * A command that applies: the new body, the events to log in groups (one group per answer of a
 * send, so that `collect`'s pager never meets a group over its limit), and the questions sent.
 */
export type ShellApplied = {
  readonly body: Body;
  readonly groups: readonly (readonly Unlogged[])[];
  readonly sent?: readonly string[];
};

export type ShellResult =
  | ({ readonly ok: true } & ShellApplied)
  | ({ readonly ok: false } & ShellRefusal);

export type ShellContext = {
  readonly who: string;
  readonly when: string;
  /** The `seq` the next logged event gets, for the thread's record of a chat message. */
  readonly nextSeq: number;
};

const refuse = (reason: RefusalReason, detail: string): ShellResult => ({
  ok: false,
  reason,
  detail,
});
const applied = (
  body: Body,
  groups: readonly (readonly Unlogged[])[] = [],
  sent?: readonly string[],
): ShellResult => ({ ok: true, body, groups, ...(sent === undefined ? {} : { sent }) });

const UNKNOWN = "the ask has no such question";
const LOCKED = "the question is answered or declined, which is final";

const VALUE_REFUSAL: Record<string, RefusalReason> = {
  "not-json": "not-json",
  "too-deep": "too-deep",
  "too-large": "too-large",
};

const draft = (body: Body, command: Extract<ShellCommand, { kind: "draft" }>): ShellResult => {
  const question = questionOf(body, command.questionId);
  if (question === undefined) return refuse("unknown-question", UNKNOWN);
  if (isFinal(question)) return refuse("locked", LOCKED);
  // A form or a page that still shows an earlier wording cannot answer the new one.
  if (command.wording !== question.wording) {
    return refuse("outdated-question", `the question is at wording ${question.wording}`);
  }
  // A frame that shows a replaced revision, or a page that no longer shows the question, cannot hand
  // over an answer; nor can the plain form of a question a page now shows, or the reverse.
  const page = pageOf(body, question.id);
  const named = command.page;
  if (
    page === undefined ? named !== undefined : named?.file !== page.file || named.rev !== page.rev
  ) {
    const now = page === undefined ? "the plain form" : `"${page.file}" at revision ${page.rev}`;
    return refuse("outdated-page", `the question is now answered in ${now}`);
  }
  const next = copyBody(body);
  if (command.value === null) {
    next.drafts.delete(question.id);
    return applied(next);
  }
  if (!isOneLine(command.summary, PAGE_LIMITS.summaryChars)) {
    return refuse(
      "summary",
      `a summary is one line of 1 to ${PAGE_LIMITS.summaryChars} characters that shows something`,
    );
  }
  const read = readJsonValue(command.value);
  if (!read.ok) return refuse(VALUE_REFUSAL[read.reason] ?? "value", `the value is ${read.reason}`);
  const parsed = JSON.parse(read.text) as Json;
  // The plain form's answer has one shape, and the session process holds it to it.
  const value = question.plain === undefined ? parsed : plainValueOf(question.plain, parsed);
  if (value === null) {
    return refuse(
      "value",
      "a plain answer is {options, text}: options declared, one at most unless multiple, not both empty",
    );
  }
  // The free text is the user's own, held to the rule of every text the user hands the agent: no
  // character that does not show (a line break, a tab and what an emoji needs stay), and something
  // that shows. The option IDs are the agent's and are checked against the declaration above.
  if (question.plain !== undefined && (value as PlainValue).text !== "") {
    const problem = userTextProblem(
      (value as PlainValue).text,
      PAGE_LIMITS.valueChars,
      "the free text",
    );
    if (problem !== undefined) return refuse("value", problem);
  }
  next.draftCount += 1;
  const kept: Draft = {
    number: next.draftCount,
    value: value as Json,
    summary: command.summary,
    source: page === undefined ? "plain" : "page",
    ...(page === undefined ? {} : { page: { file: page.file, rev: page.rev } }),
  };
  next.drafts.set(question.id, kept);
  return applied(next);
};

const send = (
  body: Body,
  answers: Extract<ShellCommand, { kind: "send" }>["answers"],
  note: string | undefined,
  context: ShellContext,
): ShellResult => {
  // The note is the user's own text: a note the session does not accept refuses the whole Send.
  if (note !== undefined) {
    const problem = noteProblem(note, PAGE_LIMITS.noteChars);
    if (problem !== undefined) return refuse("note", problem);
  }
  const named = new Set<string>();
  for (const { questionId, draft: number } of answers) {
    const held = body.drafts.get(questionId);
    if (named.has(questionId)) return refuse("repeated", `"${questionId}" is named twice`);
    named.add(questionId);
    if (held === undefined) return refuse("no-draft", `"${questionId}" has no draft`);
    // The bar showed another draft than the one held now: nothing is sent.
    if (held.number !== number) {
      return refuse(
        "stale",
        `the draft of "${questionId}" changed; look at it again before sending`,
      );
    }
  }
  const next = copyBody(body);
  const groups: Unlogged[][] = [];
  for (const { questionId } of answers) {
    const held = next.drafts.get(questionId) as Draft;
    const question = questionOf(next, questionId);
    if (question === undefined) continue;
    const page = held.page === undefined ? {} : { page: held.page };
    const answer = { value: held.value, summary: held.summary, source: held.source, ...page };
    replaceQuestion(next, {
      ...question,
      status: "answered",
      answer: { ...answer, when: context.when, seq: context.nextSeq + groups.length },
    });
    next.drafts.delete(questionId);
    groups.push([{ type: "answer", questionId, ...answer, who: context.who, when: context.when }]);
  }
  const sent = answers.map(({ questionId }) => questionId);
  // After the Send's answers, so that its `seq` follows theirs; no event when there is no note.
  if (note !== undefined) {
    groups.push([
      { type: "note", text: note, questionIds: sent, who: context.who, when: context.when },
    ]);
  }
  return applied(next, groups, sent);
};

/** The questions a postpone or a decline names, each with the wording it is held to, if any. */
const namedBy = (command: Settled): readonly { questionId: string; wording?: number }[] =>
  command.questions ??
  (command.questionId === undefined ? [] : [{ questionId: command.questionId }]);

const settle = (
  body: Body,
  kind: "postponed" | "declined",
  command: Settled,
  context: ShellContext,
  reason?: string,
): ShellResult => {
  // Every check runs before anything changes: one stale or final question refuses the request.
  const named = namedBy(command);
  if (named.length === 0) return refuse("unknown-question", "the command names no question");
  const seen = new Set<string>();
  for (const { questionId, wording } of named) {
    if (seen.has(questionId)) return refuse("repeated", `"${questionId}" is named twice`);
    seen.add(questionId);
    const question = questionOf(body, questionId);
    if (question === undefined) return refuse("unknown-question", UNKNOWN);
    if (isFinal(question)) return refuse("locked", LOCKED);
    // The user settles the wording they saw, never one the agent put there a moment before.
    if (wording !== undefined && wording !== question.wording) {
      return refuse(
        "outdated-question",
        `"${questionId}" is at wording ${question.wording}, not ${wording}`,
      );
    }
  }
  // The reason is the user's own text to the agent: the rule of a note and of a chat message.
  if (reason !== undefined) {
    const problem = userTextProblem(reason, PAGE_LIMITS.reasonChars, "a reason");
    if (problem !== undefined) return refuse("reason", problem);
  }
  const next = copyBody(body);
  const groups: Unlogged[][] = [];
  for (const { questionId } of named) {
    const question = questionOf(next, questionId) as NonNullable<ReturnType<typeof questionOf>>;
    next.drafts.delete(questionId);
    const head = { questionId, who: context.who, when: context.when };
    if (kind === "postponed") {
      replaceQuestion(next, { ...question, status: "postponed" });
      groups.push([{ type: "postponed", ...head }]);
      continue;
    }
    const why = reason === undefined ? {} : { reason };
    const declined = { when: context.when, seq: context.nextSeq + groups.length, ...why };
    replaceQuestion(next, { ...question, status: "declined", declined });
    groups.push([{ type: "declined", ...head, ...why }]);
  }
  return applied(next, groups);
};

/** Every link of the ask, its own and its questions', by number. */
const linkOf = (body: Body, key: number): LinkRecord | undefined =>
  [...body.links, ...body.questions.flatMap((question) => question.links ?? [])].find(
    (link) => link.key === key,
  );

/**
 * What a message says it is about, with the link's number turned into the link's path: the link must
 * be one of the ask now and a file the view reads (a Markdown or a source file), and the parts are
 * held to the grammar of a citation's. Nothing the agent hears names a number.
 */
const aboutOf = (
  body: Body,
  request: AboutRequest,
): { readonly about: About } | { readonly refusal: ShellResult } => {
  const link = linkOf(body, request.link);
  if (link === undefined) {
    return { refusal: refuse("unknown-link", "the ask has no such link now") };
  }
  if (link.file === undefined || !kindReadsHere(link.kind)) {
    return {
      refusal: refuse("link-kind", "a message can be about a Markdown or a source file only"),
    };
  }
  const problem = aboutProblem(request);
  if (problem !== undefined) return { refusal: refuse("invalid", problem) };
  const { link: _, ...parts } = request;
  return { about: { file: link.file, ...parts } };
};

const chat = (
  body: Body,
  command: Extract<ShellCommand, { kind: "chat" }>,
  context: ShellContext,
): ShellResult => {
  // The message is the user's own text and reaches the agent as such: nothing that does not show.
  const wrong = userTextProblem(command.text, PAGE_LIMITS.chatChars, "a message");
  if (wrong !== undefined) return refuse("text", wrong);
  const { questionId, change } = command;
  if (questionId !== undefined && questionOf(body, questionId) === undefined) {
    return refuse("unknown-question", UNKNOWN);
  }
  if (change === true && questionId === undefined) {
    return refuse("change-needs-question", "a change request names its question");
  }
  const filed = command.about === undefined ? undefined : aboutOf(body, command.about);
  if (filed !== undefined && "refusal" in filed) return filed.refusal;
  const about = {
    ...(questionId === undefined ? {} : { questionId }),
    ...(change === true ? { change } : {}),
    ...(filed === undefined ? {} : { about: filed.about }),
  };
  const next = copyBody(body);
  pushThread(next, {
    from: "user",
    text: command.text,
    when: context.when,
    seq: context.nextSeq,
    ...about,
  });
  return applied(next, [
    [{ type: "chat", text: command.text, ...about, who: context.who, when: context.when }],
  ]);
};

const closeByUser = (body: Body, context: ShellContext): ShellResult => {
  const unanswered = body.questions
    .filter((question) => !isFinal(question))
    .map((question) => question.id);
  const next = copyBody(body);
  next.closing = { by: "user", discardedDrafts: next.drafts.size };
  next.drafts = new Map();
  return applied(next, [
    [{ type: "closed", by: "user", unanswered, who: context.who, when: context.when }],
  ]);
};

/** Applies one command of the shell to a copy of an open ask's body, or refuses it. */
export const applyShellCommand = (
  body: Body,
  command: ShellCommand,
  context: ShellContext,
): ShellResult => {
  switch (command.kind) {
    case "draft":
      return draft(body, command);
    case "send":
      return send(body, command.answers, command.note, context);
    case "postpone":
      return settle(body, "postponed", command, context);
    case "decline":
      return settle(body, "declined", command, context, command.reason);
    case "chat":
      return chat(body, command, context);
    case "close":
      return closeByUser(body, context);
  }
};
