// The words of the tooltip's last line (Issue #196): where a link opens, from what `link-kind.ts`
// says of it. Apart from `tip.ts`, which draws any content, so the box knows no link.

import type { LinkIdentity } from "./link-kind.ts";
import type { TipContent } from "./tip.ts";
import { OPENS_APP, OPENS_HERE, OPENS_IN_LINKS, OPENS_TAB, READ_AT } from "./words.ts";

/**
 * The tooltip's content for a link. `listed` is a document on a board reached over the network: no
 * application opens it there, so the link shows in the Links list.
 */
export const tipContent = (identity: LinkIdentity, listed: boolean): TipContent => {
  const opens = (): string => {
    if (identity.opens === "tab") return OPENS_TAB;
    if (identity.opens === "app") return listed ? OPENS_IN_LINKS : OPENS_APP;
    return `${OPENS_HERE}${READ_AT[identity.at ?? "whole"]}`;
  };
  return { title: identity.title, parts: identity.parts, opens: opens() };
};
