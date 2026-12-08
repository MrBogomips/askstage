# Documentation site

The source of <https://mrbogomips.github.io/askstage/>, the AskStage user documentation, in English (at the root) and Italian (under `it/`).

It is an Astro site on Starlight, themed and checked by the MrBogomips site harness: `@mrbogomips/theme` gives the look, the header and footer, the language switch and the theme toggles; `@mrbogomips/seo` gives the metadata, the sitemap, `llms.txt`, the Markdown copies and the gates. The site's URL, base path, languages, mark and inks come from its entry, `askstage`, in the harness's registry. It is not part of the Bun workspace: it has its own `package.json` and lockfile, and uses Node and pnpm.

## Build and preview

Requirements: Node 24 and pnpm 11.

```sh
cd site
pnpm install
pnpm build                  # astro build and the harness's build checks
pnpm preview                # http://localhost:4321/askstage/
```

The harness packages are private on GitHub Packages: a developer reads them with a classic token that has only `read:packages`, in the user-level `~/.npmrc`, never in the repository; the site's own `.npmrc` only names the registry of the `@mrbogomips` scope.

## Gates

```sh
pnpm exec mrbogomips-seo check:static dist --site askstage
pnpm exec mrbogomips-seo check:browser dist --site askstage    # needs: pnpm exec playwright install chromium
pnpm exec mrbogomips-seo check:previews dist --site askstage
```

## Publishing

`.github/workflows/pages.yml` builds the site, runs the gates and deploys `site/dist/` to GitHub Pages. It runs on every push to `main` that changes `site/**` or the workflow, and can be started by hand from the Actions tab. A pull request does not run it: what is published is what is merged.

## Writing a page

A page is an MDX file under `src/content/docs/` with a `title` and a `description` of 70 to 160 characters. The title, with the " · AskStage" suffix the site adds, is 30 to 60 characters: at most 49 for the title itself. The home page's title is built from the site's value proposition instead, so the limit does not apply to `index.mdx`. Every page has an Italian twin with the same file name under `it/`, except `404.md`: the Italian 404 falls back to the English page. Do not add `it/404.md`: it gives the page a language link to an English `/404/` page that does not exist, and the checks fail.

- **Sources.** The pages are written for users from `docs/user-notes/` and checked against the code; where the two disagree, the code wins. No requirement, decision or stream IDs in the text.
- **Headings** carry a fixed anchor before their text: `## <a id="send" />Sending your answers`. The Italian page keeps the same anchors, so links to a heading work in both languages.
- **Links** between pages are absolute paths with the base and a final slash: `/askstage/answering/`, and `/askstage/it/answering/` in Italian.
- **Callouts**: `:::note`, `:::tip`, `:::caution`. Code fences always name a language (`text` for plain output).
