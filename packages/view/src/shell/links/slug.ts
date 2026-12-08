// The places of a document a link can name (EXPERIENCE.md, "Links", 5): each heading's slug as
// GitHub makes it, and the heading it stands for. The slug is kept in a map, never written into the
// document: no text of a file becomes an attribute of the view.

/**
 * The heading's text in lower case, every character that is not a letter, a mark, a digit, a space,
 * a hyphen or an underscore dropped, each space turned into a hyphen.
 */
export const slugOf = (text: string): string =>
  text
    .trim()
    .toLowerCase()
    .replace(/[^\p{L}\p{M}\p{N} _-]/gu, "")
    .replaceAll(" ", "-");

/** The headings of one document, by slug. */
export class Headings {
  readonly #byName = new Map<string, HTMLElement>();
  // Where each slug's numbering has got to, so that a thousand headings of one text are not each
  // tried against every number before it.
  readonly #next = new Map<string, number>();

  get size(): number {
    return this.#byName.size;
  }

  /**
   * Registers `element` as the heading whose text is `text`, in document order: a slug taken already
   * goes on to `-1`, `-2` and so on, the first one free. A heading with no slug cannot be named.
   */
  add(text: string, element: HTMLElement): void {
    const base = slugOf(text);
    if (base === "") return;
    let slug = base;
    let n = this.#next.get(base) ?? 1;
    // A slug is never freed, so the numbers before `n` are still taken.
    while (this.#byName.has(slug)) {
      slug = `${base}-${n}`;
      n += 1;
    }
    this.#next.set(base, n);
    this.#byName.set(slug, element);
  }

  /** The heading a link's `target` (`#`, then the slug, percent-encoded) names, if there is one. */
  find(target: string): HTMLElement | undefined {
    let name: string;
    try {
      name = decodeURIComponent(target.slice(1));
    } catch {
      return undefined;
    }
    return this.#byName.get(name);
  }
}
