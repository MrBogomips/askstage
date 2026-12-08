// The link files' ports over an in-memory project, for the host's tests: file → text, or the reason
// a read is refused. A file it does not hold is `not-found`. The path the opener is given names a
// made-up project root. Every look is logged.

import type {
  LinkFileCheck,
  LinkFileRead,
  LinkFileRefusal,
  LinkFiles,
  LinkReadRefusal,
} from "../../src/core/index.ts";

/** The made-up project root the fake's absolute paths start with. */
export const FAKE_ROOT = "/project";

const REFUSALS: readonly string[] = [
  "invalid-path",
  "not-found",
  "not-a-file",
  "too-large",
  "not-text",
];

export const fakeLinkFiles = (initial: Readonly<Record<string, string>> = {}) => {
  const files = new Map<string, string | LinkReadRefusal>();
  const looks: string[] = [];
  for (const [file, text] of Object.entries(initial)) files.set(file, text);
  const refusalOf = (held: string | LinkReadRefusal | undefined): LinkReadRefusal | undefined => {
    if (held === undefined) return "not-found";
    return REFUSALS.includes(held as LinkReadRefusal) ? (held as LinkReadRefusal) : undefined;
  };
  const port: LinkFiles = {
    check: (file): LinkFileCheck => {
      looks.push(`check ${file}`);
      const held = files.get(file);
      const reason = refusalOf(held);
      return reason === undefined || reason === "too-large" || reason === "not-text"
        ? { ok: true }
        : { ok: false, reason };
    },
    read: (file): LinkFileRead => {
      looks.push(`read ${file}`);
      const held = files.get(file);
      const reason = refusalOf(held);
      return reason === undefined ? { ok: true, text: String(held) } : { ok: false, reason };
    },
    absolutePath: (file) => {
      looks.push(`path ${file}`);
      const held = files.get(file);
      const reason = refusalOf(held);
      const refusal: LinkFileRefusal | undefined =
        reason === "too-large" || reason === "not-text" ? undefined : reason;
      return refusal === undefined
        ? { ok: true, path: `${FAKE_ROOT}/${file}` }
        : { ok: false, reason: refusal };
    },
  };
  return {
    port,
    looks,
    /** Writes or replaces a file's text, or makes the file fail as `reason` says. */
    write: (file: string, held: string | LinkReadRefusal) => files.set(file, held),
    remove: (file: string) => files.delete(file),
  };
};

export type FakeLinkFiles = ReturnType<typeof fakeLinkFiles>;
