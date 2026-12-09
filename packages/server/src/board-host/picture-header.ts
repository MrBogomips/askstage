// What the header of a picture says, read from its bytes (board protocol 1.4, Issue #124; threat
// model T-16, F9): the signature must be the one of the type the extension names, and the size the
// header declares must be 1 to `LINK_PICTURE_SIDE` on a side and at most `LINK_PICTURE_PIXELS` in
// all. A file that is not a picture of its name (HTML, SVG, another type), one whose header cannot
// be read and one larger than the view shows is refused, and nothing of it is sent. So is an animated
// picture, which a browser plays frame by frame: with one image, what a picture costs the tab is its
// pixels, once. The header and the structure that says whether there is one image are read (the
// chunks of a PNG up to its first image data, every block of a GIF, every chunk of a WebP); the
// browser's own decoder meets the rest, within these bounds (threat model R-13). Pure: bytes in, a
// verdict out. Every read checks the length first and refuses a file that ends before what it needs,
// and every walk steps forward by at least the 3 to 12 bytes a block or chunk takes, so its work is
// linear in the file.

import {
  LINK_PICTURE_PIXELS,
  LINK_PICTURE_SIDE,
  type LINK_PICTURE_TYPES,
} from "@askstage/contract";

/** The extensions of the pictures the view shows, in lower case. */
export type PictureExtension = keyof typeof LINK_PICTURE_TYPES;

/**
 * - `signature`: the bytes are not those of the type the extension names;
 * - `header`: the header is cut short, or holds what no picture of the type has;
 * - `size`: a side of 0 or over `LINK_PICTURE_SIDE`, or more than `LINK_PICTURE_PIXELS` in all;
 * - `animated`: more than one image, or a declared animation.
 */
export type PictureRefusal = "signature" | "header" | "size" | "animated";

export type PictureCheck =
  | { readonly ok: true; readonly width: number; readonly height: number }
  | { readonly ok: false; readonly reason: PictureRefusal };

type Size = { readonly width: number; readonly height: number };
// What a reader says: a size, or a refusal as the reader found it (the size's bounds come after).
type Found = Size | "signature" | "header" | "animated";

const view = (bytes: Uint8Array): DataView =>
  new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);

const startsWith = (bytes: Uint8Array, signature: readonly number[], at = 0): boolean =>
  bytes.length >= at + signature.length && signature.every((byte, i) => bytes[at + i] === byte);

const ascii = (text: string): number[] => Array.from(text, (char) => char.charCodeAt(0));

const fourcc = (bytes: Uint8Array, at: number): string =>
  String.fromCharCode(...bytes.subarray(at, at + 4));

// PNG: the signature, then the first chunk, which is the 13 bytes of IHDR: width and height as
// unsigned 32-bit numbers, big-endian. The chunks (a length, a type, the data, a checksum: 12 bytes
// and the data) are then walked to IEND, or to the end of the file where a chunk ends there; one
// that runs past the end refuses. An `acTL`, `fcTL` or `fdAT` chunk anywhere before IEND makes the
// PNG animated for the purpose of this check, and it is refused: a decoder that reads one where
// another ignores it would play frames, so the check does not depend on where it stands.
const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
const PNG_HEADER_BYTES = 24;
const PNG_ANIMATION = new Set(["acTL", "fcTL", "fdAT"]);
const png = (bytes: Uint8Array): Found => {
  if (!startsWith(bytes, PNG_SIGNATURE)) return "signature";
  if (bytes.length < PNG_HEADER_BYTES) return "header";
  const data = view(bytes);
  if (data.getUint32(8) !== 13 || fourcc(bytes, 12) !== "IHDR") return "header";
  const size = { width: data.getUint32(16), height: data.getUint32(20) };
  let at = PNG_SIGNATURE.length;
  while (at < bytes.length) {
    if (at + 12 > bytes.length) return "header";
    const type = fourcc(bytes, at + 4);
    if (at + 12 + data.getUint32(at) > bytes.length) return "header";
    if (PNG_ANIMATION.has(type)) return "animated";
    if (type === "IEND") break;
    at += 12 + data.getUint32(at);
  }
  return size;
};

// GIF: the logical screen (little-endian 16-bit width and height), then the blocks. A browser draws
// the image from a frame that passes the screen (Chromium makes a 1 x 1 screen with a 50 x 40 frame
// a 50 x 40 image), so the size is the largest of the screen and every frame's right and bottom
// edge. The walk steps over the colour tables, the extensions and the frames' data by their
// lengths, one pass over the file; it ends at the trailer, or where the file ends between blocks
// once a frame has been seen, and refuses a block cut short. A second image is an animation: refused.
const GIF_SCREEN_BYTES = 13;
const GIF_TRAILER = 0x3b;
const GIF_EXTENSION = 0x21;
const GIF_IMAGE = 0x2c;

// The position after the sub-blocks that start at `at`, or undefined when they run out.
const afterSubBlocks = (bytes: Uint8Array, start: number): number | undefined => {
  let at = start;
  for (;;) {
    const length = bytes[at];
    if (length === undefined) return undefined;
    at += 1 + length;
    if (length === 0) return at <= bytes.length ? at : undefined;
  }
};

const tableBytes = (flags: number): number => (flags & 0x80 ? 3 * 2 ** ((flags & 7) + 1) : 0);

const gif = (bytes: Uint8Array): Found => {
  if (!startsWith(bytes, ascii("GIF87a")) && !startsWith(bytes, ascii("GIF89a"))) {
    return "signature";
  }
  if (bytes.length < GIF_SCREEN_BYTES) return "header";
  const data = view(bytes);
  let width = data.getUint16(6, true);
  let height = data.getUint16(8, true);
  let at = GIF_SCREEN_BYTES + tableBytes(data.getUint8(10));
  let frames = 0;
  for (;;) {
    const block = bytes[at];
    if (block === undefined) return frames > 0 ? { width, height } : "header";
    if (block === GIF_TRAILER) return frames > 0 ? { width, height } : "header";
    let next: number | undefined;
    if (block === GIF_EXTENSION) {
      next = afterSubBlocks(bytes, at + 2);
    } else if (block === GIF_IMAGE && at + 10 <= bytes.length) {
      width = Math.max(width, data.getUint16(at + 1, true) + data.getUint16(at + 5, true));
      height = Math.max(height, data.getUint16(at + 3, true) + data.getUint16(at + 7, true));
      frames += 1;
      if (frames > 1) return "animated";
      // The frame's colour table, the code size, then the data.
      next = afterSubBlocks(bytes, at + 10 + tableBytes(data.getUint8(at + 9)) + 1);
    }
    if (next === undefined) return "header";
    at = next;
  }
};

// JPEG: no animation that a browser plays, so nothing is checked for one. After the start of image, the markers are walked by their lengths until the first frame
// header, whose height comes before its width, both 16-bit big-endian. A segment holding another
// picture (an EXIF thumbnail) is stepped over whole. The frame headers are SOF0 to SOF15 but DHT,
// JPG and DAC. The scan or the end of the image before any frame header is a refusal.
const JPEG_SIGNATURE = [0xff, 0xd8];
const isFrameHeader = (marker: number): boolean =>
  marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc;
// Markers with no length: TEM and RST0 to RST7.
const hasNoLength = (marker: number): boolean =>
  marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7);
const START_OF_IMAGE = 0xd8;
const END_OF_IMAGE = 0xd9;
const START_OF_SCAN = 0xda;

const jpeg = (bytes: Uint8Array): Found => {
  if (!startsWith(bytes, JPEG_SIGNATURE)) return "signature";
  const data = view(bytes);
  let at = JPEG_SIGNATURE.length;
  for (;;) {
    if (bytes[at] !== 0xff) return "header";
    while (bytes[at] === 0xff) at += 1; // fill bytes
    const marker = bytes[at];
    at += 1;
    if (marker === undefined || marker === 0) return "header";
    if (marker === START_OF_IMAGE || marker === END_OF_IMAGE || marker === START_OF_SCAN) {
      return "header";
    }
    if (hasNoLength(marker)) continue;
    if (at + 2 > bytes.length) return "header";
    const length = data.getUint16(at);
    if (length < 2) return "header";
    if (isFrameHeader(marker)) {
      // Length, precision, height, width: the size is all that is read, so the rest may be missing.
      if (length < 7 || at + 7 > bytes.length) return "header";
      return { width: data.getUint16(at + 5), height: data.getUint16(at + 3) };
    }
    if (at + length > bytes.length) return "header";
    at += length;
  }
};

// WebP: `RIFF`, a size, `WEBP`, then a first chunk that holds the size: `VP8X`'s canvas (24-bit
// little-endian, less one), `VP8 `'s key frame (a start code, then 14 bits each) or `VP8L`'s header
// (a signature byte, 14 bits each less one, a version of 0). Then the RIFF chunks are walked to the end
// of the file, each step forward by its declared size padded to even, a size past the end refusing:
// the animation flag of a `VP8X` (bit 1 of its flags), an `ANIM` or an `ANMF` chunk anywhere is an
// animated WebP, which is refused.
const WEBP_VP8X_BYTES = 30;
const WEBP_VP8_BYTES = 30;
const WEBP_VP8L_BYTES = 25;

const WEBP_ANIMATED = new Set(["ANIM", "ANMF"]);
const WEBP_ANIMATION_FLAG = 0x02;

// Whether any chunk of the RIFF holds an animation, or the file is cut inside one.
const webpChunks = (bytes: Uint8Array): "animated" | "header" | undefined => {
  const data = view(bytes);
  let at = 12;
  while (at < bytes.length) {
    if (at + 8 > bytes.length) return "header";
    const size = data.getUint32(at + 4, true);
    if (at + 8 + size > bytes.length) return "header";
    if (WEBP_ANIMATED.has(fourcc(bytes, at))) return "animated";
    at += 8 + size + (size & 1);
  }
  return undefined;
};

const webp = (bytes: Uint8Array): Found => {
  if (!startsWith(bytes, ascii("RIFF")) || !startsWith(bytes, ascii("WEBP"), 8)) {
    return "signature";
  }
  if (bytes.length < 16) return "header";
  const data = view(bytes);
  const found = webpSize(bytes, data);
  if (typeof found === "string") return found;
  // A VP8X is 30 bytes long here (its size was read), so its flags byte is there.
  if (fourcc(bytes, 12) === "VP8X" && (data.getUint8(20) & WEBP_ANIMATION_FLAG) !== 0) {
    return "animated";
  }
  return webpChunks(bytes) ?? found;
};

const webpSize = (bytes: Uint8Array, data: DataView): Found => {
  const chunk = fourcc(bytes, 12);
  if (chunk === "VP8X") {
    if (bytes.length < WEBP_VP8X_BYTES || data.getUint32(16, true) < 10) return "header";
    const at = (offset: number) =>
      data.getUint16(offset, true) + data.getUint8(offset + 2) * 0x10000 + 1;
    return { width: at(24), height: at(27) };
  }
  if (chunk === "VP8 ") {
    if (bytes.length < WEBP_VP8_BYTES) return "header";
    const keyFrame = (data.getUint8(20) & 1) === 0;
    if (!keyFrame || !startsWith(bytes, [0x9d, 0x01, 0x2a], 23)) return "header";
    return { width: data.getUint16(26, true) & 0x3fff, height: data.getUint16(28, true) & 0x3fff };
  }
  if (chunk === "VP8L") {
    if (bytes.length < WEBP_VP8L_BYTES || data.getUint8(20) !== 0x2f) return "header";
    const bits = data.getUint32(21, true);
    if (bits >>> 29 !== 0) return "header";
    return { width: (bits & 0x3fff) + 1, height: ((bits >>> 14) & 0x3fff) + 1 };
  }
  return "header";
};

const READERS: Readonly<Record<PictureExtension, (bytes: Uint8Array) => Found>> = {
  png,
  jpg: jpeg,
  jpeg,
  gif,
  webp,
};

/**
 * Whether `bytes` are a picture of the type `extension` names (a file's extension, any case) and
 * declare a size the view shows, and the size. A name outside the picture types is `signature`.
 */
export const checkPicture = (extension: string, bytes: Uint8Array): PictureCheck => {
  const name = extension.toLowerCase();
  if (!Object.hasOwn(READERS, name)) return { ok: false, reason: "signature" };
  const found = READERS[name as PictureExtension](bytes);
  if (typeof found === "string") return { ok: false, reason: found };
  const { width, height } = found;
  const shown =
    width >= 1 &&
    height >= 1 &&
    width <= LINK_PICTURE_SIDE &&
    height <= LINK_PICTURE_SIDE &&
    width * height <= LINK_PICTURE_PIXELS;
  return shown ? { ok: true, width, height } : { ok: false, reason: "size" };
};
