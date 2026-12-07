// What a page's file loads and uses, found without running it (docs/page-contract.md, section 4):
// the page's markup, the markup its scripts and templates hold, its styles, and the calls a page
// cannot make. Repository tooling for the example pages, as check-page.ts is.

import { Window } from "happy-dom";
import { CDN_HOSTS, LIMITS } from "./limits.ts";

// What a page cannot use (section 4.3) or must not rely on (section 4.3, last paragraph).
const FORBIDDEN: readonly (readonly [RegExp, string])[] = [
  [/\bfetch\s*\(/, "fetch"],
  [/\bXMLHttpRequest\b/, "XMLHttpRequest"],
  [/\bWebSocket\b/, "WebSocket"],
  [/\bEventSource\b/, "EventSource"],
  [/\bsendBeacon\b/, "sendBeacon"],
  [/RTCPeerConnection\b/, "WebRTC"],
  [
    /\b(?:top|parent)\.location\b|\blocation\.(?:href\s*=|assign\b|replace\b|reload\b)|\blocation\s*=[^=]/,
    "navigation: a page never navigates",
  ],
  [/\b(?:local|session)Storage\b/, "storage"],
  [/\bindexedDB\b/, "IndexedDB"],
  [/\bdocument\.cookie\b/, "cookies"],
  [/\b(?:alert|confirm|prompt)\s*\(/, "alert, confirm or prompt"],
  [/\bwindow\.open\s*\(/, "window.open"],
  [/<form\b/i, "a form"],
  [/<(?:iframe|object|embed)\b/i, "a nested frame, object or embed"],
  [/\bnew\s+(?:Shared)?Worker\b/, "a worker"],
  [
    /\.(?:src|srcset|href|poster)\s*=\s*(["'`])(?!data:|blob:|#|\1)|setAttribute\(\s*["'](?:src|srcset|href|xlink:href|poster|data)["']\s*,\s*(["'`])(?!data:|blob:|#|\2)/,
    "code that sets an address: images and media only as data: or blob:",
  ],
  [
    /createElement(?:NS)?\([^)]*["'`](?:script|link|iframe|frame|object|embed)["'`]/i,
    "code that creates a script, a link or a frame: write it in the page, pinned",
  ],
];

const VERSIONED: Readonly<Record<string, RegExp>> = {
  "cdnjs.cloudflare.com": /^\/ajax\/libs\/[^/]+\/\d+\.\d+\.\d+\//,
  "cdn.jsdelivr.net": /^\/npm\/(?:@[^/@]+\/)?[^/@]+@\d+\.\d+\.\d+\//,
  "unpkg.com": /^\/(?:@[^/@]+\/)?[^/@]+@\d+\.\d+\.\d+\//,
};

function addressProblems(address: string, tag: string): string[] {
  let url: URL;
  try {
    url = new URL(address);
  } catch {
    return [`${tag} "${address}": not an absolute address`];
  }
  const host = url.hostname;
  if (
    url.protocol !== "https:" ||
    url.port !== "" ||
    !(CDN_HOSTS as readonly string[]).includes(host)
  ) {
    return [`${tag} "${address}": not one of the three CDN hosts over https`];
  }
  const pinned = VERSIONED[host];
  return pinned?.test(url.pathname) ? [] : [`${tag} "${address}": no exact version in the address`];
}

// The attributes through which a tag other than <script> and <link> loads or opens an address.
const LOADING_ATTRIBUTES = [
  "src",
  "srcset",
  "poster",
  "data",
  "href",
  "xlink:href",
  "action",
  "formaction",
] as const;

// Parses without running anything: script evaluation is off unless a window turns it on.
let parser: Window | undefined;
const parse = (html: string) => {
  parser ??= new Window({
    settings: { disableJavaScriptFileLoading: true, disableCSSFileLoading: true },
  });
  return new parser.DOMParser().parseFromString(html, "text/html");
};

const LOCAL_ADDRESS = /^\s*(?:data:|blob:|#)/i;

/** What one element of the page loads or opens, from its parsed attributes. */
function elementProblems(element: {
  tagName: string;
  getAttribute(name: string): string | null;
}): string[] {
  const tag = element.tagName.toLowerCase();
  const attribute = (name: string) => element.getAttribute(name) ?? undefined;
  if (tag === "script" || tag === "link") {
    const isScript = tag === "script";
    const address = attribute(isScript ? "src" : "href");
    if (address === undefined) return [];
    if (!isScript && !/(?:^|\s)stylesheet(?:\s|$)/i.test(attribute("rel") ?? "")) {
      return [`link "${address}": only style sheets may be linked`];
    }
    const problems = addressProblems(address, isScript ? "script" : "style sheet");
    if (!/^sha(?:256|384|512)-[A-Za-z0-9+/]+={0,2}$/.test(attribute("integrity") ?? "")) {
      problems.push(`"${address}": no integrity digest`);
    }
    if (attribute("crossorigin") !== "anonymous")
      problems.push(`"${address}": no crossorigin="anonymous"`);
    return problems;
  }
  if (tag === "meta" && /^\s*refresh\s*$/i.test(attribute("http-equiv") ?? "")) {
    return ["uses navigation: a page never navigates (a refresh)"];
  }
  const problems: string[] = [];
  for (const name of LOADING_ATTRIBUTES) {
    const address = attribute(name);
    if (address === undefined || LOCAL_ADDRESS.test(address)) continue;
    problems.push(
      tag === "a"
        ? `links out to "${address}": a page cannot open or navigate`
        : `loads "${address}": images and media only as data: or blob:`,
    );
  }
  return problems;
}

type Element = {
  tagName: string;
  textContent: string | null;
  innerHTML: string;
  getAttribute(name: string): string | null;
  getAttributeNames(): string[];
};

// How deep markup inside a script or a template is followed: a template in a script string, and so on.
const NESTING = 4;

// What markup in a script's text can be: a tag that loads, opens or holds markup. Anything else the
// parser makes of script text (`i<n` reads as a tag) is not markup.
const MARKUP_IN_SCRIPT = new Set([
  "script",
  "link",
  "style",
  "template",
  "img",
  "image",
  "picture",
  "source",
  "video",
  "audio",
  "track",
  "iframe",
  "frame",
  "object",
  "embed",
  "svg",
  "use",
  "a",
  "meta",
  "input",
  "form",
]);
// An attribute value built at run time, from a script's strings: it cannot be judged as written.
const BUILT_AT_RUN_TIME = /["'`]|\$\{|\s\+\s/;

/** The element as a script's text writes it, its attributes built at run time left out. */
const asWritten = (element: Element): Element => {
  const kept = (name: string) => {
    const value = element.getAttribute(name);
    return value !== null && BUILT_AT_RUN_TIME.test(value) ? null : value;
  };
  return {
    tagName: element.tagName,
    textContent: element.textContent,
    innerHTML: element.innerHTML,
    getAttribute: kept,
    getAttributeNames: () => element.getAttributeNames().filter((name) => kept(name) !== null),
  };
};

/**
 * Every element of the markup, with the markup a script's text or a template holds parsed in turn:
 * what `document.write`, `innerHTML` or a cloned template would add is checked as if written.
 */
function allElements(html: string, depth = 0, inScript = false): Element[] {
  const parsed = [...parse(html).querySelectorAll("*")] as unknown as Element[];
  const elements = inScript
    ? parsed.filter((element) => MARKUP_IN_SCRIPT.has(element.tagName.toLowerCase())).map(asWritten)
    : parsed;
  if (depth >= NESTING) return elements;
  const nested = elements.flatMap((element) => {
    const tag = element.tagName.toLowerCase();
    if (tag === "template") return allElements(element.innerHTML, depth + 1, inScript);
    if (tag === "script" && (element.textContent ?? "").includes("<")) {
      // A `</script>` inside a script's string ends the script, leaving the inner tag unclosed;
      // the parser drops an unclosed script, so it is closed here.
      return allElements(`${element.textContent ?? ""}</script>`, depth + 1, true);
    }
    return [];
  });
  return [...elements, ...nested];
}

// A CSS address: `url(` (in any case, as CSS reads it) with its quote and what it names.
const CSS_URL = /(?<![\w.$-])url\(\s*(["']?)\s*([^"')\s]+)/gi;
// The same in a script, where a string may also be quoted with a backtick.
const SCRIPT_CSS_URL = /(?<![\w.$-])url\(\s*(["'`]?)\s*([^"'`)\s]+)/gi;
// An unquoted argument that names no scheme, path or file is a script's own `url(x)` call.
const ADDRESS_SHAPED = /[:/.]/;
// The attributes that take CSS: `style`, and SVG's presentation attributes that name a paint server
// or an effect by address.
const CSS_ATTRIBUTES = new Set([
  "style",
  "fill",
  "stroke",
  "filter",
  "mask",
  "clip-path",
  "marker-start",
  "marker-mid",
  "marker-end",
  "cursor",
]);
const FONT_FACE = /@font-face\s*\{[^}]*\}/gi;

/** The addresses `url(` names in the text; in a script, only those written as addresses. */
function cssAddresses(text: string, inScript: boolean): string[] {
  const pattern = inScript ? SCRIPT_CSS_URL : CSS_URL;
  return [...text.matchAll(pattern)]
    .filter((match) => !inScript || match[1] !== "" || ADDRESS_SHAPED.test(match[2] ?? ""))
    .map((match) => match[2] ?? "");
}

/** What the style text loads: images only as data: or blob:, fonts also from a pinned CDN address. */
function styleProblems(css: string, inScript = false): string[] {
  const problems: string[] = [];
  const fonts = [...css.matchAll(FONT_FACE)].map((match) => match[0]);
  const rest = css.replace(FONT_FACE, "");
  for (const block of fonts) {
    for (const address of cssAddresses(block, inScript)) {
      if (LOCAL_ADDRESS.test(address)) continue;
      const [font] = addressProblems(address, "font");
      if (font === undefined) continue;
      problems.push(
        font.includes("no exact version")
          ? font
          : `style loads "${address}": a font only as data: or from a pinned address on the three CDN hosts`,
      );
    }
  }
  for (const address of cssAddresses(rest, inScript)) {
    if (!LOCAL_ADDRESS.test(address)) {
      problems.push(`style loads "${address}": an image only as data: or blob:`);
    }
  }
  for (const match of css.matchAll(/@import\s+(?:url\()?\s*["']?([^"');\s]+)/gi)) {
    problems.push(`style loads "${match[1]}": load styles with a <link> and a digest`);
  }
  return problems;
}

/** What section 4 refuses or forbids in a page's file, found without running it. */
export function staticProblems(html: string): string[] {
  const problems: string[] = [];
  const bytes = new TextEncoder().encode(html).length;
  if (bytes > LIMITS.pageBytes) problems.push(`${bytes} bytes, over 2 MiB`);
  if (!/^\s*<!doctype html>/i.test(html)) problems.push("no <!doctype html>");
  if (!/<meta\s+charset\s*=\s*["']?utf-8/i.test(html)) problems.push('no <meta charset="utf-8">');
  for (const [pattern, name] of FORBIDDEN) if (pattern.test(html)) problems.push(`uses ${name}`);
  const elements = allElements(html);
  for (const element of elements) {
    problems.push(...elementProblems(element));
    const tag = element.tagName.toLowerCase();
    if (tag === "style") problems.push(...styleProblems(element.textContent ?? ""));
    if (tag === "script") problems.push(...styleProblems(element.textContent ?? "", true));
    for (const name of element.getAttributeNames()) {
      const value = element.getAttribute(name) ?? "";
      if (CSS_ATTRIBUTES.has(name.toLowerCase())) problems.push(...styleProblems(value));
      else if (/^on/i.test(name)) problems.push(...styleProblems(value, true));
    }
  }
  if (/\bimport\s*(?:\(\s*)?["'`]|\bimport\b[^;\n]*\bfrom\s*["'`]/.test(html)) {
    problems.push(
      "imports a module: a module cannot carry an integrity digest; load a pinned script",
    );
  }
  return [...new Set(problems)];
}
