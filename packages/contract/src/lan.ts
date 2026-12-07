// LAN access (threat model, T-8): the one address of this machine and the optional host name for it
// that the user's configuration file names. Plain ECMAScript, so core, the board host and the
// tests run the same check: what cannot be one listening address is refused here, and what passes
// comes out in the forms the listener, the `Host` check and the board link use.

/** The `lan` setting: an IPv4 or IPv6 literal of this machine, and a DNS name that reaches it. */
export type LanAccess = { readonly address: string; readonly name?: string };

/** A `lan` setting that passed the check. */
export type LanHost = {
  /** The address in canonical form and without brackets: what the listener binds. */
  readonly address: string;
  /**
   * The names the `Host` check accepts besides loopback, without a port: lower case, an IPv6
   * address in brackets and in the form a browser sends, the host name after the address.
   */
  readonly hosts: readonly string[];
  /** The host a board link names: the name when there is one, else the address (IPv4 only). */
  readonly link: string;
};

export type LanCheck =
  | { readonly ok: true; readonly lan: LanHost }
  | { readonly ok: false; readonly why: string };

const octets = (text: string): number[] | undefined => {
  if (!/^(0|[1-9][0-9]{0,2})(\.(0|[1-9][0-9]{0,2})){3}$/.test(text)) return undefined;
  const numbers = text.split(".").map(Number);
  return numbers.every((number) => number <= 255) ? numbers : undefined;
};

// The groups of one side of a `::`, or of the whole address; an IPv4 tail takes two groups.
const side = (text: string, last: boolean): number[] | undefined => {
  if (text === "") return [];
  const parts = text.split(":");
  const groups: number[] = [];
  for (const [at, part] of parts.entries()) {
    if (part.includes(".")) {
      const tail = last && at === parts.length - 1 ? octets(part) : undefined;
      if (tail === undefined) return undefined;
      groups.push((tail[0] ?? 0) * 256 + (tail[1] ?? 0), (tail[2] ?? 0) * 256 + (tail[3] ?? 0));
    } else if (/^[0-9A-Fa-f]{1,4}$/.test(part)) {
      groups.push(Number.parseInt(part, 16));
    } else {
      return undefined;
    }
  }
  return groups;
};

/** The eight 16-bit groups of an IPv6 literal, or undefined. */
const groupsOf = (text: string): number[] | undefined => {
  if (!/^[0-9A-Fa-f:.]{2,45}$/.test(text)) return undefined;
  const halves = text.split("::");
  if (halves.length > 2) return undefined;
  const [head, tail] = halves;
  if (tail === undefined) {
    const all = side(text, true);
    return all?.length === 8 ? all : undefined;
  }
  const before = side(head ?? "", false);
  const after = side(tail, true);
  if (before === undefined || after === undefined) return undefined;
  const missing = 8 - before.length - after.length;
  return missing < 1 ? undefined : [...before, ...new Array<number>(missing).fill(0), ...after];
};

// RFC 5952: lower case, the longest run of two or more zero groups (the first of equals) as `::`.
const canonicalV6 = (groups: readonly number[]): string => {
  let best = { at: -1, length: 0 };
  for (let at = 0; at < groups.length; at += 1) {
    let length = 0;
    while (groups[at + length] === 0) length += 1;
    if (length > best.length) best = { at, length };
  }
  const hex = (list: readonly number[]) => list.map((group) => group.toString(16)).join(":");
  if (best.length < 2) return hex(groups);
  return `${hex(groups.slice(0, best.at))}::${hex(groups.slice(best.at + best.length))}`;
};

const refusedAddress = (why: string) => ({ ok: false, why: `the address ${why}` }) as const;
const NOT_LITERAL = "is not an IPv4 or IPv6 literal";

/** The address in canonical form (an IPv6 one without brackets), or the reason it is refused. */
const addressOf = (
  text: string,
): { readonly address: string; readonly host: string } | { readonly why: string } => {
  const v4 = octets(text);
  if (v4 !== undefined) {
    const [first = 0] = v4;
    if (first === 0)
      return { why: "is unspecified (0.0.0.0 and its network): it names no interface" };
    if (text === "255.255.255.255") return { why: "is the broadcast address" };
    if (first >= 224 && first <= 239) return { why: "is a multicast address" };
    return { address: text, host: text };
  }
  const v6 = groupsOf(text);
  if (v6 === undefined) return { why: NOT_LITERAL };
  if (v6.every((group) => group === 0)) {
    return { why: "is unspecified (::): it would listen on every interface" };
  }
  if ((v6[0] ?? 0) >= 0xff00) return { why: "is a multicast address" };
  if (v6.slice(0, 5).every((group) => group === 0) && v6[5] === 0xffff) {
    return { why: "is an IPv4-mapped IPv6 address: give its IPv4 form" };
  }
  const address = canonicalV6(v6);
  return { address, host: `[${address}]` };
};

const LABEL = "[A-Za-z0-9]([A-Za-z0-9-]{0,61}[A-Za-z0-9])?";
const DNS_NAME = new RegExp(`^${LABEL}(\\.${LABEL})*$`);

// A name whose last label is a number (all digits, or `0x` and hex digits) is an IPv4 address to a
// URL parser, or no host at all: the link would reach another machine or not parse.
const ENDS_IN_A_NUMBER = /(^|\.)([0-9]+|0[xX][0-9A-Fa-f]*)$/;
const isPlainName = (name: string): boolean =>
  name.length <= 253 && DNS_NAME.test(name) && !ENDS_IN_A_NUMBER.test(name);

/**
 * Checks a `lan` setting: an IPv4 or IPv6 literal that names one interface (not unspecified,
 * multicast, broadcast or IPv4-mapped), and, if present, a plain DNS name (letters, digits, `-` and
 * dots; no port, no brackets, at most 253 characters), required for an IPv6 address. Loopback
 * literals pass on the same terms.
 */
export const checkLan = ({ address, name }: LanAccess): LanCheck => {
  const found = addressOf(address);
  if ("why" in found) return refusedAddress(found.why);
  if (name === undefined) {
    // A page frame's policy names the board's origin, and Chromium takes no IPv6 literal there:
    // every page would be blocked. The link must name a host name instead.
    if (found.host.startsWith("[")) {
      return refusedAddress(
        "is an IPv6 literal with no name: give a name for it, as browsers cannot load the board's pages at an IPv6 literal",
      );
    }
    return { ok: true, lan: { address: found.address, hosts: [found.host], link: found.host } };
  }
  if (!isPlainName(name)) {
    return {
      ok: false,
      why: "the name is not a plain DNS name (letters, digits, - and dots; no port, no brackets)",
    };
  }
  const lower = name.toLowerCase();
  return { ok: true, lan: { address: found.address, hosts: [found.host, lower], link: lower } };
};
