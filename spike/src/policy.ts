// The policies and limits the contract freezes. docs/page-contract.md quotes these values.

export const CONTRACT_VERSION = 1;

/** Hosts a page may load scripts, styles and fonts from. */
export const CDN_HOSTS = [
  "https://cdnjs.cloudflare.com",
  "https://cdn.jsdelivr.net",
  "https://unpkg.com",
] as const;

/** The whole `sandbox` attribute of the page frame, and the `sandbox` directive of a page document. */
export const FRAME_SANDBOX = "allow-scripts";

export const PAGES_FOLDER = ".askstage/pages";
export const SNAPSHOTS_FOLDER = ".askstage/snapshots";

export const LIMITS = {
  pageBytes: 2 * 1024 * 1024,
  questions: 100,
  pages: 50,
  idChars: 64,
  titleChars: 200,
  topicChars: 80,
  plainTextChars: 4000,
  optionChars: 200,
  options: 20,
  summaryChars: 200,
  /** Characters of JSON text, as `JSON.stringify(value).length` counts them: a value travels whole in one tool result. */
  valueChars: 12_000,
  /** Characters of a question's declaration as JSON text, for the same reason. */
  questionChars: 12_000,
  valueDepth: 32,
  chatChars: 2000,
  activityChars: 120,
  reasonChars: 500,
  /** Actions of one `update`, as the carried code holds it. */
  actions: 50,
  /** Characters of a page's `file`. */
  fileChars: 255,
  ticketTtlMs: 60_000,
  collectWaitMs: 20 * 60_000,
  /** A request body of the shell: one value at its limit (three bytes a character at most), with room for the rest. */
  requestBytes: 64 * 1024,
} as const;

export const ID_PATTERN = /^[A-Za-z0-9_-]{1,64}$/;

/** Sent with every response of the shell's server. */
export const COMMON_HEADERS: Record<string, string> = {
  "Referrer-Policy": "no-referrer",
  "X-Content-Type-Options": "nosniff",
  "Cache-Control": "no-store",
};

/** Policy of every response that is neither the shell document nor a page. */
export const PLAIN_POLICY =
  "default-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'";

export interface PagePolicyOptions {
  /** The spike turns this off to measure what the directive changes (claim B7). */
  readonly webrtcBlock?: boolean;
}

/** Policy header of a page document served at /p/<ticket>. */
export function pagePolicy(options: PagePolicyOptions = {}): string {
  const cdn = CDN_HOSTS.join(" ");
  const directives = [
    "default-src 'none'",
    `script-src 'unsafe-inline' 'unsafe-eval' ${cdn}`,
    `style-src 'unsafe-inline' ${cdn}`,
    `font-src data: ${cdn}`,
    "img-src data: blob:",
    "media-src data: blob:",
    "connect-src 'none'",
    "frame-src 'none'",
    "child-src 'none'",
    "worker-src 'none'",
    "object-src 'none'",
    "base-uri 'none'",
    "form-action 'none'",
    "frame-ancestors 'self'",
    `sandbox ${FRAME_SANDBOX}`,
  ];
  if (options.webrtcBlock !== false) directives.push("webrtc 'block'");
  return directives.join("; ");
}

/**
 * Policy header of the shell document. `origin` is the validated `Host` of the request:
 * `frame-src` names the page route by path, which the keyword 'self' cannot do.
 */
export function shellPolicy(origin: string, scriptSha256: string, styleSha256: string): string {
  return [
    "default-src 'none'",
    `script-src 'sha256-${scriptSha256}'`,
    `style-src 'sha256-${styleSha256}'`,
    "connect-src 'self'",
    `frame-src ${origin}/p/`,
    "img-src data: blob:",
    "font-src data:",
    "base-uri 'none'",
    "form-action 'none'",
    "frame-ancestors 'none'",
  ].join("; ");
}
