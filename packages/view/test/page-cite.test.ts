import { describe, expect, test } from "bun:test";
import type { BoardLink, PageCite } from "@askstage/contract";
import type { PageSlot } from "../src/shell/frame.ts";
import type { Board } from "../src/shell/model.ts";
import {
  askedOf,
  type CitePlace,
  frameActed,
  linkNamed,
  linksOfPage,
  PageCites,
} from "../src/shell/page-cite.ts";

// A page's citation of a declared link (page contract, 5.7; threat model, T-16): which link a name
// names, what each kind may be asked, and the conditions under which the shell honours it. Every
// drop is a reason for the console and nothing else.

const code: BoardLink = { key: 4, name: "Retry loop", kind: "source", file: "src/retry.ts" };
const notes: BoardLink = { key: 5, name: "Notes", kind: "markdown", file: "docs/notes.md" };
const web: BoardLink = {
  key: 6,
  name: "Provider API",
  kind: "web",
  url: "https://example.com/api",
};
const sheet: BoardLink = { key: 7, name: "Figures", kind: "document", file: "docs/figures.xlsx" };
const links = [code, notes, web, sheet];

describe("linkNamed", () => {
  test("finds the one link a name names, exactly", () => {
    expect(linkNamed(links, "Retry loop")).toBe(code);
    expect(linkNamed(links, "retry loop")).toBeUndefined();
    expect(linkNamed(links, "Retry loop ")).toBeUndefined();
    expect(linkNamed(links, "")).toBeUndefined();
    expect(linkNamed(links, "src/retry.ts")).toBeUndefined();
  });

  test("finds none when two links share the name", () => {
    expect(linkNamed([code, { ...notes, name: "Retry loop" }], "Retry loop")).toBeUndefined();
  });
});

describe("askedOf", () => {
  const cite = (fields: Partial<PageCite> = {}): PageCite => ({ link: "x", ...fields });

  test("a Markdown file is read beside, at a heading or lines; a source file at lines only", () => {
    expect(askedOf(notes, cite({ anchor: "a" }))).toEqual({
      how: "beside",
      place: { anchor: "a" },
    });
    expect(askedOf(notes, cite({ lines: { from: 1, to: 2 } }))).toEqual({
      how: "beside",
      place: { lines: { from: 1, to: 2 } },
    });
    expect(askedOf(code, cite())).toEqual({ how: "beside", place: {} });
    expect(askedOf(code, cite({ lines: { from: 3, to: 3 } }))).toEqual({
      how: "beside",
      place: { lines: { from: 3, to: 3 } },
    });
    expect(askedOf(code, cite({ anchor: "a" }))).toBeUndefined();
  });

  test("a web address and a document are only shown in the Links dialog, and take no heading or lines", () => {
    expect(askedOf(web, cite())).toEqual({ how: "list" });
    expect(askedOf(sheet, cite())).toEqual({ how: "list" });
    for (const link of [web, sheet]) {
      expect(askedOf(link, cite({ anchor: "a" }))).toBeUndefined();
      expect(askedOf(link, cite({ lines: { from: 1, to: 1 } }))).toBeUndefined();
    }
  });
});

describe("PageCites", () => {
  type Seen = { beside: [BoardLink, CitePlace][]; list: BoardLink[] };
  const make = (over: Partial<ConstructorParameters<typeof PageCites>[0]> = {}) => {
    const seen: Seen = { beside: [], list: [] };
    let active = true;
    const polls = new Set<() => void>();
    const gate = new PageCites({
      acted: () => true,
      active: () => active,
      poll: (run) => {
        polls.add(run);
        return () => void polls.delete(run);
      },
      dialogOpen: () => false,
      held: () => false,
      shows: () => false,
      beside: (link, place) => void seen.beside.push([link, place]),
      list: (link) => void seen.list.push(link),
      ...over,
    });
    return {
      gate,
      seen,
      polls,
      // The activation lapses (the browser's five seconds) and the timer looks; a user's act raises it again.
      lapse: () => {
        active = false;
        for (const run of [...polls]) run();
      },
      act: () => {
        active = true;
      },
    };
  };

  test("honours a declared Markdown or source link beside, and a web or document link in the list", () => {
    const { gate, seen } = make();
    expect(gate.hear(links, { link: "Retry loop", lines: { from: 12, to: 25 } })).toBeUndefined();
    expect(gate.hear(links, { link: "Provider API" })).toBeUndefined();
    expect(gate.hear(links, { link: "Figures" })).toBeUndefined();
    expect(seen.beside).toEqual([[code, { lines: { from: 12, to: 25 } }]]);
    expect(seen.list).toEqual([web, sheet]);
  });

  test("does nothing for a name that names no link, or two", () => {
    const { gate, seen } = make();
    expect(gate.hear(links, { link: "Nothing" })).toBe("cite-link");
    expect(gate.hear([code, code], { link: "Retry loop" })).toBe("cite-link");
    expect(seen).toEqual({ beside: [], list: [] });
  });

  test("does nothing for a heading on a source file or on a web link", () => {
    const { gate, seen } = make();
    expect(gate.hear(links, { link: "Retry loop", anchor: "a" })).toBe("cite-kind");
    expect(gate.hear(links, { link: "Provider API", anchor: "a" })).toBe("cite-kind");
    expect(seen).toEqual({ beside: [], list: [] });
  });

  test("does nothing unless the user has just acted in the page", () => {
    const { gate, seen } = make({ acted: () => false });
    expect(gate.hear(links, { link: "Notes" })).toBe("cite-act");
    expect(gate.hear(links, { link: "Provider API" })).toBe("cite-act");
    expect(seen).toEqual({ beside: [], list: [] });
  });

  test("does nothing while a dialog is open or the layout has just moved", () => {
    const open = make({ dialogOpen: () => true });
    expect(open.gate.hear(links, { link: "Notes" })).toBe("cite-dialog");
    const held = make({ held: () => true });
    expect(held.gate.hear(links, { link: "Notes" })).toBe("cite-held");
    expect(open.seen.beside).toEqual([]);
    expect(held.seen.beside).toEqual([]);
  });

  test("honours each citation of one live activation, whatever the time between them", () => {
    // An interactive diagram cites a link for each element the user clicks (Issue #253): no latch, no least time.
    const { gate, seen } = make();
    expect(gate.hear(links, { link: "Notes", anchor: "details" })).toBeUndefined();
    expect(gate.hear(links, { link: "Retry loop", lines: { from: 2, to: 3 } })).toBeUndefined();
    expect(gate.hear(links, { link: "Notes" })).toBeUndefined();
    expect(gate.hear(links, { link: "Provider API" })).toBeUndefined();
    expect(seen.beside.map(([link]) => link.key)).toEqual([5, 4, 5]);
    expect(seen.list).toEqual([web]);
  });

  test("after the user closes a page's reference, its cites are dropped until the activation lapses, then honoured", () => {
    const { gate, seen, polls, lapse, act } = make();
    expect(gate.hear(links, { link: "Notes" })).toBeUndefined();
    // The user's Close click renewed the activation: a page that took the focus back keeps citing.
    gate.dismissed();
    expect(gate.hear(links, { link: "Retry loop" })).toBe("cite-closed");
    expect(gate.hear(links, { link: "Provider API" })).toBe("cite-closed");
    expect(polls.size).toBe(1);
    lapse();
    // The latch cleared on the timer's look: it stopped.
    expect(polls.size).toBe(0);
    act();
    expect(gate.hear(links, { link: "Retry loop" })).toBeUndefined();
    expect(seen.beside.map(([link]) => link.key)).toEqual([5, 4]);
  });

  test("the latch is also cleared by a cite that finds the activation lapsed, with no timer's look", () => {
    const { gate, polls } = make({ active: () => false });
    gate.dismissed();
    expect(polls.size).toBe(1);
    expect(gate.hear(links, { link: "Notes" })).toBeUndefined();
    expect(polls.size).toBe(0);
  });

  test("a citation the pane already shows is dropped, and the next one different from it is honoured", () => {
    let shown: BoardLink | undefined;
    const opened: number[] = [];
    const { gate } = make({
      shows: (link) => link === shown,
      beside: (link) => {
        shown = link;
        opened.push(link.key);
      },
    });
    expect(gate.hear(links, { link: "Notes" })).toBeUndefined();
    expect(gate.hear(links, { link: "Notes" })).toBe("cite-same");
    expect(gate.hear(links, { link: "Retry loop" })).toBeUndefined();
    expect(opened).toEqual([5, 4]);
  });

  test("does nothing for what the reference beside already shows", () => {
    const { gate, seen } = make({ shows: () => true });
    expect(gate.hear(links, { link: "Notes" })).toBe("cite-same");
    expect(seen.beside).toEqual([]);
    // The Links dialog is not a reference: nothing "shows" it, and it opens.
    expect(gate.hear(links, { link: "Provider API" })).toBeUndefined();
    expect(seen.list).toEqual([web]);
  });
});

describe("linksOfPage", () => {
  const ask: BoardLink = {
    key: 1,
    name: "Whole session",
    kind: "web",
    url: "https://example.com/",
  };
  const board = {
    document: {
      askId: "a",
      title: "t",
      agentName: "agent",
      links: [ask],
      questions: [
        { id: "q1", wording: 1, title: "One", links: [code] },
        { id: "q2", wording: 1, title: "Two", links: [notes] },
        { id: "q3", wording: 1, title: "Three", links: [web] },
        { id: "q4", wording: 1, title: "Four" },
      ],
      pages: [
        { file: ".askstage/pages/a.html", rev: 2, questions: ["q1", "q2", "q4"] },
        { file: ".askstage/pages/b.html", rev: 1, questions: ["q3"] },
      ],
    },
    state: {},
  } as unknown as Board;
  const slot = (questions: string[], rev = 2, file = ".askstage/pages/a.html") =>
    ({
      questions,
      shows: (page: { file: string; rev: number }) => page.file === file && page.rev === rev,
    }) as unknown as PageSlot;

  test("holds the declared links of the questions the page answers, and nothing else", () => {
    expect(linksOfPage(board, slot(["q1", "q2", "q4"]))).toEqual([code, notes]);
  });

  test("never holds a link of another page's question, a plain question or the ask", () => {
    const found = linksOfPage(board, slot(["q1", "q2", "q3", "q5"]));
    expect(found).toEqual([code, notes]);
    expect(found).not.toContain(web);
    expect(found).not.toContain(ask);
  });

  test("holds none for a frame that shows a revision the board has replaced", () => {
    expect(linksOfPage(board, slot(["q1", "q2"], 1))).toEqual([]);
  });
});

describe("frameActed", () => {
  test("is false where the browser has no user activation: it fails closed", () => {
    expect(frameActed({} as Element)).toBe(false);
  });
});
