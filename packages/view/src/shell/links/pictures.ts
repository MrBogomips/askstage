// The pictures of the document shown (EXPERIENCE.md, "Links", 5; threat model, T-16, F9): once the
// document is drawn, the view asks the session process for the places the builder listed, one at a
// time and in the document's order. It asks for the first `LINK_PICTURES_PER_DOCUMENT` only and stops
// once the bytes received add up to `LINK_PICTURES_BYTES` (what arrived counts, whether or not it
// checks). A place that cannot be filled (a
// refusal, a lost connection, an answer that does not check) keeps its words. The caller says,
// before each request and after each answer, whether the document is still the one shown: a
// document that changed (Back, a follow, Reload, Close) stops the asking, and a late answer is
// dropped. The target goes without its `#` part.

import { LINK_PICTURES_BYTES, LINK_PICTURES_PER_DOCUMENT } from "@askstage/contract";
import type { Reply } from "../connection.ts";
import type { PictureSlot } from "./markdown.ts";
import { pictureImage } from "./picture.ts";
import { targetWithoutFragment } from "./way.ts";

/** The size of what a base64 text of whole groups decodes to. */
export const base64Bytes = (data: string): number => {
  const padding = data.endsWith("==") ? 2 : data.endsWith("=") ? 1 : 0;
  return Math.max(0, (data.length / 4) * 3 - padding);
};

/**
 * Asks for the pictures of `slots` through `ask`, one after the other, and puts each `img` in the
 * place of its words; `drawn` is told of each, once it is in its place. `key` is the declared link
 * the pictures are asked for by. Settles once there is nothing more to ask.
 */
export const fillPictures = async (
  slots: readonly PictureSlot[],
  key: number,
  ask: (target: string) => Promise<Reply>,
  current: () => boolean,
  drawn: (img: HTMLImageElement) => void = () => undefined,
): Promise<void> => {
  let received = 0;
  for (const slot of slots.slice(0, LINK_PICTURES_PER_DOCUMENT)) {
    if (!current()) return;
    const reply = await ask(targetWithoutFragment(slot.target));
    if (!current()) return;
    // What arrived counts, whether or not it checks.
    if (reply.type === "picture" && typeof reply.data === "string") {
      received += base64Bytes(reply.data);
    }
    const img = pictureImage(reply, slot.words, key);
    if (img !== undefined) {
      slot.place.replaceWith(img);
      drawn(img);
    }
    if (received >= LINK_PICTURES_BYTES) return;
  }
};
