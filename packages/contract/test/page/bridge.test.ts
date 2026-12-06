// The shell's check of a page's message [D1, D2].

import { describe, expect, test } from "bun:test";
import { checkPageMessage, PAGE_POLICY } from "../../src/page/index.ts";

const mine = (id: string) => id === "guarantee" || id === "retries";
const answer = (fields: Record<string, unknown>) => ({
  askstage: 1,
  type: "answer",
  question: "guarantee",
  value: "At least once",
  summary: "At least once",
  ...fields,
});

describe("checkPageMessage", () => {
  test("takes ready and a valid answer, with the value re-read from its text", () => {
    expect(checkPageMessage({ askstage: 1, type: "ready" }, mine)).toEqual({
      ok: true,
      message: { type: "ready" },
    });
    const value = { attempts: 5 };
    const checked = checkPageMessage(answer({ value }), mine);
    expect(checked).toEqual({
      ok: true,
      message: { type: "answer", question: "guarantee", value, summary: "At least once" },
    });
    if (checked.ok && checked.message.type === "answer")
      expect(checked.message.value).not.toBe(value);
  });

  test("takes a withdrawal (value null) with no summary", () => {
    expect(
      checkPageMessage({ askstage: 1, type: "answer", question: "retries", value: null }, mine),
    ).toEqual({
      ok: true,
      message: { type: "answer", question: "retries", value: null },
    });
  });

  test("names the first condition a message breaks", () => {
    const cases: [unknown, string][] = [
      ["ready", "not-a-message"],
      [[1], "not-a-message"],
      [null, "not-a-message"],
      [{ askstage: 2, type: "ready" }, "wrong-version"],
      [{ askstage: "1", type: "ready" }, "wrong-version"],
      [{ askstage: 1, type: "state" }, "unknown-type"],
      [{ askstage: 1, type: "closed" }, "unknown-type"],
      [{ askstage: 1, type: "send" }, "unknown-type"],
      [answer({ question: 3 }), "question"],
      [answer({ question: "" }), "question"],
      [answer({ question: "rollout" }), "not-covered"],
      [answer({ question: "retention" }), "not-covered"],
      [answer({ summary: undefined }), "summary"],
      [answer({ summary: "<b>two\nlines</b>" }), "summary"],
      [answer({ summary: "x".repeat(201) }), "summary"],
      [answer({ summary: "rtl‮" }), "summary"],
      [answer({ value: Number.NaN }), "not-json"],
      [answer({ value: "x".repeat(12_000) }), "too-large"],
    ];
    for (const [data, reason] of cases)
      expect([data, checkPageMessage(data, mine)]).toEqual([data, { ok: false, reason }]);
  });
});

describe("PAGE_POLICY", () => {
  test("is the policy of section 4.2, directive by directive", () => {
    expect(PAGE_POLICY.split("; ")).toEqual([
      "default-src 'none'",
      "script-src 'unsafe-inline' 'unsafe-eval' https://cdnjs.cloudflare.com https://cdn.jsdelivr.net https://unpkg.com",
      "style-src 'unsafe-inline' https://cdnjs.cloudflare.com https://cdn.jsdelivr.net https://unpkg.com",
      "font-src data: https://cdnjs.cloudflare.com https://cdn.jsdelivr.net https://unpkg.com",
      "img-src data: blob:",
      "media-src data: blob:",
      "connect-src 'none'",
      "frame-src 'none'",
      "child-src 'none'",
      "worker-src 'none'",
      "object-src 'none'",
      "base-uri 'none'",
      "form-action 'none'",
      "frame-ancestors 'self'",
      "sandbox allow-scripts",
      "webrtc 'block'",
    ]);
  });
});
