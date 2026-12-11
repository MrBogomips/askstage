// A link's requests of the shell (board protocol 1.3 and 1.4; page contract, section 3.1; threat
// model T-16): `read` answers the text of a linked Markdown file, `picture` the bytes of a picture
// the document open in the view names, `open` asks the system to open a linked file in its
// application. All name a declared link by its number, never a path, and all look at ask-core's
// links as they are now, so a link the agent replaced is refused. All work on a closed ask.
// Nothing here tells the agent or a page. An `open` is refused unless the connection came to a
// loopback address: the application would start on the machine that runs the session.
//
// What a document names (Issue #124, threat-model F9): a `read` with `via` and a `picture` start
// from the declared link, every time, and for each target read the document it stands in as it is
// then, refuse a target that text does not write as an address (`documentWritesTarget`), resolve it from that document's
// folder with the contract's `resolveLinkTarget`, and go on only from a Markdown file. Nothing of a
// walk is kept between requests, no key is minted, and a refusal names no path or target.

import {
  documentWritesTarget,
  type HostMessage,
  LINK_PICTURE_BYTES,
  LINK_PICTURE_TYPES,
  linkFileExtension,
  type OpenRequest,
  type PictureMime,
  type PictureRequest,
  type ReadRequest,
  type RefusalReason,
  type RevealAs,
  resolveLinkTarget,
} from "@askstage/contract";
import type { LinkFileAccess, LinkFileRefusal, LinkReadRefusal } from "../core/index.ts";
import type { HostCore } from "./index.ts";
import { documentMessage, doneMessage, pictureMessage, refusedMessage } from "./messages.ts";
import { checkPicture } from "./picture-header.ts";

/** How the system's opener answered, as the board host needs it: `notifier`'s `DocumentOpening`. */
export type LinkOpening = "asked" | "failed" | "no-opener" | "busy" | "not-absolute" | "link-name";

/** What opens a file in the application the system has for it. Never throws. */
export type LinkOpener = {
  open(path: string): Promise<LinkOpening>;
  /**
   * How a saved session picture is shown on this machine, or undefined where it is not offered
   * (Issue #92). Without it, nothing is shown.
   */
  revealAs?(): RevealAs | undefined;
  /** Shows the picture at an absolute path in the file manager, in the way `revealAs` says. Never throws. */
  reveal?(path: string): Promise<LinkOpening>;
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
const NOT_NAMED = "the document does not name that target now";
const NOT_FOLLOWED = "the target is not a file of the project of the kind this request takes";
const NOT_A_PICTURE = "the file is not a picture of its type, or is larger than the view shows";

// The same reason as a missing file, with a detail that says the file kept changing (Issue #128).
const CHANGING: [RefusalReason, string] = [
  "link-missing",
  "the file kept changing while it was read, or its change time is ahead of the clock: try again once it is written",
];

const NOT_IWORK = "the file is not an iWork document: it does not start as a single-file one does";

const readRefusals: Readonly<Record<LinkReadRefusal | "too-large", [RefusalReason, string]>> = {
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
  request: ReadRequest | PictureRequest | OpenRequest,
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
  return { file: link.file, kind: link.kind };
};

// The kinds a `read` takes: a Markdown file and a source file. `open` takes the Markdown file and
// the document and never a source file, whose only reading is the shell's own (T-16).
const READABLE = ["markdown", "source"] as const;

/** The refusal of a request for a linked file when its connection has no token left (`link-budget.ts`). */
export const busyRefusal = (request: { readonly id: number }): HostMessage =>
  refused(request, [
    "link-busy",
    "linked files were asked for faster than they are read: try again in a moment",
  ]);

/** What a request read, in bytes, for the connection's count (`link-budget.ts`). */
export type Spend = (bytes: number) => void;

// The link files for one request: its reads share one wait for a file changed a moment ago.
const requestLinks = (serving: LinkServing): LinkFileAccess | undefined =>
  serving.links?.forRequest?.() ?? serving.links;

type Reached = { readonly file: string; readonly text: string };

// The document at the project path `file`, read now, or the refusal of the request.
const documentAt = async (
  links: LinkFileAccess | undefined,
  request: { readonly id: number },
  file: string,
  spend: Spend,
): Promise<Reached | HostMessage> => {
  const read = (await links?.read(file)) ?? { ok: false, reason: "not-found" as const };
  if (!read.ok)
    return refused(request, read.changing === true ? CHANGING : readRefusals[read.reason]);
  spend(read.bytes);
  return { file, text: read.text };
};

// The document at the end of the way, read now: the link's own file when there is no `via`, or the
// file the targets lead to, each document read at this moment from the declared link on.
const walked = async (
  links: LinkFileAccess | undefined,
  start: string,
  request: ReadRequest | PictureRequest,
  spend: Spend,
): Promise<Reached | HostMessage> => {
  let file = start;
  // A way never passes a file twice: the declared one and each one reached are on it.
  const onTheWay = new Set([file]);
  for (const target of request.via ?? []) {
    const document = await documentAt(links, request, file, spend);
    if ("type" in document) return document;
    if (!documentWritesTarget(document.text, target)) {
      return refused(request, ["link-not-named", NOT_NAMED]);
    }
    const next = resolveLinkTarget(file, target);
    if (!next.ok || next.kind !== "markdown" || onTheWay.has(next.file)) {
      return refused(request, ["link-target", NOT_FOLLOWED]);
    }
    onTheWay.add(next.file);
    file = next.file;
  }
  return documentAt(links, request, file, spend);
};

// The reads of a request may wait, and the agent may replace its links meanwhile: once they are
// done, the request's link must still be the one it started from (the same number, the same file),
// else the documents it read are not sent (a link the agent replaced takes its documents with it).
const unlessReplaced = (
  serving: LinkServing,
  askId: string,
  request: ReadRequest | PictureRequest,
  start: string,
  reply: HostMessage,
  kinds: readonly string[] = ["markdown"],
): HostMessage => {
  const again = named(serving, askId, request, kinds);
  if ("type" in again) return again;
  return again.file === start ? reply : refused(request, ["unknown-link", UNKNOWN]);
};

/**
 * The text of a linked Markdown file as it is now, or why not; with `via`, of the file the document
 * walk reaches, named in the answer. Asynchronous: a file changed a moment ago is waited for without
 * stopping the process (Issue #127).
 */
export const readLink = async (
  serving: LinkServing,
  askId: string,
  request: ReadRequest,
  spend: Spend = () => undefined,
): Promise<HostMessage> => {
  const link = named(serving, askId, request, READABLE);
  if ("type" in link) return link;
  // A source file is a text read as it is: no document walk starts from it, and no `via` is taken
  // (its text is never searched for a target as a document's is, T-16).
  if (link.kind === "source" && (request.via?.length ?? 0) > 0) {
    return refused(request, [
      "link-kind",
      "a source file takes no via: no document is followed from it",
    ]);
  }
  const reached = await walked(requestLinks(serving), link.file, request, spend);
  // A source file holds no NUL byte: text that does is binary data under a source name (T-16).
  if (link.kind === "source" && !("type" in reached) && reached.text.includes("\0")) {
    return refused(request, readRefusals["not-text"]);
  }
  const reply =
    "type" in reached
      ? reached
      : documentMessage(
          request.id,
          request.key,
          reached.text,
          request.via === undefined ? undefined : reached.file,
        );
  return unlessReplaced(serving, askId, request, link.file, reply, READABLE);
};

/**
 * A picture the document at the end of `via` names, as it is now, or why not: the target resolved
 * from that document, a picture type, the bytes read by the link files' rules at the picture limit,
 * and the header held to the type and the size the view shows.
 */
export const pictureLink = async (
  serving: LinkServing,
  askId: string,
  request: PictureRequest,
  spend: Spend = () => undefined,
): Promise<HostMessage> => {
  const link = named(serving, askId, request, ["markdown"]);
  if ("type" in link) return link;
  const reply = await pictureReply(requestLinks(serving), link.file, request, spend);
  return unlessReplaced(serving, askId, request, link.file, reply);
};

// The picture the document at the end of the way names, or the refusal.
const pictureReply = async (
  links: LinkFileAccess | undefined,
  start: string,
  request: PictureRequest,
  spend: Spend,
): Promise<HostMessage> => {
  const document = await walked(links, start, request, spend);
  if ("type" in document) return document;
  if (!documentWritesTarget(document.text, request.target)) {
    return refused(request, ["link-not-named", NOT_NAMED]);
  }
  const target = resolveLinkTarget(document.file, request.target);
  if (!target.ok || target.kind !== "picture") {
    return refused(request, ["link-target", NOT_FOLLOWED]);
  }
  const read = (await links?.readBytes(target.file, LINK_PICTURE_BYTES)) ?? {
    ok: false,
    reason: "not-found" as const,
  };
  if (!read.ok)
    return refused(request, read.changing === true ? CHANGING : readRefusals[read.reason]);
  spend(read.bytes.length);
  const extension = (linkFileExtension(target.file) ?? "") as keyof typeof LINK_PICTURE_TYPES;
  const checked = checkPicture(extension, read.bytes);
  if (!checked.ok) return refused(request, ["link-picture", NOT_A_PICTURE]);
  const mime: PictureMime = LINK_PICTURE_TYPES[extension];
  const data = Buffer.from(read.bytes).toString("base64");
  return pictureMessage(request.id, request.key, mime, data, checked.width, checked.height);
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
  // Defence in depth (T-16): a source file is never handed to the opener, whatever `named` took.
  if (link.kind === "source") {
    return refused(request, ["link-kind", "a source file is read in the view and never opened"]);
  }
  if (!local) {
    return refused(request, [
      "not-local",
      "a file opens only on the machine that runs the session",
    ]);
  }
  const path = serving.links?.absolutePath(link.file);
  if (path === undefined) return refused(request, readRefusals["not-found"]);
  if (!path.ok) {
    if (path.reason === "not-iwork") return refused(request, ["link-not-iwork", NOT_IWORK]);
    return refused(request, readRefusals[path.reason satisfies LinkFileRefusal]);
  }
  if (serving.opener === undefined) return refused(request, openRefusals["no-opener"]);
  const opening = await serving.opener.open(path.path);
  return opening === "asked" ? doneMessage(request.id) : refused(request, openRefusals[opening]);
};
