// Validation of tool requests against the contract. The server validates every request here. Checks
// a schema cannot express report like schema errors: in an ask, question IDs unique, each question
// within its size, one-line texts, page files under the pages folder, and every question answered in
// exactly one way; in an update, each action's own fields; in a collect, cursors and each ask once.
// What depends on the ask as it is (an unknown question, a final one) is ask-core's.

import { schemaErrors } from "./compiled.ts";
import { COLLECT_ASKS_MAX, CURSOR_PATTERN } from "./constants.ts";
import { draftLeak, FEEDBACK_LIMITS as F, hidesCharacters, ISSUE_SECTIONS } from "./feedback.ts";
import { isPagePath } from "./page/files.ts";
import { inlineLinkOf, linkSitesOf } from "./page/inline-links.ts";
import { readJsonValue } from "./page/json-value.ts";
import { PAGE_LIMITS, PAGES_FOLDER } from "./page/limits.ts";
import { checkLink, LINK_EXTENSIONS } from "./page/links.ts";
import { isOneLine } from "./page/text.ts";
import {
  expectedAt,
  inDocumentOrder,
  isRecord,
  keyOf,
  located,
  problemAt,
  type QuestionPath,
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

/** A waiting collect's target: a question of one of the asks it passes. */
export type CollectWait = NonNullable<CollectRequest["wait"]>;

const L = PAGE_LIMITS;
const ID_SHAPE = "an ID of 1 to 64 characters from A-Z, a-z, 0-9, _ and -";
const ONE_LINE = (max: number) =>
  `one line of 1 to ${max} characters that shows something, with no control, format or invisible character`;
const QUESTION_SHAPE = `a question {id, title, topic?, plain?, links?} of at most ${L.questionChars} characters as JSON text`;
const LINK_SHAPE = `a link {name, url or file}: a one-line name of 1 to ${L.linkNameChars} characters and exactly one of url and file`;
const URL_SHAPE = `a web address of 1 to ${L.linkUrlChars} ASCII characters, written as the browser is to open it: http:// or https:// in lower case, a host of lower-case letters, digits, - and ., an optional port (1 to 65535, with no leading zero), then an optional path, query and fragment, with no user name or password and no blank, backslash or character outside ASCII (percent-encode those)`;
const LINK_FILE_SHAPE = `a path relative to the project root, of 1 to ${L.linkFileChars} characters, with / between its segments, no empty, . or .. segment, no backslash, each segment one line with no character that does not show (not even U+200C, U+200D or U+FE0F) and no blank but the plain space, neither starting nor ending with a space, ending in one of ${LINK_EXTENSIONS.join(", ")}`;
const PLAIN_SHAPE = `a plain form {text, options?, multiple?, free?}: a text of 1 to ${L.plainTextChars} characters and at most ${L.options} options`;
const INLINE_SHAPE = `Markdown text of 1 to ${L.plainTextChars} characters in which each link [label](target) has a one-line label of at most ${L.linkNameChars} characters and a target that is an http or https address or a path of the project from its root, optionally followed by #anchor, passing the rules of a link's url or file; at most ${L.questionLinks} links a question`;
const FILE_SHAPE = `a path under ${PAGES_FOLDER}/ ending in .html, of at most ${L.fileChars} characters, whose segments use A-Z, a-z, 0-9, ., _ and - with no . or .. segment`;
const CURSOR = new RegExp(CURSOR_PATTERN);

/** Question fields worded under a prefix: `questions[]`, `actions[].question`. */
const questionWords = (at: string): Record<string, string> => ({
  [at]: QUESTION_SHAPE,
  [`${at}.id`]: ID_SHAPE,
  [`${at}.title`]: ONE_LINE(L.titleChars),
  [`${at}.topic`]: ONE_LINE(L.topicChars),
  ...plainWords(`${at}.plain`),
  ...linkWords(`${at}.links`, L.questionLinks),
});

// The links of the ask, of a question or of a `links` action, worded under a prefix.
function linkWords(at: string, max: number): Record<string, string> {
  return {
    [at]: `a list of at most ${max} links {name, url or file}`,
    [`${at}[]`]: LINK_SHAPE,
    [`${at}[].name`]: ONE_LINE(L.linkNameChars),
    [`${at}[].url`]: URL_SHAPE,
    [`${at}[].file`]: LINK_FILE_SHAPE,
  };
}

const linkFields = (at: string): Record<string, string> => ({
  [`${at}[]`]: "a link takes only name, url and file",
});

const plainWords = (at: string): Record<string, string> => ({
  [at]: PLAIN_SHAPE,
  [`${at}.text`]: `a text of 1 to ${L.plainTextChars} characters`,
  [`${at}.options`]: `a list of at most ${L.options} options {id, label, description?, recommended?}`,
  [`${at}.options[]`]: "an option {id, label, description?, recommended?}",
  [`${at}.options[].id`]: `${ID_SHAPE}, unique in the question`,
  [`${at}.options[].label`]: ONE_LINE(L.optionChars),
  [`${at}.options[].description`]: `a text of 1 to ${L.plainTextChars} characters`,
  [`${at}.options[].recommended`]: "true or false",
  [`${at}.multiple`]: "true or false",
  [`${at}.free`]: "true or false",
});

const plainFields = (at: string): Record<string, string> => ({
  [at]: "a plain form takes only text, options, multiple and free",
  [`${at}.options[]`]: "an option takes only id, label, description and recommended",
});

const usableId = (value: unknown): string | undefined =>
  isRecord(value) && typeof value.id === "string" && /^[A-Za-z0-9_-]{1,64}$/.test(value.id)
    ? value.id
    : undefined;

// The question a path into an ask is in: `questions/<n>/...`.
const askQuestionOf = (value: unknown, segments: Segments): QuestionPath | undefined => {
  const [list, index, ...rest] = segments;
  if (list !== "questions" || index === undefined || !isRecord(value)) return undefined;
  const questions = Array.isArray(value.questions) ? value.questions : [];
  const questionId = usableId(questions[Number(index)]);
  return questionId === undefined ? undefined : { questionId, rest };
};

const ASK: Wording = {
  root: "(the request)",
  expected: {
    "": "an ask: an object {askId, title?, agentName?, questions, pages?, links?}",
    askId: ID_SHAPE,
    title: ONE_LINE(L.titleChars),
    agentName: ONE_LINE(L.topicChars),
    expectedUser: "a text of 1 to 256 characters",
    questions: `a list of 1 to ${L.questions} questions`,
    ...questionWords("questions[]"),
    id: ID_SHAPE,
    topic: ONE_LINE(L.topicChars),
    ...plainWords("plain"),
    pages: `a list of at most ${L.pages} pages {file, questions}`,
    "pages[]": "a page {file, questions}",
    "pages[].file": FILE_SHAPE,
    "pages[].questions": "a list of at least one question ID of this ask, none twice",
    "pages[].questions[]": "the ID of a question of this ask",
    ...linkWords("links", L.askLinks),
  },
  fields: {
    "": "an ask takes only askId, title, agentName, expectedUser, questions, pages and links",
    "questions[]": "a question takes only id, title, topic, plain and links",
    "pages[]": "a page takes only file and questions",
    ...linkFields("links"),
    ...linkFields("questions[].links"),
    ...plainFields("questions[].plain"),
    ...plainFields("plain"),
  },
  questionOf: askQuestionOf,
};

const worded = (wording: Wording, id: string, value: unknown): RequestProblem[] =>
  schemaErrors(id, value)
    .map(located)
    .map((entry) => schemaProblem(wording, value, entry));

const checked = <T>(value: unknown, problems: readonly RequestProblem[]): CheckedRequest<T> =>
  problems.length === 0
    ? { ok: true, value: value as T }
    : { ok: false, reason: "schema", problems: inDocumentOrder(value, problems) };

type Problems = RequestProblem[];

/** A one-line field: a problem when it is a string that breaks the rule (the schema checks the rest). */
const oneLine = (
  wording: Wording,
  request: unknown,
  segments: Segments,
  value: unknown,
  max: number,
  problems: Problems,
): void => {
  if (typeof value !== "string" || isOneLine(value, max)) return;
  const expected = ONE_LINE(max);
  const problem = problemAt(wording, request, segments, `{where} must be ${expected}`, expected);
  // The schema has already refused a text of the wrong length at this path.
  if (problems.some(({ path }) => path === problem.path)) return;
  problems.push(problem);
};

/**
 * The links a plain question's text and descriptions write (page contract, 3.1): each holds the
 * rules of a declared link, or the field is refused with a message that names the link. One
 * problem for a field: the first link it writes that breaks a rule.
 */
const inlineLinkProblems = (
  wording: Wording,
  request: unknown,
  plain: Record<string, unknown>,
  at: Segments,
  problems: Problems,
): void => {
  const refused = new Set<string>();
  for (const { field, option, written } of linkSitesOf(plain)) {
    const checked = inlineLinkOf(written);
    if (checked.ok || refused.has(field)) continue;
    refused.add(field);
    const segments =
      option === undefined ? [...at, "text"] : [...at, "options", String(option), "description"];
    const shown = JSON.stringify(`[${written.label}](${written.target})`);
    const message = `{where} writes the link ${shown}, which ${checked.reason}`;
    problems.push(problemAt(wording, request, segments, message, INLINE_SHAPE));
  }
};

/** A plain form's one-line labels and its option IDs, unique in the question. */
const plainProblems = (
  wording: Wording,
  request: unknown,
  plain: unknown,
  at: Segments,
  problems: Problems,
  scanLinks = true,
): void => {
  if (!isRecord(plain)) return;
  // A question over its size, or past the 100th, is refused for that: its text is not read for links.
  if (scanLinks) inlineLinkProblems(wording, request, plain, at, problems);
  if (!Array.isArray(plain.options)) return;
  const seen = new Set<string>();
  plain.options.forEach((option, index) => {
    if (!isRecord(option)) return;
    const here = [...at, "options", String(index)];
    oneLine(wording, request, [...here, "label"], option.label, L.optionChars, problems);
    if (typeof option.id !== "string") return;
    if (seen.has(option.id)) {
      const segments = [...here, "id"];
      const message = `{where}: the option ID ${JSON.stringify(option.id)} is used twice in the question`;
      problems.push(problemAt(wording, request, segments, message, expectedAt(wording, segments)));
    }
    seen.add(option.id);
  });
};

/**
 * A list of links: each link's own rules, worded at the field that breaks one (the link itself for
 * both targets or neither). The schema has checked the count, the types and the fields.
 */
const linksProblems = (
  wording: Wording,
  request: unknown,
  links: unknown,
  at: Segments,
  problems: Problems,
): void => {
  if (!Array.isArray(links)) return;
  links.forEach((link, index) => {
    const fault = checkLink(link);
    if (fault === undefined) return;
    const segments =
      fault.field === "link" ? [...at, String(index)] : [...at, String(index), fault.field];
    const expected = expectedAt(wording, segments, request);
    problems.push(problemAt(wording, request, segments, `{where} ${fault.reason}`, expected));
  });
};

/** A question's one-line texts, its plain form, its links and its size as JSON text. */
const questionProblems = (
  wording: Wording,
  request: unknown,
  question: unknown,
  at: Segments,
  problems: Problems,
): void => {
  if (!isRecord(question)) return;
  oneLine(wording, request, [...at, "title"], question.title, L.titleChars, problems);
  oneLine(wording, request, [...at, "topic"], question.topic, L.topicChars, problems);
  const size = JSON.stringify(question).length;
  const past = at[0] === "questions" && Number(at[1]) >= L.questions;
  plainProblems(
    wording,
    request,
    question.plain,
    [...at, "plain"],
    problems,
    !past && size <= L.questionChars,
  );
  linksProblems(wording, request, question.links, [...at, "links"], problems);
  if (size > L.questionChars) {
    const message = `{where} is refused: it takes ${size} characters as JSON text, more than the ${L.questionChars} allowed`;
    problems.push(problemAt(wording, request, at, message, expectedAt(wording, at)));
  }
};

const fileProblem = (
  wording: Wording,
  request: unknown,
  segments: Segments,
  file: unknown,
  problems: Problems,
): void => {
  if (typeof file !== "string" || isPagePath(file)) return;
  problems.push(problemAt(wording, request, segments, `{where} must be ${FILE_SHAPE}`, FILE_SHAPE));
};

const listOf = (value: unknown, key: string): readonly unknown[] =>
  isRecord(value) && Array.isArray(value[key]) ? (value[key] as unknown[]) : [];

// Every question answered in exactly one way: listed by exactly one page, or with a plain form.
const coverageProblems = (request: unknown, problems: Problems): void => {
  const questions = listOf(request, "questions");
  const ids = new Map<string, number>();
  questions.forEach((question, index) => {
    const id = usableId(question);
    if (id === undefined) return;
    if (ids.has(id)) {
      const segments = ["questions", String(index), "id"];
      const message = `{where}: the ID ${JSON.stringify(id)} is used twice; every question ID is unique in the ask`;
      problems.push(problemAt(ASK, request, segments, message, expectedAt(ASK, segments)));
      return;
    }
    ids.set(id, index);
  });
  const shownBy = new Map<string, string>();
  const files = new Set<string>();
  listOf(request, "pages").forEach((page, index) => {
    if (!isRecord(page)) return;
    const file = typeof page.file === "string" ? page.file : undefined;
    fileProblem(ASK, request, ["pages", String(index), "file"], page.file, problems);
    if (file !== undefined && files.has(file)) {
      const segments = ["pages", String(index), "file"];
      const message = `{where}: the page ${JSON.stringify(file)} is declared twice; declare each page once, with all its questions`;
      problems.push(problemAt(ASK, request, segments, message, FILE_SHAPE));
    }
    if (file !== undefined) files.add(file);
    listOf(page, "questions").forEach((id, at) => {
      if (typeof id !== "string") return;
      const segments = ["pages", String(index), "questions", String(at)];
      const expected = expectedAt(ASK, segments);
      if (!ids.has(id)) {
        problems.push(
          problemAt(
            ASK,
            request,
            segments,
            `{where}: the ask declares no question ${JSON.stringify(id)}`,
            expected,
          ),
        );
        return;
      }
      const other = shownBy.get(id);
      if (other !== undefined && other !== file) {
        const message = `{where}: the question ${JSON.stringify(id)} is already listed by the page ${JSON.stringify(other)}; a question is answered by one page only`;
        problems.push(problemAt(ASK, request, segments, message, expected));
      }
      shownBy.set(id, file ?? "");
    });
  });
  for (const [id, index] of ids) {
    const question = questions[index];
    const plain = isRecord(question) && question.plain !== undefined;
    const paged = shownBy.has(id);
    if (plain === paged) {
      const segments = ["questions", String(index)];
      const message = plain
        ? "{where} has a plain form and is listed by a page: a question is answered in exactly one way; drop the plain form or take it off the page"
        : "{where} has neither a plain form nor a page that lists it: give it a plain form, or list it in a page";
      problems.push(problemAt(ASK, request, segments, message, QUESTION_SHAPE));
    }
  }
};

/**
 * Validates an `ask` request: its schema, then unique question IDs, each question's one-line texts
 * and size, the page files' shape, and that every question is answered in exactly one way.
 */
export const validateAskRequest = (value: unknown): CheckedRequest<AskInput> => {
  const problems = worded(ASK, SCHEMA_IDS.ask, value);
  if (isRecord(value)) {
    oneLine(ASK, value, ["title"], value.title, L.titleChars, problems);
    oneLine(ASK, value, ["agentName"], value.agentName, L.topicChars, problems);
    linksProblems(ASK, value, value.links, ["links"], problems);
  }
  listOf(value, "questions").forEach((question, index) => {
    questionProblems(ASK, value, question, ["questions", String(index)], problems);
  });
  coverageProblems(value, problems);
  return checked(value, problems);
};

// The question a path into an update is in: only an added question, by its ID. Every other field
// is the action's, named by its index.
const updateQuestionOf = (value: unknown, segments: Segments): QuestionPath | undefined => {
  const [list, index, field, ...rest] = segments;
  if (list !== "actions" || index === undefined || field !== "question" || rest.length === 0)
    return undefined;
  const action = listOf(value, "actions")[Number(index)];
  if (!isRecord(action)) return undefined;
  const questionId = usableId(action.question);
  return questionId === undefined ? undefined : { questionId, rest };
};

const UPDATE: Wording = {
  root: "(the request)",
  expected: {
    "": "an update: an object {askId, actions}",
    askId: ID_SHAPE,
    actions: `a list of 1 to ${L.actions} actions`,
    "actions[]":
      "an action: {action: add, question, after?}, {action: change, questionId, title?, topic?, plain?}, {action: delete, questionId}, {action: page, file, questions}, {action: links, links, questionId?}, {action: answer, questionId, value, summary}, {action: reply, text, questionId?, to?, thread?}, {action: activity, text}, {action: close, reason} or {action: feedback, kind, title, environment, and happened, expected and steps for a bug or change for a feedback}",
    "actions[].action":
      '"add", "change", "delete", "page", "links", "answer", "reply", "activity", "close" or "feedback"',
    "actions[].kind": '"bug" or "feedback"',
    "actions[].environment": ONE_LINE(F.environmentChars),
    "actions[].happened": `a text of 1 to ${F.sectionChars} characters`,
    "actions[].expected": `a text of 1 to ${F.sectionChars} characters`,
    "actions[].steps": `a text of 1 to ${F.sectionChars} characters`,
    "actions[].change": `a text of 1 to ${F.sectionChars} characters`,
    ...questionWords("actions[].question"),
    "actions[].after": "the ID of the question to add after",
    "actions[].questionId": "the ID of a question of the ask",
    "actions[].file": FILE_SHAPE,
    "actions[].questions": "a list of at least one question ID of this ask, none twice",
    "actions[].questions[]": "the ID of a question of this ask",
    ...linkWords("actions[].links", L.askLinks),
    "actions[].value": `a JSON value of at most ${L.valueChars} characters as JSON text, nested at most ${L.valueDepth} levels`,
    "actions[].summary": ONE_LINE(L.summaryChars),
    "actions[].to": "the cursor of the user's chat message you answer",
    "actions[].thread": "the thread of a chat message of this ask, from its about.thread",
    "actions[].reason": ONE_LINE(L.reasonChars),
    title: ONE_LINE(L.titleChars),
    topic: ONE_LINE(L.topicChars),
    ...plainWords("plain"),
    value: `a JSON value of at most ${L.valueChars} characters as JSON text, nested at most ${L.valueDepth} levels`,
    summary: ONE_LINE(L.summaryChars),
    text: `a text of 1 to ${L.chatChars} characters`,
    ...plainWords("actions[].plain"),
    "actions[].title": ONE_LINE(L.titleChars),
    "actions[].topic": ONE_LINE(L.topicChars),
  },
  fields: {
    "": "an update takes only askId and actions",
    "actions[]": "each action takes only the fields its kind names",
    "actions[].question": "a question takes only id, title, topic, plain and links",
    ...linkFields("actions[].links"),
    ...linkFields("actions[].question.links"),
    ...plainFields("actions[].question.plain"),
    ...plainFields("actions[].plain"),
    ...plainFields("plain"),
  },
  questionOf: updateQuestionOf,
  // A text is the activity line's or a reply's, by the action's kind.
  keyOf: (value, segments) => {
    const [list, index, field] = segments;
    if (list === "actions" && index !== undefined && field === "text" && segments.length === 3) {
      const action = listOf(value, "actions")[Number(index)];
      return isRecord(action) && action.action === "activity"
        ? "actions[].activity"
        : "actions[].text";
    }
    return keyOf(segments);
  },
};
Object.assign(UPDATE.expected, {
  "actions[].text": `a text of 1 to ${L.chatChars} characters`,
  "actions[].activity": `${ONE_LINE(L.activityChars)}, or empty to clear the line`,
});

// Each action's own fields: what the schema cannot express.
const actionProblems = (request: unknown, problems: Problems): void => {
  listOf(request, "actions").forEach((action, index) => {
    if (!isRecord(action)) return;
    const at = ["actions", String(index)];
    switch (action.action) {
      case "add":
        questionProblems(UPDATE, request, action.question, [...at, "question"], problems);
        return;
      case "change":
        oneLine(UPDATE, request, [...at, "title"], action.title, L.titleChars, problems);
        oneLine(UPDATE, request, [...at, "topic"], action.topic, L.topicChars, problems);
        plainProblems(UPDATE, request, action.plain, [...at, "plain"], problems);
        return;
      case "page":
        fileProblem(UPDATE, request, [...at, "file"], action.file, problems);
        return;
      case "links":
        linksActionProblems(request, action, at, problems);
        return;
      case "answer": {
        oneLine(UPDATE, request, [...at, "summary"], action.summary, L.summaryChars, problems);
        const read = readJsonValue(action.value);
        if (!read.ok) {
          const segments = [...at, "value"];
          const expected = expectedAt(UPDATE, segments, request);
          const why =
            read.reason === "not-json"
              ? "it is not plain JSON"
              : read.reason === "too-deep"
                ? `it is nested deeper than ${L.valueDepth} levels`
                : `it takes more than ${L.valueChars} characters as JSON text`;
          problems.push(
            problemAt(UPDATE, request, segments, `{where} is refused: ${why}`, expected),
          );
        }
        return;
      }
      case "activity":
        if (action.text !== "")
          oneLine(UPDATE, request, [...at, "text"], action.text, L.activityChars, problems);
        return;
      case "close": {
        oneLine(UPDATE, request, [...at, "reason"], action.reason, L.reasonChars, problems);
        const after = listOf(request, "actions").length - index - 1;
        if (after > 0) {
          const segments = [...at, "action"];
          const message = `{where}: close ends the ask, so nothing may follow it in the same update; ${after} action${after === 1 ? "" : "s"} follow${after === 1 ? "s" : ""} it`;
          problems.push(
            problemAt(UPDATE, request, segments, message, expectedAt(UPDATE, segments, request)),
          );
        }
        return;
      }
      case "feedback":
        feedbackProblems(request, action, at, problems);
        return;
      default:
        return;
    }
  });
};

// The links action: each link's rules, and the question's lower limit when it names a question.
const linksActionProblems = (
  request: unknown,
  action: Readonly<Record<string, unknown>>,
  at: readonly string[],
  problems: Problems,
): void => {
  const segments = [...at, "links"];
  linksProblems(UPDATE, request, action.links, segments, problems);
  const count = Array.isArray(action.links) ? action.links.length : 0;
  if (action.questionId !== undefined && count > L.questionLinks) {
    const message = `{where} holds ${count} links, but a question takes at most ${L.questionLinks}; the ask itself takes up to ${L.askLinks}`;
    problems.push(
      problemAt(UPDATE, request, segments, message, `a list of at most ${L.questionLinks} links`),
    );
  }
};

// A drafted Issue: the sections its kind needs and no other, one-line title and environment, and
// nothing that must never reach a public Issue (page contract, section 6.2; threat model, T-9).
const feedbackProblems = (
  request: unknown,
  action: Readonly<Record<string, unknown>>,
  at: readonly string[],
  problems: Problems,
): void => {
  oneLine(UPDATE, request, [...at, "title"], action.title, F.titleChars, problems);
  oneLine(
    UPDATE,
    request,
    [...at, "environment"],
    action.environment,
    F.environmentChars,
    problems,
  );
  const kind = action.kind;
  if (kind !== "bug" && kind !== "feedback") return;
  const own = new Set<string>(ISSUE_SECTIONS[kind].map(([field]) => field));
  for (const field of ["happened", "expected", "steps", "change"]) {
    const segments = [...at, field];
    const expected = expectedAt(UPDATE, segments, request);
    if (own.has(field) && action[field] === undefined) {
      problems.push(
        problemAt(UPDATE, request, segments, `{where} is required for a ${kind}`, expected),
      );
    } else if (!own.has(field) && action[field] !== undefined) {
      problems.push(
        problemAt(UPDATE, request, segments, `{where} is not accepted for a ${kind}`, expected),
      );
    }
  }
  // The title and the environment are one line already; a section is checked whole. Either way,
  // the joiners pass only inside an emoji.
  for (const field of ["title", "environment", ...own]) {
    const text = action[field];
    // The title is checked as the Issue shows it, after its prefix and a space.
    const shown = field === "title" ? `[${String(kind)}] ${String(text)}` : text;
    if (typeof text !== "string" || !hidesCharacters(shown as string)) continue;
    // A title or an environment that is not one line has its problem already.
    if (field === "title" && !isOneLine(text, F.titleChars)) continue;
    if (field === "environment" && !isOneLine(text, F.environmentChars)) continue;
    const segments = [...at, field];
    const message =
      "{where} is refused: it holds a character that does not show (a control, format, direction or tag character, a lone surrogate, a joiner outside an emoji, an unassigned code point, mixed blanks or a blank other than a space, a tab, a no-break or an ideographic space, or marks stacked six deep or repeated); only line breaks and tabs may join what shows";
    problems.push(
      problemAt(UPDATE, request, segments, message, expectedAt(UPDATE, segments, request)),
    );
  }
  for (const field of ["title", "environment", "happened", "expected", "steps", "change"]) {
    const text = action[field];
    const leak = typeof text === "string" ? draftLeak(text) : undefined;
    if (leak === undefined) continue;
    const segments = [...at, field];
    const message = `{where} is refused: it holds ${leak}, which must never reach a public Issue`;
    problems.push(
      problemAt(UPDATE, request, segments, message, expectedAt(UPDATE, segments, request)),
    );
  }
};

/** Validates an `update` request: its schema, then each action's one-line texts, files and values. */
export const validateUpdateRequest = (value: unknown): CheckedRequest<UpdateInput> => {
  const problems = worded(UPDATE, SCHEMA_IDS.update, value);
  actionProblems(value, problems);
  return checked(value, problems);
};

const COLLECT: Wording = {
  root: "(the request)",
  expected: {
    "": "a collect request: an object {asks, wait?}",
    asks: `a non-empty list of {askId, after}, one entry per ask, at most ${COLLECT_ASKS_MAX}`,
    "asks[]": "an entry {askId, after}",
    "asks[].askId": ID_SHAPE,
    "asks[].after": "the latest cursor <epoch>.<seq> you received for that ask",
    wait: "{askId, questionId}: the ask and the question to wait for",
    "wait.askId": "the ID of one of the asks you pass",
    "wait.questionId": "the ID of a question of that ask",
  },
  fields: {
    "": "collect takes only asks and wait",
    "asks[]": "an entry holds only askId and after",
    wait: "wait holds only askId and questionId",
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
    "": "a fetch request: an object {askId, questionId}",
    askId: ID_SHAPE,
    questionId: "the ID of a question of the ask",
  },
  fields: { "": "fetch takes only askId and questionId" },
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
