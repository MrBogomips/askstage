// The shell's check of a page's `cite` message (page contract, 5.7; claim F13; threat model, T-16):
// the shape only. Every malformed shape is refused with the one reason `cite`.

import { describe, expect, test } from "bun:test";
import { checkPageMessage } from "../../src/page/index.ts";

const never = () => false;
const cite = (fields: Record<string, unknown> = {}) => ({
  askstage: 1,
  type: "cite",
  link: "Retry loop",
  ...fields,
});
const refused = (data: unknown) =>
  expect(checkPageMessage(data, never)).toEqual({ ok: false, reason: "cite" });

describe("a cite message", () => {
  test("takes a name alone, a name with an anchor, and a name with lines", () => {
    expect(checkPageMessage(cite(), never)).toEqual({
      ok: true,
      message: { type: "cite", link: "Retry loop" },
    });
    expect(checkPageMessage(cite({ anchor: "req-12" }), never)).toEqual({
      ok: true,
      message: { type: "cite", link: "Retry loop", anchor: "req-12" },
    });
    expect(checkPageMessage(cite({ lines: "12-25" }), never)).toEqual({
      ok: true,
      message: { type: "cite", link: "Retry loop", lines: { from: 12, to: 25 } },
    });
    expect(checkPageMessage(cite({ lines: "7" }), never)).toEqual({
      ok: true,
      message: { type: "cite", link: "Retry loop", lines: { from: 7, to: 7 } },
    });
  });

  test("asks nothing of the questions it covers: it names a link, not a question", () => {
    let asked = 0;
    checkPageMessage(cite(), () => {
      asked += 1;
      return true;
    });
    expect(asked).toBe(0);
  });

  test("refuses a field it does not name, also one that is undefined or a future one", () => {
    refused(cite({ question: "guarantee" }));
    refused(cite({ key: 3 }));
    refused(cite({ file: "docs/a.md" }));
    refused(cite({ url: "https://example.com" }));
    refused(cite({ later: undefined }));
  });

  test("refuses a name that is missing, not a string, not one line or over 120 characters", () => {
    refused({ askstage: 1, type: "cite" });
    for (const link of [3, null, {}, ["Retry loop"], "", "two\nlines", "tab\there", "‮rtl"]) {
      refused(cite({ link }));
    }
    refused(cite({ link: "a".repeat(121) }));
    expect(checkPageMessage(cite({ link: "a".repeat(120) }), never).ok).toBe(true);
  });

  test("refuses an anchor of the wrong type, empty, over 120 characters or one a link's name could not be", () => {
    for (const anchor of [3, null, {}, "", "two\nlines", "bell\u0007", "zero​width"]) {
      refused(cite({ anchor }));
    }
    refused(cite({ anchor: "a".repeat(121) }));
    expect(checkPageMessage(cite({ anchor: "a".repeat(120) }), never).ok).toBe(true);
  });

  test("refuses lines past the grammar, the span or the type", () => {
    for (const lines of [
      12,
      null,
      {},
      "",
      "0",
      "-3",
      "12-",
      "12:25",
      "12 - 25",
      "1e3",
      "25-12",
      "1-501",
      "00000001",
      "12-25 ",
      "12\n",
      "1,000",
      "10000001",
    ]) {
      refused(cite({ lines }));
    }
    expect(checkPageMessage(cite({ lines: "1-500" }), never).ok).toBe(true);
    expect(checkPageMessage(cite({ lines: "1000000" }), never).ok).toBe(true);
  });

  test("refuses both an anchor and lines", () => {
    refused(cite({ anchor: "req-12", lines: "1-2" }));
  });

  test("refuses another version before it reads the rest, and is no other type's message", () => {
    expect(checkPageMessage(cite({ askstage: 2 }), never)).toEqual({
      ok: false,
      reason: "wrong-version",
    });
    expect(checkPageMessage({ askstage: 1, type: "Cite", link: "x" }, never)).toEqual({
      ok: false,
      reason: "unknown-type",
    });
  });

  test("takes only a plain object", () => {
    class Cite {
      askstage = 1;
      type = "cite";
      link = "Retry loop";
    }
    expect(checkPageMessage(new Cite(), never)).toEqual({ ok: false, reason: "not-a-message" });
    expect(checkPageMessage(Object.create(cite()), never)).toEqual({
      ok: false,
      reason: "not-a-message",
    });
    expect(checkPageMessage([cite()], never)).toEqual({ ok: false, reason: "not-a-message" });
  });
});
