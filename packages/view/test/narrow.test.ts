import { describe, expect, test } from "bun:test";
import { join } from "node:path";
import type { ThreadItem } from "../src/shell/chat-model.ts";
import {
  agentKeys,
  CHAT_UNDER_PX,
  type ChatSeen,
  chatOpenAfter,
  LIST_STRIP_UNDER_PX,
  mediaQueries,
  narrowForm,
  SHORT_UNDER_PX,
  seenAfter,
  statusStandsIn,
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
    // Under 480 px wide or under 520 px high: the controls are 36 px and the strip is one row.
    expect(mediaQueries.compact).toBe("(max-width: 479.98px), (max-height: 519.98px)");
    expect([CHAT_UNDER_PX, LIST_STRIP_UNDER_PX, SHORT_UNDER_PX]).toEqual([700, 480, 520]);
  });
});

describe("the style sheets and the script share the numbers", () => {
  const sheet = (name: string) => Bun.file(join(import.meta.dir, "../src/look/css", name)).text();
  const widthsOf = (css: string) =>
    css
      .split("\n")
      .filter((line) => line.startsWith("@media"))
      .flatMap((line) => [...line.matchAll(/(min|max)-(width|height): ([\d.]+)px/g)])
      .map((found) => `${found[1]} ${found[2]} ${found[3]}`);

  test("each query of the script is written the same in the board's sheet, and no other width or height is", async () => {
    const css = await sheet("board.css");
    for (const query of [mediaQueries.chat, mediaQueries.listStrip, mediaQueries.compact]) {
      expect(css).toContain(`@media ${query}`);
    }
    // The spacing of a narrow window is pinned under 700 px wide as under 520 px high.
    expect(css).toContain(`@media ${mediaQueries.chat}, ${mediaQueries.short}`);
    // Every width and height of every query, wherever it stands in the query.
    expect([...new Set(widthsOf(css))].sort()).toEqual(
      ["max height 519.98", "max width 479.98", "max width 699.98"].sort(),
    );
  });

  test("the header's sheet writes the same queries, and its own widths: 1440, 900 and 600 px", async () => {
    const css = await sheet("header.css");
    for (const query of [mediaQueries.chat, mediaQueries.listStrip]) {
      expect(css).toContain(`@media ${query}`);
    }
    expect(css).toContain(`@media ${mediaQueries.chat} and ${mediaQueries.short}`);
    // Two rows under 1440 px, unless the window is short and 900 px wide or more.
    expect(css).toContain(
      "@media (max-width: 899.98px), (max-width: 1439.98px) and (min-height: 520px)",
    );
    expect(css).toContain(
      `@media (min-width: 900px) and (max-width: 1439.98px) and ${mediaQueries.short}`,
    );
    expect(css).toContain("@media (max-width: 599.98px)");
    expect([...new Set(widthsOf(css))].sort()).toEqual(
      [
        "max height 519.98",
        "max width 479.98",
        "max width 599.98",
        "max width 699.98",
        "max width 899.98",
        "max width 1439.98",
        "min height 520",
        "min width 900",
      ].sort(),
    );
  });
});

describe("where the agent's status stands", () => {
  test("at the head of the chat while the chat is a column, in the header's second row under 700 px wide", () => {
    expect(statusStandsIn(false)).toBe("chat-status");
    expect(statusStandsIn(true)).toBe("header-slot");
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
    // A note of the main area that shows, and the board's end, give the main area back.
    expect(chatOpenAfter(true, "main-speaks", true)).toBe(false);
    expect(chatOpenAfter(true, "ended", true)).toBe(false);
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
  const start: ChatSeen = { keys: undefined, unread: false };
  const said = (...texts: string[]) => agentKeys(texts.map((text) => message("agent", text)));

  test("only the agent's messages have a key here, one each, the same while the message is the same", () => {
    const thread = [message("user", "a"), message("agent", "b"), message("agent", "b")];
    const keys = agentKeys(thread);
    expect(keys).toHaveLength(2);
    expect(new Set(keys).size).toBe(2);
    expect(agentKeys([message("user", "z"), ...thread])).toEqual(keys);
    expect(agentKeys([])).toEqual([]);
  });

  test("the thread as first drawn is the baseline, not news", () => {
    expect(seenAfter(start, said("a", "b", "c"), false)).toEqual({
      keys: said("a", "b", "c"),
      unread: false,
    });
    expect(seenAfter(start, [], false)).toEqual({ keys: [], unread: false });
  });

  test("a message that comes while the chat is out of view is unread, and stays so", () => {
    const first = seenAfter(start, said("a"), false);
    const grown = seenAfter(first, said("a", "b"), false);
    expect(grown.unread).toBe(true);
    expect(seenAfter(grown, said("a", "b"), false).unread).toBe(true);
  });

  test("a message that comes with the chat in view is read, and so is the thread once it opens", () => {
    const first = seenAfter(start, said("a"), false);
    expect(seenAfter(first, said("a", "b"), true)).toEqual({ keys: said("a", "b"), unread: false });
    const grown = seenAfter(first, said("a", "b"), false);
    expect(seenAfter(grown, said("a", "b"), true)).toEqual({ keys: said("a", "b"), unread: false });
  });

  test("with the window of 50 full, a message that comes as the oldest leaves is unread", () => {
    const full = Array.from({ length: 50 }, (_, index) => `m${index}`);
    const first = seenAfter(start, said(...full), false);
    const slid = seenAfter(first, said(...full.slice(1), "new"), false);
    expect(slid.unread).toBe(true);
  });

  test("messages that leave the window with none coming are not news, nor is what was already there afterwards", () => {
    const first = seenAfter(start, said("a", "b", "c"), false);
    const fewer = seenAfter(first, said("b", "c"), false);
    expect(fewer).toEqual({ keys: said("b", "c"), unread: false });
    expect(seenAfter(fewer, said("c"), false).unread).toBe(false);
  });
});
