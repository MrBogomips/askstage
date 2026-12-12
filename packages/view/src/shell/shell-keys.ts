// The board's other shortcuts (EXPERIENCE.md, section 5, "Keyboard"; Issue #228): moving between
// questions, Postpone, Links, the chat and the two sides, and the list of keys. The two ways to
// send are `send-keys.ts`. Cmd on a Mac, Ctrl elsewhere.
//
// A single key (no Cmd, no Ctrl) acts only while no text field has the focus; the chords with Cmd or
// Ctrl (Alt+Cmd with an arrow, Cmd+/) act anywhere in the shell. None acts while a dialog, a menu or
// a screen covers the board. A key pressed inside an agent page's frame never reaches this document
// (AD-2). A page can move the focus into the shell, though (threat model, R-15), so the one key that
// sends a request to the agent, P, waits for the user's own act in the shell as the silent Send does;
// the rest only move the selection or the layout.

import type { Cover, KeyLike } from "./send-keys.ts";

export type ShellAction =
  | "next"
  | "previous"
  | "next-open"
  | "postpone"
  | "links"
  | "chat"
  | "ask"
  | "list-side"
  | "chat-side"
  | "shortcuts"
  | { readonly number: number };

export type ShellKey = {
  readonly action: ShellAction;
  /** Works with the focus in a text field too (a chord with Cmd or Ctrl). */
  readonly anywhere: boolean;
};

/** A key event as the shortcuts read it. */
export type ShellKeyLike = KeyLike & { readonly target: EventTarget | null };

const SINGLE: Readonly<Record<string, ShellAction>> = {
  j: "next",
  k: "previous",
  n: "next-open",
  p: "postpone",
  l: "links",
  c: "chat",
  a: "ask",
  "[": "list-side",
  "]": "chat-side",
  "?": "shortcuts",
};

/**
 * What a key press is, or nothing. Cmd on a Mac, Ctrl elsewhere: the other one makes no shortcut.
 * A letter takes no Shift and no Alt; a digit takes Shift (some layouts type it so); the signs take
 * both, since layouts type them that way (`[` and `]` with Alt, `?` and `/` with Shift).
 */
export const shellKeyOf = (event: KeyLike, mac: boolean): ShellKey | undefined => {
  if (event.isComposing) return undefined;
  const mod = mac ? event.metaKey && !event.ctrlKey : event.ctrlKey && !event.metaKey;
  const other = mac ? event.ctrlKey : event.metaKey;
  if (other) return undefined;
  // Off a Mac, AltGr is reported as Ctrl and Alt together: a sign typed with it is a single key.
  const altGr = !mac && event.ctrlKey && event.altKey && !event.metaKey;
  const altGrSign = altGr && ["[", "]", "?"].includes(event.key);
  if (mod && !altGrSign) {
    if (event.altKey && !event.shiftKey) {
      if (event.key === "ArrowDown") return { action: "next", anywhere: true };
      if (event.key === "ArrowUp") return { action: "previous", anywhere: true };
    }
    if (event.key === "/" && !event.altKey) return { action: "shortcuts", anywhere: true };
    return undefined;
  }
  const key = event.key.length === 1 ? event.key.toLowerCase() : event.key;
  if (/^[1-9]$/.test(key)) {
    return event.altKey ? undefined : { action: { number: Number(key) }, anywhere: false };
  }
  const action = SINGLE[key];
  if (action === undefined) return undefined;
  const sign = !/^[a-z]$/.test(key);
  if (!sign && (event.altKey || event.shiftKey)) return undefined;
  return { action, anywhere: false };
};

/** Whether the focus is in a field that takes text, where a letter is the user's typing. */
export const inTextField = (target: EventTarget | null): boolean => {
  const element = target as Element | null;
  if (element === null || typeof element.closest !== "function") return false;
  return (
    element.closest('input, textarea, select, [contenteditable]:not([contenteditable="false"])') !==
    null
  );
};

/** What the chat being in place of the list and the page (a narrow window) leaves possible. */
const UNDER_CHAT: ReadonlySet<ShellAction | string> = new Set([
  "next",
  "previous",
  "next-open",
  "chat",
  "ask",
  "shortcuts",
]);

const underChat = (action: ShellAction): boolean =>
  typeof action === "object" || UNDER_CHAT.has(action);

export type ShellKeysDeps = {
  readonly mac: boolean;
  /** What covers the board now (`coverOf`). */
  readonly cover: () => Cover | undefined;
  /** The question numbers' ids in the list's order, with the one selected. */
  readonly step: (by: 1 | -1) => string | undefined;
  readonly numbered: (number: number) => string | undefined;
  readonly nextOpen: () => string | undefined;
  /** Selects a question as a click in the list does. */
  readonly select: (questionId: string) => void;
  /** The chat gives the main area back (a narrow window), before a question is selected. */
  readonly showMain: () => void;
  /** The user has acted in the shell since an agent page last had the focus (`send-arming.ts`). */
  readonly armed: () => boolean;
  /** The controls the keys press, each doing nothing when its control is off or not there. */
  readonly postpone: () => void;
  readonly links: () => void;
  readonly chat: () => void;
  readonly ask: () => void;
  readonly toggleSide: (side: "list" | "chat") => void;
  readonly shortcuts: () => void;
};

export class ShellKeys {
  readonly #deps: ShellKeysDeps;

  constructor(deps: ShellKeysDeps) {
    this.#deps = deps;
  }

  /** The document's keydown, in the capture phase. */
  onKeydown(event: ShellKeyLike): void {
    const key = shellKeyOf(event, this.#deps.mac);
    if (key === undefined) return;
    if (!key.anywhere && inTextField(event.target)) return;
    const cover = this.#deps.cover();
    if (cover !== undefined && !(cover === "chat" && underChat(key.action))) return;
    event.preventDefault();
    this.#act(key.action, event.repeat, cover === "chat");
  }

  #act(action: ShellAction, repeat: boolean, inChat: boolean): void {
    const deps = this.#deps;
    const go = (id: string | undefined): void => {
      if (id === undefined) return;
      if (inChat) deps.showMain();
      deps.select(id);
    };
    if (typeof action === "object") {
      go(deps.numbered(action.number));
      return;
    }
    switch (action) {
      case "next":
        go(deps.step(1));
        break;
      case "previous":
        go(deps.step(-1));
        break;
      case "next-open":
        go(deps.nextOpen());
        break;
      case "postpone":
        // A held key never acts, and neither does a key before the user's own act in the shell.
        if (!repeat && deps.armed()) deps.postpone();
        break;
      case "links":
      case "chat":
      case "ask":
        // They open or fill what a page's typing could then send: the user's own act first (R-15).
        if (!deps.armed()) break;
        if (action === "links") deps.links();
        else if (action === "chat") deps.chat();
        else deps.ask();
        break;
      case "list-side":
        deps.toggleSide("list");
        break;
      case "chat-side":
        deps.toggleSide("chat");
        break;
      case "shortcuts":
        deps.shortcuts();
        break;
    }
  }
}
