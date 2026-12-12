import { describe, expect, test } from "bun:test";
import {
  draftLeak,
  FEEDBACK_LIMITS,
  type FeedbackDraft,
  hidesCharacters,
  ISSUE_NEW_URL,
  issueAddress,
  issueBody,
  issueTitle,
  picturesLine,
  sessionLine,
  withPictures,
} from "../src/index.ts";

// The drafted Issue (page contract, section 6.2, `feedback`; FR-22): its title, its body in the
// fixed format, the address that opens it on GitHub, and what it must never hold.
const BUG: FeedbackDraft = {
  kind: "bug",
  title: "The answers bar hides Send on a short window",
  environment: "AskStage 1.0.0 · a harness 2.1 · Firefox 140 · macOS 26 · local",
  happened: "Send moved below the window's edge.",
  expected: "Send stays at the foot of the main area.",
  steps: "1. Open a board with three questions.\n2. Make the window 400 px high.",
};
const FEEDBACK: FeedbackDraft = {
  kind: "feedback",
  title: "A shortcut to send",
  environment: "AskStage 1.0.0 · a harness 2.1 · Chrome 150 · Linux · LAN access",
  change: "A key to send the ready answers, because I keep my hands on the keyboard.",
};
const COUNTS = { questions: 3, pages: 1, rewrites: 2 };

describe("the drafted Issue", () => {
  test("its title carries the kind's prefix", () => {
    expect(issueTitle(BUG)).toBe("[bug] The answers bar hides Send on a short window");
    expect(issueTitle(FEEDBACK)).toBe("[feedback] A shortcut to send");
  });

  test("a bug's body has the six sections of the fixed format, in order", () => {
    expect(issueBody(BUG, COUNTS, 0)).toBe(
      [
        "## What happened",
        "Send moved below the window's edge.",
        "",
        "## What I expected",
        "Send stays at the foot of the main area.",
        "",
        "## Steps",
        "1. Open a board with three questions.\n2. Make the window 400 px high.",
        "",
        "## Environment",
        "AskStage 1.0.0 · a harness 2.1 · Firefox 140 · macOS 26 · local",
        "",
        "## Session",
        "3 questions, 1 page, 2 rewrites. No question, answer or page content.",
        "",
        "## Pictures",
        "None.",
        "",
      ].join("\n"),
    );
  });

  test("a feedback merges the first three sections into one", () => {
    const body = issueBody(FEEDBACK, { questions: 1, pages: 0, rewrites: 0 }, 1);
    expect(body.split("\n").filter((line) => line.startsWith("## "))).toEqual([
      "## What I would change, and why",
      "## Environment",
      "## Session",
      "## Pictures",
    ]);
    expect(body).toContain("1 question, 0 pages, 0 rewrites.");
    expect(body).toContain("1 picture, attached by the reporter.");
  });

  test("the session and pictures lines are counts in words", () => {
    expect(sessionLine({ questions: 1, pages: 2, rewrites: 1 })).toBe(
      "1 question, 2 pages, 1 rewrite. No question, answer or page content.",
    );
    expect(picturesLine(0)).toBe("None.");
    expect(picturesLine(2)).toBe("2 pictures, attached by the reporter.");
  });

  test("the pictures section is set again in an edited body, and left alone without one", () => {
    const edited = issueBody(BUG, COUNTS, 0).replace("Send moved", "The Send button moved");
    const once = withPictures(edited, 1);
    expect(once).toContain("The Send button moved");
    expect(once).toEndWith("## Pictures\n1 picture, attached by the reporter.\n");
    expect(withPictures(once, 0)).toEndWith("## Pictures\nNone.\n");
    expect(withPictures("No sections here.", 1)).toBe("No sections here.");
    const after = `${issueBody(BUG, COUNTS, 0)}\nA note the reporter added.\n`;
    expect(withPictures(after, 1)).toEndWith(
      "## Pictures\n1 picture, attached by the reporter.\n\nA note the reporter added.\n",
    );
  });
});

describe("the address that opens it on GitHub", () => {
  test("is the repository's new-Issue page, with the kind's template and both texts encoded", () => {
    const address = new URL(issueAddress({ kind: "bug", title: "[bug] a & b", body: "x=1#y\n" }));
    expect(`${address.origin}${address.pathname}`).toBe(ISSUE_NEW_URL);
    expect(address.searchParams.get("template")).toBe("bug.md");
    expect(address.searchParams.get("title")).toBe("[bug] a & b");
    expect(address.searchParams.get("body")).toBe("x=1#y\n");
    expect(address.hash).toBe("");
    expect(issueAddress({ kind: "feedback", title: "t", body: "b" })).toContain(
      "template=feedback.md",
    );
  });

  test("its limit is 8,000 characters", () => {
    expect(FEEDBACK_LIMITS.addressChars).toBe(8_000);
  });
});

describe("what a draft must never hold", () => {
  test.each([
    ["http://127.0.0.1:4317/b/checkout-plan-p8r3?t=abc", "a board, launch or page address"],
    ["see localhost:4317/o/AAAAAAAAAAAAAAAAAAAAAA", "a board, launch or page address"],
    ["https://example.test/p/AAAAAAAAAAAAAAAAAAAAAA", "a board, launch or page address"],
    ["the link ended in ?t=AbCdEfGhIjKlMnOpQrStUv", "a t= parameter"],
    ["&t=AbCdEfGhIjKlMnOpQrStUv_-x", "a t= parameter"],
    ["/var/folders/xy/T/askstage-501/4242.json", "a path into the session folder"],
    ["/run/user/1000/askstage/4242.sock", "a path into the session folder"],
  ])("%j holds %s", (text, kind) => {
    expect(draftLeak(text)).toBe(kind);
  });

  test.each([
    "The board lost its connection after a minute.",
    "My app on port 3000 was fine; src/b/c.ts is unrelated.",
    "t=3 seconds",
    "AskStage 1.0.0 · Firefox 140",
  ])("%j holds nothing", (text) => {
    expect(draftLeak(text)).toBeUndefined();
  });
});

describe("blanks that would carry hidden text", () => {
  test("the address drops spaces, tabs and other blanks at the end of each line", () => {
    const address = issueAddress({
      kind: "bug",
      title: "Send hides \t ",
      body: "## What happened\nSend hides. \t \t\u00a0\n\tStep\u2800\ufffc\u{1d159}\n",
    });
    const query = new URL(address).searchParams;
    expect(query.get("title")).toBe("Send hides");
    expect(query.get("body")).toBe("## What happened\nSend hides.\n\tStep\n");
  });

  test.each([
    ["a space then a tab", "Send \thides"],
    ["a tab then a space", "Send\t hides"],
    ["a no-break space beside a space", "Send\u00a0 hides"],
    ["a braille blank beside a space", "Send \u2800hides"],
  ])("refuses a run of mixed blanks: %s", (_, text) => {
    expect(hidesCharacters(text)).toBe(true);
  });

  test.each([
    ["an em space", "Send\u2003hides"],
    ["a hair space", "Send\u200ahides"],
    ["a braille blank", "Send\u2800hides"],
    ["a Hangul filler", "Send\u3164hides"],
    ["an object replacement character", "Send\ufffchides"],
    ["a musical blank", "Send\u{1d159}hides"],
  ])("refuses a blank of another kind inside a line: %s", (_, text) => {
    expect(hidesCharacters(text)).toBe(true);
  });

  test.each([
    ["a no-break space", "Send\u00a0hides"],
    ["a narrow no-break space", "10\u202f%"],
    ["an ideographic space", "\u9001\u4fe1\u3000\u6309\u94ae"],
  ])("lets through %s inside a line", (_, text) => {
    expect(hidesCharacters(text)).toBe(false);
  });

  test.each([
    ["a run of combining marks on one letter", `a${"\u0336\u0335".repeat(40)}`],
    ["the same combining mark twice", "a\u0301\u0301"],
    ["six combining marks on one letter", "a\u0300\u0301\u0302\u0303\u0304\u0305"],
    ["an unassigned code point", "Send \u0378"],
  ])("refuses %s", (_, text) => {
    expect(hidesCharacters(text)).toBe(true);
  });

  test.each([
    ["Vietnamese with two marks on a letter", "Vi\u00ea\u0323\u0301t"],
    ["a decomposed accent", "Se\u0301nd"],
    ["Devanagari", "\u0928\u092e\u0938\u094d\u0924\u0947"],
    ["Burmese with four marks on a letter", "\u1019\u103c\u102d\u102f\u1037"],
    ["a Tibetan stack", "\u0f62\u0f92\u0fb1\u0f74\u0f83"],
    ["Hebrew with four points", "\u05e9\u05c1\u05bc\u05b8\u05bd"],
  ])("lets through %s", (_, text) => {
    expect(hidesCharacters(text)).toBe(false);
  });

  test.each([
    ["spaces", "Send    hides"],
    ["tabs", "\t\tStep"],
  ])("lets through a run of %s", (_, text) => {
    expect(hidesCharacters(text)).toBe(false);
  });
});

describe("characters that do not show", () => {
  // One bit a character: U+200C for 0, U+200D for 1, a path hidden behind a visible sentence.
  const bits = (text: string): string =>
    [...new TextEncoder().encode(text)]
      .flatMap((byte) => [...byte.toString(2).padStart(8, "0")])
      .map((bit) => (bit === "0" ? "\u200c" : "\u200d"))
      .join("");

  test.each([
    ["runs of zero-width joiners and non-joiners", `Send hides.${bits("/askstage-501/")}`],
    ["a zero-width joiner between letters", "Se\u200dnd"],
    ["a zero-width non-joiner anywhere", "Send\u200chides"],
    ["a variation selector after a letter", "Send\ufe0f"],
    ["a variation selector after a digit with no keycap", "Step 1\ufe0f"],
    ["a joiner after an emoji with no emoji after it", "\u{1F469}\u200d and"],
    ["a joiner before an emoji with none before it", "and \u200d\u{1F4BB}"],
    ["a zero-width space", "Send\u200bhides"],
    ["a tag character", "Send\u{E0041}"],
  ])("refuses %s", (_, text) => {
    expect(hidesCharacters(text)).toBe(true);
  });

  test.each([
    ["line breaks and tabs", "1. Open\n\t2. Send"],
    ["an emoji joined by U+200D", "\u{1F469}\u200d\u{1F4BB}"],
    ["an emoji with a variation selector before the joiner", "\u2764\ufe0f\u200d\u{1F525}"],
    ["a skin tone joined to an emoji", "\u{1F469}\u{1F3FD}\u200d\u{1F4BB}"],
    ["a keycap", "Step 1\ufe0f\u20e3"],
    ["a subdivision flag", "\u{1F3F4}\u{E0067}\u{E0062}\u{E0065}\u{E006E}\u{E0067}\u{E007F}"],
    ["a heart with its variation selector", "Thanks \u2764\ufe0f"],
  ])("lets through %s", (_, text) => {
    expect(hidesCharacters(text)).toBe(false);
  });
});
