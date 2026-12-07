import { describe, expect, test } from "bun:test";
import { DEFAULT_LOOK } from "../src/look/tokens.ts";
import { AnswerMarks, SEND_HOLD_MS } from "../src/shell/answers.ts";
import { BoardChanges } from "../src/shell/changes.ts";
import { closeQuestion, closingLine, figuresOf } from "../src/shell/closing-words.ts";
import { chosenForm, formOf, STRIP_MAX_QUESTIONS } from "../src/shell/list-form.ts";
import { lookOf, themeNamed } from "../src/shell/look-of.ts";
import type { Board } from "../src/shell/model.ts";
import {
  DEFAULT_PREFERENCES,
  PREFERENCE_LIMITS,
  preferenceStore,
} from "../src/shell/preferences.ts";
import { clampWidth, MAIN_MIN_PX } from "../src/shell/widths.ts";

// What the look's wiring decides without a document: the list's form, the widths, the hold of the
// header's Send, the closing screen's words, and the look a message gives.

type Status = Board["state"]["questions"][number];

const board = (
  topics: readonly (string | undefined)[],
  statuses: readonly Status["status"][] = [],
  closed?: Board["state"]["closed"],
): Board => ({
  document: {
    askId: "wiring-x7k2",
    title: "Wiring",
    agentName: "Agent",
    questions: topics.map((topic, index) => ({
      id: `q${index}`,
      wording: 1,
      title: `Question ${index}`,
      ...(topic === undefined ? {} : { topic }),
    })),
    pages: [{ file: "one.html", rev: 1, questions: ["q0"] }],
  },
  state: {
    state: closed === undefined ? "waiting" : "closed",
    questions: topics.map((_, index) => ({ id: `q${index}`, status: statuses[index] ?? "open" })),
    thread: [],
    activity: "",
    ...(closed === undefined ? {} : { closed }),
  } as Board["state"],
});

describe("the form of the question list (FR-7)", () => {
  test("the shell picks the strip for one topic and up to six questions", () => {
    expect(chosenForm(board(Array(STRIP_MAX_QUESTIONS).fill("One")))).toBe("strip");
    expect(chosenForm(board([undefined, undefined]))).toBe("strip");
  });

  test("the rail for a seventh question, or a second topic", () => {
    expect(chosenForm(board(Array(STRIP_MAX_QUESTIONS + 1).fill("One")))).toBe("rail");
    expect(chosenForm(board(["One", "Two"]))).toBe("rail");
    expect(chosenForm(board(["One", undefined]))).toBe("rail");
  });

  test("the user's choice wins over the shell's, and `auto` gives it back", () => {
    const few = board(["One"]);
    expect(formOf(few, "rail")).toBe("rail");
    expect(formOf(board(["One", "Two"]), "strip")).toBe("strip");
    expect(formOf(few, "auto")).toBe("strip");
  });
});

describe("the widths of the list and the chat (FR-8)", () => {
  test("a width stays within its range", () => {
    const { rail, chat } = PREFERENCE_LIMITS.widths;
    expect(clampWidth("rail", 10, 2000)).toBe(rail.min);
    expect(clampWidth("rail", 9999, 2000)).toBe(rail.max);
    expect(clampWidth("chat", 10, 2000)).toBe(chat.min);
    expect(clampWidth("chat", 9999, 2000)).toBe(chat.max);
    expect(clampWidth("rail", 300.4, 2000)).toBe(300);
  });

  test("it leaves the main area its minimum, but never goes under its own", () => {
    expect(MAIN_MIN_PX).toBe(280);
    expect(clampWidth("chat", 500, 320)).toBe(320);
    expect(clampWidth("chat", 500, 100)).toBe(PREFERENCE_LIMITS.widths.chat.min);
  });
});

describe("the hold of answers that are not on screen (threat model, T-4)", () => {
  const row = (number: number, source: "page" | "plain" = "page") => ({
    questionId: "q0",
    number,
    source,
  });

  test("what a page changed while the board was covered is held again from its showing", () => {
    const changes = new BoardChanges();
    changes.paint(
      [
        { questionId: "a", number: 1, source: "page" },
        { questionId: "b", number: 1, source: "plain" },
      ],
      0,
    );
    expect(changes.held("a", 5_000)).toBe(false);
    changes.shown(5_000);
    expect(changes.held("a", 5_000)).toBe(true);
    expect(changes.held("b", 5_000)).toBe(false);
    expect(changes.held("a", 5_000 + SEND_HOLD_MS)).toBe(false);
  });

  test("an answer a page just handed over is held for the hold's time, then free", () => {
    const changes = new BoardChanges();
    changes.paint([row(1)], 1_000);
    expect(changes.held("q0", 1_000)).toBe(true);
    expect(changes.held("q0", 1_000 + SEND_HOLD_MS - 1)).toBe(true);
    expect(changes.held("q0", 1_000 + SEND_HOLD_MS)).toBe(false);
  });

  test("drawing the same answer again does not hold it again; another answer does", () => {
    const changes = new BoardChanges();
    changes.paint([row(1)], 0);
    changes.paint([row(1)], 5_000);
    expect(changes.held("q0", 5_000)).toBe(false);
    changes.paint([row(2)], 6_000);
    expect(changes.held("q0", 6_500)).toBe(true);
  });

  test("an answer typed in the shell is never held, and a question with none is not held", () => {
    const changes = new BoardChanges();
    changes.paint([row(1, "plain")], 0);
    expect(changes.held("q0", 0)).toBe(false);
    expect(changes.held("nobody", 0)).toBe(false);
  });

  test("an answer withdrawn and handed over again is held again", () => {
    const changes = new BoardChanges();
    changes.paint([row(1)], 0);
    changes.paint([], 5_000);
    changes.paint([row(1)], 9_000);
    expect(changes.held("q0", 9_100)).toBe(true);
  });

  test("the list shares the bar's record of what the user read", () => {
    const marks = new AnswerMarks();
    expect(marks.readAnother("q0", 2)).toBe(false);
    marks.read("q0", 1);
    expect(marks.readAnother("q0", 1)).toBe(false);
    expect(marks.readAnother("q0", 2)).toBe(true);
    marks.forget(["q0"]);
    expect(marks.readAnother("q0", 2)).toBe(false);
  });
});

describe("the closing screen's words (EXPERIENCE.md, Closing)", () => {
  const closedBy = (by: "user" | "agent" | "askstage", statuses: Status["status"][]) =>
    board(["One", "One", "One"], statuses, { by, discardedDrafts: 0 });

  test("the user closed: how many questions stay open, declined ones not counted", () => {
    expect(closingLine(closedBy("user", ["answered", "open", "open"]))).toBe(
      "You closed the session. 2 questions stay open: your agent knows they are not answered.",
    );
    expect(closingLine(closedBy("user", ["answered", "declined", "postponed"]))).toBe(
      "You closed the session. 1 question stays open: your agent knows they are not answered.",
    );
    expect(closingLine(closedBy("user", ["answered", "answered", "declined"]))).toBe(
      "You closed the session. Every question has its answer.",
    );
  });

  test("the agent closed, or the agent that asked finished", () => {
    expect(closingLine(closedBy("agent", []))).toBe(
      "Your agent has what it needs and is back at work.",
    );
    expect(closingLine(closedBy("askstage", []))).toContain("finished");
  });

  test("the figures: answers sent, pages, whole minutes and never under one", () => {
    const closed = closedBy("user", ["answered", "answered", "open"]);
    expect(figuresOf(closed, 0, 12.4 * 60_000)).toEqual({ answers: 2, pages: 1, minutes: 12 });
    expect(figuresOf(closed, 0, 5_000).minutes).toBe(1);
    expect(figuresOf(closed, 10_000, 0).minutes).toBe(1);
  });
});

describe("the look a message gives", () => {
  const message = {
    version: "1.0",
    type: "look" as const,
    themes: [{ id: "x-amber", name: "Amber", dark: { "ink-1": "#F5B942" }, light: {} }],
    colours: { dark: { warn: "#FFAA00" }, light: {} },
    scalars: { "radius-control": "4px" },
    animation: false,
    diagnostics: [],
  };

  test("the presets come first, then the themes the files add, which are no presets", () => {
    const look = lookOf(message);
    expect(look.themes.slice(0, DEFAULT_LOOK.themes.length)).toEqual([...DEFAULT_LOOK.themes]);
    expect(look.themes.at(-1)).toEqual({ ...message.themes[0], preset: false } as never);
    expect(look.colours.dark.warn).toBe("#FFAA00");
    expect(look.scalars["radius-control"]).toBe("4px");
    expect(look.animation).toBe(false);
  });

  test("a stored theme is found by its name; a name the look does not know shows Neutral", () => {
    const look = lookOf(message);
    expect(themeNamed(look, "Amber").id).toBe("x-amber");
    expect(themeNamed(look, "Violet").id).toBe("violet");
    expect(themeNamed(look, "Gone").id).toBe("neutral");
    expect(themeNamed(DEFAULT_LOOK, "Amber").id).toBe("neutral");
  });
});

describe("the preferences stand-in (shell-seams.md, section 5)", () => {
  test("holds the defaults, applies a change at once and tells who listens", async () => {
    expect(preferenceStore.current).toEqual(DEFAULT_PREFERENCES);
    const heard: string[] = [];
    const stop = preferenceStore.subscribe((now) => heard.push(`${now.mode}/${now.widths.chat}`));
    expect(heard).toEqual(["system/330"]);
    expect(await preferenceStore.set({ mode: "dark", widths: { chat: 360 } })).toBe("saved");
    expect(preferenceStore.current?.widths).toEqual({ rail: 280, chat: 360 });
    expect(heard).toEqual(["system/330", "dark/360"]);
    stop();
    await preferenceStore.set({ mode: "system", widths: { chat: 330 } });
    expect(heard).toHaveLength(2);
  });
});

describe("the question before closing (Issue #3)", () => {
  test("counts the answers a Send would take, and says so when some are held back", () => {
    expect(closeQuestion(1, 1)).toBe("Send 1 ready answer before closing?");
    expect(closeQuestion(3, 3)).toBe("Send 3 ready answers before closing?");
    expect(closeQuestion(2, 3)).toBe("Send 2 of 3 ready answers before closing?");
    expect(closeQuestion(0, 1)).toBe("Send 0 of 1 ready answers before closing?");
  });
});
