// A link's two requests of the shell (board protocol 1.3; page contract, section 3.1; threat model
// T-16): `read` answers the text of a linked Markdown file, `open` asks the system to open a linked
// file in its application. Both name a declared link by its number, never a path, and both look at
// ask-core's links as they are now, so a link the agent replaced is refused. Both work on a closed
// ask. Nothing here tells the agent or a page. An `open` is refused unless the connection came to a
// loopback address: the application would start on the machine that runs the session.

import type { HostMessage, OpenRequest, ReadRequest, RefusalReason } from "@askstage/contract";
import type { LinkFileAccess, LinkFileRefusal, LinkReadRefusal } from "../core/index.ts";
import type { HostCore } from "./index.ts";
import { documentMessage, doneMessage, refusedMessage } from "./messages.ts";

/** How the system's opener answered, as the board host needs it: `notifier`'s `DocumentOpening`. */
export type LinkOpening = "asked" | "failed" | "no-opener" | "busy" | "not-absolute" | "link-name";

/** What opens a file in the application the system has for it. Never throws. */
export type LinkOpener = {
  open(path: string): Promise<LinkOpening>;
};

export type LinkServing = {
  readonly core: Pick<HostCore, "link">;
  /** The project's link files; without them, every file of a link is missing. */
  readonly links?: LinkFileAccess | undefined;
  /** The system's opener; without it, nothing opens a file. */
  readonly opener?: LinkOpener | undefined;
};

const UNKNOWN = "the ask has no such link now: the agent may have replaced its links";
const MISSING = "the file is no longer there, or no longer a plain file of the project";

const readRefusals: Readonly<Record<LinkReadRefusal, [RefusalReason, string]>> = {
  "invalid-path": ["link-missing", MISSING],
  "not-found": ["link-missing", MISSING],
  "not-a-file": ["link-missing", MISSING],
  "too-large": ["link-too-large", "the file is larger than the view reads"],
  "not-text": ["link-not-text", "the file is not UTF-8 text"],
};

const openRefusals: Readonly<Record<Exclude<LinkOpening, "asked">, [RefusalReason, string]>> = {
  failed: ["open-failed", "the system could not start an application for the file"],
  "not-absolute": ["open-failed", "the system could not start an application for the file"],
  "no-opener": ["no-opener", "nothing on this machine can open files for AskStage"],
  "link-name": [
    "link-name",
    "the file's path holds a character this system's opener cannot be handed",
  ],
  busy: ["open-busy", "another file is being opened: try again in a moment"],
};

const refused = (request: { readonly id: number }, [reason, detail]: [RefusalReason, string]) =>
  refusedMessage(reason, detail, request.id);

// The link of the ask the request names, or the refusal.
const named = (
  serving: LinkServing,
  askId: string,
  request: ReadRequest | OpenRequest,
  kinds: readonly string[],
) => {
  const found = serving.core.link(askId, request.key);
  if (found.kind === "unknown") return refused(request, ["unknown-link", UNKNOWN]);
  const { link } = found;
  if (link.file === undefined || !kinds.includes(link.kind)) {
    return refused(request, [
      "link-kind",
      `a link of kind ${link.kind} does not take this request`,
    ]);
  }
  return { file: link.file };
};

/** The text of a linked Markdown file as it is now, or why not. */
export const readLink = (
  serving: LinkServing,
  askId: string,
  request: ReadRequest,
): HostMessage => {
  const link = named(serving, askId, request, ["markdown"]);
  if ("type" in link) return link;
  const read = serving.links?.read(link.file) ?? { ok: false, reason: "not-found" as const };
  if (!read.ok) return refused(request, readRefusals[read.reason]);
  return documentMessage(request.id, request.key, read.text);
};

/**
 * Asks the opener to open a linked file, or says why not. `local` is whether the connection came to
 * a loopback address with a loopback `Host`.
 */
export const openLink = async (
  serving: LinkServing,
  askId: string,
  request: OpenRequest,
  local: boolean,
): Promise<HostMessage> => {
  const link = named(serving, askId, request, ["markdown", "document"]);
  if ("type" in link) return link;
  if (!local) {
    return refused(request, [
      "not-local",
      "a file opens only on the machine that runs the session",
    ]);
  }
  const path = serving.links?.absolutePath(link.file);
  if (path === undefined || !path.ok) {
    return refused(request, readRefusals[(path?.reason ?? "not-found") satisfies LinkFileRefusal]);
  }
  if (serving.opener === undefined) return refused(request, openRefusals["no-opener"]);
  const opening = await serving.opener.open(path.path);
  return opening === "asked" ? doneMessage(request.id) : refused(request, openRefusals[opening]);
};
