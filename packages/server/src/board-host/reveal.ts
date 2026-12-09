// The board's `reveal` request (board protocol 1.5; threat model, T-14 and T-16, Issue #92): the
// feedback dialog asks the session process to show a session picture it saved, in the system's file
// manager. The request names the picture by the number the picture route answered with, never by a
// path; the store knows only the pictures it wrote in this run, for each ask. A request is refused
// unless the connection came to a loopback address with a loopback `Host`, and unless the system
// offers showing a picture at all; the file is looked at again before anything starts, and the
// opener is handed only the absolute path that look gave. Nothing here tells the agent or a page,
// and no state follows.

import type { HostMessage, RefusalReason, RevealRequest } from "@askstage/contract";
import type { LinkOpener, LinkOpening } from "./link-requests.ts";
import { doneMessage, refusedMessage } from "./messages.ts";
import type { HostPictures } from "./pictures.ts";

export type RevealServing = {
  /** The picture store; without it, every number is unknown. */
  readonly pictures?: HostPictures | undefined;
  /** The system's opener; without it, or without its way to show a picture, nothing is shown. */
  readonly opener?: LinkOpener | undefined;
};

const NO_OPENER = "nothing on this machine can show a picture for AskStage";
const COULD_NOT = "the system could not show the picture";

const refusals: Readonly<Record<Exclude<LinkOpening, "asked">, [RefusalReason, string]>> = {
  failed: ["open-failed", COULD_NOT],
  "not-absolute": ["open-failed", COULD_NOT],
  "link-name": ["open-failed", COULD_NOT],
  "no-opener": ["no-opener", NO_OPENER],
  busy: ["open-busy", "another file is being opened: try again in a moment"],
};

const refused = (request: { readonly id: number }, [reason, detail]: [RefusalReason, string]) =>
  refusedMessage(reason, detail, request.id);

/**
 * Shows the picture the request names, or says why not. `local` is whether the connection came to a
 * loopback address with a loopback `Host`.
 */
export const revealPicture = async (
  serving: RevealServing,
  askId: string,
  request: RevealRequest,
  local: boolean,
): Promise<HostMessage> => {
  if (!local) {
    return refused(request, [
      "not-local",
      "a picture is shown only on the machine that runs the session",
    ]);
  }
  const { opener } = serving;
  // Where showing is not offered (WSL, no desktop opener) the request is refused before the file is looked at.
  if (opener?.reveal === undefined || opener.revealAs?.() === undefined) {
    return refused(request, ["no-opener", NO_OPENER]);
  }
  const located = serving.pictures?.locate(askId, request.picture) ?? { kind: "unknown" };
  if (located.kind === "unknown") {
    return refused(request, [
      "unknown-picture",
      "the ask has no such picture: it was not saved in this session",
    ]);
  }
  if (located.kind === "missing") {
    return refused(request, [
      "picture-missing",
      "the picture is no longer there, or no longer a plain file of the project",
    ]);
  }
  const opening = await opener.reveal(located.path);
  return opening === "asked" ? doneMessage(request.id) : refused(request, refusals[opening]);
};
