// The network notice (threat model, T-8): when the shell is reached by a name that is not
// loopback, the board travels in plain HTTP on a network, and the header says so for as long as it
// does. It reads only the page's host name and uses no API a plain-HTTP origin lacks.

/** What the header says. */
export const NETWORK_TEXT = "On the network · unencrypted";

// The names the session process's Host check treats as loopback; `location.hostname` brackets IPv6.
const LOOPBACK_NAMES: ReadonlySet<string> = new Set(["127.0.0.1", "localhost", "[::1]"]);

/** Whether a page's host name is one of the loopback names, in any case. */
export const isLoopbackName = (hostname: string): boolean =>
  LOOPBACK_NAMES.has(hostname.toLowerCase());

/**
 * Marks the root `data-network="lan"` and shows the notice, unless the host is loopback, which
 * leaves both as the document has them.
 */
export const showNetwork = (root: HTMLElement, notice: HTMLElement, hostname: string): void => {
  if (isLoopbackName(hostname)) return;
  root.dataset.network = "lan";
  notice.textContent = NETWORK_TEXT;
  notice.hidden = false;
};

/** Whether the board is reached over the network: what runs on this machine, such as a file's application, is not offered. */
export const overNetwork = (root: HTMLElement): boolean => root.dataset.network === "lan";
