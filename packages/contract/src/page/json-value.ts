// An answer's value (page contract, section 5.2): plain JSON, at most `valueChars` characters as JSON
// text and `valueDepth` levels deep. The walk stops at the first excess, so a hostile value costs
// at most the limit.

import { PAGE_LIMITS } from "./limits.ts";

export type JsonValueRefusal = "not-json" | "too-deep" | "too-large";

export type JsonValueRead =
  | { readonly ok: true; readonly text: string }
  | { readonly ok: false; readonly reason: JsonValueRefusal };

class Excess extends Error {
  constructor(readonly reason: JsonValueRefusal) {
    super(reason);
  }
}

/**
 * The value's JSON text when it is built only of null, booleans, finite numbers, strings, arrays
 * with no holes and plain objects, within the limits; else the first reason it is not.
 */
export const readJsonValue = (
  value: unknown,
  limits: { readonly chars: number; readonly depth: number } = {
    chars: PAGE_LIMITS.valueChars,
    depth: PAGE_LIMITS.valueDepth,
  },
): JsonValueRead => {
  let budget = limits.chars;
  const seen = new Set<object>();
  const spend = (text: string): string => {
    budget -= text.length;
    if (budget < 0) throw new Excess("too-large");
    return text;
  };
  const write = (node: unknown, depth: number): string => {
    if (node === null || typeof node === "boolean") return spend(String(node));
    if (typeof node === "number") {
      if (!Number.isFinite(node)) throw new Excess("not-json");
      return spend(JSON.stringify(node));
    }
    if (typeof node === "string") return spend(JSON.stringify(node));
    if (typeof node !== "object") throw new Excess("not-json");
    if (depth >= limits.depth) throw new Excess("too-deep");
    if (seen.has(node)) throw new Excess("not-json");
    seen.add(node);
    try {
      if (Array.isArray(node)) {
        if (Object.getPrototypeOf(node) !== Array.prototype) throw new Excess("not-json");
        let text = spend("[");
        for (let index = 0; index < node.length; index += 1) {
          // A hole is not JSON: `JSON.stringify` would write null where the array holds nothing.
          if (!Object.hasOwn(node, index)) throw new Excess("not-json");
          text += (index > 0 ? spend(",") : "") + write(node[index], depth + 1);
        }
        return text + spend("]");
      }
      if (Object.getPrototypeOf(node) !== Object.prototype) throw new Excess("not-json");
      let text = spend("{");
      let first = true;
      for (const key of Object.keys(node)) {
        text += `${first ? "" : spend(",")}${spend(JSON.stringify(key))}${spend(":")}`;
        text += write((node as Record<string, unknown>)[key], depth + 1);
        first = false;
      }
      return text + spend("}");
    } finally {
      seen.delete(node);
    }
  };
  try {
    return { ok: true, text: write(value, 0) };
  } catch (error) {
    if (error instanceof Excess) return { ok: false, reason: error.reason };
    // A getter that throws, a proxy, a stack overflow: not plain JSON.
    return { ok: false, reason: "not-json" };
  }
};
