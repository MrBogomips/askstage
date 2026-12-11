import { describe, expect, test } from "bun:test";
import { type BoardLink, LINK_EXTENSIONS, linkKind } from "@askstage/contract";
import { identifyLink } from "../src/shell/links/link-kind.ts";

// What a link is, from its target alone (Issue #196; page contract, 3.1): the host is matched
// exactly, the path decides the type, the file's extension its language or format, and the agent's
// label never comes in. A mistake here puts a service's mark on an address that is another's.

const web = (url: string): BoardLink => ({ key: 1, name: "n", kind: "web", url });
const file = (path: string): BoardLink => ({
  key: 1,
  name: "n",
  kind: linkKind({ file: path }),
  file: path,
});
const read = (url: string) => {
  const found = identifyLink(web(url));
  return { mark: found.mark, word: found.word, title: found.title };
};

describe("a web address names a service by its exact host", () => {
  const PULL = "/acme/notify-service/pull/232";

  test("github.com is GitHub; no other host, port, user name or case is", () => {
    expect(read(`https://github.com${PULL}`)).toEqual({
      mark: "github",
      word: "PR",
      title: "GitHub pull request #232",
    });
    expect(read(`http://github.com${PULL}`).mark).toBe("github");
    for (const url of [
      `https://github.com.example.org${PULL}`,
      `https://github.com.evil.io${PULL}`,
      `https://evilgithub.com${PULL}`,
      `https://github.company.com${PULL}`,
      `https://www.github.com${PULL}`,
      `https://gist.github.com${PULL}`,
      `https://github.com@evil.io${PULL}`,
      `https://github.com:pass@evil.io${PULL}`,
      `https://evil.io@github.com${PULL}`,
      `https://GITHUB.COM${PULL}`,
      `https://github.com.${PULL.slice(1)}`,
      `https://github.com:8443${PULL}`,
      `https://github.com:443${PULL}`,
      `https://github.com:80${PULL}`,
      `https://github.com\\@evil.io${PULL}`,
    ]) {
      expect({ url, ...read(url) }).toEqual({
        url,
        mark: "globe",
        word: undefined,
        title: "Web page",
      });
    }
  });

  test("a wildcard host is one label in front of the suffix: no bare suffix, no deeper name, no look-alike", () => {
    const BROWSE = "/browse/NOTIF-17";
    expect(read(`https://acme.atlassian.net${BROWSE}`).mark).toBe("jira");
    expect(read(`https://acme-co.atlassian.net${BROWSE}`).mark).toBe("jira");
    for (const url of [
      `https://atlassian.net${BROWSE}`,
      `https://a.b.atlassian.net${BROWSE}`,
      `https://evilatlassian.net${BROWSE}`,
      `https://acme.atlassian.net.evil.io${BROWSE}`,
      `https://.atlassian.net${BROWSE}`,
      `https://acme.atlassian.com${BROWSE}`,
    ]) {
      expect({ url, mark: read(url).mark }).toEqual({ url, mark: "globe" });
    }
    expect(read("https://acme.sharepoint.com/:w:/r/sites/legal/x.docx").mark).toBe("office");
    expect(read("https://sharepoint.com/:w:/r/x").mark).toBe("globe");
    expect(read("https://a.b.sharepoint.com/:w:/r/x").mark).toBe("globe");
    expect(read("https://evilsharepoint.com/:w:/r/x").mark).toBe("globe");
    expect(read("https://org.visualstudio.com/Proj/_workitems/edit/5").word).toBe("WORK ITEM");
    expect(read("https://visualstudio.com/Proj/_workitems/edit/5").mark).toBe("globe");
    expect(read("https://a.org.visualstudio.com/Proj/_workitems/edit/5").mark).toBe("globe");
  });

  test("an address that breaks the contract's grammar is the globe, whatever it says", () => {
    for (const url of [
      "https://github.com/a/b/pull/1 ",
      "ftp://github.com/a/b/pull/1",
      "https://github.com/a/b/pull/1\u0000",
      "https://github.com/ä/b/pull/1",
      "not an address",
      "",
    ]) {
      expect(read(url).mark).toBe("globe");
    }
  });

  test("any other address keeps the globe and no word, with its site and the whole address", () => {
    const found = identifyLink(web("https://example.org/guide?a=1#top"));
    expect(found).toMatchObject({
      mark: "globe",
      word: undefined,
      title: "Web page",
      opens: "tab",
    });
    expect(found.parts).toEqual([
      ["Site", "example.org"],
      ["Address", "https://example.org/guide?a=1#top"],
    ]);
  });
});

describe("the path decides the type", () => {
  const cases: [string, string, string | undefined, string][] = [
    // GitHub
    ["https://github.com/acme/app/pull/232", "github", "PR", "GitHub pull request #232"],
    ["https://github.com/acme/app/pull/232/files", "github", "PR", "GitHub pull request #232"],
    [
      "https://github.com/acme/app/pull/232?diff=split#r1",
      "github",
      "PR",
      "GitHub pull request #232",
    ],
    ["https://github.com/acme/app/pull/232/", "github", "PR", "GitHub pull request #232"],
    ["https://github.com/acme/app/issues/60", "github", "ISSUE", "GitHub issue #60"],
    ["https://github.com/acme/app/commit/0123abc", "github", "COMMIT", "GitHub commit 0123abc"],
    ["https://github.com/acme/app/discussions/3", "github", "DISCUSSION", "GitHub discussion #3"],
    [
      "https://github.com/acme/app/releases/tag/v1.2.0",
      "github",
      "RELEASE",
      "GitHub release v1.2.0",
    ],
    [
      "https://github.com/acme/app/actions/runs/998877",
      "github",
      "RUN",
      "GitHub workflow run #998877",
    ],
    ["https://github.com/acme/app/blob/main/src/a.ts", "github", "FILE", "GitHub file"],
    // GitHub, a known host with a path the rules do not know: the mark, no word
    ["https://github.com/pricing", "github", undefined, "GitHub"],
    ["https://github.com/acme/app", "github", undefined, "GitHub"],
    ["https://github.com/acme/app/pull/abc", "github", undefined, "GitHub"],
    ["https://github.com/acme/app/pull/0", "github", undefined, "GitHub"],
    ["https://github.com/acme/app/pull/01", "github", undefined, "GitHub"],
    ["https://github.com/acme/app/commit/xyz", "github", undefined, "GitHub"],
    ["https://github.com/acme//pull/1", "github", undefined, "GitHub"],
    ["https://github.com/", "github", undefined, "GitHub"],
    // GitLab
    ["https://gitlab.com/acme/web/-/merge_requests/41", "gitlab", "MR", "GitLab merge request !41"],
    [
      "https://gitlab.com/acme/team/web/-/merge_requests/41",
      "gitlab",
      "MR",
      "GitLab merge request !41",
    ],
    ["https://gitlab.com/acme/web/-/issues/9", "gitlab", "ISSUE", "GitLab issue #9"],
    ["https://gitlab.com/acme/web/-/commit/abcdef1", "gitlab", "COMMIT", "GitLab commit abcdef1"],
    ["https://gitlab.com/acme/web/-/pipelines/55", "gitlab", "PIPELINE", "GitLab pipeline #55"],
    ["https://gitlab.com/groups/acme/-/epics/4", "gitlab", "EPIC", "GitLab epic &4"],
    ["https://gitlab.com/acme/web/-/blob/main/a.rb", "gitlab", "FILE", "GitLab file"],
    ["https://gitlab.com/acme/web/-/merge_requests/new", "gitlab", undefined, "GitLab"],
    ["https://gitlab.com/acme/web/merge_requests/41", "gitlab", undefined, "GitLab"],
    // Jira and Confluence
    ["https://acme.atlassian.net/browse/NOTIF-17", "jira", "JIRA", "Jira issue NOTIF-17"],
    ["https://acme.atlassian.net/browse/notif-17", "globe", undefined, "Web page"],
    ["https://acme.atlassian.net/browse/NOTIF-0", "globe", undefined, "Web page"],
    ["https://acme.atlassian.net/jira/software/projects/N/boards/1", "jira", undefined, "Jira"],
    [
      "https://acme.atlassian.net/wiki/spaces/NOT/pages/123/Retry",
      "confluence",
      "PAGE",
      "Confluence page",
    ],
    ["https://acme.atlassian.net/wiki/x/AbC", "confluence", "PAGE", "Confluence page"],
    ["https://acme.atlassian.net/wiki/display/NOT/Retry", "confluence", "PAGE", "Confluence page"],
    ["https://acme.atlassian.net/wiki/spaces/NOT/overview", "confluence", undefined, "Confluence"],
    ["https://acme.atlassian.net/wiki", "confluence", undefined, "Confluence"],
    ["https://acme.atlassian.net/other", "globe", undefined, "Web page"],
    // Azure DevOps
    [
      "https://dev.azure.com/acme/Notify/_git/api/pullrequest/12",
      "devops",
      "PR",
      "Azure DevOps pull request #12",
    ],
    [
      "https://dev.azure.com/acme/Notify/_workitems/edit/1305",
      "devops",
      "WORK ITEM",
      "Azure DevOps work item 1305",
    ],
    [
      "https://dev.azure.com/acme/Notify/_build/results?buildId=77&view=logs",
      "devops",
      "BUILD",
      "Azure DevOps build 77",
    ],
    [
      "https://dev.azure.com/acme/Notify/_git/api/commit/abcdef12",
      "devops",
      "COMMIT",
      "Azure DevOps commit abcdef1",
    ],
    [
      "https://dev.azure.com/acme/Notify/_git/api?path=/src/a.cs",
      "devops",
      "FILE",
      "Azure DevOps file",
    ],
    [
      "https://dev.azure.com/acme/Notify/_build/results?buildId=x",
      "devops",
      undefined,
      "Azure DevOps",
    ],
    ["https://dev.azure.com/acme", "devops", undefined, "Azure DevOps"],
    [
      "https://org.visualstudio.com/Notify/_git/api/pullrequest/3",
      "devops",
      "PR",
      "Azure DevOps pull request #3",
    ],
    // Bitbucket
    [
      "https://bitbucket.org/acme/infra/pull-requests/7",
      "bitbucket",
      "PR",
      "Bitbucket pull request #7",
    ],
    ["https://bitbucket.org/acme/infra/issues/2", "bitbucket", "ISSUE", "Bitbucket issue #2"],
    [
      "https://bitbucket.org/acme/infra/commits/abcdef1234",
      "bitbucket",
      "COMMIT",
      "Bitbucket commit abcdef1",
    ],
    ["https://bitbucket.org/acme/infra/src/main", "bitbucket", undefined, "Bitbucket"],
    // Linear
    ["https://linear.app/acme/issue/ENG-12/retry-policy", "linear", "ISSUE", "Linear issue ENG-12"],
    [
      "https://linear.app/acme/project/launch-1a2b",
      "linear",
      "PROJECT",
      "Linear project launch-1a2b",
    ],
    ["https://linear.app/acme/issue/ENG", "linear", undefined, "Linear"],
    // Google
    ["https://docs.google.com/document/d/1AbC_d-e/edit", "googledocs", "DOC", "Google Docs"],
    [
      "https://docs.google.com/spreadsheets/d/1AbC/edit#gid=0",
      "googlesheets",
      "SHEET",
      "Google Sheets",
    ],
    ["https://docs.google.com/presentation/d/1AbC/edit", "googleslides", "SLIDES", "Google Slides"],
    ["https://docs.google.com/document/u/0/d/1AbC/edit", "googledocs", "DOC", "Google Docs"],
    ["https://docs.google.com/document/create", "googledocs", undefined, "Google Docs"],
    ["https://docs.google.com/forms/d/1AbC/edit", "globe", undefined, "Web page"],
    ["https://drive.google.com/document/d/1AbC", "globe", undefined, "Web page"],
    // Microsoft 365
    [
      "https://acme.sharepoint.com/:w:/r/sites/legal/x.docx",
      "office",
      "DOC",
      "Word on Microsoft 365",
    ],
    [
      "https://acme.sharepoint.com/:x:/r/sites/legal/x.xlsx",
      "office",
      "SHEET",
      "Excel on Microsoft 365",
    ],
    [
      "https://acme.sharepoint.com/:p:/r/sites/legal/x.pptx",
      "office",
      "SLIDES",
      "PowerPoint on Microsoft 365",
    ],
    ["https://acme.sharepoint.com/sites/legal", "office", undefined, "SharePoint"],
    ["https://onedrive.live.com/edit?resid=A1&app=Word", "office", "DOC", "Word on Microsoft 365"],
    [
      "https://onedrive.live.com/edit?resid=A1&app=Excel",
      "office",
      "SHEET",
      "Excel on Microsoft 365",
    ],
    [
      "https://onedrive.live.com/edit?resid=A1&app=PowerPoint",
      "office",
      "SLIDES",
      "PowerPoint on Microsoft 365",
    ],
    ["https://onedrive.live.com/?id=root", "office", undefined, "OneDrive"],
    // iCloud
    ["https://www.icloud.com/numbers/0aB/Budget", "icloud", "SHEET", "Numbers on iCloud"],
    ["https://www.icloud.com/pages/0aB/Memo", "icloud", "DOC", "Pages on iCloud"],
    ["https://www.icloud.com/keynote/0aB/Deck", "icloud", "SLIDES", "Keynote on iCloud"],
    ["https://www.icloud.com/mail", "globe", undefined, "Web page"],
    ["https://icloud.com/numbers/0aB", "globe", undefined, "Web page"],
  ];

  test.each(cases)("%s", (url, mark, word, title) => {
    expect(read(url)).toEqual({ mark: mark as never, word, title });
  });

  test("the parts name where the link lives, then the whole address last", () => {
    const parts = (url: string) => identifyLink(web(url)).parts;
    expect(parts("https://github.com/acme/app/pull/232")).toEqual([
      ["Repository", "acme/app"],
      ["Address", "https://github.com/acme/app/pull/232"],
    ]);
    expect(parts("https://gitlab.com/acme/team/web/-/issues/9")).toEqual([
      ["Project", "acme/team/web"],
      ["Address", "https://gitlab.com/acme/team/web/-/issues/9"],
    ]);
    expect(parts("https://acme.atlassian.net/browse/NOTIF-17")).toEqual([
      ["Site", "acme.atlassian.net"],
      ["Project", "NOTIF"],
      ["Address", "https://acme.atlassian.net/browse/NOTIF-17"],
    ]);
    expect(parts("https://acme.atlassian.net/wiki/spaces/NOT/pages/123")).toEqual([
      ["Site", "acme.atlassian.net"],
      ["Space", "NOT"],
      ["Address", "https://acme.atlassian.net/wiki/spaces/NOT/pages/123"],
    ]);
    expect(parts("https://dev.azure.com/acme/Notify/_workitems/edit/1305")).toEqual([
      ["Organization", "acme"],
      ["Project", "Notify"],
      ["Address", "https://dev.azure.com/acme/Notify/_workitems/edit/1305"],
    ]);
    expect(parts("https://linear.app/acme/issue/ENG-12")).toEqual([
      ["Workspace", "acme"],
      ["Address", "https://linear.app/acme/issue/ENG-12"],
    ]);
  });
});

describe("a file of the project", () => {
  const WORDS: [string, string][] = [
    ["a.ts", "TS"],
    ["a.tsx", "TS"],
    ["a.js", "JS"],
    ["a.jsx", "JS"],
    ["a.mjs", "JS"],
    ["a.cjs", "JS"],
    ["a.cs", "C#"],
    ["a.java", "JAVA"],
    ["a.kt", "KT"],
    ["a.py", "PY"],
    ["a.go", "GO"],
    ["a.rs", "RS"],
    ["a.rb", "RB"],
    ["a.swift", "SWIFT"],
    ["a.c", "C"],
    ["a.h", "C"],
    ["a.cpp", "C++"],
    ["a.hpp", "C++"],
    ["a.sql", "SQL"],
    ["a.css", "CSS"],
    ["a.scss", "SCSS"],
    ["a.html", "HTML"],
    ["a.xml", "XML"],
    ["a.json", "JSON"],
    ["a.jsonc", "JSON"],
    ["a.yaml", "YAML"],
    ["a.yml", "YAML"],
    ["a.toml", "TOML"],
    ["a.sh", "SH"],
    ["a.bash", "SH"],
    ["a.zsh", "SH"],
    ["a.xlsx", "XLSX"],
    ["a.docx", "DOCX"],
    ["a.pptx", "PPTX"],
    ["a.numbers", "NUMBERS"],
    ["a.pages", "PAGES"],
    ["a.key", "KEY"],
    ["a.ods", "ODS"],
    ["a.odt", "ODT"],
    ["a.odp", "ODP"],
    ["a.pdf", "PDF"],
    ["a.csv", "CSV"],
    ["a.tsv", "TSV"],
    ["a.txt", "TXT"],
    ["a.png", "PNG"],
    ["a.jpg", "JPG"],
    ["a.jpeg", "JPG"],
    ["a.gif", "GIF"],
    ["a.webp", "WEBP"],
  ];

  test.each(WORDS)("%s has the word %s and no mark", (path, word) => {
    const found = identifyLink(file(`docs/${path}`));
    expect({ mark: found.mark, word: found.word }).toEqual({ mark: undefined, word });
  });

  test("the extension is read without case, and the word is the same", () => {
    for (const path of ["docs/A.TS", "docs/Budget.NUMBERS", "docs/Talk.Key", "docs/Shot.JPEG"]) {
      expect(identifyLink(file(path)).word).toBe(identifyLink(file(path.toLowerCase())).word);
      expect(identifyLink(file(path)).word).not.toBeUndefined();
    }
  });

  test("every extension a link may name has a word, but Markdown, which has a mark instead", () => {
    for (const extension of LINK_EXTENSIONS) {
      const found = identifyLink(file(`docs/a.${extension}`));
      const markdown = extension === "md" || extension === "markdown";
      expect({ extension, mark: found.mark, word: found.word !== undefined }).toEqual({
        extension,
        mark: markdown ? "markdown" : undefined,
        word: !markdown,
      });
    }
  });

  test("a document opens in its application; a source or Markdown file is read here, at the part cited", () => {
    expect(identifyLink(file("fin/q1.xlsx"))).toMatchObject({
      title: "Excel workbook (XLSX)",
      parts: [["Path", "fin/q1.xlsx"]],
      opens: "app",
    });
    const budget = identifyLink(file("fin/q1.numbers"));
    expect(budget).toMatchObject({ opens: "app", title: "Numbers spreadsheet (NUMBERS)" });
    const whole = identifyLink(file("src/retry.ts"));
    expect(whole).toMatchObject({ title: "TypeScript", opens: "here", at: "whole" });
    expect(whole.parts).toEqual([["Path", "src/retry.ts"]]);
    const lines = identifyLink(file("src/retry.ts"), { lines: { from: 40, to: 58 } });
    expect(lines).toMatchObject({ opens: "here", at: "lines" });
    expect(lines.parts).toEqual([
      ["Path", "src/retry.ts"],
      ["Lines", "40 to 58"],
    ]);
    const one = identifyLink(file("src/Order.cs"), { lines: { from: 12, to: 12 } });
    expect(one).toMatchObject({ at: "line", title: "C#" });
    expect(one.parts).toEqual([
      ["Path", "src/Order.cs"],
      ["Line", "12"],
    ]);
    const heading = identifyLink(file("specs/req.md"), { anchor: "req-012" });
    expect(heading).toMatchObject({ mark: "markdown", word: undefined, at: "section" });
    expect(heading.parts).toEqual([
      ["Path", "specs/req.md"],
      ["Section", "req-012"],
    ]);
  });

  test("a folder named like a web service, or an address in a file's name, is a file and nothing else", () => {
    const found = identifyLink(file("github.com/acme/app/pull/232.md"));
    expect(found).toMatchObject({ mark: "markdown", opens: "here" });
  });
});

describe("a path the browser rewrites names nothing beyond its host (T-16)", () => {
  const rewritten = [
    "https://github.com/acme/app/pull/232/%2e%2e/%2e%2e/%2e%2e/%2e%2e/attacker/repo/releases/download/v1/x.zip",
    "https://github.com/acme/app/pull/232/../../../../attacker/repo",
    "https://github.com/acme/app/./pull/232",
    "https://github.com/acme/app/%2E./pull/232",
    "https://github.com/../../a/b/pull/1",
  ];
  for (const url of rewritten) {
    test(url, () => {
      const found = identifyLink(web(url));
      expect(found.word).toBeUndefined();
      expect(found.title).toBe("GitHub");
      expect((found.parts ?? []).map(([k]) => k)).toEqual(["Address"]);
    });
  }
  test("a Google or Atlassian path rewritten is the globe", () => {
    expect(
      identifyLink(web("https://docs.google.com/document/d/abc/../../../../url?q=x")).word,
    ).toBeUndefined();
    expect(
      identifyLink(web("https://evil.atlassian.net/browse/ABC-1/../../../wiki/x")).word,
    ).toBeUndefined();
  });
});
