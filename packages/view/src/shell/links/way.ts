// The way through documents (EXPERIENCE.md, "Links", 5; page contract, 3.1; threat model, T-16):
// what the Markdown view keeps of how the user came to the file on screen. The first entry is the
// declared link's own file; each file followed after it adds the target as the document before it
// wrote it (what a `read` sends as `via`) and the file's path from the project's root. A target is
// resolved in the name only, with the contract's own function, the one the session process uses:
// nothing here looks at a disk. Pure: every operation returns a new way.

import { LINK_FOLLOW_DEPTH, resolveLinkTarget } from "@askstage/contract";

/** One file on the way: how it was reached, where it is, and where the user left it. */
export type Frame = {
  /** The target as the document before it wrote it, without its `#` part; none for the link's own file. */
  readonly target: string | undefined;
  /** The file's path from the project's root. */
  readonly file: string;
  /** The scroll offset the user left it at, once they went on. */
  readonly scroll: number;
};

export type Way = readonly Frame[];

export const startWay = (file: string): Way => [{ target: undefined, file, scroll: 0 }];

const last = (way: Way): Frame => way[way.length - 1] as Frame;

/** The file shown. */
export const fileOf = (way: Way): string => last(way).file;

/** The `via` of a `read` or a `picture` for the file shown: none for the link's own file. */
export const viaOf = (way: Way): readonly string[] | undefined =>
  way.length <= 1 ? undefined : way.slice(1).map((frame) => frame.target as string);

/** The name of a file: the last segment of its path. */
export const nameOf = (file: string): string => file.slice(file.lastIndexOf("/") + 1);

/** A target as it is sent: the document's own words, without the heading it names. */
export const targetWithoutFragment = (target: string): string => {
  const hash = target.indexOf("#");
  return hash < 0 ? target : target.slice(0, hash);
};

/** The way with the offset the user leaves the file shown at. */
export const leaving = (way: Way, scroll: number): Way => [
  ...way.slice(0, -1),
  { ...last(way), scroll },
];

/** The way with one more file, which the user has not left. */
export const extend = (way: Way, next: { readonly target: string; readonly file: string }): Way => [
  ...way,
  { target: next.target, file: next.file, scroll: 0 },
];

/** The way with the file shown as the session process named it. */
export const arrived = (way: Way, file: string): Way => [
  ...way.slice(0, -1),
  { ...last(way), file },
];

/** The way as far as its entry `index`. */
export const cutTo = (way: Way, index: number): Way => way.slice(0, index + 1);

/** The way without the file shown; the link's own file cannot be left. */
export const backTo = (way: Way): Way => (way.length <= 1 ? way : way.slice(0, -1));

/** What a press on a link of the shown document does to the way. */
export type Choice =
  /** Not a Markdown file of the project. */
  | { readonly kind: "refused" }
  /** The file is on the way already, at `index`: go back to it. */
  | {
      readonly kind: "cut";
      readonly index: number;
      readonly file: string;
      readonly fragment?: string;
    }
  /** The way holds `LINK_FOLLOW_DEPTH` files after the link's own: `file` would be one more. */
  | { readonly kind: "deep"; readonly file: string }
  /** A new file, to be added; `target` is as the document wrote it, without its `#` part. */
  | {
      readonly kind: "follow";
      readonly file: string;
      readonly target: string;
      readonly fragment?: string;
    };

export const decide = (way: Way, target: string): Choice => {
  const resolved = resolveLinkTarget(fileOf(way), target);
  if (!resolved.ok || resolved.kind !== "markdown") return { kind: "refused" };
  const fragment = resolved.fragment === undefined ? {} : { fragment: resolved.fragment };
  const index = way.findIndex((frame) => frame.file === resolved.file);
  if (index >= 0) return { kind: "cut", index, file: resolved.file, ...fragment };
  if (way.length - 1 >= LINK_FOLLOW_DEPTH) return { kind: "deep", file: resolved.file };
  return {
    kind: "follow",
    file: resolved.file,
    target: targetWithoutFragment(target),
    ...fragment,
  };
};
