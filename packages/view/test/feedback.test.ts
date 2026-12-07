import { describe, expect, test } from "bun:test";
import { type BoardFeedback, issueAddress, withPictures } from "@askstage/contract";
import { DraftState, handOver } from "../src/shell/feedback/hand-over.ts";

// The feedback dialog's own decisions (EXPERIENCE.md, Feedback, steps 3 and 5): which draft it
// shows, when it opens by itself, and whether "Continue on GitHub" may open the address.

const BODY = "## What happened\nSend hid.\n\n## Session\n2 questions.\n\n## Pictures\nNone.\n";
const draft = (rev: number, title = "[bug] Send hides"): BoardFeedback => ({
  rev,
  kind: "bug",
  title,
  body: BODY,
});
const SECRETS = { token: "pV3xK9qLmT2wR7nB4cYh8A", origin: "http://127.0.0.1:4317" };

describe("the address Continue opens", () => {
  test("is the contract's, with the edited title and the body's Pictures line set", () => {
    const opened = handOver(
      { kind: "bug", title: "[bug] Edited", body: BODY, pictures: 1 },
      SECRETS,
    );
    expect(opened).toEqual({
      ok: true,
      address: issueAddress({
        kind: "bug",
        title: "[bug] Edited",
        body: withPictures(BODY, 1),
      }),
    });
  });

  test.each([
    ["an empty title", { title: "  " }, "Not opened: the title is empty."],
    ["a title of blanks only", { title: "\u2800\ufffc " }, "Not opened: the title is empty."],
    [
      "the board's address",
      { body: `${BODY}see http://127.0.0.1:4317/b/x-y` },
      "Not opened: the text holds a board, launch or page address. Remove it, then continue.",
    ],
    [
      "the token alone",
      { title: `[bug] ${SECRETS.token}` },
      "Not opened: the text holds this board's token. Remove it, then continue.",
    ],
    [
      "the board's origin",
      { body: `${BODY}${SECRETS.origin}` },
      "Not opened: the text holds this board's address. Remove it, then continue.",
    ],
    [
      "a session file",
      { body: `${BODY}/run/user/1000/askstage/42.json` },
      "Not opened: the text holds a path into the session folder. Remove it, then continue.",
    ],
    [
      "a hidden character the user pasted",
      { body: `${BODY}a\u202eb` },
      "Not opened: the text holds a character that does not show, which GitHub would keep hidden. Retype the part you pasted.",
    ],
    [
      "zero-width joiners between letters",
      { body: `${BODY}Se\u200c\u200d\u200cnd` },
      "Not opened: the text holds a character that does not show, which GitHub would keep hidden. Retype the part you pasted.",
    ],
    [
      "a lone surrogate",
      { title: "[bug] x\ud800" },
      "Not opened: the text holds a character that does not show, which GitHub would keep hidden. Retype the part you pasted.",
    ],
  ])("is refused for %s, saying why", (_, edits, note) => {
    const issue = { kind: "bug" as const, title: "[bug] t", body: BODY, pictures: 0, ...edits };
    expect(handOver(issue, SECRETS)).toEqual({ ok: false, note });
  });

  test("is refused past 8,000 characters, naming the length", () => {
    const body = `${BODY}${"é".repeat(1_400)}`;
    const outcome = handOver({ kind: "bug", title: "[bug] t", body, pictures: 0 }, SECRETS);
    expect(outcome.ok).toBe(false);
    expect(outcome.ok ? "" : outcome.note).toMatch(
      /^Not opened: the address would be \d+ characters, over 8000\. Shorten the text\.$/,
    );
  });
});

describe("which draft the dialog shows", () => {
  test("the first draft opens it; the same revision heard again does nothing", () => {
    const state = new DraftState(0);
    expect(state.hear(draft(1))).toBe("open");
    expect(state.shown?.rev).toBe(1);
    expect(state.hear(draft(1))).toBe("none");
  });

  test("a new draft replaces an unedited one and opens the dialog again", () => {
    const state = new DraftState(0);
    state.hear(draft(1));
    expect(state.hear(draft(2, "[bug] Second"))).toBe("open");
    expect(state.shown?.title).toBe("[bug] Second");
  });

  test("a new draft after edits keeps them, opens the dialog, and offers the new one until it is used", () => {
    const state = new DraftState(0);
    state.hear(draft(1));
    state.edited();
    expect(state.hear(draft(2, "[bug] Second"))).toBe("newer");
    expect(state.hear(draft(2, "[bug] Second"))).toBe("none");
    expect(state.shown?.rev).toBe(1);
    expect(state.newer?.rev).toBe(2);
    expect(state.useNewer()?.title).toBe("[bug] Second");
    expect(state.newer).toBeUndefined();
    expect(state.isEdited).toBe(false);
  });

  test("a draft already seen in this tab, before a reload, is held but does not open the dialog", () => {
    const state = new DraftState(3);
    expect(state.hear(draft(3))).toBe("hold");
    expect(state.shown?.rev).toBe(3);
    expect(state.hear(draft(4))).toBe("open");
    expect(state.seen).toBe(4);
  });
});
