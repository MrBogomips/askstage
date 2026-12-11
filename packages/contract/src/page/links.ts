// A link's checks (page contract, section 3.1): a name and exactly one target, a web address in a
// fixed ASCII grammar or a path of the project. Pure ECMAScript: no `URL`, no runtime API. The
// session process is the judge at the declaration; the shell shows what it took.

import { PAGE_LIMITS } from "./limits.ts";
import { BLANK_ONE, isOneLine } from "./text.ts";

/**
 * The extensions of a source file, a file of text the shell reads beside the question and never
 * hands to the system's opener (page contract, 3.1, kind "Source file"; threat model T-16). Common
 * text source types only. Not on it, on purpose: `env`; any key, certificate or lock type (`pem`,
 * `crt`, `lock`, `ini`); and `txt`, which is a document (an application shows it) since 1.2. `key` is
 * not a source type either: it is Keynote's document type (Issue #196), which only the system's
 * opener shows, and no file of it is ever read by the shell. A
 * name that is a dotfile, or in a folder whose name starts with a dot, or a lock file under another
 * extension, is refused as a source file by `sourceFault`.
 */
export const SOURCE_EXTENSIONS = [
  "ts",
  "tsx",
  "js",
  "jsx",
  "mjs",
  "cjs",
  "json",
  "jsonc",
  "yaml",
  "yml",
  "toml",
  "css",
  "scss",
  "html",
  "xml",
  "sh",
  "bash",
  "zsh",
  "py",
  "rb",
  "go",
  "rs",
  "java",
  "kt",
  "swift",
  "c",
  "h",
  "cpp",
  "hpp",
  "cs",
  "sql",
] as const;

/**
 * The extensions of an Apple iWork document: Numbers, Pages and Keynote (Issue #196). A document for
 * the system's application, never read by the shell. `key` is also the extension of a private key, so
 * a name of this list is held to the rules of a source file's name (no dotfile, no dot folder, no lock
 * file, no secret in a segment) and the session process looks at the file's first four bytes before it
 * hands it to the opener (`isIworkBytes`): a single-file iWork document is a ZIP archive.
 */
export const IWORK_EXTENSIONS = ["numbers", "pages", "key"] as const;

/** The first four bytes of a ZIP archive's first entry: `PK\x03\x04`. */
export const ZIP_SIGNATURE = [0x50, 0x4b, 0x03, 0x04] as const;

/** Whether a file that starts with `bytes` can be an iWork document: it starts with the ZIP signature. */
export const isIworkBytes = (bytes: Uint8Array): boolean =>
  bytes.length >= ZIP_SIGNATURE.length && ZIP_SIGNATURE.every((byte, at) => bytes[at] === byte);

/** The extensions a linked file may have, compared without case: documents a system shows, and source. */
export const LINK_EXTENSIONS = [
  "md",
  "markdown",
  "txt",
  "csv",
  "tsv",
  "pdf",
  "docx",
  "xlsx",
  "pptx",
  "odt",
  "ods",
  "odp",
  ...IWORK_EXTENSIONS,
  "png",
  "jpg",
  "jpeg",
  "gif",
  "webp",
  ...SOURCE_EXTENSIONS,
] as const;

/** The extensions of a Markdown file, which the shell's built-in view can read. */
export const MARKDOWN_EXTENSIONS = ["md", "markdown"] as const;

/**
 * The extensions of a picture the Markdown view shows, a subset of `LINK_EXTENSIONS`, each with its
 * media type (board protocol 1.4, Issue #124). Never SVG: a picture of this list is drawn by the
 * browser from data, and one that can hold script or markup is not.
 */
export const LINK_PICTURE_TYPES = {
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  gif: "image/gif",
  webp: "image/webp",
} as const;

/** What a link opens, derived from its target and never declared (`source`: added in 1.4). */
export type LinkKind = "web" | "markdown" | "document" | "source";

/** A link as the agent declares it: a name and exactly one of `url` and `file`. */
export type LinkInput = { readonly name: string } & (
  | { readonly url: string; readonly file?: undefined }
  | { readonly file: string; readonly url?: undefined }
);

/** The field a refused link is refused at, or `link` for the link as a whole, and why. */
export type LinkFault = { readonly field: string; readonly reason: string };

const L = PAGE_LIMITS;
const MAX_PORT = 65535;

// The whole address: the scheme, a host with no user name, an optional port, then an optional path,
// query and fragment. Every part is a class and a single quantifier with no alternative that can
// match the same text, so a failed match costs one pass over the input.
const URL_GRAMMAR =
  /^https?:\/\/[a-z0-9.-]+(?::[0-9]+)?(?:[/?#][A-Za-z0-9\-._~:/?#[\]@!$&'()*+,;=%]*)?$/;

const isBlankOrControl = (code: number): boolean => code <= 0x20 || code === 0x7f;

const firstCode = (text: string, test: (code: number) => boolean): boolean => {
  for (let at = 0; at < text.length; at += 1) {
    if (test(text.charCodeAt(at))) return true;
  }
  return false;
};

// The authority: what follows `://` up to the first `/`, `?` or `#`.
const authorityOf = (url: string): string => {
  const start = url.indexOf("://") + 3;
  let end = start;
  while (end < url.length && !"/?#".includes(url.charAt(end))) end += 1;
  return url.slice(start, end);
};

// The grammar left a host and at most one `:` with digits after it. The address is kept and opened
// as written, so a port the browser reads as another number (`:080` is 80) or does not take at all
// (`:65536`) is refused here, rather than shown as a host the browser reads differently.
const portFault = (authority: string): string | undefined => {
  const colon = authority.indexOf(":");
  if (colon < 0) return undefined;
  const port = authority.slice(colon + 1);
  if (port.startsWith("0") || Number(port) > MAX_PORT) {
    return `has a port that is not a number from 1 to ${MAX_PORT} written without a leading zero`;
  }
  return undefined;
};

/** Why a web address is refused (page contract, section 3.1), or undefined when it is taken. */
export const linkUrlFault = (url: unknown): string | undefined => {
  if (typeof url !== "string" || url.length === 0 || url.length > L.linkUrlChars) {
    return `must be text of 1 to ${L.linkUrlChars} characters`;
  }
  if (firstCode(url, (code) => code > 0x7f)) {
    return "holds a character outside ASCII: percent-encode it (a host in another script in its xn-- form)";
  }
  if (firstCode(url, isBlankOrControl)) return "holds a blank or a control character";
  if (url.includes("\\")) return "holds a backslash";
  if (!url.startsWith("http://") && !url.startsWith("https://")) {
    return "must start with http:// or https://, with the scheme in lower case";
  }
  if (authorityOf(url).includes("@")) {
    return "holds a user name or a password (an @ before the path), which is never accepted";
  }
  if (!URL_GRAMMAR.test(url)) {
    return "does not follow the grammar: a host of lower-case letters, digits, - and ., an optional port in digits, then an optional path, query and fragment of letters, digits and -._~:/?#[]@!$&'()*+,;=% (percent-encode any other character)";
  }
  return portFault(authorityOf(url));
};

const EXTENSION = /^[A-Za-z0-9]+$/;

// The extension of a file name, in lower case, when it is a plain ASCII one: no other letter ever
// lower-cases into the list (the Kelvin sign into k, for one).
export const linkFileExtension = (name: string): string | undefined => {
  const dot = name.lastIndexOf(".");
  const extension = dot < 0 ? "" : name.slice(dot + 1);
  return EXTENSION.test(extension) ? extension.toLowerCase() : undefined;
};

const listed = (extension: string | undefined): boolean =>
  extension !== undefined && (LINK_EXTENSIONS as readonly string[]).includes(extension);

// What isOneLine sets aside because other fields need them (the joiners and the emoji selector): a
// path's segment takes none of them, since they do not show.
const JOINER_OR_SELECTOR = /\u200c|\u200d|\ufe0f/;

// What does not show though it is no blank or format character the one-line rule sets aside: every
// default-ignorable code point, the Khitan small script filler (U+16FE4, a mark that shows nothing),
// every unassigned code point and noncharacter (`Cn`), every private-use one (`Co`, which shows
// nothing or a font's own glyph), and the letters and symbols that show nothing, which the one-line
// rule keeps in `BLANK`, the one list of them (the braille blank and the object replacement
// character are in it).
const INVISIBLE = /[\u{16fe4}\p{Default_Ignorable_Code_Point}\p{Cn}\p{Co}]/u;

// Any blank of category Zs other than the plain space (U+0020), which a segment may hold inside.
const OTHER_BLANK = /(?!\u0020)\p{Zs}/u;

const segmentFault = (segment: string, at: number): string | undefined => {
  const named = `segment ${at + 1} ("${segment.length > 40 ? `${segment.slice(0, 40)}…` : segment}")`;
  if (segment === "") return `has an empty segment (a // or a / at the end)`;
  if (segment === "." || segment === "..") return `has a "." or ".." segment`;
  if (!isOneLine(segment, L.linkFileChars)) {
    return `${named} is not one line that shows something, with no control, format or invisible character`;
  }
  if (JOINER_OR_SELECTOR.test(segment)) {
    return `${named} holds an invisible character (U+200C, U+200D or U+FE0F), which a path never takes; write an emoji without U+FE0F`;
  }
  if (INVISIBLE.test(segment) || BLANK_ONE.test(segment)) {
    return `${named} holds a character that does not show (for example U+2800, U+FFFC or a default-ignorable one), which a path never takes`;
  }
  if (OTHER_BLANK.test(segment)) {
    return `${named} holds a blank other than the plain space (U+0020), which a path never takes`;
  }
  if (segment.startsWith(" ") || segment.endsWith(" ")) {
    return `${named} starts or ends with a space`;
  }
  return undefined;
};

const isIworkExtension = (extension: string | undefined): boolean =>
  extension !== undefined && (IWORK_EXTENSIONS as readonly string[]).includes(extension);

const isSourceExtension = (extension: string | undefined): boolean =>
  extension !== undefined && (SOURCE_EXTENSIONS as readonly string[]).includes(extension);

// A file that holds what a project keeps out of view or out of reach is no source to read beside:
// the name of a dotfile, a folder whose name starts with a dot (`.git`, `.ssh`, `.claude`,
// `.askstage`), and a lock file under any of the types (`package-lock.json`, `pnpm-lock.yaml`). A
// type of the list does not make a file readable on its own: the name decides (page contract, 3.1;
// threat model T-16).
const LOCK_STEM = /(?:^|[-_.])(?:lock|shrinkwrap)$/i;

// What a file named for a secret holds is no source to read beside the question (threat model T-16):
// a segment whose words, split on `-`, `_`, `.` and a change of case, include one of these, or two
// that run together into `serviceaccount` or `adminsdk`. Compared without case, by whole word, so
// `keyboard.ts` and `tokens.css` pass; `key` and `token` are not on it for that reason.
const SECRET_WORDS = new Set([
  "secret",
  "secrets",
  "credential",
  "credentials",
  "password",
  "passwords",
  "passwd",
  "tfvars",
  "serviceaccount",
  "adminsdk",
]);
const ENV_TYPES = new Set(["json", "jsonc", "yaml", "yml", "toml"]);

const wordsOf = (segment: string): readonly string[] => {
  const words = segment
    .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
    .replace(/([A-Z]+)([A-Z][a-z])/g, "$1 $2")
    .split(/[-_.\s]+/)
    .filter((word) => word !== "")
    .map((word) => word.toLowerCase());
  const pairs = words.slice(1).map((word, at) => `${words[at] ?? ""}${word}`);
  return [...words, ...pairs];
};

const nameFault = (
  segments: readonly string[],
  extension: string | undefined,
  noun: string,
): string | undefined => {
  for (const [at, segment] of segments.entries()) {
    const words = wordsOf(segment);
    if (words.some((word) => SECRET_WORDS.has(word))) {
      return `is ${noun} whose name says it holds a secret (secret, credential, password, passwd, tfvars, service account, admin SDK), which ${noun} never is`;
    }
    if (at === segments.length - 1 && words.includes("env") && ENV_TYPES.has(extension ?? "")) {
      return `is an environment file (env in its name), which holds a project's secrets and which ${noun} never is`;
    }
  }
  return undefined;
};

const sourceFault = (
  segments: readonly string[],
  extension: string | undefined,
  noun = "a source file",
): string | undefined => {
  if (segments.some((segment) => segment.startsWith("."))) {
    return `is ${noun} in a dotfile or in a folder whose name starts with a dot, which ${noun} never is`;
  }
  const last = segments.at(-1) ?? "";
  const stem = last.slice(0, Math.max(last.lastIndexOf("."), 0));
  if (LOCK_STEM.test(stem)) return `is a lock file, which ${noun} never is`;
  return nameFault(segments, extension, noun);
};

/** Why a project file's path is refused, or undefined when it is taken (the grammar only). */
export const linkFileFault = (file: unknown): string | undefined => {
  if (typeof file !== "string" || file.length === 0 || file.length > L.linkFileChars) {
    return `must be text of 1 to ${L.linkFileChars} characters`;
  }
  if (file.startsWith("/")) return "must be relative to the project root: it starts with /";
  if (file.includes("\\")) return "holds a backslash: separate segments with /";
  const segments = file.split("/");
  for (const [at, segment] of segments.entries()) {
    const fault = segmentFault(segment, at);
    if (fault !== undefined) return fault;
  }
  const extension = linkFileExtension(segments.at(-1) ?? "");
  if (!listed(extension)) {
    return `must end in one of ${LINK_EXTENSIONS.join(", ")} (any case)`;
  }
  if (isSourceExtension(extension)) return sourceFault(segments, extension);
  // `key` is Keynote's and a private key's: an iWork document is held to the same names as a source file.
  return isIworkExtension(extension)
    ? sourceFault(segments, extension, "an iWork document")
    : undefined;
};

/** The segments of a project file's path, or undefined when the path is refused. */
export const linkFileSegments = (file: unknown): readonly string[] | undefined =>
  linkFileFault(file) === undefined ? (file as string).split("/") : undefined;

/**
 * What a link opens, from its target: a `url` is a web page, a Markdown file and a source file read
 * here (a source file never opens in an application), any other file is a document.
 */
export const linkKind = (link: {
  readonly name?: string;
  readonly url?: string;
  readonly file?: string;
}): LinkKind => {
  if (link.url !== undefined) return "web";
  const extension = linkFileExtension((link.file ?? "").split("/").at(-1) ?? "");
  if ((MARKDOWN_EXTENSIONS as readonly string[]).includes(extension ?? "")) return "markdown";
  return isSourceExtension(extension) ? "source" : "document";
};

/** Whether the shell reads a link of this kind in its own view: a Markdown file or a source file. */
export const kindReadsHere = (kind: LinkKind): boolean => kind === "markdown" || kind === "source";

/** Whether a link of this kind is a source file: read beside only, never handed to the opener. */
export const kindIsSource = (kind: LinkKind): boolean => kind === "source";

const FIELDS = new Set(["name", "url", "file"]);

/**
 * The first rule a link breaks, or undefined when it keeps them all: only `name`, `url` and `file`;
 * a one-line name; exactly one of `url` and `file`; and the grammar of the one that is given.
 */
export const checkLink = (link: unknown): LinkFault | undefined => {
  if (typeof link !== "object" || link === null || Array.isArray(link)) {
    return { field: "link", reason: "must be an object {name, url or file}" };
  }
  const record = link as Readonly<Record<string, unknown>>;
  for (const field of Object.keys(record)) {
    if (!FIELDS.has(field)) {
      return { field, reason: `is an unknown field: a link takes only name, url and file` };
    }
  }
  if (!isOneLine(record.name, L.linkNameChars)) {
    return {
      field: "name",
      reason: `must be one line of 1 to ${L.linkNameChars} characters that shows something, with no control, format or invisible character`,
    };
  }
  const hasUrl = record.url !== undefined;
  const hasFile = record.file !== undefined;
  if (hasUrl && hasFile) {
    return { field: "link", reason: "has both a url and a file: give exactly one target" };
  }
  if (!hasUrl && !hasFile) {
    return { field: "link", reason: "has neither a url nor a file: give exactly one target" };
  }
  const fault = hasUrl ? linkUrlFault(record.url) : linkFileFault(record.file);
  return fault === undefined ? undefined : { field: hasUrl ? "url" : "file", reason: fault };
};
