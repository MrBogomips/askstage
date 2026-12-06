// The policies of the page contract (section 4.2): the headers a page document is served with, the
// frame that shows it, and the directives the shell's own policy needs for it.

/** Hosts a page may load scripts, styles and fonts from. */
export const CDN_HOSTS = [
  "https://cdnjs.cloudflare.com",
  "https://cdn.jsdelivr.net",
  "https://unpkg.com",
] as const;

/** The whole `sandbox` attribute of the page frame, and the `sandbox` directive of a page. */
export const FRAME_SANDBOX = "allow-scripts";

/** The page frame's `referrerpolicy`. */
export const FRAME_REFERRER_POLICY = "no-referrer";

const cdn = CDN_HOSTS.join(" ");

/** The `Content-Security-Policy` of a page document, exactly as section 4.2 gives it. */
export const PAGE_POLICY = [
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
  "webrtc 'block'",
].join("; ");

/** Every header a page document is served with. */
export const PAGE_HEADERS: Readonly<Record<string, string>> = {
  "Content-Type": "text/html; charset=utf-8",
  "Content-Security-Policy": PAGE_POLICY,
  "Referrer-Policy": "no-referrer",
  "X-Content-Type-Options": "nosniff",
  "Cache-Control": "no-store",
};
