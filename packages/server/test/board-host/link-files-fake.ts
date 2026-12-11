// The link files' ports over an in-memory project, for the host's tests: file → text or bytes, or the
// reason a read is refused. A file held as bytes (a picture) is read as bytes, and as text it is
// text only when its bytes are UTF-8; a file held as text is read as bytes in UTF-8. A file it does not hold is `not-found`. The path the opener is given names a
// made-up project root. Every look is logged.

import type {
  LinkFileBytes,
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

export const fakeLinkFiles = (initial: Readonly<Record<string, string | Uint8Array>> = {}) => {
  const files = new Map<string, string | Uint8Array | LinkReadRefusal>();
  const looks: string[] = [];
  // How long a read takes: a reader that waits for a file changed a moment ago (Issue #127).
  let delayMs = 0;
  const slow = async () => {
    if (delayMs > 0) await Bun.sleep(delayMs);
  };
  for (const [file, text] of Object.entries(initial)) files.set(file, text);
  const refusalOf = (
    held: string | Uint8Array | LinkReadRefusal | undefined,
  ): LinkReadRefusal | undefined => {
    if (held === undefined) return "not-found";
    if (typeof held !== "string") return undefined;
    return REFUSALS.includes(held as LinkReadRefusal) ? (held as LinkReadRefusal) : undefined;
  };
  const textOf = (held: string | Uint8Array): LinkFileRead => {
    if (typeof held === "string") {
      return { ok: true, text: held, bytes: Buffer.byteLength(held) };
    }
    try {
      return {
        ok: true,
        text: new TextDecoder("utf-8", { fatal: true }).decode(held),
        bytes: held.length,
      };
    } catch {
      return { ok: false, reason: "not-text" };
    }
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
    read: async (file): Promise<LinkFileRead> => {
      looks.push(`read ${file}`);
      await slow();
      const held = files.get(file);
      const reason = refusalOf(held);
      return reason === undefined ? textOf(held as string | Uint8Array) : { ok: false, reason };
    },
    readBytes: async (file, limit): Promise<LinkFileBytes> => {
      looks.push(`bytes ${file}`);
      await slow();
      const held = files.get(file);
      const reason = refusalOf(held);
      if (reason === "not-text") return { ok: true, bytes: new Uint8Array([0xff, 0xfe]) };
      if (reason !== undefined)
        return { ok: false, reason: reason as LinkFileRefusal | "too-large" };
      const bytes =
        typeof held === "string" ? new TextEncoder().encode(held) : (held as Uint8Array);
      return bytes.length > limit ? { ok: false, reason: "too-large" } : { ok: true, bytes };
    },
    absolutePath: (file) => {
      looks.push(`path ${file}`);
      const held = files.get(file);
      // A file written as "not-iwork" is one the opener's look refuses: an iWork name, other bytes.
      if (held === ("not-iwork" as string)) return { ok: false, reason: "not-iwork" };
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
    /** From now on every read of a file's content takes `ms` more. */
    delay: (ms: number) => {
      delayMs = ms;
    },
    /** Writes or replaces a file's text, or makes the file fail as `reason` says. */
    write: (file: string, held: string | Uint8Array | LinkReadRefusal | "not-iwork") =>
      files.set(file, held as string | Uint8Array | LinkReadRefusal),
    remove: (file: string) => files.delete(file),
  };
};

export type FakeLinkFiles = ReturnType<typeof fakeLinkFiles>;
