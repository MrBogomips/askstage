import { describe, expect, test } from "bun:test";
import { join } from "node:path";
import type { ThreadItem } from "../src/shell/chat-model.ts";
import {
  agentMessages,
  CHAT_UNDER_PX,
  type ChatSeen,
  chatOpenAfter,
  LIST_STRIP_UNDER_PX,
  mediaQueries,
  narrowForm,
  SHORT_UNDER_PX,
  seenAfter,
} from "../src/shell/narrow-model.ts";

// Issue #47: the board in a narrow or short window, the parts that need no browser.

const message = (from: ThreadItem["from"], text = "hello"): ThreadItem => ({
  from,
  text,
  when: "2026-12-07T10:00:00Z",
});

describe("the queries the style sheets and the script share", () => {
  test("each starts below its width: 700, 480 and 520 px belong to the side that has room", () => {
    expect(mediaQueries.chat).toBe("(max-width: 699.98px)");
    expect(mediaQueries.listStrip).toBe("(max-width: 479.98px)");
    expect(mediaQueries.short).toBe("(max-height: 519.98px)");
    // Under 480 px wide or under 520 px high: the controls are 36 px and the title row is one line.
    expect(mediaQueries.compact).toBe("(max-width: 479.98px), (max-height: 519.98px)");
    expect([CHAT_UNDER_PX, LIST_STRIP_UNDER_PX, SHORT_UNDER_PX]).toEqual([700, 480, 520]);
  });
});

describe("the style sheet and the script share the numbers", () => {
  const board = Bun.file(join(import.meta.dir, "../src/look/css/board.css")).text();

  test("each query of the script is written the same in the sheet, and no other width or height is", async () => {
    const css = await board;
    for (const query of [mediaQueries.chat, mediaQueries.listStrip, mediaQueries.compact]) {
      expect(css).toContain(`@media ${query}`);
    }
    // The spacing of a narrow window is pinned under 700 px wide as under 520 px high.
    expect(css).toContain(`@media ${mediaQueries.chat}, ${mediaQueries.short}`);
    expect(css).toContain(`@media ${mediaQueries.chat} and ${mediaQueries.short}`);
    // The header's own width, 900 px, is the sheet's alone.
    const asked = [...css.matchAll(/@media \(max-(width|height): ([\d.]+)px\)/g)].map(
      (found) => `${found[1]} ${found[2]}`,
    );
    expect([...new Set(asked)].sort()).toEqual(
      ["width 479.98", "width 699.98", "width 900"].sort(),
    );
  });
});

describe("the list's form in a narrow window", () => {
  test("under 480 px wide it is the strip whatever is kept; otherwise what is kept", () => {
    expect(narrowForm("rail", true)).toBe("strip");
    expect(narrowForm("strip", true)).toBe("strip");
    expect(narrowForm("rail", false)).toBe("rail");
    expect(narrowForm("strip", false)).toBe("strip");
  });
});

describe("whether the chat shows in place of the main area", () => {
  test("the button toggles it and Escape and the width clear it, in a narrow window only", () => {
    expect(chatOpenAfter(false, "toggle", true)).toBe(true);
    expect(chatOpenAfter(true, "toggle", true)).toBe(false);
    expect(chatOpenAfter(true, "escape", true)).toBe(false);
    expect(chatOpenAfter(false, "escape", true)).toBe(false);
    expect(chatOpenAfter(false, "ask-change", true)).toBe(true);
    expect(chatOpenAfter(true, "ask-change", true)).toBe(true);
    expect(chatOpenAfter(true, "window", true)).toBe(true);
    expect(chatOpenAfter(false, "window", true)).toBe(false);
  });

  test("a window of 700 px and more has the column back and nothing opens or stays open", () => {
    for (const event of ["toggle", "escape", "ask-change", "window"] as const) {
      expect(chatOpenAfter(true, event, false)).toBe(false);
      expect(chatOpenAfter(false, event, false)).toBe(false);
    }
  });
});

describe("what is unread", () => {
  const start: ChatSeen = { seen: undefined, unread: false };

  test("only the agent's messages count", () => {
    expect(agentMessages([message("user"), message("agent"), message("agent")])).toBe(2);
    expect(agentMessages([])).toBe(0);
  });

  test("the thread as first drawn is the baseline, not news", () => {
    expect(seenAfter(start, 3, false)).toEqual({ seen: 3, unread: false });
  });

  test("a message that comes while the chat is out of view is unread, and stays so", () => {
    const first = seenAfter(start, 1, false);
    const grown = seenAfter(first, 2, false);
    expect(grown).toEqual({ seen: 1, unread: true });
    expect(seenAfter(grown, 2, false)).toEqual({ seen: 1, unread: true });
  });

  test("a message that comes with the chat in view is read, and so is the thread once it opens", () => {
    const first = seenAfter(start, 1, false);
    expect(seenAfter(first, 2, true)).toEqual({ seen: 2, unread: false });
    const grown = seenAfter(first, 2, false);
    expect(seenAfter(grown, 2, true)).toEqual({ seen: 2, unread: false });
  });

  test("a thread that shrinks is not news", () => {
    const first = seenAfter(start, 3, false);
    expect(seenAfter(first, 2, false)).toEqual({ seen: 2, unread: false });
  });
});
