// What the Links dialog and the head's control list (EXPERIENCE.md, "Links"): the links of the
// questions in view, one group a question in the ask's order, then the ask's own. Pure: the links
// are the session process's, as the `board` document carries them, and nothing here changes them.

import {
  type BoardDocument,
  type BoardLink,
  type LinkLines,
  resolveCitation,
} from "@askstage/contract";

/** The heading of the ask's own links. */
export const WHOLE_SESSION = "For the whole session";

export type LinkGroup = {
  /** "For question 4", or `WHOLE_SESSION`. */
  readonly heading: string;
  readonly links: readonly BoardLink[];
};

/**
 * The groups the dialog draws for the questions `shown`: one for each of them that has links, in
 * the ask's order whatever order `shown` is in, then the ask's own. A group has at least one link.
 */
export const linkGroupsOf = (
  document: BoardDocument,
  shown: readonly string[],
): readonly LinkGroup[] => {
  const groups: LinkGroup[] = [];
  document.questions.forEach((question, index) => {
    const links = question.links ?? [];
    if (links.length > 0 && shown.includes(question.id)) {
      groups.push({ heading: `For question ${index + 1}`, links });
    }
  });
  const own = document.links ?? [];
  if (own.length > 0) groups.push({ heading: WHOLE_SESSION, links: own });
  return groups;
};

/** The number of links the dialog will list: the control in the page's head shows it. */
export const linkCount = (groups: readonly LinkGroup[]): number =>
  groups.reduce((sum, group) => sum + group.links.length, 0);

/**
 * A text that is the same for two lists of groups when they show the same links in the same
 * places, and differs otherwise: the dialog is drawn again only when it differs.
 */
export const linkSignature = (groups: readonly LinkGroup[]): string =>
  JSON.stringify(
    groups.map((group) => [
      group.heading,
      group.links.map((link) => [
        link.key,
        link.name,
        link.kind,
        link.url ?? null,
        link.file ?? null,
      ]),
    ]),
  );

/** What a link opens, whole: the address of a web page, the path of a file in the project. */
export const linkTargetOf = (link: BoardLink): string => link.url ?? link.file ?? "";

/**
 * A link of the question that a citation in its text names, and the heading or the lines the
 * citation points to (a citation's own, never the link's: one file cited twice is one link).
 */
export type Cited = {
  readonly link: BoardLink;
  readonly anchor?: string;
  readonly lines?: LinkLines;
};

/**
 * The link of `links` that a target written in the question's text names, or none (Issue #162). A
 * web address is the link's `url` as written; a file is read as a Markdown document at the
 * project's root reads it (the contract's own function, which the session process used to derive
 * the list), and names the link whose `file` it is, with the text after its first `#` as the anchor.
 * The shell acts on a link of the list and on nothing else a text says.
 */
export const citedLink = (links: readonly BoardLink[], target: string): Cited | undefined => {
  if (/^https?:/i.test(target)) {
    const link = links.find((each) => each.url === target);
    return link === undefined ? undefined : { link };
  }
  const resolved = resolveCitation(target);
  if (!resolved.ok) return undefined;
  const link = links.find((each) => each.file === resolved.file);
  if (link === undefined) return undefined;
  return {
    link,
    ...(resolved.fragment === undefined ? {} : { anchor: resolved.fragment }),
    ...(resolved.lines === undefined ? {} : { lines: resolved.lines }),
  };
};

/** The whole target of a citation: the address, or the file's path with its anchor or its lines. */
export const citedTargetOf = ({ link, anchor, lines }: Cited): string => {
  const base = link.url ?? link.file ?? "";
  if (anchor !== undefined) return `${base}#${anchor}`;
  if (lines === undefined) return base;
  return `${base}:${lines.from}${lines.to === lines.from ? "" : `-${lines.to}`}`;
};
