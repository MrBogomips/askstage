// The control that opens a web address, for the Links dialog's row and the Markdown view's bar:
// the shell's own chrome, never inside a document (EXPERIENCE.md, "Links", 3; threat model, T-16).
//
// It is made only from an address that passes the contract's own check and that the browser reads
// as the host written: `new URL` is asked once, to compare, and its result is never used to build
// the control. The control is an `a` with the address as the agent wrote it, so the text the user
// read is the text the browser is handed; the user's own click or key opens it in a new tab with no
// opener and no referrer, and no script ever calls `window.open` for it. This is the one file of
// `links/` that makes an `a` or sets an `href`.

import { linkUrlFault } from "@askstage/contract";
import { el } from "../dom.ts";
import { icon } from "../icon.ts";

/** The port a scheme's address drops when the browser parses it. */
const DEFAULT_PORT: Readonly<Record<string, string>> = { "http:": "80", "https:": "443" };

/** The address the control may be made from, or why not: the contract's check, or another host. */
export type WebAddress =
  | { readonly ok: true; readonly address: string }
  | { readonly ok: false; readonly why: "address" | "host" };

// The host as written: what follows `://` up to the first `/`, `?` or `#`. The contract's check
// has refused a user name by then, so there is no `@` in it.
export const hostWritten = (address: string): string => {
  const start = address.indexOf("://") + 3;
  const rest = address.slice(start);
  const end = rest.search(/[/?#]/);
  return end < 0 ? rest : rest.slice(0, end);
};

// Whether the browser's own reading of the address names the host written, in lower case with the
// port as written. The default port of the scheme is dropped by the browser, so the host written
// with exactly that port is the same host.
const sameHost = (address: string): boolean => {
  let parsed: URL;
  try {
    parsed = new URL(address);
  } catch {
    // A port over 65535, for one: the browser does not take the address at all.
    return false;
  }
  const written = hostWritten(address);
  if (parsed.host === written) return true;
  const port = DEFAULT_PORT[parsed.protocol];
  return port !== undefined && `${parsed.host}:${port}` === written;
};

/** Whether `address` passes the contract's check and the browser reads it as the host written. */
export const webAddressOf = (address: string): WebAddress => {
  if (linkUrlFault(address) !== undefined) return { ok: false, why: "address" };
  return sameHost(address) ? { ok: true, address } : { ok: false, why: "host" };
};

/**
 * "Open in a new tab ↗": the `a` for an address `webAddressOf` took. The caller checks first; the
 * address is set as given, never rewritten.
 */
export const webControl = (address: string): HTMLAnchorElement =>
  el(
    "a",
    {
      class: "as-btn",
      "data-action": "web",
      href: address,
      target: "_blank",
      rel: "noopener noreferrer",
      referrerpolicy: "no-referrer",
    },
    "Open in a new tab",
    icon("out", "s"),
  );

/**
 * A citation of a web page in a sentence (Issue #162): the same `a` as above, with the address as
 * given, a new tab with no opener and no referrer, drawn as a citation (`content` holds its mark, its
 * type word, its label and the arrow). The caller checks the address first. `name` is the accessible
 * name, which says the kind and the whole address; the tooltip `describedBy` names says the rest.
 */
export const webCitation = (
  address: string,
  content: readonly (Node | string)[],
  name: string,
  describedBy: string,
): HTMLAnchorElement =>
  el(
    "a",
    {
      class: "as-cite",
      "data-action": "cite-web",
      href: address,
      target: "_blank",
      rel: "noopener noreferrer",
      referrerpolicy: "no-referrer",
      "aria-label": name,
      "aria-describedby": describedBy,
    },
    ...content,
  );
