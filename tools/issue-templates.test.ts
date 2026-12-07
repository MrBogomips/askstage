import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { ISSUE_SECTIONS, type IssueKind, issueBody, issueTitle } from "@askstage/contract";

// The Issue templates and the drafted Issue's format are one interface (askstage-issues, section
// 5): the address names `template=<kind>.md`, and the template's headings are the body's, in order.

const ROOT = join(import.meta.dir, "..");
const templateOf = (kind: IssueKind): string =>
  readFileSync(join(ROOT, ".github", "ISSUE_TEMPLATE", `${kind}.md`), "utf8");
const headings = (text: string): string[] =>
  text.split("\n").filter((line) => line.startsWith("## "));

const DRAFTS = {
  bug: { kind: "bug", title: "t", environment: "e", happened: "h", expected: "x", steps: "s" },
  feedback: { kind: "feedback", title: "t", environment: "e", change: "c" },
} as const;

test.each(Object.keys(ISSUE_SECTIONS) as IssueKind[])(
  "the %s template has the drafted body's headings, in order, and its title prefix",
  (kind) => {
    const template = templateOf(kind);
    const body = issueBody(DRAFTS[kind], { questions: 1, pages: 0, rewrites: 0 }, 0);
    expect(headings(template)).toEqual(headings(body));
    expect(template).toContain(`title: "${issueTitle({ kind, title: "" })}"`);
  },
);
