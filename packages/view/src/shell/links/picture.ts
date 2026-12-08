// The one file that makes an `img` (threat model, T-16, Rules): what stands for a picture of the
// project once the session process has answered for it. The `img` is made from an answer and from
// nothing the document wrote: its `src` is a `data:` address built from a media type of the closed
// list the contract gives and from the answer's bytes, which must be base64 characters and nothing
// else; its `alt` is the picture's words, text of an attribute that loads nothing; its class is the
// look's. The document sets no attribute and no handler: no `srcset`, `style` or address of its own
// is ever set, and the one listener, the shell's, puts the picture's words back when the browser
// cannot draw the picture. Anything that does not check makes no element at all, and the words stay.

import { LINK_PICTURE_TYPES } from "@askstage/contract";
import type { Reply } from "../connection.ts";
import { el } from "../dom.ts";

// The four media types, the contract's closed list: never SVG, which can hold script.
const MEDIA_TYPES: ReadonlySet<string> = new Set(Object.values(LINK_PICTURE_TYPES));

// Base64 as `Buffer.toString("base64")` writes it: its alphabet, whole groups of four, padding only
// at the end.
const BASE64 = /^[A-Za-z0-9+/]+={0,2}$/;

/** Whether `data` is base64 text and nothing else. */
export const isBase64 = (data: unknown): data is string =>
  typeof data === "string" && data.length % 4 === 0 && BASE64.test(data);

/**
 * The `img` for the answer to a `picture` request of the link `key`, or none when the answer is
 * anything else, is for another link, names a media type outside the list, or holds anything but
 * base64 characters. `words` is the picture's own text, possibly empty. `place` is what stood for the
 * picture until now, the words: they come back in its place if the browser cannot decode the data
 * (the session process checks a picture's header, not its body). The listener is the one thing set
 * here besides the three attributes, and is added here only.
 */
export const pictureImage = (
  reply: Reply,
  words: string,
  key: number,
  place?: Element,
): HTMLImageElement | undefined => {
  if (reply.type !== "picture" || reply.key !== key) return undefined;
  const { mime, data } = reply;
  if (typeof mime !== "string" || !MEDIA_TYPES.has(mime) || !isBase64(data)) return undefined;
  const img = el("img", { class: "as-doc-img", alt: words, src: `data:${mime};base64,${data}` });
  if (place !== undefined) {
    const words = () => img.replaceWith(place);
    img.addEventListener("error", words);
  }
  return img;
};
