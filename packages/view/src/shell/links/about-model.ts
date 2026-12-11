// Talking to the agent about the file in the enlarged view (EXPERIENCE.md, "Links", 12; page contract,
// 6.2 and 6.3; Issue #197): the pure part. What a reference reads like, how the lines a selection or a
// clicked block touches are told from the blocks' own numbers, which messages of the board's thread
// are threads of this file and what each holds, and whether a thread's lines still hold what they
// held when it was asked. Nothing here reads the document, the selection or the connection.

import type { About, LinkLines } from "@askstage/contract";
import type { ThreadItem } from "../chat-model.ts";

/** The lines as a message writes them: `"12"` or `"12-25"`. */
export const linesText = (lines: LinkLines): string =>
  lines.from === lines.to ? `${lines.from}` : `${lines.from}-${lines.to}`;

/** The lines a message wrote, or none when the text is not lines. */
export const parseLines = (text: string): LinkLines | undefined => {
  const match = /^([0-9]{1,7})(?:-([0-9]{1,7}))?$/.exec(text);
  if (match === null) return undefined;
  const from = Number(match[1]);
  const to = match[2] === undefined ? from : Number(match[2]);
  return from >= 1 && to >= from ? { from, to } : undefined;
};

/** What a reference points to inside its file. */
export type Place = { readonly lines?: LinkLines; readonly anchor?: string };

/** `docs/notes.md:5-7`, `docs/notes.md#risks`, or the path alone. */
export const referenceOf = (file: string, place: Place): string => {
  if (place.lines !== undefined) return `${file}:${linesText(place.lines)}`;
  return place.anchor === undefined ? file : `${file}#${place.anchor}`;
};

/** What a message about a file says it is about, as the chat shows it: `About docs/notes.md:5-7`. */
export const aboutLineOf = (about: About): string =>
  `About ${referenceOf(about.file, {
    ...(parseLines(about.lines ?? "") === undefined
      ? {}
      : { lines: parseLines(about.lines ?? "") }),
    ...(about.anchor === undefined ? {} : { anchor: about.anchor }),
  } as Place)}`;

/** The first and last of the lines two places touch: the lines a selection covers. */
export const unionOf = (
  first: LinkLines | undefined,
  second: LinkLines | undefined,
): LinkLines | undefined => {
  if (first === undefined) return second;
  if (second === undefined) return first;
  return { from: Math.min(first.from, second.from), to: Math.max(first.to, second.to) };
};

/**
 * The lines the node stands in, by the numbers the view put there: a block of a formatted document
 * (`data-from`, `data-to`) or a row of numbered text (`data-line`), looking up from the node to the
 * body. None for a node outside any block.
 */
export const linesAt = (node: Node | null, body: Element): LinkLines | undefined => {
  let at: Element | null = node?.nodeType === 1 ? (node as Element) : (node?.parentElement ?? null);
  while (at !== null && at !== body) {
    const from = at.getAttribute("data-from");
    if (from !== null) {
      const parsed = parseLines(`${from}-${at.getAttribute("data-to") ?? from}`);
      if (parsed !== undefined) return parsed;
    }
    const line = at.getAttribute("data-line");
    if (line !== null) return parseLines(line);
    at = at.parentElement;
  }
  return undefined;
};

/** The text of the lines `lines` of a file's text, as the file's own line ends divide them. */
export const textAt = (text: string, lines: LinkLines): string =>
  text
    .split(/\r\n|\r|\n/)
    .slice(lines.from - 1, lines.to)
    .join("\n");

/** One message of a thread of the file. */
export type ThreadMessage = { readonly from: "user" | "agent"; readonly text: string };

/** A thread of a file: a question pinned to a passage, and what has been said about it. */
export type FileThread = {
  readonly id: string;
  /** The number in the margin: the order the threads of this file were asked in, from 1. */
  readonly number: number;
  readonly lines: LinkLines | undefined;
  readonly quote: string | undefined;
  readonly messages: readonly ThreadMessage[];
  /** The agent has read the first message (`collect` returned it). */
  readonly read: boolean;
};

/**
 * The threads of `file` in the board's thread of messages: a user's message about it that names a
 * thread opens one; an agent's reply joins it by naming the thread, or by answering a message of it.
 * Rebuilt from the board's state each time, so a thread survives the shell being loaded again.
 */
export const threadsOf = (thread: readonly ThreadItem[], file: string): readonly FileThread[] => {
  const order: string[] = [];
  const opened = new Map<string, { item: ThreadItem; about: About; messages: ThreadMessage[] }>();
  const cursors = new Map<string, string>();
  for (const item of thread) {
    const about = item.from === "user" ? item.about : undefined;
    if (about?.thread === undefined || about.file !== file) continue;
    const known = opened.get(about.thread);
    if (known === undefined) {
      order.push(about.thread);
      opened.set(about.thread, {
        item,
        about,
        messages: [{ from: "user", text: item.text }],
      });
    } else known.messages.push({ from: "user", text: item.text });
    if (item.cursor !== undefined) cursors.set(item.cursor, about.thread);
  }
  for (const item of thread) {
    if (item.from !== "agent") continue;
    const id = item.thread ?? (item.to === undefined ? undefined : cursors.get(item.to));
    if (id !== undefined) opened.get(id)?.messages.push({ from: "agent", text: item.text });
  }
  return order.map((id, index): FileThread => {
    const held = opened.get(id);
    return {
      id,
      number: index + 1,
      lines: parseLines(held?.about.lines ?? ""),
      quote: held?.about.quote,
      messages: held?.messages ?? [],
      read: held?.item.read !== false,
    };
  });
};

/** A thread ID the shell makes for a new thread: not one of `taken`. */
export const newThreadId = (taken: ReadonlySet<string>, random: () => number): string => {
  for (;;) {
    const id = `t-${Math.floor(random() * 36 ** 6)
      .toString(36)
      .padStart(6, "0")}`;
    if (!taken.has(id)) return id;
  }
};

/**
 * Whether a thread's lines still hold what they held when it was first seen in this view: the text
 * of the lines then, kept in the shell's memory only, against the text now. A thread seen for the
 * first time here has nothing to be compared with and is where it says.
 */
export class Passages {
  readonly #seen = new Map<string, string>();

  /** Keeps the text of a thread's lines the first time they are seen; says whether they moved since. */
  moved(id: string, lines: LinkLines, text: string): boolean {
    // A text still on its way is no baseline: nothing is known of the lines yet.
    if (text === "") return false;
    const now = textAt(text, lines);
    const before = this.#seen.get(id);
    if (before === undefined) {
      this.#seen.set(id, now);
      return false;
    }
    return before !== now;
  }

  /** The text a thread was asked about: kept when it is asked. */
  remember(id: string, lines: LinkLines, text: string): void {
    this.#seen.set(id, textAt(text, lines));
  }
}
