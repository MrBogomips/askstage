// A CSP names a script's or a style's digest in base64. Plain ECMAScript, so every unit can run it.

export const SHA256_HEX_PATTERN = "^[0-9a-f]{64}$";

const SHA256_HEX = new RegExp(SHA256_HEX_PATTERN);
const BASE64 = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";

const base64 = (bytes: readonly number[]): string => {
  let text = "";
  for (let at = 0; at < bytes.length; at += 3) {
    const [a = 0, b = 0, c = 0] = bytes.slice(at, at + 3);
    const word = (a << 16) | (b << 8) | c;
    const left = bytes.length - at;
    text += BASE64[(word >> 18) & 63];
    text += BASE64[(word >> 12) & 63];
    text += left > 1 ? BASE64[(word >> 6) & 63] : "=";
    text += left > 2 ? BASE64[word & 63] : "=";
  }
  return text;
};

/** `'sha256-<base64>'` for a lowercase hex SHA-256, as a CSP `script-src` or `style-src` names it. */
export const cspHashSource = (sha256: string): string => {
  if (!SHA256_HEX.test(sha256)) {
    throw new Error(`not a SHA-256 in lowercase hex: ${JSON.stringify(sha256)}`);
  }
  const bytes = sha256.match(/../g)?.map((pair) => Number.parseInt(pair, 16)) ?? [];
  return `'sha256-${base64(bytes)}'`;
};

// The page route of an origin, as a CSP source: an origin of the board's own form and nothing else.
const pagesSource = (origin: string): string => {
  if (!/^http:\/\/[A-Za-z0-9.[\]:-]+$/.test(origin)) {
    throw new Error(`not an origin of the board: ${JSON.stringify(origin)}`);
  }
  return `${origin}/p/`;
};

const hashSources = (digests: readonly string[]): string => {
  const sources = [...new Set(digests.map(cspHashSource))];
  return sources.length === 0 ? "'none'" : sources.join(" ");
};

/** The SHA-256 digests, in lowercase hex, of the board page's inline scripts and styles. */
export type BoardPageDigests = {
  readonly scripts: readonly string[];
  readonly styles: readonly string[];
  /**
   * The origin the board was asked on (`http://` plus the request's checked `Host`): with it, the
   * policy admits frames from that origin's page route only (page contract, section 4.2).
   */
  readonly origin?: string;
};

/**
 * The board page's Content-Security-Policy: scripts and styles only by the hashes of the page's
 * own inline code; `connect-src 'self'` for its socket; with `origin`, `frame-src` naming that
 * origin's page route, which is what stops a page's frame from navigating anywhere else [B5];
 * fonts only from `data:`, which is how the shell's own two fonts come, inline in its style, so
 * no font is fetched; nothing else, no form post and no page framing the board.
 */
export const boardPagePolicy = ({ scripts, styles, origin }: BoardPageDigests): string =>
  [
    "default-src 'none'",
    `script-src ${hashSources(scripts)}`,
    `style-src ${hashSources(styles)}`,
    "connect-src 'self'",
    ...(origin === undefined ? [] : [`frame-src ${pagesSource(origin)}`]),
    "img-src data:",
    "font-src data:",
    "base-uri 'none'",
    "form-action 'none'",
    "frame-ancestors 'none'",
  ].join("; ");
