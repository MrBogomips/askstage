// The checks every request to the board listener passes first: `Host` is a loopback name, or, with
// LAN access on, the configured address or name, on any port, which defeats DNS rebinding; `Origin`, when present, is `http://` plus that `Host`,
// and WebSocket upgrades and requests other than GET or HEAD must carry it, which defeats CSRF and
// cross-site sockets. Browsers send no `Origin` on navigations and same-origin GETs, so the
// user's own click on the link passes.

const LOOPBACK_NAMES = new Set(["127.0.0.1", "localhost", "[::1]"]);

// A name, or an IPv6 literal in brackets, with an optional port.
const HOST = /^(\[[0-9A-Fa-f:.]+\]|[^:[\]]+)(?::([0-9]{1,5}))?$/;

/** Whether a `Host` header names this machine's loopback, on any port. */
export const isLoopbackHost = (host: string | undefined): boolean => {
  const match = host === undefined ? null : HOST.exec(host);
  return match !== null && LOOPBACK_NAMES.has((match[1] ?? "").toLowerCase());
};

/**
 * Whether a `Host` header names this machine's loopback or one of `lanHosts` (the configured LAN
 * address and name as `checkLan` gives them: lower case, an IPv6 address in brackets), on any port.
 * The comparison is exact, so a name that merely contains or extends a configured one is refused.
 */
export const isBoardHost = (host: string | undefined, lanHosts: readonly string[]): boolean => {
  const match = host === undefined ? null : HOST.exec(host);
  const name = (match?.[1] ?? "").toLowerCase();
  return match !== null && (LOOPBACK_NAMES.has(name) || lanHosts.includes(name));
};

export type GateInput = {
  readonly host: string | undefined;
  readonly origin: string | undefined;
  readonly method: string | undefined;
  readonly upgrade: boolean;
};

/**
 * Why a request is refused before any route sees it, or undefined when it passes; `lanHosts` is
 * empty unless LAN access is on.
 */
export const gateRefusal = (
  { host, origin, method, upgrade }: GateInput,
  lanHosts: readonly string[] = [],
): string | undefined => {
  if (!isBoardHost(host, lanHosts)) {
    return lanHosts.length === 0
      ? "the Host header does not name the loopback interface"
      : "the Host header names neither the loopback interface nor the configured LAN address or name";
  }
  if (origin !== undefined && origin.toLowerCase() !== `http://${host}`.toLowerCase()) {
    return "the Origin header does not match the Host header";
  }
  const needsOrigin = upgrade || (method !== "GET" && method !== "HEAD");
  if (needsOrigin && origin === undefined) return "the request carries no Origin header";
  return undefined;
};
