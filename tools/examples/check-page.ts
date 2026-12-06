// Checks a page and its ask against the page contract (docs/page-contract.md, version 1), the way
// the shell would meet them: the ask's declaration (section 3), the page's file and what its
// document loads (section 4), and its side of the four messages (section 5), driven in a DOM with no
// network, so a page that needs its libraries to start fails. Repository tooling, not a shipped
// unit: it runs only pages committed under examples/, whose script it evaluates in-process.

import { Window } from "happy-dom";

export const LIMITS = {
  pageBytes: 2 * 1024 * 1024,
  fileChars: 255,
  idChars: 64,
  titleChars: 200,
  topicChars: 80,
  agentNameChars: 80,
  questions: 100,
  pages: 50,
  questionChars: 12_000,
  plainTextChars: 4_000,
  options: 20,
  optionLabelChars: 200,
  valueChars: 12_000,
  valueDepth: 32,
  summaryChars: 200,
} as const;

export const CDN_HOSTS = ["cdnjs.cloudflare.com", "cdn.jsdelivr.net", "unpkg.com"] as const;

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

const ASK_FIELDS = new Set(["askId", "title", "agentName", "questions", "pages"]);
const QUESTION_FIELDS = new Set(["id", "title", "topic", "plain"]);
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

// ---- Section 4: the file and what its document loads ----

// What a page cannot use (section 4.3) or must not rely on (section 4.3, last paragraph).
const FORBIDDEN: readonly (readonly [RegExp, string])[] = [
  [/\bfetch\s*\(/, "fetch"],
  [/\bXMLHttpRequest\b/, "XMLHttpRequest"],
  [/\bWebSocket\b/, "WebSocket"],
  [/\bEventSource\b/, "EventSource"],
  [/\bsendBeacon\b/, "sendBeacon"],
  [/RTCPeerConnection\b/, "WebRTC"],
  [
    /\b(?:top|parent)\.location\b|\blocation\.(?:href\s*=|assign\b|replace\b|reload\b)|\blocation\s*=[^=]/,
    "navigation: a page never navigates",
  ],
  [/\b(?:local|session)Storage\b/, "storage"],
  [/\bindexedDB\b/, "IndexedDB"],
  [/\bdocument\.cookie\b/, "cookies"],
  [/\b(?:alert|confirm|prompt)\s*\(/, "alert, confirm or prompt"],
  [/\bwindow\.open\s*\(/, "window.open"],
  [/<form\b/i, "a form"],
  [/<(?:iframe|object|embed)\b/i, "a nested frame, object or embed"],
  [/\bnew\s+(?:Shared)?Worker\b/, "a worker"],
  [
    /\.(?:src|srcset|href|poster)\s*=\s*["'`](?!data:|blob:|#)|setAttribute\(\s*["'](?:src|srcset|href|xlink:href|poster|data)["']\s*,\s*["'`](?!data:|blob:|#)/,
    "code that sets an address: images and media only as data: or blob:",
  ],
  [
    /createElement(?:NS)?\([^)]*["'`](?:script|link|iframe|frame|object|embed)["'`]/i,
    "code that creates a script, a link or a frame: write it in the page, pinned",
  ],
];

const VERSIONED: Readonly<Record<string, RegExp>> = {
  "cdnjs.cloudflare.com": /^\/ajax\/libs\/[^/]+\/\d+\.\d+\.\d+\//,
  "cdn.jsdelivr.net": /^\/npm\/(?:@[^/@]+\/)?[^/@]+@\d+\.\d+\.\d+\//,
  "unpkg.com": /^\/(?:@[^/@]+\/)?[^/@]+@\d+\.\d+\.\d+\//,
};

function addressProblems(address: string, tag: string): string[] {
  let url: URL;
  try {
    url = new URL(address);
  } catch {
    return [`${tag} "${address}": not an absolute address`];
  }
  const host = url.hostname;
  if (
    url.protocol !== "https:" ||
    url.port !== "" ||
    !(CDN_HOSTS as readonly string[]).includes(host)
  ) {
    return [`${tag} "${address}": not one of the three CDN hosts over https`];
  }
  const pinned = VERSIONED[host];
  return pinned?.test(url.pathname) ? [] : [`${tag} "${address}": no exact version in the address`];
}

// The attributes through which a tag other than <script> and <link> loads or opens an address.
const LOADING_ATTRIBUTES = [
  "src",
  "srcset",
  "poster",
  "data",
  "href",
  "xlink:href",
  "action",
  "formaction",
] as const;

// Parses without running anything: script evaluation is off unless a window turns it on.
let parser: Window | undefined;
const parse = (html: string) => {
  parser ??= new Window({
    settings: { disableJavaScriptFileLoading: true, disableCSSFileLoading: true },
  });
  return new parser.DOMParser().parseFromString(html, "text/html");
};

const LOCAL_ADDRESS = /^\s*(?:data:|blob:|#)/i;

/** What one element of the page loads or opens, from its parsed attributes. */
function elementProblems(element: {
  tagName: string;
  getAttribute(name: string): string | null;
}): string[] {
  const tag = element.tagName.toLowerCase();
  const attribute = (name: string) => element.getAttribute(name) ?? undefined;
  if (tag === "script" || tag === "link") {
    const isScript = tag === "script";
    const address = attribute(isScript ? "src" : "href");
    if (address === undefined) return [];
    if (!isScript && !/(?:^|\s)stylesheet(?:\s|$)/i.test(attribute("rel") ?? "")) {
      return [`link "${address}": only style sheets may be linked`];
    }
    const problems = addressProblems(address, isScript ? "script" : "style sheet");
    if (!/^sha(?:256|384|512)-[A-Za-z0-9+/]+={0,2}$/.test(attribute("integrity") ?? "")) {
      problems.push(`"${address}": no integrity digest`);
    }
    if (attribute("crossorigin") !== "anonymous")
      problems.push(`"${address}": no crossorigin="anonymous"`);
    return problems;
  }
  if (tag === "meta" && /^\s*refresh\s*$/i.test(attribute("http-equiv") ?? "")) {
    return ["uses navigation: a page never navigates (a refresh)"];
  }
  const problems: string[] = [];
  for (const name of LOADING_ATTRIBUTES) {
    const address = attribute(name);
    if (address === undefined || LOCAL_ADDRESS.test(address)) continue;
    problems.push(
      tag === "a"
        ? `links out to "${address}": a page cannot open or navigate`
        : `loads "${address}": images and media only as data: or blob:`,
    );
  }
  return problems;
}

/** What section 4 refuses or forbids in a page's file, found without running it. */
export function staticProblems(html: string): string[] {
  const problems: string[] = [];
  const bytes = new TextEncoder().encode(html).length;
  if (bytes > LIMITS.pageBytes) problems.push(`${bytes} bytes, over 2 MiB`);
  if (!/^\s*<!doctype html>/i.test(html)) problems.push("no <!doctype html>");
  if (!/<meta\s+charset\s*=\s*["']?utf-8/i.test(html)) problems.push('no <meta charset="utf-8">');
  for (const [pattern, name] of FORBIDDEN) if (pattern.test(html)) problems.push(`uses ${name}`);
  for (const element of parse(html).querySelectorAll("*")) {
    problems.push(...elementProblems(element));
  }
  if (/\bimport\s*(?:\(\s*)?["'`]|\bimport\b[^;\n]*\bfrom\s*["'`]/.test(html)) {
    problems.push(
      "imports a module: a module cannot carry an integrity digest; load a pinned script",
    );
  }
  for (const match of html.matchAll(/@import\s+(?:url\()?\s*["']?([^"');\s]+)/gi)) {
    problems.push(`style loads "${match[1]}": load styles with a <link> and a digest`);
  }
  for (const match of html.matchAll(/url\(\s*["']?\s*([^"')\s]+)/gi)) {
    const address = match[1] ?? "";
    if (!LOCAL_ADDRESS.test(address)) {
      problems.push(`style loads "${address}": images and fonts only as data: or blob:`);
    }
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

const THEME = {
  mode: "dark",
  tokens: {
    ground: "#09090B",
    surface: "#18181B",
    line: "#27272A",
    text: "#FAFAFA",
    body: "#D4D4D8",
    "ink-1": "#FAFAFA",
    "on-ink": "#09090B",
  },
};

// Typed by a user who pastes anything: a line break and a direction override among letters.
const FILLER = "Line one\nline two ‮evil‬ and more. ";
// A wait that outlasts the page's own reactions, so an answer posted on a timer is seen.
const SETTLE_MS = 20;
// The longest a page's timer waits here: under SETTLE_MS, so it fires before the checker moves on.
const TIMER_CAP_MS = 5;
// Labels of the shell's own controls, which a page must not imitate (section 4.6).
const SHELL_CONTROL = /^\s*(?:send|postpone|decline|close|chat)\b/i;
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

  answers(from = 0): Posted[] {
    return this.posted
      .slice(from)
      .filter((message) => isRecord(message.data) && message.data.type === "answer");
  }

  /** What the user can do on the page, at its extremes: every button, every field filled to its cap. */
  async drive(echo?: (held: Map<string, Held>) => unknown): Promise<string[]> {
    const problems: string[] = [];
    const start = this.posted.length;
    // As the shell does: each draft comes back in a `state` before the user's next input.
    const act = async (action: () => void) => {
      const before = this.posted.length;
      this.act(action);
      if (echo && this.answers(before).length > 0)
        await this.say(echo(lastAnswers(this.answers(start))));
    };
    // By position, queried again each time: a page may draw its controls again on `state`.
    const nth = (selector: string, index: number) =>
      this.document.querySelectorAll(selector)[index];
    for (let index = 0; nth(CLICKABLE, index); index++) {
      await act(() => (nth(CLICKABLE, index) as unknown as { click(): void }).click());
    }
    for (let index = 0; nth(FIELDS, index); index++) {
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
      if (type === "checkbox" || type === "radio") {
        await act(() => element.click());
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
      await act(() => element.dispatchEvent(new this.window.Event("input", { bubbles: true })));
      element.blur();
      await act(() => element.dispatchEvent(new this.window.Event("change", { bubbles: true })));
    }
    await this.settle();
    return problems;
  }

  /** The controls the user could still change. */
  enabledControls(): number {
    return [...this.document.querySelectorAll(`${FIELDS}, button`)].filter(
      (node) => !(node as unknown as { disabled: boolean }).disabled,
    ).length;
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
) => ({
  askstage: 1,
  type: "state",
  questions: questions.map(
    (question) => ({ ...question, status: "open", ...each(question) }) as StateQuestion,
  ),
  active: questions[0]?.id ?? null,
  theme: THEME,
  closed,
  // A field a later minor version might add: a page ignores it (section 1).
  hint: "ignored",
});

function messageProblems(message: Posted, covered: ReadonlySet<string>): string[] {
  const data = message.data;
  const problems: string[] = [];
  if (message.target !== "*") problems.push(`posted to "${String(message.target)}", not "*"`);
  if (!isRecord(data) || data.askstage !== 1) return [...problems, "a message without askstage: 1"];
  if (data.type !== "ready" && data.type !== "answer")
    return [...problems, `a message of type "${String(data.type)}"`];
  if (data.type === "ready") return problems;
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
): Promise<string[]> {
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
    await first.say(stateOf(questions));
    if (first.answers().length > 0) problems.add("posts an answer on state, without the user");
    const empty = first.snapshot();
    // Messages from a window that is not the shell: a page must not obey any of them.
    await first.say(
      { askstage: 1, type: "closed", by: "agent", reason: "Not the shell." },
      first.window,
    );
    await first.say(
      stateOf(questions, () => ({ status: "declined" }), { by: "agent" }),
      first.window,
    );
    if (first.snapshot() !== empty) problems.add("obeys a message from another window");
    const before = first.posted.length;
    const holding = (held: Map<string, Held>) =>
      stateOf(questions, (question) => ({ answer: held.get(question.id) }));
    for (const problem of await first.drive(holding)) problems.add(problem);
    const driven = first.posted.slice(before);
    for (const message of driven)
      for (const problem of messageProblems(message, covered)) problems.add(problem);
    if (driven.length === 0)
      problems.add("posts no answer when the user acts, or obeys a message from another window");
    const held = lastAnswers(driven);
    for (const id of covered) if (!held.has(id)) problems.add(`the user cannot answer "${id}"`);
    // The shell answers every draft with a `state` that holds it (section 5.3).
    await first.say(stateOf(questions, (question) => ({ answer: held.get(question.id) })));
    if (first.answers(before + driven.length).length > 0)
      problems.add("posts an answer on state, without the user");
    const answered = first.snapshot();
    if (answered === empty) problems.add("shows nothing of the answers state holds");

    // A reload: the drafts come back in `state`, then the shell no longer holds them.
    const second = await open();
    await second.say(stateOf(questions, (question) => ({ answer: held.get(question.id) })));
    if (second.answers().length > 0) problems.add("posts an answer when state restores one");
    if (second.snapshot() !== answered) problems.add("does not show the answers state brings back");
    await second.say(stateOf(questions));
    if (second.snapshot() !== empty) problems.add("still shows an answer state no longer holds");

    // Final questions take no answer: sent, or declined.
    const finals = await open();
    await finals.say(
      stateOf(questions, (question) => {
        const answer = held.get(question.id);
        return answer
          ? { status: "answered", answer: { ...answer, sent: true } }
          : { status: "declined" };
      }),
    );
    const beforeFinal = finals.posted.length;
    await finals.drive();
    if (finals.answers(beforeFinal).length > 0)
      problems.add("answers a question that is answered or declined");

    // Declined questions take no answer either, also when none was ever answered.
    const declined = await open();
    await declined.say(stateOf(questions, () => ({ status: "declined" })));
    await declined.drive();
    if (declined.answers().length > 0)
      problems.add("answers a question that is answered or declined");

    // Closed, by the message and by state.
    const closedByMessage = await open();
    await closedByMessage.say(stateOf(questions));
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
    await closedByState.say(stateOf(questions, () => ({}), { by: "user" }));
    await closedByState.drive();
    if (closedByState.answers().length > 0)
      problems.add("still answers when state says the ask is closed");
    if (closedByState.enabledControls() > 0)
      problems.add("leaves a control enabled when the ask is closed");

    // A postponed question still takes an answer (section 5.3).
    const postponed = await open();
    await postponed.say(stateOf(questions, () => ({ status: "postponed" })));
    await postponed.drive((held) =>
      stateOf(questions, (question) => ({ status: "postponed", answer: held.get(question.id) })),
    );
    const late = lastAnswers(postponed.answers());
    if ([...covered].some((id) => !late.has(id)))
      problems.add("takes no answer for a postponed question");

    // Messages it must ignore without failing: another version, an unknown type.
    const odd = await open();
    await odd.say(stateOf(questions));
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
      for (const label of page.shellLabels)
        problems.add(`has a control labelled "${label}", which belongs to the shell`);
      for (const error of page.errors) problems.add(`throws: ${error}`);
    }
  } finally {
    for (const page of loaded) await page.close();
  }
  return [...problems];
}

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
  return [...problems, ...(await pageProblems(html, questions))];
}
