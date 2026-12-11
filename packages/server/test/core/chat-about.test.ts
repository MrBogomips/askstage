import { describe, expect, test } from "bun:test";
import { ABOUT_QUOTE_CHARS } from "@askstage/contract";
import type { ShellCommand } from "../../src/core/index.ts";
import { ASK_ID, created, openView } from "./fakes.ts";

// A chat message about a file (page contract 6.2 and 6.3, 1.7; Issue #197): the shell names a link
// of the ask by its number; the session process resolves it to the link's path, holds the parts to
// a citation's grammar, and logs the event the agent receives with `about`. A reply may name the
// thread. Nothing is logged when the message is refused.

const SPEC = { name: "Specification", file: "docs/spec.md" };
const SOURCE = { name: "The retry loop", file: "src/retry.ts" };
const FIGURES = { name: "Figures", file: "docs/figures.xlsx" };
const WEB = { name: "Delivery", url: "https://example.com/delivery" };

const withLinks = () =>
  created(
    {
      links: [SPEC, WEB],
      questions: [
        { id: "database", title: "Which?", plain: { text: "Which?" }, links: [SOURCE, FIGURES] },
      ],
    },
    { linkFiles: [SPEC.file, SOURCE.file, FIGURES.file] },
  );

const chat = (about: Record<string, unknown>, text = "Is this right?"): ShellCommand =>
  ({ kind: "chat", text, about }) as ShellCommand;

const thread = (fixture: Awaited<ReturnType<typeof withLinks>>) =>
  openView(fixture.core.board(ASK_ID)).status.thread;

describe("a chat message about a file", () => {
  test("turns the link's number into its path, in the event and in the thread", async () => {
    const fixture = await withLinks();
    const outcome = fixture.core.shellCommand(ASK_ID, chat({ link: 1, lines: "12-25" }));
    expect(outcome.ok).toBe(true);
    const [group] = outcome.ok ? outcome.groups : [];
    expect(group?.[0]).toMatchObject({
      type: "chat",
      text: "Is this right?",
      about: { file: "docs/spec.md", lines: "12-25" },
    });
    expect(JSON.stringify(group)).not.toContain('"link"');
    expect(thread(fixture)[0]).toMatchObject({
      from: "user",
      about: { file: "docs/spec.md", lines: "12-25" },
    });
  });

  test("takes a heading, a passage and a thread, and a source file of a question's links", async () => {
    const fixture = await withLinks();
    const outcome = fixture.core.shellCommand(
      ASK_ID,
      chat({ link: 3, quote: "while (retry)\n\tnext();", thread: "t-a1" }),
    );
    expect(outcome.ok && outcome.groups[0]?.[0]).toMatchObject({
      about: { file: "src/retry.ts", quote: "while (retry)\n\tnext();", thread: "t-a1" },
    });
    const heading = fixture.core.shellCommand(ASK_ID, chat({ link: 1, anchor: "retention" }));
    expect(heading.ok && heading.groups[0]?.[0]).toMatchObject({
      about: { file: "docs/spec.md", anchor: "retention" },
    });
  });

  test("refuses a link that is not one of the ask, or not a file the view reads, and logs nothing", async () => {
    const fixture = await withLinks();
    const before = fixture.core.read(ASK_ID, `${fixture.core.epoch}.0`);
    const unknown = fixture.core.shellCommand(ASK_ID, chat({ link: 99 }));
    expect(unknown).toMatchObject({ ok: false, refusal: "unknown-link" });
    // The web link and the spreadsheet are links of the ask, but not files the view reads.
    expect(fixture.core.shellCommand(ASK_ID, chat({ link: 2 }))).toMatchObject({
      ok: false,
      refusal: "link-kind",
    });
    expect(fixture.core.shellCommand(ASK_ID, chat({ link: 4 }))).toMatchObject({
      ok: false,
      refusal: "link-kind",
    });
    expect(thread(fixture)).toEqual([]);
    expect(fixture.core.read(ASK_ID, `${fixture.core.epoch}.0`)).toEqual(before);
  });

  test("holds the parts to a citation's grammar, and the passage to what the shell could have made", async () => {
    const fixture = await withLinks();
    const refused = (about: Record<string, unknown>) =>
      fixture.core.shellCommand(ASK_ID, chat(about));
    for (const bad of [
      { link: 1, lines: "12", anchor: "intro" },
      { link: 1, lines: "9-2" },
      { link: 1, lines: "0" },
      { link: 1, lines: "1-900" },
      { link: 1, anchor: "bad‮heading" },
      { link: 1, quote: "" },
      { link: 1, quote: "x".repeat(ABOUT_QUOTE_CHARS + 1) },
      { link: 1, quote: "a‮b" },
      { link: 1, quote: "a\u0000b" },
      { link: 1, quote: "a b" },
    ]) {
      expect(refused(bad)).toMatchObject({ ok: false, refusal: "invalid" });
    }
    expect(thread(fixture)).toEqual([]);
    // A line break and a tab are what a passage is made of.
    expect(refused({ link: 1, quote: "one\n\ttwo" }).ok).toBe(true);
    expect(refused({ link: 1, quote: "x".repeat(ABOUT_QUOTE_CHARS) }).ok).toBe(true);
  });
});

describe("a reply to a thread", () => {
  test("shows in the thread with the thread's ID and reaches nothing else", async () => {
    const fixture = await withLinks();
    const sent = fixture.core.shellCommand(ASK_ID, chat({ link: 1, lines: "4", thread: "t-1" }));
    const first = sent.ok ? sent.groups[0]?.[0] : undefined;
    const cursor = first?.cursor ?? "";
    const result = fixture.core.update({
      askId: ASK_ID,
      actions: [{ action: "reply", text: "Yes.", to: cursor, thread: "t-1" }],
    });
    expect(result.kind).toBe("updated");
    expect(thread(fixture).at(-1)).toMatchObject({ from: "agent", text: "Yes.", thread: "t-1" });
  });

  test("is refused for a thread no message of this ask opened, and changes nothing", async () => {
    const fixture = await withLinks();
    fixture.core.shellCommand(ASK_ID, chat({ link: 1, thread: "t-1" }));
    const result = fixture.core.update({
      askId: ASK_ID,
      actions: [{ action: "reply", text: "Yes.", thread: "t-other" }],
    });
    expect(result.kind).toBe("refused");
    expect(thread(fixture)).toHaveLength(1);
  });

  test("a message without about is a chat message as before", async () => {
    const fixture = await withLinks();
    const outcome = fixture.core.shellCommand(ASK_ID, { kind: "chat", text: "Hello" });
    expect(outcome.ok && "about" in (outcome.groups[0]?.[0] ?? {})).toBe(false);
  });
});
