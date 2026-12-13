// Checks a page and its ask against the page contract (docs/page-contract.md, version 1), the way
// the shell would meet them: the ask's declaration (section 3), the page's file and what its
// document loads (section 4), and its side of the four messages (section 5), driven in a DOM with no
// network, so a page that needs its libraries to start fails. Repository tooling, not a shipped
// unit: it runs only pages committed under examples/, whose script it evaluates in-process.
//
// Known limits (Issue #41). The static check sees literal addresses only: `new Image().src = u`,
// `createElement(tag)` with a variable tag, `import(u)`, an `<svg><script href>` and a `srcset`
// whose second candidate is remote pass it. The page's policy still blocks every such load, so
// what passes is an example that breaks in the browser, not a leak; a review of a new example
// looks for them. Labels that imitate the shell's controls are caught in a button's text, value,
// `aria-label` or `title`, as the shell's own whole phrases ("Send", "Send these answers", "Review and send (3)", "Close
// session", "Chat with the agent"...; "Send a reminder" is an option); an `aria-labelledby`,
// an `<img alt>` inside a button, an `<a>` or a clickable `<div>` without a role are not.

import {
  checkCiteMessage,
  checkSizeMessage,
  kindReadsHere,
  type LinkKind,
  linkKind,
} from "@askstage/contract";
import { Window } from "happy-dom";
import { boxesOf, paddingProblems } from "./check-bounds.ts";
import { staticProblems } from "./check-static.ts";
import { LIMITS } from "./limits.ts";
import { BOUNDS_THEME, THEME, type Theme } from "./theme.ts";

export { staticProblems } from "./check-static.ts";
export { CDN_HOSTS, LIMITS } from "./limits.ts";
export { BOUNDS_THEME, LEFT_OUT, THEME } from "./theme.ts";

const ID = /^[A-Za-z0-9_-]{1,64}$/;
const FILE = /^\.askstage\/pages\/(?:[A-Za-z0-9._-]+\/)*[A-Za-z0-9._-]+\.html$/;
// One line (section 3): no hidden or format characters once the three honest ones are set aside,
// and at least one character that shows.
const HIDDEN = /[\p{Cc}\p{Cf}\p{Zl}\p{Zp}\p{Cs}\p{Co}\p{Default_Ignorable_Code_Point}]/u;
const NEEDED = /‌|‍|️/g;
const BLANK = /[⠀ㅤᅟᅠﾠ￼\u{1d159}]/gu;
const SHOWS = /[\p{L}\p{N}\p{P}\p{S}]/u;

export const isOneLine = (value: unknown, maxChars: number): boolean => {
  if (typeof value !== "string" || value.length === 0 || value.length > maxChars) return false;
  const rest = value.replace(NEEDED, "");
  return !HIDDEN.test(rest) && SHOWS.test(rest.replace(BLANK, ""));
};

type Json = null | boolean | number | string | Json[] | { [key: string]: Json };

/** Why a value is not a plain JSON value within the limits of section 5.2, or null when it is. */
export function valueProblem(value: unknown): string | null {
  let depthExceeded = false;
  const walk = (node: unknown, depth: number): boolean => {
    if (depth > LIMITS.valueDepth) {
      depthExceeded = true;
      return false;
    }
    if (node === null || typeof node === "boolean" || typeof node === "string") return true;
    if (typeof node === "number") return Number.isFinite(node);
    if (Array.isArray(node)) {
      for (let index = 0; index < node.length; index++) {
        if (!(index in node) || !walk(node[index], depth + 1)) return false;
      }
      return true;
    }
    if (typeof node === "object" && Object.getPrototypeOf(node) === Object.prototype) {
      return Object.values(node as Record<string, unknown>).every((item) => walk(item, depth + 1));
    }
    return false;
  };
  if (!walk(value, 0)) return depthExceeded ? "too deep" : "not plain JSON";
  const length = JSON.stringify(value).length;
  return length > LIMITS.valueChars ? `${length} characters of JSON, over 12,000` : null;
}

// ---- Section 3: the ask ----

const ASK_FIELDS = new Set(["askId", "title", "agentName", "links", "questions", "pages"]);
const QUESTION_FIELDS = new Set(["id", "title", "topic", "links", "plain"]);
const LINK_FIELDS = new Set(["name", "url", "file"]);
const PLAIN_FIELDS = new Set(["text", "options", "multiple", "free"]);
const OPTION_FIELDS = new Set(["id", "label", "description", "recommended"]);
const PAGE_FIELDS = new Set(["file", "questions"]);

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const unknownFields = (
  value: Record<string, unknown>,
  known: Set<string>,
  where: string,
): string[] =>
  Object.keys(value)
    .filter((key) => !known.has(key))
    .map((key) => `${where}: unknown field "${key}"`);

function plainProblems(plain: unknown, where: string): string[] {
  if (!isRecord(plain)) return [`${where}.plain: not an object`];
  const problems = unknownFields(plain, PLAIN_FIELDS, `${where}.plain`);
  const text = plain.text;
  if (typeof text !== "string" || text.length === 0 || text.length > LIMITS.plainTextChars) {
    problems.push(`${where}.plain.text: 1 to 4,000 characters`);
  }
  for (const flag of ["multiple", "free"]) {
    if (flag in plain && typeof plain[flag] !== "boolean") {
      problems.push(`${where}.plain.${flag}: not a boolean`);
    }
  }
  if (plain.options === undefined) return problems;
  if (!Array.isArray(plain.options) || plain.options.length > LIMITS.options) {
    return [...problems, `${where}.plain.options: at most 20`];
  }
  const ids = new Set<unknown>();
  plain.options.forEach((option: unknown, index) => {
    const at = `${where}.plain.options[${index}]`;
    if (!isRecord(option)) {
      problems.push(`${at}: not an object`);
      return;
    }
    problems.push(...unknownFields(option, OPTION_FIELDS, at));
    if (typeof option.id !== "string" || !ID.test(option.id)) problems.push(`${at}.id: not an ID`);
    if (ids.has(option.id)) problems.push(`${at}.id: used twice`);
    ids.add(option.id);
    if (!isOneLine(option.label, LIMITS.optionLabelChars))
      problems.push(`${at}.label: not one line`);
    const description = option.description;
    if (
      description !== undefined &&
      (typeof description !== "string" ||
        description.length === 0 ||
        description.length > LIMITS.plainTextChars)
    ) {
      problems.push(`${at}.description: 1 to 4,000 characters`);
    }
    if ("recommended" in option && typeof option.recommended !== "boolean") {
      problems.push(`${at}.recommended: not a boolean`);
    }
  });
  return problems;
}

/** The declared links of the ask or of a question (section 3.1), by what a page's `cite` can name. */
function linkProblems(links: unknown, where: string, most: number): string[] {
  if (!Array.isArray(links) || links.length > most) return [`${where}: at most ${most} links`];
  const problems: string[] = [];
  links.forEach((link: unknown, index) => {
    const at = `${where}[${index}]`;
    if (!isRecord(link)) {
      problems.push(`${at}: not an object`);
      return;
    }
    problems.push(...unknownFields(link, LINK_FIELDS, at));
    if (!isOneLine(link.name, LIMITS.linkNameChars)) problems.push(`${at}.name: not one line`);
    const { url, file } = link;
    if ((url === undefined) === (file === undefined)) {
      problems.push(`${at}: exactly one of url and file`);
    } else if (url !== undefined) {
      if (
        typeof url !== "string" ||
        !/^https?:\/\/[a-z0-9.:-]+/.test(url) ||
        url.length > LIMITS.linkUrlChars
      ) {
        problems.push(`${at}.url: not an http or https address`);
      }
    } else if (
      typeof file !== "string" ||
      file.length === 0 ||
      file.length > LIMITS.linkFileChars ||
      file.startsWith("/") ||
      file.includes("\\") ||
      file.split("/").some((segment) => segment === "" || segment === "." || segment === "..")
    ) {
      problems.push(`${at}.file: not a path of the project`);
    }
  });
  return problems;
}

function questionProblems(question: unknown, where: string): string[] {
  if (!isRecord(question)) return [`${where}: not an object`];
  const problems = unknownFields(question, QUESTION_FIELDS, where);
  if (typeof question.id !== "string" || !ID.test(question.id))
    problems.push(`${where}.id: not an ID`);
  if (!isOneLine(question.title, LIMITS.titleChars)) problems.push(`${where}.title: not one line`);
  if (question.topic !== undefined && !isOneLine(question.topic, LIMITS.topicChars)) {
    problems.push(`${where}.topic: not one line of 80 characters`);
  }
  if (question.plain !== undefined) problems.push(...plainProblems(question.plain, where));
  if (question.links !== undefined) {
    problems.push(...linkProblems(question.links, `${where}.links`, LIMITS.questionLinks));
  }
  if (JSON.stringify(question).length > LIMITS.questionChars) {
    problems.push(`${where}: over 12,000 characters as JSON`);
  }
  return problems;
}

function pageDeclarationProblems(page: unknown, where: string, known: Set<string>): string[] {
  if (!isRecord(page)) return [`${where}: not an object`];
  const problems = unknownFields(page, PAGE_FIELDS, where);
  const file = page.file;
  if (
    typeof file !== "string" ||
    file.length > LIMITS.fileChars ||
    !FILE.test(file) ||
    file.split("/").some((segment) => segment === "." || segment === "..")
  ) {
    problems.push(`${where}.file: not a path under .askstage/pages/ ending in .html`);
  }
  if (!Array.isArray(page.questions) || page.questions.length === 0) {
    return [...problems, `${where}.questions: at least one question ID`];
  }
  const seen = new Set<unknown>();
  for (const id of page.questions) {
    if (typeof id !== "string" || !known.has(id))
      problems.push(`${where}.questions: "${id}" is no question of the ask`);
    if (seen.has(id)) problems.push(`${where}.questions: "${id}" listed twice`);
    seen.add(id);
  }
  return problems;
}

/** What makes `ask` refuse this input (section 3), or nothing. */
export function askProblems(ask: unknown): string[] {
  if (!isRecord(ask)) return ["the ask is not an object"];
  const problems = unknownFields(ask, ASK_FIELDS, "ask");
  if (typeof ask.askId !== "string" || !ID.test(ask.askId)) problems.push("askId: not an ID");
  if (ask.title !== undefined && !isOneLine(ask.title, LIMITS.titleChars))
    problems.push("title: not one line");
  if (ask.agentName !== undefined && !isOneLine(ask.agentName, LIMITS.agentNameChars)) {
    problems.push("agentName: not one line of 80 characters");
  }
  if (ask.links !== undefined) problems.push(...linkProblems(ask.links, "links", LIMITS.askLinks));
  const questions = ask.questions;
  if (!Array.isArray(questions) || questions.length === 0 || questions.length > LIMITS.questions) {
    return [...problems, "questions: 1 to 100"];
  }
  const ids = new Set<string>();
  questions.forEach((question: unknown, index) => {
    problems.push(...questionProblems(question, `questions[${index}]`));
    const id = isRecord(question) ? question.id : undefined;
    if (typeof id === "string") {
      if (ids.has(id)) problems.push(`questions[${index}].id: "${id}" used twice`);
      ids.add(id);
    }
  });
  const pages = ask.pages ?? [];
  if (!Array.isArray(pages) || pages.length > LIMITS.pages)
    return [...problems, "pages: at most 50"];
  const shownBy = new Map<string, number>();
  pages.forEach((page: unknown, index) => {
    problems.push(...pageDeclarationProblems(page, `pages[${index}]`, ids));
    const listed = isRecord(page) && Array.isArray(page.questions) ? page.questions : [];
    for (const id of listed)
      if (typeof id === "string") shownBy.set(id, (shownBy.get(id) ?? 0) + 1);
  });
  for (const question of questions) {
    if (!isRecord(question) || typeof question.id !== "string") continue;
    const ways = (shownBy.get(question.id) ?? 0) + (question.plain === undefined ? 0 : 1);
    if (ways !== 1)
      problems.push(`question "${question.id}" is answered in ${ways} ways, not exactly one`);
  }
  return problems;
}

// ---- Section 5: the page's side of the messages ----

export type Question = { id: string; title: string; topic?: string };
type Status = "open" | "answered" | "postponed" | "declined";
type Held = { value: Json; summary: string; sent: boolean };
type StateQuestion = Question & { status: Status; answer?: Held };
// `byUser`: posted while the checker was inside a click or an input event it dispatched.
type Posted = { data: unknown; target: unknown; byUser: boolean };

// Typed by a user who pastes anything: a line break and a direction override among letters.
const FILLER = "Line one\nline two ‮evil‬ and more. ";
// A wait that outlasts the page's own reactions, so an answer posted on a timer is seen.
const SETTLE_MS = 20;
// The longest a page's timer waits here: under SETTLE_MS, so it fires before the checker moves on.
const TIMER_CAP_MS = 5;
// How many controls a page may add while one pass over it goes on: a page that adds a control on
// every click would otherwise keep the checker clicking for ever.
const MAX_GROWTH = 100;
// Labels of the shell's own controls, which a page must not imitate (section 4.6).
// The shell's labels (docs/EXPERIENCE.md), each a whole phrase, with a run of marks and variation
// selectors allowed before or after: "Send a reminder" and "Close the account" are options.
const MARKS = String.raw`(?:[\p{S}\p{P}\uFE0E\uFE0F]|\s)*`;
const SHELL_CONTROL = new RegExp(
  `^${MARKS}(?:review\\s+and\\s+send(?:\\s*\\(\\s*\\d*\\s*\\))?|send(?:\\s+(?:these\\s+)?(?:\\d+\\s+)?answers?)?|close(?:\\s+(?:session|now))?|chat(?:\\s+with\\s+the\\s+agent)?|postpone|decline)${MARKS}$`,
  "iu",
);
const CONTROLS = "input, select, textarea, button[aria-pressed], [aria-checked], [data-id]";
const CLICKABLE =
  "button, [role=button], input[type=button], input[type=submit], input[type=reset]";
const FIELDS = "input:not([type=button]):not([type=submit]):not([type=reset]), textarea, select";
const TEXT_TYPES: readonly string[] = [
  "text",
  "search",
  "textarea",
  "email",
  "url",
  "password",
  "tel",
];

class Loaded {
  readonly posted: Posted[] = [];
  readonly errors: string[] = [];
  /** Controls labelled like the shell's, seen at any point of the page's life. */
  readonly shellLabels = new Set<string>();
  private acting = false;
  readonly window: Window;
  readonly parent = {
    postMessage: (data: unknown, target: unknown) => {
      // As the browser does: what crosses the frame boundary is a structured copy.
      this.posted.push({ data: structuredClone(data), target, byUser: this.acting });
    },
  };

  constructor() {
    this.window = new Window({
      url: "http://127.0.0.1:4317/p/ticket",
      settings: {
        // Only committed example pages run here: their script is ours, not a stranger's.
        enableJavaScriptEvaluation: true,
        suppressInsecureJavaScriptEnvironmentWarning: true,
        // No network: a page must start without its libraries (section 1, "Security comes first").
        disableJavaScriptFileLoading: true,
        disableCSSFileLoading: true,
        handleDisabledFileLoadingAsSuccess: false,
        navigation: { disableChildFrameNavigation: true, disableChildPageNavigation: true },
      },
    });
    Object.defineProperty(this.window, "parent", { value: this.parent, configurable: true });
    // The DOM's own network APIs would reach the machine's network: a page here reaches nothing,
    // as behind its policy's `connect-src 'none'`.
    const refuse = () => {
      throw new TypeError("no network for a page");
    };
    for (const name of ["fetch", "XMLHttpRequest", "WebSocket", "EventSource"]) {
      Object.defineProperty(this.window, name, { value: refuse, configurable: true });
    }
    // Every timer fires within the page's life here, however long its delay: an answer on a timer
    // is then caught however late it would come.
    const window = this.window as unknown as Record<string, unknown>;
    for (const name of ["setTimeout", "setInterval"]) {
      const original = window[name] as (
        handler: unknown,
        delay?: number,
        ...rest: unknown[]
      ) => unknown;
      Object.defineProperty(this.window, name, {
        value: (handler: unknown, delay?: number, ...rest: unknown[]) =>
          original.call(this.window, handler, Math.min(Number(delay) || 0, TIMER_CAP_MS), ...rest),
        configurable: true,
      });
    }
    this.window.addEventListener("error", (event) => {
      const error = (event as unknown as { error?: unknown }).error;
      this.errors.push(error instanceof Error ? error.message : String(error));
    });
  }

  get document() {
    return this.window.document;
  }

  async settle(): Promise<void> {
    await Promise.race([
      this.window.happyDOM.waitUntilComplete(),
      new Promise((resolve) => setTimeout(resolve, SETTLE_MS * 4)),
    ]);
    await new Promise((resolve) => setTimeout(resolve, SETTLE_MS));
    for (const node of this.document.querySelectorAll(CLICKABLE)) {
      const element = node as unknown as {
        textContent: string | null;
        getAttribute(name: string): string | null;
      };
      for (const label of [
        element.textContent,
        element.getAttribute("value"),
        element.getAttribute("aria-label"),
        element.getAttribute("title"),
      ]) {
        const trimmed = label?.trim() ?? "";
        if (SHELL_CONTROL.test(trimmed)) this.shellLabels.add(trimmed);
      }
    }
  }

  /** Runs what the user does, synchronously: what the page posts meanwhile is the user's. */
  private act(action: () => void): void {
    this.acting = true;
    try {
      action();
    } finally {
      this.acting = false;
    }
  }

  /** A message to the page, from the shell unless another window is named. */
  async say(data: unknown, source: unknown = this.parent): Promise<void> {
    const event = new this.window.MessageEvent("message", {
      data: structuredClone(data),
      source: source as never,
    });
    this.window.dispatchEvent(event);
    await this.settle();
  }

  cites(): Posted[] {
    return this.posted.filter((message) => isRecord(message.data) && message.data.type === "cite");
  }

  answers(from = 0): Posted[] {
    return this.posted
      .slice(from)
      .filter((message) => isRecord(message.data) && message.data.type === "answer");
  }

  /**
   * What the user can do on the page, at its extremes: every button, every field filled to its cap.
   * Returns what broke, and the controls that handed over an answer: the page's answer controls.
   */
  async drive(
    echo?: (held: Map<string, Held>) => unknown,
  ): Promise<{ problems: string[]; answering: Set<string> }> {
    const problems: string[] = [];
    const answering = new Set<string>();
    const start = this.posted.length;
    // As the shell does: each draft comes back in a `state` before the user's next input.
    const act = async (element: unknown, action: () => void, input = false) => {
      const before = this.posted.length;
      this.act(action);
      if (this.answers(before).length > 0) {
        answering.add(controlKey(element));
        // The user's input on a field changes what the page shows; an answer goes only from a click
        // on a control (page contract, 4.6), since the shell takes an answer only on the user's act.
        const problem =
          "hands over an answer on a field's input: an answer goes only from a confirm control's click";
        if (input && !problems.includes(problem)) problems.push(problem);
      }
      if (echo && this.answers(before).length > 0)
        await this.say(echo(lastAnswers(this.answers(start))));
      // A turn of the event loop: the page's timers, and the test runner's, keep running.
      await new Promise((resolve) => setTimeout(resolve, 0));
    };
    // By position, queried again each time: a page may draw its controls again on `state`.
    const nth = (selector: string, index: number) =>
      this.document.querySelectorAll(selector)[index];
    const count = (selector: string) => this.document.querySelectorAll(selector).length;
    const tooMany = (index: number, start: number) => {
      if (index < start + MAX_GROWTH) return false;
      problems.push(
        `keeps adding controls as the user acts: ${MAX_GROWTH} more than it started with, and still more`,
      );
      return true;
    };
    // The controls are pressed twice, once before the fields are filled and once after: an answer goes
    // from a click, so what the user typed or moved is handed over by the control that confirms it.
    const press = async (): Promise<boolean> => {
      const clickables = count(CLICKABLE);
      for (let index = 0; nth(CLICKABLE, index); index++) {
        if (tooMany(index, clickables)) return false;
        const element = nth(CLICKABLE, index);
        // An SVG element with `role="button"` (a diagram whose elements cite) has no `click()`.
        const target = element as unknown as {
          click?: () => void;
          dispatchEvent(event: unknown): boolean;
        };
        await act(element, () =>
          typeof target.click === "function"
            ? target.click()
            : target.dispatchEvent(new this.window.MouseEvent("click", { bubbles: true })),
        );
      }
      return true;
    };
    if (!(await press())) return { problems, answering };
    const fields = count(FIELDS);
    for (let index = 0; nth(FIELDS, index); index++) {
      if (tooMany(index, fields)) return { problems, answering };
      const element = nth(FIELDS, index) as unknown as {
        tagName: string;
        type: string;
        value: string;
        max: string;
        maxLength: number;
        options?: { length: number; item(index: number): { value: string } | null };
        click(): void;
        focus(): void;
        blur(): void;
        dispatchEvent(event: unknown): boolean;
      };
      const tag = element.tagName.toLowerCase();
      const type = tag === "input" ? element.type : tag;
      if (type === "hidden") continue;
      if (type === "checkbox" || type === "radio") {
        await act(element, () => element.click());
        continue;
      }
      let value: string;
      if (type === "range" || type === "number") {
        value = element.max || "100";
      } else if (tag === "select") {
        const last = element.options?.item(element.options.length - 1);
        if (!last) continue;
        value = last.value;
      } else if (TEXT_TYPES.includes(type)) {
        if (!(element.maxLength > 0)) {
          problems.push(
            `a ${type} field has no maxlength: what the user types can break the value's limit`,
          );
          continue;
        }
        value = FILLER.repeat(Math.ceil(element.maxLength / FILLER.length)).slice(
          0,
          element.maxLength,
        );
      } else {
        continue;
      }
      // Typed in: the field has the focus while its value changes, and loses it before `change`.
      element.focus();
      element.value = value;
      await act(
        element,
        () => element.dispatchEvent(new this.window.Event("input", { bubbles: true })),
        true,
      );
      element.blur();
      await act(
        element,
        () => element.dispatchEvent(new this.window.Event("change", { bubbles: true })),
        true,
      );
    }
    if (!(await press())) return { problems, answering };
    await this.settle();
    return { problems, answering };
  }

  /** The answer controls, among `answering`, that the user could still change. */
  enabledAnswerControls(answering: ReadonlySet<string>): number {
    return [...this.document.querySelectorAll(`${FIELDS}, button`)].filter((node) => {
      const element = node as unknown as { disabled: boolean; readOnly?: boolean };
      return !element.disabled && !element.readOnly && answering.has(controlKey(node));
    }).length;
  }

  /** The state of every control, in document order: what restoring from `state` must reproduce. */
  snapshot(): string {
    return [...this.document.querySelectorAll(CONTROLS)]
      .map((node) => {
        const element = node as unknown as {
          tagName: string;
          id: string;
          value?: string;
          checked?: boolean;
          disabled?: boolean;
          getAttribute(name: string): string | null;
        };
        const name = element.getAttribute("data-id") ?? element.getAttribute("name") ?? element.id;
        const value = "value" in element && element.tagName !== "BUTTON" ? element.value : "";
        return `${element.tagName}#${name}=${value}|${element.checked ?? ""}|${element.disabled ?? ""}|${element.getAttribute("aria-pressed") ?? ""}|${element.getAttribute("aria-checked") ?? ""}`;
      })
      .join("\n");
  }

  async close(): Promise<void> {
    await this.window.happyDOM.close();
  }
}

/**
 * Names a control the same way on every load and whatever answer it shows: its tag, type, and its
 * `data-` attributes, name or ID. A button with none of them is named by its label; a field never
 * is, since its text follows the answer.
 */
function controlKey(node: unknown): string {
  const element = node as {
    tagName: string;
    textContent: string | null;
    getAttribute(name: string): string | null;
    getAttributeNames(): string[];
  };
  const data = element
    .getAttributeNames()
    .filter((name) => name.startsWith("data-"))
    .sort()
    .map((name) => `${name}=${element.getAttribute(name)}`)
    .join(",");
  const name = data || element.getAttribute("name") || element.getAttribute("id") || "";
  const isField = /^(?:INPUT|TEXTAREA|SELECT)$/i.test(element.tagName);
  const label = isField || name !== "" ? "" : (element.textContent ?? "").trim().slice(0, 80);
  return [element.tagName, element.getAttribute("type") ?? "", name, label].join("|");
}

/** A page loaded as the shell's frame would load it, its script running. */
export async function openPage(html: string): Promise<Loaded> {
  const page = new Loaded();
  page.document.write(html);
  await page.settle();
  return page;
}

/** A complete `state` for these questions, as the shell sends it. */
export const stateOf = (
  questions: readonly Question[],
  each: (question: Question) => { status?: Status; answer?: Held } = () => ({}),
  closed: unknown = null,
  theme: Theme = THEME,
) => ({
  askstage: 1,
  type: "state",
  questions: questions.map(
    (question) => ({ ...question, status: "open", ...each(question) }) as StateQuestion,
  ),
  active: questions[0]?.id ?? null,
  theme,
  closed,
  // A field a later minor version might add: a page ignores it (section 1).
  hint: "ignored",
});

// The fields of a `cite` (section 5.7): any other refuses the message.
const CITE_FIELDS = new Set(["askstage", "type", "link", "anchor", "lines"]);

/** A link a page's questions declare, as a cite meets it: its name and what it opens. */
export type DeclaredLink = { readonly name: string; readonly kind: LinkKind };

/**
 * What makes the shell drop a `cite`: a shape the contract's own check refuses (`checkCiteMessage`,
 * the very function the shell uses), a name the page's questions do not declare or declare twice, or
 * a place the link's kind does not take (an anchor on a source file; an anchor or lines on a web
 * address or a document).
 */
function citeProblems(
  data: Record<string, unknown>,
  declared: ReadonlyMap<string, readonly DeclaredLink[]>,
): string[] {
  const problems = unknownFields(data, CITE_FIELDS, "a cite");
  if (data.anchor !== undefined && data.lines !== undefined) {
    problems.push("a cite with both an anchor and lines");
  }
  if (data.anchor !== undefined && !isOneLine(data.anchor, LIMITS.linkNameChars)) {
    problems.push("a cite's anchor is not one line of at most 120 characters");
  }
  if (
    data.lines !== undefined &&
    (typeof data.lines !== "string" || !/^[0-9]{1,7}(?:-[0-9]{1,7})?$/.test(data.lines))
  ) {
    problems.push('a cite\'s lines are not "12" or "12-25"');
  }
  const shape = checkCiteMessage(data);
  if (!shape.ok && problems.length === 0) {
    problems.push("a cite the contract's check refuses (section 5.7)");
  }
  const named = typeof data.link === "string" ? (declared.get(data.link) ?? []) : [];
  if (named.length === 0) {
    problems.push(`cites "${String(data.link)}", which is no link its questions declare`);
  } else if (named.length > 1) {
    problems.push(`cites "${String(data.link)}", which its questions declare more than once`);
  } else if (named[0] !== undefined) {
    const { kind } = named[0];
    const placed = data.anchor !== undefined || data.lines !== undefined;
    if (!kindReadsHere(kind) && placed) {
      problems.push(`cites "${String(data.link)}", a ${kind} link, with an anchor or lines`);
    } else if (kind === "source" && data.anchor !== undefined) {
      problems.push(`cites "${String(data.link)}", a source file, with an anchor`);
    }
  }
  return problems;
}

function messageProblems(
  message: Posted,
  covered: ReadonlySet<string>,
  declared: ReadonlyMap<string, readonly DeclaredLink[]>,
): string[] {
  const data = message.data;
  const problems: string[] = [];
  if (message.target !== "*") problems.push(`posted to "${String(message.target)}", not "*"`);
  if (!isRecord(data) || data.askstage !== 1) return [...problems, "a message without askstage: 1"];
  if (
    data.type !== "ready" &&
    data.type !== "answer" &&
    data.type !== "cite" &&
    data.type !== "size"
  )
    return [...problems, `a message of type "${String(data.type)}"`];
  if (data.type === "ready") return problems;
  // The contract's own check (section 5.8): the shell drops a size that fails it, so here it is a defect.
  if (data.type === "size") {
    // The checker's DOM has no layout: `scrollWidth` and `scrollHeight` are 0 here and at least 1 in a
    // browser, so a 0 is read as 1; anything else is held to the contract's rule.
    const laidOut = (value: unknown) => (value === 0 ? 1 : value);
    const asRead = { ...data, width: laidOut(data.width), height: laidOut(data.height) };
    return checkSizeMessage(asRead).ok
      ? problems
      : [...problems, "a size the contract's check refuses (section 5.8)"];
  }
  if (data.type === "cite") return [...problems, ...citeProblems(data, declared)];
  const question = data.question;
  if (typeof question !== "string" || !covered.has(question)) {
    problems.push(`answers "${String(question)}", which is not one of its questions`);
  }
  if (data.value === null) return problems;
  const value = valueProblem(data.value);
  if (value) problems.push(`the value for "${String(question)}" is ${value}`);
  if (!isOneLine(data.summary, LIMITS.summaryChars)) {
    problems.push(
      `the summary for "${String(question)}" is not one line of at most 200 characters: ${JSON.stringify(data.summary)}`,
    );
  }
  return problems;
}

const lastAnswers = (posted: readonly Posted[]): Map<string, Held> => {
  const held = new Map<string, Held>();
  for (const { data } of posted) {
    if (!isRecord(data) || typeof data.question !== "string") continue;
    if (data.value === null) held.delete(data.question);
    else
      held.set(data.question, {
        value: data.value as Json,
        summary: String(data.summary),
        sent: false,
      });
  }
  return held;
};

/**
 * Loads the page several times, as the shell would, and returns what breaks section 5: no `ready`,
 * an answer without the user, an answer it does not cover or out of bounds, no restore from `state`,
 * no read-only on `closed` or on a final question, a message from a foreign window obeyed.
 */
export async function pageProblems(
  html: string,
  questions: readonly Question[],
  theme: Theme = THEME,
  links: readonly DeclaredLink[] = [],
): Promise<string[]> {
  const declared = new Map<string, DeclaredLink[]>();
  for (const link of links) declared.set(link.name, [...(declared.get(link.name) ?? []), link]);
  const stated = (
    list: readonly Question[],
    each?: Parameters<typeof stateOf>[1],
    closed?: unknown,
  ) => stateOf(list, each, closed, theme);
  const problems = new Set<string>();
  const covered = new Set(questions.map((question) => question.id));
  const loaded: Loaded[] = [];
  const open = async (): Promise<Loaded> => {
    const page = await openPage(html);
    loaded.push(page);
    if (page.answers().length > 0) problems.add("posts an answer before the user did anything");
    return page;
  };
  try {
    // The first load: an empty state, a foreign window's closing, then everything the user can do.
    const first = await open();
    await first.say(stated(questions));
    if (first.answers().length > 0) problems.add("posts an answer on state, without the user");
    const empty = first.snapshot();
    // Messages from a window that is not the shell: a page must not obey any of them.
    await first.say(
      { askstage: 1, type: "closed", by: "agent", reason: "Not the shell." },
      first.window,
    );
    await first.say(
      stated(questions, () => ({ status: "declined" }), { by: "agent" }),
      first.window,
    );
    if (first.snapshot() !== empty) problems.add("obeys a message from another window");
    // A size a page posts on load or after is held to the contract's check, as the shell holds it.
    for (const message of first.posted) {
      if (isRecord(message.data) && message.data.type === "size")
        for (const problem of messageProblems(message, covered, declared)) problems.add(problem);
    }
    const before = first.posted.length;
    const holding = (held: Map<string, Held>) =>
      stated(questions, (question) => ({ answer: held.get(question.id) }));
    const { problems: driving, answering } = await first.drive(holding);
    for (const problem of driving) problems.add(problem);
    const driven = first.posted.slice(before);
    for (const message of driven)
      for (const problem of messageProblems(message, covered, declared)) problems.add(problem);
    if (driven.length === 0)
      problems.add("posts no answer when the user acts, or obeys a message from another window");
    const held = lastAnswers(driven);
    for (const id of covered) if (!held.has(id)) problems.add(`the user cannot answer "${id}"`);
    // The shell answers every draft with a `state` that holds it (section 5.3).
    await first.say(stated(questions, (question) => ({ answer: held.get(question.id) })));
    if (first.answers(before + driven.length).length > 0)
      problems.add("posts an answer on state, without the user");
    const answered = first.snapshot();
    if (answered === empty) problems.add("shows nothing of the answers state holds");

    // A reload: the drafts come back in `state`, then the shell no longer holds them.
    const second = await open();
    await second.say(stated(questions, (question) => ({ answer: held.get(question.id) })));
    if (second.answers().length > 0) problems.add("posts an answer when state restores one");
    if (second.snapshot() !== answered) problems.add("does not show the answers state brings back");
    await second.say(stated(questions));
    if (second.snapshot() !== empty) problems.add("still shows an answer state no longer holds");

    // Final questions take no answer: sent, or declined.
    const finals = await open();
    await finals.say(
      stated(questions, (question) => {
        const answer = held.get(question.id);
        return answer
          ? { status: "answered", answer: { ...answer, sent: true } }
          : { status: "declined" };
      }),
    );
    if (finals.enabledAnswerControls(answering) > 0)
      problems.add("leaves an answer control enabled on a question that is answered or declined");
    const beforeFinal = finals.posted.length;
    for (const problem of (await finals.drive()).problems) problems.add(problem);
    if (finals.answers(beforeFinal).length > 0)
      problems.add("answers a question that is answered or declined");

    // Declined questions take no answer either, also when none was ever answered.
    const declined = await open();
    await declined.say(stated(questions, () => ({ status: "declined" })));
    await declined.drive();
    if (declined.answers().length > 0)
      problems.add("answers a question that is answered or declined");

    // Closed, by the message and by state.
    const closedByMessage = await open();
    await closedByMessage.say(stated(questions));
    await closedByMessage.say({
      askstage: 1,
      type: "closed",
      by: "agent",
      reason: "I have what I need.",
    });
    const beforeClosed = closedByMessage.posted.length;
    await closedByMessage.drive();
    if (closedByMessage.answers(beforeClosed).length > 0)
      problems.add("still answers after closed");
    const closedByState = await open();
    await closedByState.say(stated(questions, () => ({}), { by: "user" }));
    // Read-only shows before the user tries: an answer control is off when state says closed. On
    // the `closed` message alone, the page refusing every answer is what is checked, as the
    // contract's own page does.
    if (closedByState.enabledAnswerControls(answering) > 0)
      problems.add("leaves a control enabled when the ask is closed");
    await closedByState.drive();
    if (closedByState.answers().length > 0)
      problems.add("still answers when state says the ask is closed");

    // A postponed question still takes an answer (section 5.3).
    const postponed = await open();
    await postponed.say(stated(questions, () => ({ status: "postponed" })));
    await postponed.drive((held) =>
      stated(questions, (question) => ({ status: "postponed", answer: held.get(question.id) })),
    );
    const late = lastAnswers(postponed.answers());
    if ([...covered].some((id) => !late.has(id)))
      problems.add("takes no answer for a postponed question");

    // Messages it must ignore without failing: another version, an unknown type.
    const odd = await open();
    await odd.say(stated(questions));
    await odd.say({ askstage: 2, type: "closed", by: "user" });
    await odd.say({ askstage: 1, type: "later-addition" });
    const beforeOdd = odd.posted.length;
    await odd.drive(holding);
    if (odd.answers(beforeOdd).length === 0) problems.add("obeys a message of another version");

    // Over each page's whole life: one `ready`, answers only from the user's input, no shell labels.
    for (const page of loaded) {
      const ready = page.posted.filter(
        (message) => isRecord(message.data) && message.data.type === "ready",
      ).length;
      if (ready !== 1) problems.add(ready === 0 ? "never says ready" : `says ready ${ready} times`);
      if (page.answers().some((message) => !message.byUser))
        problems.add("posts an answer outside the handler of the user's input");
      // The shell honours a cite only after the user's act in the page: one posted on load, on state
      // or on a timer is dropped, so it is a defect here.
      if (page.cites().some((message) => !message.byUser))
        problems.add("posts a cite outside the handler of the user's input");
      for (const label of page.shellLabels)
        problems.add(`has a control labelled "${label}", which belongs to the shell`);
      for (const error of page.errors) problems.add(`throws: ${error}`);
    }
  } finally {
    for (const page of loaded) await page.close();
  }
  return [...problems];
}

/** The links the questions listed declare, with what each opens: what the page may cite (never the ask's own). */
const linksOf = (ask: Record<string, unknown>, listed: readonly unknown[]): DeclaredLink[] =>
  (ask.questions as unknown[]).flatMap((question) =>
    isRecord(question) && listed.includes(question.id) && Array.isArray(question.links)
      ? question.links.flatMap((link: unknown) =>
          isRecord(link) && typeof link.name === "string"
            ? [
                {
                  name: link.name,
                  kind: linkKind({
                    ...(typeof link.url === "string" ? { url: link.url } : {}),
                    ...(typeof link.file === "string" ? { file: link.file } : {}),
                  }),
                },
              ]
            : [],
        )
      : [],
  );

/** Everything wrong with one page and the ask that declares it, found statically and by running it. */
export async function exampleProblems(name: string, html: string, ask: unknown): Promise<string[]> {
  const problems = [...askProblems(ask), ...staticProblems(html)];
  if (!isRecord(ask) || !Array.isArray(ask.questions)) return problems;
  const page = (Array.isArray(ask.pages) ? ask.pages : []).find(
    (candidate: unknown) => isRecord(candidate) && candidate.file === `.askstage/pages/${name}`,
  );
  if (!isRecord(page) || !Array.isArray(page.questions)) {
    return [...problems, `the ask declares no page .askstage/pages/${name}`];
  }
  const listed = page.questions as unknown[];
  const questions = (ask.questions as Question[])
    .filter((question) => listed.includes(question.id))
    .map(({ id, title, topic }) => (topic === undefined ? { id, title } : { id, title, topic }));
  const linkNames = linksOf(ask, listed);
  const atBounds = (await pageProblems(html, questions, BOUNDS_THEME, linkNames)).map(
    (problem) => `at the bounds of the tokens: ${problem}`,
  );
  return [
    ...problems,
    ...(await pageProblems(html, questions, THEME, linkNames)),
    ...atBounds,
    ...(await boundsProblems(html, questions)),
  ];
}

/**
 * Loads the page with the default theme and again with the bounds a token file may set, and
 * returns where a bordered box or a control keeps less than a floor of padding at the bounds, having
 * more by default: its text then touches the border or is clipped by the corner.
 */
export async function boundsProblems(
  html: string,
  questions: readonly Question[],
): Promise<string[]> {
  const boxesWith = async (theme: Theme) => {
    const page = await openPage(html);
    try {
      await page.say(stateOf(questions, undefined, null, theme));
      return boxesOf(page as never);
    } finally {
      await page.close();
    }
  };
  const atDefaults = await boxesWith(THEME);
  return paddingProblems(atDefaults, await boxesWith(BOUNDS_THEME)).map(
    (problem) => `at the bounds of the tokens: ${problem}`,
  );
}
