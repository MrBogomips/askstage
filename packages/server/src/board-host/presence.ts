// The board page's presence message: each live board says whether the user is working on it, a
// flag and nothing else. It is a standalone schema of push delivery's, so it is checked with the
// contract's `validatePresence` before the board protocol's page messages; one that fails is
// refused, and the socket stays open.

import type { HostMessage } from "@askstage/contract";
import { validatePresence } from "@askstage/contract/validate";
import { problemsDetail, refusedMessage } from "./messages.ts";

/** The working flag a presence message carries, or the refusal it gets. */
export const presenceOf = (value: unknown): { readonly working: boolean } | HostMessage => {
  const checked = validatePresence(value);
  if (checked.ok) return { working: checked.value.working };
  return refusedMessage(
    checked.reason === "version" ? "version" : "schema",
    problemsDetail(checked.problems),
  );
};
