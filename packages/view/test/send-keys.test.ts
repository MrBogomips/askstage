import { describe, expect, test } from "bun:test";
import type { BarRow } from "../src/shell/answers.ts";
import {
  type Cover,
  type KeyLike,
  SendKeys,
  type SendKeysDeps,
  sendKeyOf,
  sentWords,
} from "../src/shell/send-keys.ts";

// The keyboard's way to a Send (threat model, T-4, R-17): what a silent Send may send, and when it
// sends nothing. Cmd+Enter in the review is the Send button's own click (answer-list.test.ts).

const key = (init: Partial<KeyLike> = {}): KeyLike & { prevented: boolean } => {
  const event = {
    key: "Enter",
    metaKey: false,
    ctrlKey: true,
    altKey: false,
    shiftKey: true,
    isComposing: false,
    repeat: false,
    prevented: false,
    preventDefault() {
      event.prevented = true;
    },
    stopPropagation() {},
    ...init,
  };
  return event;
};

const row = (questionId: string, number: number, source: BarRow["source"] = "page"): BarRow => ({
  questionId,
  number,
  source,
});

const setup = (
  options: { cover?: Cover; rows?: BarRow[]; held?: string[]; accept?: boolean } = {},
) => {
  const log = {
    sent: [] as (readonly BarRow[])[],
    said: [] as (string | undefined)[],
    opened: 0,
    confirmed: 0,
    menusClosed: 0,
  };
  const rows = options.rows ?? [row("a", 1), row("b", 2, "plain")];
  const deps: SendKeysDeps = {
    mac: false,
    cover: () => options.cover,
    openReview: () => {
      log.opened += 1;
    },
    confirmReview: () => {
      log.confirmed += 1;
    },
    rows: () => rows,
    split: (all) => ({
      included: all.filter((each) => !(options.held ?? []).includes(each.questionId)),
      held: all.filter((each) => (options.held ?? []).includes(each.questionId)),
    }),
    titleOf: (id) => `Title ${id}`,
    send: async (sent) => {
      log.sent.push(sent);
      return options.accept ?? true;
    },
    closeMenus: () => {
      log.menusClosed += 1;
    },
    say: (text) => void log.said.push(text),
  };
  return { keys: new SendKeys(deps), log };
};

describe("which keys are a shortcut", () => {
  test("Ctrl on a PC and Cmd on a Mac, never the other, never with Alt", () => {
    expect(sendKeyOf(key({ shiftKey: false }), false)).toBe("review");
    expect(sendKeyOf(key(), false)).toBe("silent");
    expect(sendKeyOf(key({ ctrlKey: false, metaKey: true }), true)).toBe("silent");
    expect(sendKeyOf(key({ ctrlKey: true, metaKey: false }), true)).toBeUndefined();
    expect(sendKeyOf(key({ ctrlKey: false, metaKey: true }), false)).toBeUndefined();
    expect(sendKeyOf(key({ altKey: true }), false)).toBeUndefined();
    expect(sendKeyOf(key({ isComposing: true }), false)).toBeUndefined();
    expect(sendKeyOf(key({ key: "a" }), false)).toBeUndefined();
  });
});

describe("the silent Send (Ctrl+Shift+Enter)", () => {
  test("sends the ready answers by their draft numbers, with no review, and says what went", async () => {
    const { keys, log } = setup();
    keys.onKeydown(key());
    await Promise.resolve();
    await Promise.resolve();
    expect(log.opened).toBe(0);
    expect(log.sent).toEqual([[row("a", 1), row("b", 2, "plain")]]);
    expect(log.said.at(-1)).toBe("Sent 2 answers without the review: Title a, Title b.");
  });

  test("an answer a page changed in the last second is left out, named, and never sent", async () => {
    const { keys, log } = setup({ held: ["a"] });
    keys.onKeydown(key());
    await Promise.resolve();
    await Promise.resolve();
    expect(log.sent).toEqual([[row("b", 2, "plain")]]);
    expect(log.said.at(-1)).toContain("Left out, because a page changed it a moment ago: Title a.");
  });

  test("with every answer held, nothing is sent and the shell says why", async () => {
    const { keys, log } = setup({ held: ["a", "b"] });
    keys.onKeydown(key());
    await Promise.resolve();
    expect(log.sent).toEqual([]);
    expect(log.said.at(-1)).toContain("Not sent: a page changed");
  });

  test("a key held down sends nothing, and still does not press the focused button", () => {
    const { keys, log } = setup();
    const event = key({ repeat: true });
    keys.onKeydown(event);
    keys.onKeydown(key({ repeat: true, shiftKey: false }));
    expect(log.sent).toEqual([]);
    expect(log.opened).toBe(0);
    expect(event.prevented).toBe(true);
  });

  test.each<Cover>(["dialog", "screen", "hidden"])(
    "with %s over the board nothing is sent and nothing is said",
    async (cover) => {
      const { keys, log } = setup({ cover });
      keys.onKeydown(key());
      await Promise.resolve();
      expect(log.sent).toEqual([]);
      expect(log.said).toEqual([]);
    },
  );

  test("with a menu open it closes the menu, says so and sends nothing", async () => {
    const { keys, log } = setup({ cover: "menu" });
    keys.onKeydown(key());
    await Promise.resolve();
    expect(log.sent).toEqual([]);
    expect(log.menusClosed).toBe(1);
    expect(log.said.at(-1)).toContain("a menu was open");
  });

  test("a refused Send says nothing of success", async () => {
    const { keys, log } = setup({ accept: false });
    keys.onKeydown(key());
    await Promise.resolve();
    await Promise.resolve();
    expect(log.sent.length).toBe(1);
    expect(log.said).toEqual([]);
  });

  test("nothing ready: nothing is sent", async () => {
    const { keys, log } = setup({ rows: [] });
    keys.onKeydown(key());
    await Promise.resolve();
    expect(log.sent).toEqual([]);
  });

  test("a second press while the first is on its way sends nothing", async () => {
    const { keys, log } = setup();
    keys.onKeydown(key());
    keys.onKeydown(key());
    await Promise.resolve();
    expect(log.sent.length).toBe(1);
  });
});

describe("the review's shortcut (Ctrl+Enter)", () => {
  test("opens the review through the header's button, and sends nothing", () => {
    const { keys, log } = setup();
    keys.onKeydown(key({ shiftKey: false }));
    expect(log.opened).toBe(1);
    expect(log.sent).toEqual([]);
  });

  test("inside the review it confirms once, by the Send button's own click, and the other shortcut does nothing there", () => {
    const { keys, log } = setup({ cover: "review" });
    keys.onKeydown(key({ shiftKey: false }));
    keys.onKeydown(key({ shiftKey: false, repeat: true }));
    keys.onKeydown(key());
    expect(log.confirmed).toBe(1);
    expect(log.opened).toBe(0);
    expect(log.sent).toEqual([]);
  });

  test("under another dialog it does nothing", () => {
    const { keys, log } = setup({ cover: "dialog" });
    keys.onKeydown(key({ shiftKey: false }));
    expect(log.opened + log.confirmed).toBe(0);
  });
});

test("the note names three answers and counts the rest", () => {
  expect(sentWords(["a", "b", "c", "d", "e"], [])).toBe(
    "Sent 5 answers without the review: a, b, c and 2 more.",
  );
});
