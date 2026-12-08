// A link in the ask's body (page contract, section 3.1): the agent's declaration kept with the number
// the session gave it, the check of its file at the declaration, and the shapes it takes where it is
// shown (the board), returned (`fetch`) and counted (a question's declaration). Records are replaced,
// never changed, as the rest of the body.

import { type BoardLink, type LinkInput, linkKind } from "@askstage/contract";
import type { LinkChecks, LinkFileRefusal } from "../ports.ts";

/** A link as the session keeps it: the board's shape, with the number that names it. */
export type LinkRecord = BoardLink;

/** The next number of the ask's one counter, which never goes back. */
export type LinkCounter = { linkCount: number };

/** The links the agent declared, kept with new numbers; none when the list is empty. */
export const mintLinks = (
  counter: LinkCounter,
  declared: readonly LinkInput[] | undefined,
): readonly LinkRecord[] =>
  (declared ?? []).map((link) => {
    counter.linkCount += 1;
    return {
      key: counter.linkCount,
      name: link.name,
      kind: linkKind(link),
      ...(link.url === undefined ? {} : { url: link.url }),
      ...(link.file === undefined ? {} : { file: link.file }),
    };
  });

/** A link as the agent declared it: no number, no kind. */
export const declaredLink = ({ name, url, file }: LinkRecord): LinkInput =>
  ({
    name,
    ...(url === undefined ? {} : { url }),
    ...(file === undefined ? {} : { file }),
  }) as LinkInput;

/** The declared form of a list, or none for an empty one. */
export const declaredLinks = (
  links: readonly LinkRecord[] | undefined,
): { readonly links?: readonly LinkInput[] } =>
  links === undefined || links.length === 0 ? {} : { links: links.map(declaredLink) };

/** A list as the shell is shown it, left out when it is empty. */
export const shownLinks = (
  links: readonly LinkRecord[] | undefined,
): { readonly links?: readonly LinkRecord[] } =>
  links === undefined || links.length === 0 ? {} : { links };

const REFUSED: Record<LinkFileRefusal, string> = {
  "invalid-path": "is not a path of the project that a link may name",
  "not-found": "is not a file of the project",
  "not-a-file": "is not a file of the project",
};

/** Why a link's file is refused, for the agent: the same words whatever a link on its path points to. */
export const linkFileDetail = (file: string, reason: LinkFileRefusal): string =>
  `the file "${file}" ${REFUSED[reason]}: a link names a regular file of the project with one name, reached through no symbolic link, and it must be there when the link is declared`;

/** The first link of a list whose file is refused, with its index and the sentence for the agent. */
export const firstFileProblem = (
  checks: LinkChecks | undefined,
  declared: readonly LinkInput[] | undefined,
): { readonly index: number; readonly field: string; readonly detail: string } | undefined => {
  for (const [index, link] of (declared ?? []).entries()) {
    if (link.file === undefined) continue;
    // With no project root there is nowhere to look: the file is not there.
    const checked =
      checks === undefined
        ? { ok: false as const, reason: "not-found" as const }
        : checks.check(link.file);
    if (!checked.ok) {
      return {
        index,
        field: `links[${index}].file`,
        detail: linkFileDetail(link.file, checked.reason),
      };
    }
  }
  return undefined;
};
