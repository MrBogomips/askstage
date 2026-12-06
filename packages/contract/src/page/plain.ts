// The built-in plain question (page contract, sections 3 and 6.3): its declaration and the one
// shape of its answer's value, `{ options, text }`.

export type PlainOption = {
  readonly id: string;
  readonly label: string;
  readonly description?: string;
  readonly recommended?: boolean;
};

export type PlainQuestion = {
  readonly text: string;
  readonly options?: readonly PlainOption[];
  readonly multiple?: boolean;
  readonly free?: boolean;
};

export type PlainValue = { readonly options: readonly string[]; readonly text: string };

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

/**
 * The value of an answer given in the plain form, `{ options, text }` with the options in the order
 * of the declaration, or null for any other shape: an unknown or repeated option, two options of a
 * single-choice question, a free text where none is offered, or nothing chosen and nothing typed.
 */
export const plainValueOf = (plain: PlainQuestion, value: unknown): PlainValue | null => {
  if (!isRecord(value)) return null;
  const keys = Object.keys(value).sort();
  if (keys.length !== 2 || keys[0] !== "options" || keys[1] !== "text") return null;
  const { options, text } = value;
  if (!Array.isArray(options) || typeof text !== "string") return null;
  const declared = (plain.options ?? []).map((option) => option.id);
  if (new Set(options).size !== options.length) return null;
  if (options.some((id) => typeof id !== "string" || !declared.includes(id))) return null;
  if (options.length > 1 && plain.multiple !== true) return null;
  if (text !== "" && plain.free === false) return null;
  if (options.length === 0 && text.trim() === "") return null;
  return { options: declared.filter((id) => options.includes(id)), text };
};
