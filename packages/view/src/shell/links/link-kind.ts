// What a link is, from its target alone (Issue #196; page contract, 3.1; DESIGN.md, "Citation"): the
// service a web address belongs to, its type and its number, or the language or format of a file, with
// the parts a tooltip shows. Pure: no document, no network and no look-up; the agent's label never
// comes in, so it cannot make a link say what it is not.
//
// A web address is read only when `webAddressOf` took it, and its host is the one the browser reads
// (`hostWritten`, the text the control is made from). It names a service when the host is exactly the
// service's: `github.com.example.org`, `evilgithub.com` and `github.com:8443` are not GitHub, and a
// host in capitals is refused by the contract's grammar before it gets here. A wildcard host
// (`*.atlassian.net`) is one label of letters, digits and hyphens, no more. The path decides the type;
// a known host with a path the rules do not know keeps its mark and has no type word, and a path that
// is empty-segmented or written otherwise than the rules say is no type. Self-hosted instances are no
// service: they are the globe.

import {
  type BoardLink,
  kindReadsHere,
  type LinkLines,
  linkFileExtension,
} from "@askstage/contract";
import type { LinkMark } from "../icon.ts";
import { hostWritten, webAddressOf } from "./web-control.ts";

/** A part of the tooltip: its key, then its value, a text the link wrote. */
export type Part = readonly [key: string, value: string];

/** Where a link opens: a new tab, the system's application, or the shell's own view. */
export type Opens = "tab" | "app" | "here";

/** For a link read here, which part of the file the citation names. */
export type OpensAt = "section" | "line" | "lines" | "whole";

export type LinkIdentity = {
  /** The mark drawn before the label: none for a file of the project that is not Markdown. */
  readonly mark: LinkMark | undefined;
  /** The type word, in capitals as the shell sets it, or none. */
  readonly word: string | undefined;
  /** The title of the tooltip: "GitHub pull request #232". */
  readonly title: string;
  /** The parts under the title, the whole target last. */
  readonly parts: readonly Part[];
  readonly opens: Opens;
  readonly at?: OpensAt;
};

/** What the citation names beyond the file: a heading's anchor or lines. */
export type CitedPart = { readonly anchor?: string; readonly lines?: LinkLines };

type Hit = {
  readonly mark: LinkMark;
  readonly word?: string;
  readonly title: string;
  readonly parts?: readonly Part[];
};

type Address = {
  readonly host: string;
  readonly segments: readonly string[];
  readonly query: string;
};

const NAME = /^[A-Za-z0-9._-]+$/;
const NUMBER = /^[1-9]\d*$/;
const SHA = /^[0-9a-f]{7,40}$/;
const LABEL = /^[a-z0-9-]+$/;
const ISSUE_KEY = /^[A-Z][A-Z0-9_]*-[1-9]\d*$/;
const LINEAR_KEY = /^[A-Za-z][A-Za-z0-9]*-[1-9]\d*$/;
const SPACE = /^[A-Za-z0-9~_-]+$/;
const DOCUMENT_ID = /^[A-Za-z0-9_-]+$/;

const isName = (text: string | undefined): text is string => text !== undefined && NAME.test(text);
const isNumber = (text: string | undefined): text is string =>
  text !== undefined && NUMBER.test(text);
const isSha = (text: string | undefined): text is string => text !== undefined && SHA.test(text);

// A host written as one label of letters, digits and hyphens in front of `suffix`: no dot of its own.
const labelOf = (host: string, suffix: string): string | undefined => {
  if (!host.endsWith(suffix)) return undefined;
  const label = host.slice(0, host.length - suffix.length);
  return LABEL.test(label) ? label : undefined;
};

const queryValue = (query: string, key: string): string | undefined => {
  for (const pair of query.split("&")) {
    const equals = pair.indexOf("=");
    if (equals > 0 && pair.slice(0, equals) === key) return pair.slice(equals + 1);
  }
  return undefined;
};

/** The host, the path's segments and the query of an address `webAddressOf` took, or none. */
const addressOf = (address: string): Address | undefined => {
  if (!webAddressOf(address).ok) return undefined;
  const host = hostWritten(address);
  // A port, even the scheme's own, is no exact host of a service.
  if (host.includes(":")) return undefined;
  const rest = address.slice(address.indexOf("://") + 3 + host.length);
  const fragment = rest.indexOf("#");
  const cut = fragment < 0 ? rest : rest.slice(0, fragment);
  const mark = cut.indexOf("?");
  const path = mark < 0 ? cut : cut.slice(0, mark);
  const query = mark < 0 ? "" : cut.slice(mark + 1);
  // The path the browser opens, after it drops `.` and `..` segments, written or encoded: when it is
  // not the path as written, the address says nothing of what it names beyond its host (threat
  // model, T-16), so no type word, number or repository is read from it.
  if (new URL(address).pathname !== (path === "" ? "/" : path)) {
    return { host, segments: [], query: "" };
  }
  const segments = path === "" || path === "/" ? [] : path.slice(1).split("/");
  if (segments.at(-1) === "") segments.pop();
  return { host, segments, query };
};

// ---- Source hosting ----

const github = ({ host, segments }: Address): Hit | undefined => {
  if (host !== "github.com") return undefined;
  const [owner, repo, section, first, second] = segments;
  const known = { mark: "github" as const, title: "GitHub" };
  if (!isName(owner) || !isName(repo)) return known;
  const parts: Part[] = [["Repository", `${owner}/${repo}`]];
  const hit = (word: string, title: string): Hit => ({ mark: "github", word, title, parts });
  if (section === "pull" && isNumber(first)) return hit("PR", `GitHub pull request #${first}`);
  if (section === "issues" && isNumber(first)) return hit("ISSUE", `GitHub issue #${first}`);
  if (section === "commit" && isSha(first))
    return hit("COMMIT", `GitHub commit ${first.slice(0, 7)}`);
  if (section === "discussions" && isNumber(first)) {
    return hit("DISCUSSION", `GitHub discussion #${first}`);
  }
  if (section === "releases" && first === "tag" && isName(second)) {
    return hit("RELEASE", `GitHub release ${second}`);
  }
  if (section === "actions" && first === "runs" && isNumber(second)) {
    return hit("RUN", `GitHub workflow run #${second}`);
  }
  if (section === "blob" && isName(first) && segments.length > 4) return hit("FILE", "GitHub file");
  return { ...known, parts };
};

const gitlab = ({ host, segments }: Address): Hit | undefined => {
  if (host !== "gitlab.com") return undefined;
  const known = { mark: "gitlab" as const, title: "GitLab" };
  const dash = segments.indexOf("-");
  const group = segments[0] === "groups";
  const path = segments.slice(group ? 1 : 0, dash);
  if (dash < 0 || path.length < (group ? 1 : 2) || !path.every(isName)) return known;
  const [section, first, second] = segments.slice(dash + 1);
  const parts: Part[] = [[group ? "Group" : "Project", path.join("/")]];
  const hit = (word: string, title: string): Hit => ({ mark: "gitlab", word, title, parts });
  if (group) {
    return section === "epics" && isNumber(first) ? hit("EPIC", `GitLab epic &${first}`) : known;
  }
  if (section === "merge_requests" && isNumber(first)) {
    return hit("MR", `GitLab merge request !${first}`);
  }
  if (section === "issues" && isNumber(first)) return hit("ISSUE", `GitLab issue #${first}`);
  if (section === "commit" && isSha(first))
    return hit("COMMIT", `GitLab commit ${first.slice(0, 7)}`);
  if (section === "pipelines" && isNumber(first))
    return hit("PIPELINE", `GitLab pipeline #${first}`);
  if (section === "blob" && first !== undefined && second !== undefined) {
    return hit("FILE", "GitLab file");
  }
  return { ...known, parts };
};

const bitbucket = ({ host, segments }: Address): Hit | undefined => {
  if (host !== "bitbucket.org") return undefined;
  const [workspace, repo, section, first] = segments;
  const known = { mark: "bitbucket" as const, title: "Bitbucket" };
  if (!isName(workspace) || !isName(repo)) return known;
  const parts: Part[] = [["Repository", `${workspace}/${repo}`]];
  const hit = (word: string, title: string): Hit => ({ mark: "bitbucket", word, title, parts });
  if (section === "pull-requests" && isNumber(first)) {
    return hit("PR", `Bitbucket pull request #${first}`);
  }
  if (section === "issues" && isNumber(first)) return hit("ISSUE", `Bitbucket issue #${first}`);
  if (section === "commits" && isSha(first)) {
    return hit("COMMIT", `Bitbucket commit ${first.slice(0, 7)}`);
  }
  return { ...known, parts };
};

// ---- Work tracking and documents of a company ----

const atlassian = ({ host, segments }: Address): Hit | undefined => {
  const site = labelOf(host, ".atlassian.net");
  if (site === undefined) return undefined;
  const siteParts: Part[] = [["Site", host]];
  const [section, first, second, third] = segments;
  if (section === "browse" && first !== undefined && ISSUE_KEY.test(first)) {
    const project = first.slice(0, first.lastIndexOf("-"));
    return {
      mark: "jira",
      word: "JIRA",
      title: `Jira issue ${first}`,
      parts: [...siteParts, ["Project", project]],
    };
  }
  if (section === "jira") return { mark: "jira", title: "Jira", parts: siteParts };
  if (section !== "wiki") return undefined;
  const page = (space: string | undefined): Hit => ({
    mark: "confluence",
    word: "PAGE",
    title: "Confluence page",
    parts: space === undefined ? siteParts : [...siteParts, ["Space", space]],
  });
  if (first === "spaces" && second !== undefined && SPACE.test(second)) {
    return third === "pages" && isNumber(segments[4])
      ? page(second)
      : { mark: "confluence", title: "Confluence", parts: [...siteParts, ["Space", second]] };
  }
  if (first === "x" && second !== undefined && DOCUMENT_ID.test(second)) return page(undefined);
  if (first === "display" && second !== undefined && SPACE.test(second) && third !== undefined) {
    return page(second);
  }
  return { mark: "confluence", title: "Confluence", parts: siteParts };
};

const azure = ({ host, segments, query }: Address): Hit | undefined => {
  const legacy = labelOf(host, ".visualstudio.com");
  if (host !== "dev.azure.com" && legacy === undefined) return undefined;
  const known = { mark: "devops" as const, title: "Azure DevOps" };
  const scope = host === "dev.azure.com" ? segments.slice(0, 1) : [];
  const organization = legacy ?? scope[0];
  const tail = segments.slice(scope.length);
  const at = tail.findIndex((segment) => segment.startsWith("_"));
  if (!isName(organization) || at < 0) return known;
  const project = at > 0 ? tail[0] : undefined;
  const parts: Part[] = [["Organization", organization]];
  if (project !== undefined) parts.push(["Project", project]);
  const [section, first, second, third] = tail.slice(at);
  const hit = (word: string, title: string, more: readonly Part[] = []): Hit => ({
    mark: "devops",
    word,
    title,
    parts: [...parts, ...more],
  });
  if (section === "_git" && first !== undefined && first !== "") {
    const repo: Part = ["Repository", first];
    if (second === "pullrequest" && isNumber(third)) {
      return hit("PR", `Azure DevOps pull request #${third}`, [repo]);
    }
    if (second === "commit" && isSha(third)) {
      return hit("COMMIT", `Azure DevOps commit ${third.slice(0, 7)}`, [repo]);
    }
    if (queryValue(query, "path") !== undefined) return hit("FILE", "Azure DevOps file", [repo]);
    return { ...known, parts: [...parts, repo] };
  }
  if (section === "_workitems" && first === "edit" && isNumber(second)) {
    return hit("WORK ITEM", `Azure DevOps work item ${second}`);
  }
  const build = queryValue(query, "buildId");
  if (section === "_build" && first === "results" && build !== undefined && NUMBER.test(build)) {
    return hit("BUILD", `Azure DevOps build ${build}`);
  }
  return { ...known, parts };
};

const linear = ({ host, segments }: Address): Hit | undefined => {
  if (host !== "linear.app") return undefined;
  const [workspace, section, first] = segments;
  const known = { mark: "linear" as const, title: "Linear" };
  if (!isName(workspace)) return known;
  const parts: Part[] = [["Workspace", workspace]];
  if (section === "issue" && first !== undefined && LINEAR_KEY.test(first)) {
    return { mark: "linear", word: "ISSUE", title: `Linear issue ${first}`, parts };
  }
  if (section === "project" && isName(first)) {
    return { mark: "linear", word: "PROJECT", title: `Linear project ${first}`, parts };
  }
  return { ...known, parts };
};

// ---- Online documents ----

const GOOGLE = {
  document: { mark: "googledocs", word: "DOC", title: "Google Docs" },
  spreadsheets: { mark: "googlesheets", word: "SHEET", title: "Google Sheets" },
  presentation: { mark: "googleslides", word: "SLIDES", title: "Google Slides" },
} as const;

const google = ({ host, segments }: Address): Hit | undefined => {
  if (host !== "docs.google.com") return undefined;
  const [section, ...rest] = segments;
  if (section !== "document" && section !== "spreadsheets" && section !== "presentation") {
    return undefined;
  }
  const { mark, word, title } = GOOGLE[section];
  const parts: Part[] = [["Site", host]];
  // A signed-in account's path may sit in front of the document: /u/0/d/<id>.
  const [d, id] = rest[0] === "u" && /^\d+$/.test(rest[1] ?? "") ? rest.slice(2) : rest;
  const named = d === "d" && id !== undefined && DOCUMENT_ID.test(id);
  return named ? { mark, word, title, parts } : { mark, title, parts };
};

const MICROSOFT_TYPES = {
  ":w:": { word: "DOC", title: "Word on Microsoft 365" },
  ":x:": { word: "SHEET", title: "Excel on Microsoft 365" },
  ":p:": { word: "SLIDES", title: "PowerPoint on Microsoft 365" },
} as const;

const APPS = {
  Word: MICROSOFT_TYPES[":w:"],
  Excel: MICROSOFT_TYPES[":x:"],
  PowerPoint: MICROSOFT_TYPES[":p:"],
} as const;

const microsoft = ({ host, segments, query }: Address): Hit | undefined => {
  const parts: Part[] = [["Site", host]];
  if (labelOf(host, ".sharepoint.com") !== undefined) {
    const kind = segments[0];
    if (kind === ":w:" || kind === ":x:" || kind === ":p:") {
      return { mark: "office", ...MICROSOFT_TYPES[kind], parts };
    }
    return { mark: "office", title: "SharePoint", parts };
  }
  if (host !== "onedrive.live.com") return undefined;
  const app = queryValue(query, "app");
  if (app === "Word" || app === "Excel" || app === "PowerPoint") {
    return { mark: "office", ...APPS[app], parts };
  }
  return { mark: "office", title: "OneDrive", parts };
};

const ICLOUD = {
  numbers: { word: "SHEET", title: "Numbers on iCloud" },
  pages: { word: "DOC", title: "Pages on iCloud" },
  keynote: { word: "SLIDES", title: "Keynote on iCloud" },
} as const;

const icloud = ({ host, segments }: Address): Hit | undefined => {
  if (host !== "www.icloud.com") return undefined;
  const section = segments[0];
  if (section !== "numbers" && section !== "pages" && section !== "keynote") return undefined;
  return { mark: "icloud", ...ICLOUD[section], parts: [["Site", host]] };
};

const SERVICES = [
  github,
  gitlab,
  bitbucket,
  atlassian,
  azure,
  linear,
  google,
  microsoft,
  icloud,
] as const;

const identifyWeb = (url: string): LinkIdentity => {
  const address = addressOf(url);
  const hit =
    address === undefined ? undefined : SERVICES.map((read) => read(address)).find(Boolean);
  if (hit !== undefined) {
    return {
      mark: hit.mark,
      word: hit.word,
      title: hit.title,
      parts: [...(hit.parts ?? []), ["Address", url]],
      opens: "tab",
    };
  }
  const site = webAddressOf(url).ok ? hostWritten(url) : undefined;
  return {
    mark: "globe",
    word: undefined,
    title: "Web page",
    parts: [...(site === undefined ? [] : ([["Site", site]] as const)), ["Address", url]],
    opens: "tab",
  };
};

// ---- Files of the project ----

type FileType = { readonly word: string; readonly title: string };

const type = (word: string, title: string): FileType => ({ word, title });
const TS = type("TS", "TypeScript");
const JS = type("JS", "JavaScript");
const SH = type("SH", "Shell script");
const C = type("C", "C");
const CPP = type("C++", "C++");
const JPG = type("JPG", "Picture (JPG)");

/** A file's type by its extension in lower case: the language of a source file, the format of a document. */
const FILE_TYPES: Readonly<Record<string, FileType>> = {
  ts: TS,
  tsx: TS,
  js: JS,
  jsx: JS,
  mjs: JS,
  cjs: JS,
  json: type("JSON", "JSON"),
  jsonc: type("JSON", "JSON"),
  yaml: type("YAML", "YAML"),
  yml: type("YAML", "YAML"),
  toml: type("TOML", "TOML"),
  css: type("CSS", "CSS"),
  scss: type("SCSS", "SCSS"),
  html: type("HTML", "HTML"),
  xml: type("XML", "XML"),
  sh: SH,
  bash: SH,
  zsh: SH,
  py: type("PY", "Python"),
  rb: type("RB", "Ruby"),
  go: type("GO", "Go"),
  rs: type("RS", "Rust"),
  java: type("JAVA", "Java"),
  kt: type("KT", "Kotlin"),
  swift: type("SWIFT", "Swift"),
  c: C,
  h: type("C", "C or C++ header"),
  cpp: CPP,
  hpp: type("C++", "C++ header"),
  cs: type("C#", "C#"),
  sql: type("SQL", "SQL"),
  xlsx: type("XLSX", "Excel workbook (XLSX)"),
  docx: type("DOCX", "Word document (DOCX)"),
  pptx: type("PPTX", "PowerPoint presentation (PPTX)"),
  numbers: type("NUMBERS", "Numbers spreadsheet (NUMBERS)"),
  pages: type("PAGES", "Pages document (PAGES)"),
  key: type("KEY", "Keynote presentation (KEY)"),
  ods: type("ODS", "OpenDocument spreadsheet (ODS)"),
  odt: type("ODT", "OpenDocument text (ODT)"),
  odp: type("ODP", "OpenDocument presentation (ODP)"),
  pdf: type("PDF", "PDF"),
  csv: type("CSV", "CSV"),
  tsv: type("TSV", "TSV"),
  txt: type("TXT", "Text file (TXT)"),
  png: type("PNG", "Picture (PNG)"),
  jpg: JPG,
  jpeg: JPG,
  gif: type("GIF", "Picture (GIF)"),
  webp: type("WEBP", "Picture (WEBP)"),
};

const linesWords = (lines: LinkLines): Part =>
  lines.from === lines.to
    ? ["Line", String(lines.from)]
    : ["Lines", `${lines.from} to ${lines.to}`];

const opensAt = (cited: CitedPart): OpensAt => {
  if (cited.anchor !== undefined) return "section";
  if (cited.lines === undefined) return "whole";
  return cited.lines.from === cited.lines.to ? "line" : "lines";
};

const identifyFile = (link: BoardLink, file: string, cited: CitedPart): LinkIdentity => {
  const extension = linkFileExtension(file.split("/").at(-1) ?? "") ?? "";
  const parts: Part[] = [["Path", file]];
  if (kindReadsHere(link.kind)) {
    if (cited.anchor !== undefined) parts.push(["Section", cited.anchor]);
    else if (cited.lines !== undefined) parts.push(linesWords(cited.lines));
    const base = { parts, opens: "here", at: opensAt(cited) } as const;
    if (link.kind === "markdown")
      return { mark: "markdown", word: undefined, title: "Markdown", ...base };
    const known = FILE_TYPES[extension];
    return { mark: undefined, word: known?.word, title: known?.title ?? "Source file", ...base };
  }
  const known = FILE_TYPES[extension];
  return {
    mark: undefined,
    word: known?.word,
    title: known?.title ?? "Document",
    parts,
    opens: "app",
  };
};

/**
 * What `link` is, from its target: its mark, its type word, and the title and parts of its tooltip.
 * `cited` is the heading or the lines a citation names, which the link itself does not hold.
 */
export const identifyLink = (link: BoardLink, cited: CitedPart = {}): LinkIdentity =>
  link.url !== undefined ? identifyWeb(link.url) : identifyFile(link, link.file ?? "", cited);
