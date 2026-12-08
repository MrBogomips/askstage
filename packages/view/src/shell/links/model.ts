// What the Links dialog and the head's control list (EXPERIENCE.md, "Links"): the links of the
// questions in view, one group a question in the ask's order, then the ask's own. Pure: the links
// are the session process's, as the `board` document carries them, and nothing here changes them.

import type { BoardDocument, BoardLink } from "@askstage/contract";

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
