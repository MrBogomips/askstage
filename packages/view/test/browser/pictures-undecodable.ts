// Pictures whose header passes the session process's check and whose data a browser cannot decode,
// for the browser test that the words come back when an `img` fails. They are made here from a real
// file's bytes: a PNG whose IHDR is not one a decoder takes, with an IDAT and an IEND so that the chunk walk passes, and a JPEG cut after its frame header.

import { crc32 } from "node:zlib";
import { JPEG_3X2 } from "./pictures-fixture.ts";

const chunk = (type: string, data: Buffer): Buffer => {
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type, "latin1"), data]);
  const check = Buffer.alloc(4);
  check.writeUInt32BE(crc32(body) >>> 0);
  return Buffer.concat([length, body, check]);
};

/**
 * A 40 x 30 PNG whose IHDR names a bit depth no PNG has (7), with an IDAT and an IEND after it: its
 * size is the header's and its chunks walk, and a browser refuses it. (One whose IDAT holds garbage
 * is drawn blank by Chromium with no error, so the words cannot come back for that.)
 */
export const cutPng = (): Uint8Array => {
  const header = Buffer.alloc(13);
  header.writeUInt32BE(40, 0);
  header.writeUInt32BE(30, 4);
  header[8] = 7;
  header[9] = 2;
  return Uint8Array.from(
    Buffer.concat([
      Buffer.from("89504e470d0a1a0a", "hex"),
      chunk("IHDR", header),
      chunk("IDAT", Buffer.alloc(16, 0xff)),
      chunk("IEND", Buffer.alloc(0)),
    ]),
  );
};

/** The JPEG of 3 x 2 pixels cut right after its frame header, so its scan is missing. */
export const cutJpeg = (): Uint8Array => {
  let end = 0;
  for (let at = 2; at + 1 < JPEG_3X2.length; at += 1) {
    if (JPEG_3X2[at] === 0xff && JPEG_3X2[at + 1] === 0xc0) end = at + 2 + 2 + 15;
  }
  return JPEG_3X2.slice(0, end);
};
