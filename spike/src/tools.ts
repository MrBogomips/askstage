// The five tools as the contract shapes them, as functions over the session state.
// The spike does not run MCP: this shows that the shapes are coherent, nothing more.

import { randomBytes } from "node:crypto";
import { closeSync, constants, writeSync } from "node:fs";
import { makeFolders, openConfined } from "./files.ts";
import {
  type Ask,
  type Page,
  type Problems,
  type Question,
  askStateOf,
  checkAskInput,
  checkPageInput,
  checkQuestion,
  coverageProblems,
  isOneLine,
  isText,
  onlyKeys,
  pageOf,
  readJsonValue,
} from "./model.ts";
import { LIMITS, SNAPSHOTS_FOLDER } from "./policy.ts";
import type { Session } from "./session.ts";

type Invalid = { outcome: "invalid"; problems: Problems };
const invalid = (...problems: string[]): Invalid => ({ outcome: "invalid", problems });

/** A question at the next wording number of its ID: a number is never given twice in an ask, also after a delete. */
const newQuestion = (wordings: Map<string, number>, input: { id: string; title: string; topic?: string; plain?: Question["plain"] }): Question => {
  const rev = (wordings.get(input.id) ?? 0) + 1;
  wordings.set(input.id, rev);
  return { id: input.id, rev, title: input.title, topic: input.topic ?? "", ...(input.plain ? { plain: input.plain } : {}), status: "open" };
};

const discarded = (askId: unknown): object => ({ outcome: "discarded", askId });

/** A sent answer and a decline are final, for the agent as for the user. */
const isFinal = (question: Question): boolean => question.status === "answered" || question.status === "declined";

export function ask(session: Session, input: unknown): object {
  const problems: Problems = [];
  if (!checkAskInput(input, problems)) return invalid(...problems);
  if (session.asks.has(input.askId)) return { outcome: "in-use", askId: input.askId };
  const pages: Page[] = [];
  const revisions = new Map<string, number>();
  const wordings = new Map<string, number>();
  for (const page of input.pages ?? []) {
    if (pages.some((known) => known.file === page.file)) problems.push(`page ${JSON.stringify(page.file)}: declared twice`);
    const read = session.readPage(page, revisions, problems);
    if (read) pages.push(read);
  }
  const created: Ask = {
    askId: input.askId,
    title: input.title ?? input.askId,
    agentName: input.agentName ?? "Agent",
    token: randomBytes(16).toString("base64url"),
    questions: input.questions.map((question) => newQuestion(wordings, question)),
    pages,
    events: [],
    received: 0,
    thread: [],
    drafts: new Map(),
    draftCount: 0,
    revisions,
    wordings,
    activity: "",
    closed: null,
  };
  problems.push(...coverageProblems(created));
  if (problems.length > 0) return invalid(...problems);
  session.asks.set(created.askId, created);
  session.toolCalled(created.askId);
  session.changed(created.askId);
  return { outcome: "ok", askId: created.askId, epoch: session.epoch, state: askStateOf(created), cursor: session.cursorOf(0), link: `/b/${created.askId}?t=${created.token}` };
}

const ACTION_FIELDS: Record<string, readonly string[]> = {
  add: ["question", "after"],
  change: ["questionId", "title", "topic", "plain"],
  delete: ["questionId"],
  answer: ["questionId", "value", "summary"],
  page: ["file", "questions"],
  reply: ["text", "questionId", "to"],
  activity: ["text"],
  close: ["reason"],
};

/** Takes questions off the pages that show them; a page left with none is gone. */
const takeOff = (ask: Ask, ids: readonly string[], but?: string): void => {
  for (const page of ask.pages) if (page.file !== but) page.questions = page.questions.filter((id) => !ids.includes(id));
  ask.pages = ask.pages.filter((page) => page.questions.length > 0);
};

/** Applies one action to a working copy. `paged` holds the questions the update's `page` actions named so far. Returns a problem, or null. */
function applyAction(session: Session, ask: Ask, action: Record<string, unknown>, paged: Set<string>): string | null {
  const kind = String(action.action);
  // An own key only: "constructor" and the like name something every object has, and no action.
  const fields = Object.hasOwn(ACTION_FIELDS, kind) ? ACTION_FIELDS[kind] : undefined;
  if (!fields) return `unknown action ${JSON.stringify(kind)}`;
  const problems: Problems = [];
  onlyKeys(action, ["action", ...fields], kind, problems);
  if (problems.length > 0) return problems.join("; ");
  const question = ask.questions.find((candidate) => candidate.id === action.questionId);
  const now = new Date(session.now()).toISOString();
  switch (kind) {
    case "add": {
      if (!checkQuestion(action.question, "question", problems)) return problems.join("; ");
      const index = action.after === undefined ? ask.questions.length : ask.questions.findIndex((candidate) => candidate.id === action.after) + 1;
      if (index === 0) return `after: unknown question`;
      ask.questions.splice(index, 0, newQuestion(ask.wordings, action.question));
      return ask.questions.length > LIMITS.questions ? "too many questions" : null;
    }
    case "change": {
      if (!question) return "unknown question";
      if (isFinal(question)) return "answered or declined: the question is final";
      const merged = { id: question.id, title: action.title ?? question.title, topic: action.topic ?? (question.topic || undefined), plain: action.plain === undefined ? question.plain : action.plain };
      if (merged.topic === undefined) delete merged.topic;
      if (merged.plain === undefined) delete merged.plain;
      if (!checkQuestion(merged, "question", problems)) return problems.join("; ");
      // A plain form given to a question that a page shows takes the question off that page.
      if (action.plain !== undefined) takeOff(ask, [question.id]);
      Object.assign(question, { title: merged.title, topic: merged.topic ?? "", plain: merged.plain, rev: question.rev + 1 });
      ask.wordings.set(question.id, question.rev);
      // The unsent answer was given to the earlier wording.
      ask.drafts.delete(question.id);
      return null;
    }
    case "delete": {
      if (!question) return "unknown question";
      // Else delete and add under the same ID would reword an answered question, or answer a declined one.
      if (isFinal(question)) return "answered or declined: the question is final";
      ask.questions = ask.questions.filter((candidate) => candidate !== question);
      ask.drafts.delete(question.id);
      // A page is declared with at least one question: one left with none goes with its last question.
      takeOff(ask, [question.id]);
      return ask.questions.length === 0 ? "an ask keeps at least one question" : null;
    }
    case "answer": {
      if (!question) return "unknown question";
      if (isFinal(question)) return "answered or declined: the question is final";
      const value = readJsonValue(action.value);
      if (!value.ok) return `value: ${value.reason}`;
      if (!isOneLine(action.summary, LIMITS.summaryChars)) return "summary: one line";
      question.status = "answered";
      question.answer = { value: JSON.parse(value.text), summary: action.summary, source: "terminal" };
      ask.drafts.delete(question.id);
      return null;
    }
    case "page": {
      const input = { file: action.file, questions: action.questions };
      if (!checkPageInput(input, "page", problems)) return problems.join("; ");
      // The page takes the questions it lists from wherever they were shown: another page, or the plain form.
      for (const id of input.questions) {
        const listed = ask.questions.find((candidate) => candidate.id === id);
        if (!listed) return `question "${id}" is not declared`;
        if (paged.has(id)) return `question "${id}": named by two page actions`;
        // The form is the wording under a sent answer or a decline: it stays.
        if (listed.plain && isFinal(listed)) return `question "${id}": answered or declined in its plain form, which is final`;
        paged.add(id);
        delete listed.plain;
      }
      takeOff(ask, input.questions, input.file);
      const previous = ask.pages.find((page) => page.file === input.file);
      const read = session.readPage(input, ask.revisions, problems);
      if (!read) return problems.join("; ");
      ask.pages = previous ? ask.pages.map((page) => (page === previous ? read : page)) : [...ask.pages, read];
      return ask.pages.length > LIMITS.pages ? "too many pages" : null;
    }
    case "reply": {
      if (!isText(action.text, LIMITS.chatChars)) return "text: required";
      if (action.questionId !== undefined && !question) return "unknown question";
      if (action.to !== undefined && !ask.thread.some((entry) => entry.from === "user" && entry.cursor === action.to)) return "to: not the cursor of a message of this ask";
      ask.thread.push({ from: "agent", text: action.text, when: now, ...(question ? { questionId: question.id } : {}), ...(action.to ? { to: action.to as string } : {}) });
      return null;
    }
    case "activity": {
      if (action.text !== "" && !isOneLine(action.text, LIMITS.activityChars)) return `text: one line of at most ${LIMITS.activityChars} characters, or empty`;
      ask.activity = action.text as string;
      return null;
    }
    default: {
      // The shell prints the reason inside its own notice: one line, like every text it shows beside its words.
      if (!isOneLine(action.reason, LIMITS.reasonChars)) return `reason: one line of at most ${LIMITS.reasonChars} characters`;
      ask.closed = { by: "agent", reason: action.reason, discardedDrafts: ask.drafts.size };
      ask.drafts.clear();
      ask.thread.push({ from: "agent", text: action.reason, when: now });
      return null;
    }
  }
}

/** All the actions apply, in order, or none does. */
export function update(session: Session, input: unknown): object {
  const record = input as { askId?: unknown; actions?: unknown };
  const current = typeof record?.askId === "string" ? session.asks.get(record.askId) : undefined;
  if (typeof record?.askId !== "string") return invalid("askId: required");
  if (!current) return discarded(record.askId);
  if (!Array.isArray(record.actions) || record.actions.length === 0 || record.actions.length > LIMITS.actions) return invalid(`actions: 1 to ${LIMITS.actions}`);
  session.toolCalled(current.askId);
  if (current.closed) return { outcome: "closed", askId: current.askId, by: current.closed.by };
  const working: Ask = structuredClone(current);
  const paged = new Set<string>();
  for (const [index, action] of record.actions.entries()) {
    if (working.closed) return { outcome: "refused", detail: `actions[${index}]: nothing follows close` };
    const problem = typeof action === "object" && action !== null ? applyAction(session, working, action, paged) : "must be an object";
    if (problem) return { outcome: "refused", detail: `actions[${index}]: ${problem}` };
  }
  const problems = coverageProblems(working);
  if (problems.length > 0) return { outcome: "refused", detail: problems.join("; ") };
  // An unsent answer does not follow its question to another page, or between a page and the plain form.
  const shownBy = (ask: Ask, questionId: string): string => pageOf(ask, questionId)?.file ?? "plain";
  for (const questionId of [...working.drafts.keys()]) {
    if (shownBy(current, questionId) !== shownBy(working, questionId)) working.drafts.delete(questionId);
  }
  session.asks.set(working.askId, working);
  session.changed(working.askId);
  return { outcome: "ok", askId: working.askId, epoch: session.epoch, state: askStateOf(working), applied: record.actions.length };
}

function eventsAfter(session: Session, askRecord: Ask, after: number): object {
  const events = askRecord.events.filter((logged) => logged.seq > after).map((logged) => ({ cursor: session.cursorOf(logged.seq), when: logged.when, ...logged.event }));
  askRecord.received = Math.max(askRecord.received, askRecord.events.at(-1)?.seq ?? 0);
  const closing = askRecord.closed ? { closed: { by: askRecord.closed.by } } : {};
  return { askId: askRecord.askId, state: askStateOf(askRecord), cursor: session.cursorOf(askRecord.received), events, ...closing };
}

/** Returns the events after the cursor; with `wait`, returns when there is one, when the ask closes, or at the limit. */
export async function collect(session: Session, input: { askId: string; after: string; wait?: boolean; waitMs?: number }): Promise<object> {
  const askRecord = session.asks.get(input.askId);
  // A cursor is an epoch, a dot and a sequence number in plain digits, and nothing else.
  const [epoch, seqText, ...more] = String(input.after).split(".");
  if (!askRecord || epoch !== session.epoch) return { outcome: "discarded", askId: input.askId };
  const after = more.length === 0 && /^(0|[1-9][0-9]*)$/.test(seqText ?? "") ? Number(seqText) : Number.NaN;
  if (!Number.isInteger(after) || after > (askRecord.events.at(-1)?.seq ?? 0)) return invalid("after: not a cursor of this ask");
  session.toolCalled(askRecord.askId);
  const pending = (): boolean => (session.asks.get(input.askId)?.events.at(-1)?.seq ?? 0) > after || session.asks.get(input.askId)?.closed != null;
  if (input.wait && !pending()) {
    session.waitStarted(input.askId);
    await new Promise<void>((resolve) => {
      const stop = session.onChange(() => pending() && finish());
      const timer = setTimeout(finish, input.waitMs ?? LIMITS.collectWaitMs);
      function finish(): void {
        clearTimeout(timer);
        stop();
        resolve();
      }
    });
    session.waitEnded(input.askId);
  }
  const latest = session.asks.get(input.askId) as Ask;
  const result = eventsAfter(session, latest, after);
  session.changed(input.askId);
  return { outcome: "ok", epoch: session.epoch, ...result };
}

/** One question as the session holds it: never the page's HTML, never the draft record. */
export function fetch(session: Session, input: { askId: string; questionId: string }): object {
  const askRecord = session.asks.get(input.askId);
  if (!askRecord) return discarded(input.askId);
  const question = askRecord.questions.find((candidate) => candidate.id === input.questionId);
  if (!question) return invalid("unknown question");
  session.toolCalled(askRecord.askId);
  const page = pageOf(askRecord, question.id);
  return {
    outcome: "ok",
    askId: askRecord.askId,
    epoch: session.epoch,
    state: askStateOf(askRecord),
    question: {
      id: question.id,
      title: question.title,
      topic: question.topic,
      status: question.status,
      ...(question.plain ? { plain: question.plain } : {}),
      ...(page ? { page: { file: page.file, rev: page.rev, questions: page.questions } } : {}),
      ...(question.answer ? { answer: question.answer } : {}),
    },
  };
}

const escapeHtml = (text: string): string => text.replace(/[&<>"']/g, (char) => `&#${char.charCodeAt(0)};`);

/** A static record of the session: no script, no page content, no unsent answer. Returns the path only. */
export function snapshot(session: Session, input: { askId: string }): object {
  const askRecord = session.asks.get(input.askId);
  if (!askRecord) return discarded(input.askId);
  session.toolCalled(askRecord.askId);
  const rows = askRecord.questions.map((question) => {
    const page = pageOf(askRecord, question.id);
    const where = page ? `${page.file} · rev ${page.rev}` : "plain question";
    const answer = question.answer ? `${escapeHtml(question.answer.summary)}<pre>${escapeHtml(JSON.stringify(question.answer.value, null, 2))}</pre>` : "";
    return `<tr><td>${escapeHtml(question.topic)}</td><td>${escapeHtml(question.title)}</td><td>${question.status}</td><td>${answer}</td><td>${escapeHtml(where)}</td></tr>`;
  });
  const thread = askRecord.thread.map((entry) => `<li><b>${entry.from}</b> ${escapeHtml(entry.when)}: ${escapeHtml(entry.text)}</li>`);
  const html = [
    "<!doctype html>",
    '<html lang="en"><head><meta charset="utf-8">',
    `<meta http-equiv="Content-Security-Policy" content="default-src 'none'">`,
    `<title>${escapeHtml(askRecord.title)}</title></head><body>`,
    `<h1>${escapeHtml(askRecord.title)}</h1><p>State: ${askStateOf(askRecord)}</p>`,
    `<table><thead><tr><th>Topic</th><th>Question</th><th>Status</th><th>Answer sent</th><th>Asked through</th></tr></thead><tbody>${rows.join("")}</tbody></table>`,
    `<h2>Thread</h2><ul>${thread.join("")}</ul>`,
    "</body></html>",
  ].join("\n");
  // The folders are made one at a time and the file is created without following a link: a link
  // planted where the snapshots go cannot send the record, with its answers and chat, elsewhere.
  const folders = SNAPSHOTS_FOLDER.split("/");
  const stamp = new Date(session.now()).toISOString().replace(/[-:]|\.\d+/g, "");
  const name = `${askRecord.askId}-${stamp}-${randomBytes(4).toString("hex")}.html`;
  const refused = { outcome: "refused", detail: `${SNAPSHOTS_FOLDER} is not a folder of the project` };
  if (!makeFolders(session.projectRoot, folders)) return refused;
  const opened = openConfined(session.projectRoot, [...folders, name], constants.O_WRONLY | constants.O_CREAT | constants.O_EXCL);
  if (!opened.ok) return refused;
  try {
    writeSync(opened.fd, html);
  } finally {
    closeSync(opened.fd);
  }
  return { outcome: "ok", askId: askRecord.askId, epoch: session.epoch, state: askStateOf(askRecord), path: opened.path };
}
