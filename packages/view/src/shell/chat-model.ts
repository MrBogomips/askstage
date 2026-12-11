// What the chat column and the status chip draw, worked out from the board: the thread's keys and
// its diff, the author line of each message, the chip's words, the "Change asked" mark and the
// words of a message the session refused. Pure; the drawing is in chat.ts.

import type { Board, BoardState } from "./model.ts";

export type ThreadItem = BoardState["thread"][number];

// ---- The thread ----

/**
 * One key per message: its cursor when it has one, else what it says. The window of 50 slides, so a
 * position is no key; `read` is no part of it, because a message read is the same message.
 */
export const threadKeys = (thread: readonly ThreadItem[]): readonly string[] => {
  const seen = new Map<string, number>();
  return thread.map((item) => {
    if (item.cursor !== undefined) return item.cursor;
    const base = [
      item.from,
      item.when,
      item.questionId ?? "",
      item.change === true ? "change" : "",
      item.closing === true ? "closing" : "",
      item.text,
    ].join("|");
    const count = seen.get(base) ?? 0;
    seen.set(base, count + 1);
    return `${base}#${count}`;
  });
};

/** What a new state changes in the thread: the keys that left and those that came. */
export const threadDiff = (
  before: readonly string[],
  after: readonly string[],
): { readonly remove: readonly string[]; readonly add: readonly string[] } => {
  const had = new Set(before);
  const has = new Set(after);
  return {
    remove: before.filter((key) => !has.has(key)),
    add: after.filter((key) => !had.has(key)),
  };
};

/** The author line of a message; `numberOf` gives a question's number in the list. */
export const authorOf = (
  item: ThreadItem,
  numberOf: (questionId: string) => number | undefined,
): string => {
  if (item.from === "agent") return item.closing === true ? "Agent · closed the session" : "Agent";
  const number = item.questionId === undefined ? undefined : numberOf(item.questionId);
  if (number === undefined) return "You";
  return item.change === true
    ? `You · change asked on question ${number}`
    : `You · on question ${number}`;
};

/** Whether a scrolling box shows its end, give or take a little. */
export const atBottom = (box: {
  readonly scrollTop: number;
  readonly clientHeight: number;
  readonly scrollHeight: number;
}): boolean => box.scrollHeight - box.scrollTop - box.clientHeight <= 24;

// ---- The status chip ----

export type Chip = {
  /** The look's `data-agent` value. */
  readonly agent: "working" | "idle" | "closed";
  readonly label: string;
  /** The activity line, drawn after the label and a colon, in a `bdi`. */
  readonly activity?: string;
};

/** The chip for a state: the agent's status, its activity line, or the closing. */
export const chipOf = (state: BoardState): Chip => {
  if (state.closed !== undefined) {
    return {
      agent: "closed",
      label: state.closed.by === "agent" ? "Agent closed the session" : "Session closed",
    };
  }
  if (state.agent === "waiting") return { agent: "idle", label: "Agent waiting for you" };
  return state.activity === ""
    ? { agent: "working", label: "Agent working" }
    : { agent: "working", label: "Agent working", activity: state.activity };
};

// ---- "Change asked · being rewritten" ----

/** What a question showed when the change was asked: its page and revision, and its wording. */
export type ChangeBaseline = { readonly page: string | undefined; readonly wording: number };

export const baselineOf = (board: Board, questionId: string): ChangeBaseline | undefined => {
  const question = board.document.questions.find((q) => q.id === questionId);
  if (question === undefined) return undefined;
  const page = board.document.pages.find((p) => p.questions.includes(questionId));
  return {
    page: page === undefined ? undefined : `${page.file}:${page.rev}`,
    wording: question.wording,
  };
};

/**
 * The questions the user asked a change for and the agent has not answered with a rewrite: the
 * mark clears when the question's page revision or its wording is no longer what it was, and
 * when the board closes. Kept in memory: a reload forgets it.
 */
export class ChangeMarks {
  readonly #asked = new Map<string, ChangeBaseline>();

  asked(questionId: string, baseline: ChangeBaseline): void {
    this.#asked.set(questionId, baseline);
  }

  /** Applies the board's latest document and state. */
  sync(board: Board): void {
    for (const [questionId, baseline] of this.#asked) {
      const now = baselineOf(board, questionId);
      const same =
        now !== undefined &&
        now.page === baseline.page &&
        now.wording === baseline.wording &&
        board.state.closed === undefined;
      if (!same) this.#asked.delete(questionId);
    }
  }

  has(questionId: string): boolean {
    return this.#asked.has(questionId);
  }

  get questions(): ReadonlySet<string> {
    return new Set(this.#asked.keys());
  }
}

// ---- The composer ----

export const CHAT_MAX = 2000;

/** The text to send, or none when the box holds nothing but blanks. */
export const textToSend = (box: string): string | undefined => {
  const text = box.trim();
  return text === "" ? undefined : text.slice(0, CHAT_MAX);
};

/**
 * The composer's binding: the question a change request is for. "Ask changes" is the only way
 * to bind the box, so a binding is always a change request. (The board protocol also carries a
 * message that names a question and asks for no change; the shell does not send one, and shows one
 * that came, `authorOf`.)
 */
export type Target = { readonly questionId: string };

export const chatRequestOf = (text: string, target: Target | undefined) =>
  ({
    type: "chat" as const,
    text,
    ...(target === undefined ? {} : { questionId: target.questionId, change: true as const }),
  }) as const;

const CHAT_REFUSALS: Readonly<Record<string, string>> = {
  closed: "the session is closed",
  text: "the text holds characters that AskStage does not accept",
  schema: "the message is not one the session accepts",
  invalid: "the message is not one the session accepts",
  "unknown-question": "that question is not in this session any more",
  "outdated-question": "that question has changed since you chose it",
  "change-needs-question": "a change request needs a question",
  "unknown-link": "that file is no longer one of the session's links",
  "link-kind": "only a Markdown or a source file can be talked about",
  offline: "the connection to the session is lost",
};

/** Why a message was not sent, in words; the text stays in the box. */
export const chatRefusalText = (reason: string): string =>
  `Not sent: ${CHAT_REFUSALS[reason] ?? `the session refused it (${reason})`}. Your text is still in the box.`;

/** The composer's box when nothing in particular is asked. */
const ASK_OR_TELL = "Ask or tell the agent";

/** What the reference inside the box says of the question the composer is bound to. */
export const targetWords = (number: number, title: string): string => `Q${number} · ${title}`;

/** What the box asks: what should change, while a change request is bound; else to be told or asked. */
export const placeholderOf = (target: Target | undefined, number: number | undefined): string =>
  target !== undefined && number !== undefined
    ? `What should change on question ${number}?`
    : ASK_OR_TELL;
