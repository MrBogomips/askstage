// A link in the ask's body (page contract, section 3.1): the agent's declaration kept with the number
// the session gave it, the check of its file at the declaration, and the shapes it takes where it is
// shown (the board), returned (`fetch`) and counted (a question's declaration). Records are replaced,
// never changed, as the rest of the body.

import {
  type BoardLink,
  inlineLinkOf,
  type LinkInput,
  linkKind,
  linkSitesOf,
  linkTargetKey,
  PAGE_LIMITS,
  type PlainQuestion,
} from "@askstage/contract";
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
export const declaredLink = ({ name, url, file }: LinkInput): LinkInput =>
  ({
    name,
    ...(url === undefined ? {} : { url }),
    ...(file === undefined ? {} : { file }),
  }) as LinkInput;

/** A list as the agent declared it, or none for an empty one. */
export const declaredLinks = (
  links: readonly LinkInput[] | undefined,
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

/** The links a question shows, derived, or why the question is refused (page contract, 3.1). */
export type Derived =
  | {
      readonly ok: true;
      /** The links of the text in order, then of the options' descriptions, then the declared ones not cited. */
      readonly links: readonly LinkInput[];
      /** How many of them the text and the descriptions cite. */
      readonly cited: number;
    }
  | { readonly ok: false; readonly detail: string };

/**
 * The one set of links of a question: what its text and its options' descriptions cite, in order,
 * then the declared links no citation names. A target counts once (a web address as written, a
 * file by its path): the first citation's label is its name, and a declared link of the same target
 * gives its own name. Each cited link is held to the rules of a declared link again, so a question
 * that did not pass the contract's check is refused here too. At most `questionLinks` in all. The
 * existence of the cited files is not looked at here (`firstCitedProblem`).
 */
export const deriveLinks = (
  plain: PlainQuestion | undefined,
  declared: readonly LinkInput[] | undefined,
): Derived => {
  const byTarget = new Map<string, LinkInput>();
  for (const { field, written } of plain === undefined ? [] : linkSitesOf(plain)) {
    const checked = inlineLinkOf(written);
    if (!checked.ok) {
      const shown = JSON.stringify(`[${written.label}](${written.target})`);
      return {
        ok: false,
        detail: `plain.${field} writes the link ${shown}, which ${checked.reason}`,
      };
    }
    const key = linkTargetKey(checked.link);
    if (!byTarget.has(key)) byTarget.set(key, checked.link);
  }
  const cited = byTarget.size;
  const links = [...byTarget.values()];
  const place = new Map([...byTarget.keys()].map((key, index) => [key, index]));
  const named = new Set<string>();
  for (const link of declared ?? []) {
    const key = linkTargetKey(link);
    const at = place.get(key);
    // A declared link names a cited target, in its place and with its name, once; declared links
    // are never merged with one another (as in 1.2), nor is a second one with a cited target.
    if (at !== undefined && !named.has(key)) {
      links[at] = link;
      named.add(key);
    } else links.push(link);
  }
  if (links.length > PAGE_LIMITS.questionLinks) {
    return {
      ok: false,
      detail: `the question has ${links.length} links, those its text and its options' descriptions cite and those it declares together, more than the ${PAGE_LIMITS.questionLinks} allowed (a target cited twice counts once; a declared link always counts)`,
    };
  }
  return { ok: true, links, cited };
};

/**
 * The first cited link whose file is refused, as a sentence for the agent. The declared links are
 * looked at by `firstFileProblem`; this looks at the others, so a link is never looked at twice.
 */
export const firstCitedProblem = (
  checks: LinkChecks | undefined,
  derived: Extract<Derived, { ok: true }>,
  declared: readonly LinkInput[] | undefined,
): string | undefined => {
  const declaredKeys = new Set((declared ?? []).map(linkTargetKey));
  for (const link of derived.links.slice(0, derived.cited)) {
    if (link.file === undefined || declaredKeys.has(linkTargetKey(link))) continue;
    const checked =
      checks === undefined
        ? { ok: false as const, reason: "not-found" as const }
        : checks.check(link.file);
    if (!checked.ok) return `the link "${link.name}": ${linkFileDetail(link.file, checked.reason)}`;
  }
  return undefined;
};
