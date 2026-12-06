// The value view (threat model, T-4; claim D2): the exact value the agent will receive, as indented
// JSON, with every character that does not show written out, so the user reads what the agent will.

import { HIDDEN_ALL, spelledOut } from "@askstage/contract";

export type ValueView = {
  /** The value as indented JSON text, hidden characters spelled out. */
  readonly text: string;
  /** Whether the value held characters that do not show. */
  readonly found: boolean;
};

/**
 * The value's view. JSON already writes the controls below U+0020 as escapes; what is left to spell
 * out is format characters and the like, inside strings. The indentation's line breaks are kept.
 */
export const valueView = (value: unknown): ValueView => {
  const lines = (JSON.stringify(value, null, 2) ?? "null").split("\n");
  const found = lines.some((line) => new RegExp(HIDDEN_ALL.source, "u").test(line));
  return { text: lines.map(spelledOut).join("\n"), found };
};
