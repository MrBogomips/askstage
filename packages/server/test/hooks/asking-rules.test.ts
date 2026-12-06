import { describe, expect, test } from "bun:test";
import { ASKING_RULES } from "@askstage/contract";
import { sendsToAskstage } from "../../src/hooks/index.ts";

// An AskUserQuestion input with one question and three options, no pointer to a file or an address.
const plainChoiceQuestion: unknown = {
  questions: [
    {
      question: "Which database should the order service use?",
      header: "Database",
      multiSelect: false,
      options: [
        {
          label: "PostgreSQL",
          description: "Relational, already run by the platform team; needs a managed instance.",
        },
        {
          label: "SQLite",
          description: "Embedded file, no server to run; one writer at a time.",
        },
        {
          label: "DynamoDB",
          description: "Managed key-value store that scales without tuning; no joins.",
        },
      ],
    },
  ],
};

// The asking rules' predicates, implemented once in `hooks` over an AskUserQuestion
// input: none, always and with-references . The closed set itself is
// `contract`'s.
const inputs: [string, unknown][] = [
  ["the plain-choice question", plainChoiceQuestion],
  ["an empty input", {}],
  ["no input", undefined],
  ["a question that names a file", { questions: [{ question: "Keep src/order.ts as it is?" }] }],
];

/** An AskUserQuestion input with one question, `fields` merged into it or into its one option. */
const asked = (fields: Record<string, unknown>, option: Record<string, unknown> = {}) => ({
  questions: [
    {
      question: "Which one?",
      header: "Choice",
      multiSelect: false,
      options: [{ label: "This", description: "The first", ...option }, { label: "That" }],
      ...fields,
    },
  ],
});

// The with-references predicate: a URL or a project-file pointer in any of the five fields.
const withReferences: [string, unknown][] = [
  [
    "a pointer with lines in the question",
    asked({ question: "Keep the retry in `src/retry.ts#L40-L62`?" }),
  ],
  ["a pointer in the header", asked({ header: "src/order.ts" })],
  ["a pointer in an option's label", asked({}, { label: "Edit app.py:12" })],
  [
    "a URL in an option's description",
    asked({}, { description: "See https://example.com/adr/12" }),
  ],
  ["a pointer in an option's preview", asked({}, { preview: "packages/core/src/core.ts" })],
  ["a file at the root with an anchor", asked({ question: "See README.md#Install first?" })],
  [
    "a pointer in the second question",
    { questions: [asked({}).questions[0], asked({ question: "Open docs/prd.md?" }).questions[0]] },
  ],
];

const withoutReferences: [string, unknown][] = [
  ["the plain-choice question", plainChoiceQuestion],
  ["a plain question", asked({})],
  ["words with a dot", asked({ question: "Use Node.js or e.g. Bun?" })],
  ["a version number", asked({ question: "Upgrade to 1.5.2?" })],
  ["an empty input", {}],
  ["no input", undefined],
  ["questions that is not a list", { questions: "src/retry.ts" }],
  ["a question that is not an object", { questions: ["src/retry.ts", null] }],
  ["fields that are not text", asked({ question: ["src/retry.ts"], header: 7 }, { label: {} })],
  ["options that are not a list", asked({ options: { label: "src/retry.ts" } })],
  ["an option that is not an object", asked({ options: ["src/retry.ts", null] })],
  [
    "a pointer in a field the rule does not read",
    asked({ notes: "src/retry.ts" }, { id: "src/a.ts" }),
  ],
];

describe("the asking rules' predicates", () => {
  test.each(inputs)("none never sends %s to Askstage", (_case, input) => {
    expect(sendsToAskstage("none", input)).toBe(false);
  });

  test.each(inputs)("always sends %s to Askstage", (_case, input) => {
    expect(sendsToAskstage("always", input)).toBe(true);
  });

  test.each(withReferences)("with-references sends %s to Askstage", (_case, input) => {
    expect(sendsToAskstage("with-references", input)).toBe(true);
  });

  test.each(withoutReferences)("with-references lets %s proceed", (_case, input) => {
    expect(sendsToAskstage("with-references", input)).toBe(false);
  });

  test.each(["sometimes", "", "None", "constructor", "toString"])(
    "the rule %p is refused as unknown",
    (rule) => {
      expect(() => sendsToAskstage(rule, plainChoiceQuestion)).toThrow(
        `unknown asking rule ${JSON.stringify(rule)}`,
      );
    },
  );

  test("exist for every rule of the contract's closed set", () => {
    for (const rule of ASKING_RULES) {
      expect(() => sendsToAskstage(rule, plainChoiceQuestion)).not.toThrow("unknown asking rule");
    }
  });
});
