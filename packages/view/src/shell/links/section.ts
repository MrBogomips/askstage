// A heading's section in a rendered document (EXPERIENCE.md, "Links", 5): the heading and what
// follows it up to the next heading of its level or a higher one, among the body's own children. A
// citation that names a heading shows that section first, marked by an edge of the ink, with the
// rest of the file one control away. Nothing is cut out of the document: the other children are
// hidden, so the headings, the pictures and the links stay as the builder made them.

/** The level of an `h1` to `h6` element, or none. */
const levelOf = (node: Element): number | undefined => {
  const match = /^H([1-6])$/.exec(node.tagName);
  return match === null ? undefined : Number(match[1]);
};

/** The body's child that holds `node`, or none when `node` is not inside the body. */
const topOf = (body: HTMLElement, node: Element): Element | undefined => {
  let at: Element | null = node;
  while (at !== null && at.parentElement !== body) at = at.parentElement;
  return at ?? undefined;
};

/**
 * The children of `body` that make up the section of `heading`, or none when the heading is not one
 * of its own children (a heading inside a list or a quotation has no section of its own here).
 */
export const sectionOf = (body: HTMLElement, heading: Element): readonly Element[] => {
  const start = topOf(body, heading);
  const level = levelOf(heading);
  if (start !== heading || level === undefined) return [];
  const section: Element[] = [start];
  for (let next = start.nextElementSibling; next !== null; next = next.nextElementSibling) {
    const nextLevel = levelOf(next);
    if (nextLevel !== undefined && nextLevel <= level) break;
    section.push(next);
  }
  return section;
};

/** Marks the section (`data-hit`) and, when `alone`, hides every other child of the body. */
export const showSection = (
  body: HTMLElement,
  section: readonly Element[],
  alone: boolean,
): void => {
  const inside = new Set(section);
  for (const child of body.children) {
    if (inside.has(child)) child.setAttribute("data-hit", "");
    // A thread's pin is no part of the document: it is hidden with its block by the talk, not here.
    else if (alone && !child.classList.contains("as-pin")) child.setAttribute("hidden", "");
  }
};
