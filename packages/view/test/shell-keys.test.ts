import { describe, expect, test } from "bun:test";
import type { ListEntry } from "../src/shell/model.ts";
import { nextOpen, numbered, stepFrom } from "../src/shell/question-keys.ts";
import type { Cover, KeyLike } from "../src/shell/send-keys.ts";
import {
  type ShellKeyLike,
  ShellKeys,
  type ShellKeysDeps,
  shellKeyOf,
} from "../src/shell/shell-keys.ts";

// The board's shortcuts beyond the two ways to send (EXPERIENCE.md, section 5, "Keyboard"; Issue
// #228): a key moves the selection and is left alone in a text field; none acts under a dialog.

const key = (
  name: string,
  over: Partial<ShellKeyLike> = {},
): ShellKeyLike & { prevented: boolean } => {
  const event = {
    key: name,
    metaKey: false,
    ctrlKey: false,
    altKey: false,
    shiftKey: false,
    isComposing: false,
    repeat: false,
    target: null as EventTarget | null,
    prevented: false,
    preventDefault() {
      event.prevented = true;
    },
    stopPropagation() {},
    ...over,
  };
  return event;
};

const entry = (id: string, number: number, state: ListEntry["state"]): ListEntry =>
  ({ number, question: { id }, state }) as unknown as ListEntry;

const ENTRIES = [
  entry("a", 1, "sent"),
  entry("b", 2, "open"),
  entry("c", 3, "ready"),
  entry("d", 4, "postponed"),
];

const setup = (options: { cover?: Cover; armed?: boolean } = {}) => {
  const log = {
    selected: [] as string[],
    postponed: 0,
    shortcuts: 0,
    main: 0,
    links: 0,
    chat: 0,
    ask: 0,
  };
  let active = "a";
  const deps: ShellKeysDeps = {
    mac: false,
    cover: () => options.cover,
    step: (by) => stepFrom(ENTRIES, active, by),
    numbered: (number) => numbered(ENTRIES, number),
    nextOpen: () => nextOpen(ENTRIES, active),
    select: (id) => {
      active = id;
      log.selected.push(id);
    },
    showMain: () => void log.main++,
    armed: () => options.armed ?? true,
    postpone: () => void log.postponed++,
    links: () => void log.links++,
    chat: () => void log.chat++,
    ask: () => void log.ask++,
    toggleSide: () => undefined,
    shortcuts: () => void log.shortcuts++,
  };
  return { keys: new ShellKeys(deps), log };
};

describe("which keys are a shortcut", () => {
  test("single keys take no Cmd or Ctrl; the chords take Ctrl on a PC and Cmd on a Mac, never the other", () => {
    expect(shellKeyOf(key("j"), false)?.action).toBe("next");
    expect(shellKeyOf(key("j", { ctrlKey: true }), false)).toBeUndefined();
    expect(shellKeyOf(key("j", { metaKey: true }), true)).toBeUndefined();
    expect(shellKeyOf(key("J", { shiftKey: true }), false)).toBeUndefined();
    expect(shellKeyOf(key("3"), false)?.action).toEqual({ number: 3 });
    expect(shellKeyOf(key("0"), false)).toBeUndefined();
    expect(shellKeyOf(key("?", { shiftKey: true }), false)?.action).toBe("shortcuts");
    const down = { key: "ArrowDown", metaKey: true, altKey: true };
    expect(shellKeyOf(key(down.key, down), true)).toEqual({ action: "next", anywhere: true });
    expect(shellKeyOf(key(down.key, down), false)).toBeUndefined();
    expect(shellKeyOf(key("/", { metaKey: true }), true)).toEqual({
      action: "shortcuts",
      anywhere: true,
    });
  });
});

describe("moving between questions", () => {
  test("J and a digit select a question; N skips what is sent or ready", () => {
    const { keys, log } = setup();
    keys.onKeydown(key("j"));
    keys.onKeydown(key("3"));
    keys.onKeydown(key("n"));
    expect(log.selected).toEqual(["b", "c", "d"]);
    const wrapped = setup();
    wrapped.keys.onKeydown(key("k"));
    expect(wrapped.log.selected).toEqual(["d"]);
  });

  test("a key in a text field is the user's typing and does nothing, and the chords still act", () => {
    const { keys, log } = setup();
    const target = { closest: (selector: string) => (selector.includes("textarea") ? {} : null) };
    const typed = key("j", { target: target as unknown as EventTarget });
    keys.onKeydown(typed);
    expect(log.selected).toEqual([]);
    expect(typed.prevented).toBe(false);
    keys.onKeydown(
      key("ArrowDown", {
        metaKey: false,
        ctrlKey: true,
        altKey: true,
        target: target as unknown as EventTarget,
      }),
    );
    expect(log.selected).toEqual(["b"]);
  });

  test("nothing acts under a dialog, a menu or a screen, and only some keys act with the chat in place", () => {
    for (const cover of ["dialog", "menu", "review", "screen", "hidden"] as const) {
      const { keys, log } = setup({ cover });
      keys.onKeydown(key("j"));
      keys.onKeydown(key("?", { shiftKey: true }));
      expect(log.selected).toEqual([]);
      expect(log.shortcuts).toBe(0);
    }
    const { keys, log } = setup({ cover: "chat" });
    keys.onKeydown(key("j"));
    keys.onKeydown(key("p"));
    expect(log.selected).toEqual(["b"]);
    expect(log.main).toBe(1);
    expect(log.postponed).toBe(0);
  });
});

describe("Postpone and the list of keys", () => {
  test("P postpones once, never on a held key and never before the user's own act in the shell", () => {
    const armed = setup();
    armed.keys.onKeydown(key("p"));
    armed.keys.onKeydown(key("p", { repeat: true }));
    expect(armed.log.postponed).toBe(1);
    const unarmed = setup({ armed: false });
    unarmed.keys.onKeydown(key("p"));
    expect(unarmed.log.postponed).toBe(0);
  });

  test("C, A and L wait for the user's own act in the shell as P does", () => {
    const unarmed = setup({ armed: false });
    for (const name of ["c", "a", "l"]) unarmed.keys.onKeydown(key(name));
    expect(unarmed.log).toMatchObject({ links: 0, chat: 0, ask: 0 });
    const armed = setup();
    for (const name of ["c", "a", "l"]) armed.keys.onKeydown(key(name));
    expect(armed.log).toMatchObject({ links: 1, chat: 1, ask: 1 });
  });

  test("off a Mac a sign typed with AltGr (Ctrl and Alt) is a single key", () => {
    const altGr = { ctrlKey: true, altKey: true };
    expect(shellKeyOf(key("[", altGr), false)?.action).toBe("list-side");
    expect(shellKeyOf(key("?", { ...altGr, shiftKey: true }), false)?.action).toBe("shortcuts");
    expect(shellKeyOf(key("j", altGr), false)).toBeUndefined();
  });

  test("? and Cmd+/ open the list of keys", () => {
    const { keys, log } = setup();
    keys.onKeydown(key("?", { shiftKey: true }));
    expect(log.shortcuts).toBe(1);
    const mac = new ShellKeys({
      ...({} as ShellKeysDeps),
      mac: true,
      cover: () => undefined,
      shortcuts: () => void log.shortcuts++,
    });
    mac.onKeydown(key("/", { metaKey: true }));
    expect(log.shortcuts).toBe(2);
  });
});
