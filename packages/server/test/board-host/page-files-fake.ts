// The pages port over an in-memory folder, for the host's tests: file → bytes, or the reason a read
// is refused. A file it does not hold is `not-found`. Every read is logged.

import type { PageFileRead, PageFileRefusal, PageFiles } from "../../src/core/index.ts";

export const fakePages = (initial: Readonly<Record<string, string>> = {}) => {
  const files = new Map<string, Uint8Array | PageFileRefusal>();
  const reads: string[] = [];
  const write = (file: string, text: string) => {
    files.set(file, new TextEncoder().encode(text));
  };
  for (const [file, text] of Object.entries(initial)) write(file, text);
  const port: PageFiles = {
    read: (file): PageFileRead => {
      reads.push(file);
      const held = files.get(file);
      if (held === undefined) return { ok: false, reason: "not-found" };
      if (typeof held === "string") return { ok: false, reason: held };
      return { ok: true, bytes: held };
    },
  };
  return {
    port,
    reads,
    write,
  };
};

export type FakePages = ReturnType<typeof fakePages>;
