// What a picture's header says (board protocol 1.4, Issue #124; threat model T-16, F9): the
// signature of the type the extension names, and the size the header declares, 1 to 8,192 on a
// side and 16 million pixels in all. Real small files of each type and variant, and files made from
// bytes for the bounds, the truncations and the files that are not what their name says.

import { describe, expect, test } from "bun:test";
import { LINK_PICTURE_PIXELS, LINK_PICTURE_SIDE } from "@askstage/contract";
import { checkPicture, type PictureExtension } from "../../src/board-host/picture-header.ts";
import {
  APNG_3X2,
  GIF_3X2,
  GIF_ANIM_3X2,
  JPEG_BASE_3X2,
  JPEG_PROG_3X2,
  PNG_PAL_1X1,
  PNG_RGB_3X2,
  WEBP_ALPHA_3X2,
  WEBP_ANIM_3X2,
  WEBP_LOSSLESS_3X2,
  WEBP_LOSSY_3X2,
} from "./picture-fixtures.ts";

const text = (value: string) => Uint8Array.from(Buffer.from(value, "latin1"));
const join = (...parts: (Uint8Array | readonly number[])[]) =>
  Uint8Array.from(parts.flatMap((part) => [...part]));
const be32 = (value: number) => [
  (value >>> 24) & 255,
  (value >>> 16) & 255,
  (value >>> 8) & 255,
  value & 255,
];
const be16 = (value: number) => [(value >>> 8) & 255, value & 255];
const le16 = (value: number) => [value & 255, (value >>> 8) & 255];
const le24 = (value: number) => [value & 255, (value >>> 8) & 255, (value >>> 16) & 255];
const le32 = (value: number) => [...le16(value & 0xffff), ...le16(value >>> 16)];

const ok = (extension: PictureExtension, bytes: Uint8Array) => checkPicture(extension, bytes);
const why = (extension: PictureExtension, bytes: Uint8Array) => {
  const result = checkPicture(extension, bytes);
  return result.ok ? "ok" : result.reason;
};
const size = (width: number, height: number) => ({ ok: true as const, width, height });

// The files built from bytes.
const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
const png = (width: number, height: number) =>
  join(PNG_SIGNATURE, be32(13), text("IHDR"), be32(width), be32(height), [8, 2, 0, 0, 0], be32(0));

type Frame = readonly [left: number, top: number, width: number, height: number];
const gif = (
  width: number,
  height: number,
  frames: readonly Frame[] = [[0, 0, width, height]],
  version = "GIF89a",
) =>
  join(
    text(version),
    le16(width),
    le16(height),
    [0, 0, 0],
    // An extension block first (a comment), to be skipped over.
    [0x21, 0xfe, 3, 0x61, 0x62, 0x63, 0],
    ...frames.map(([left, top, w, h]) =>
      join([0x2c], le16(left), le16(top), le16(w), le16(h), [0, 2, 2, 0x44, 0x01, 0]),
    ),
    [0x3b],
  );

const segment = (marker: number, payload: readonly number[]) => [
  0xff,
  marker,
  ...be16(payload.length + 2),
  ...payload,
];
const frameHeader = (width: number, height: number) => [
  8,
  ...be16(height),
  ...be16(width),
  1,
  1,
  0x11,
  0,
];
const jpeg = (width: number, height: number, marker = 0xc0, before: readonly number[] = []) =>
  join([0xff, 0xd8], before, segment(marker, frameHeader(width, height)), [0xff, 0xd9]);

const chunk = (fourcc: string, payload: readonly number[]) =>
  join(text(fourcc), le32(payload.length), payload, payload.length % 2 === 1 ? [0] : []);
const riff = (...chunks: Uint8Array[]) => {
  const body = join(text("WEBP"), ...chunks);
  return join(text("RIFF"), le32(body.length), body);
};
const vp8x = (width: number, height: number) =>
  riff(chunk("VP8X", [0, 0, 0, 0, ...le24(width - 1), ...le24(height - 1)]));
const vp8 = (width: number, height: number, scale = 0) =>
  riff(
    chunk("VP8 ", [
      0x10,
      0x02,
      0x00,
      0x9d,
      0x01,
      0x2a,
      ...le16(width | (scale << 14)),
      ...le16(height | (scale << 14)),
      0,
      0,
      0,
      0,
    ]),
  );
const vp8l = (width: number, height: number) =>
  riff(chunk("VP8L", [0x2f, ...le32(width - 1 + ((height - 1) << 14)), 0, 0]));

describe("real files of each type and variant", () => {
  test.each([
    ["a PNG", "png", PNG_RGB_3X2, size(3, 2)],
    ["a palette PNG", "png", PNG_PAL_1X1, size(1, 1)],
    ["a baseline JPEG", "jpg", JPEG_BASE_3X2, size(3, 2)],
    ["a progressive JPEG", "jpeg", JPEG_PROG_3X2, size(3, 2)],
    ["a GIF87a", "gif", GIF_3X2, size(3, 2)],
    ["a lossy WebP", "webp", WEBP_LOSSY_3X2, size(3, 2)],
    ["a lossless WebP", "webp", WEBP_LOSSLESS_3X2, size(3, 2)],
    ["a WebP with alpha", "webp", WEBP_ALPHA_3X2, size(3, 2)],
  ] as const)("%s", (_name, extension, bytes, expected) => {
    expect(ok(extension, bytes)).toEqual(expected);
  });

  test("the extension is compared without case and by its own type", () => {
    expect(ok("PNG" as never, PNG_RGB_3X2)).toEqual(size(3, 2));
    expect(ok("JpG" as never, JPEG_BASE_3X2)).toEqual(size(3, 2));
    expect(why("svg" as never, PNG_RGB_3X2)).toBe("signature");
    expect(why("html" as never, text("<html></html>"))).toBe("signature");
  });

  test.each([
    // The chunks are walked whole: a PNG is taken once its IHDR is complete, with its checksum.
    ["a PNG", "png", PNG_RGB_3X2, 33],
    // A GIF may end between blocks once it has a frame: only its trailer may be missing.
    ["a GIF", "gif", GIF_3X2, GIF_3X2.length - 1],
    // The chunks of a WebP are walked to the end, a size past it refused: only a file cut between
    // chunks, as one with a canvas cut after its VP8X, is still taken.
    ["a lossy WebP", "webp", WEBP_LOSSY_3X2, WEBP_LOSSY_3X2.length],
    // (its chunk has an odd size, and its padding byte need not be there)
    ["a lossless WebP", "webp", WEBP_LOSSLESS_3X2, WEBP_LOSSLESS_3X2.length - 1],
    ["a WebP with a canvas", "webp", WEBP_ALPHA_3X2, 30],
  ] as const)(
    "%s cut anywhere before its header ends is refused",
    (_name, extension, bytes, need) => {
      for (let length = 0; length < need; length += 1) {
        expect({ length, result: why(extension, bytes.slice(0, length)) }).not.toEqual({
          length,
          result: "ok",
        });
      }
      expect(ok(extension, bytes.slice(0, need)).ok).toBe(true);
    },
  );

  test("a JPEG cut anywhere before its frame header ends is refused", () => {
    for (const bytes of [JPEG_BASE_3X2, JPEG_PROG_3X2]) {
      let end = 0;
      for (let at = 2; at + 1 < bytes.length; at += 1) {
        if (bytes[at] === 0xff && (bytes[at + 1] === 0xc0 || bytes[at + 1] === 0xc2))
          end = at + 2 + 2 + 5;
      }
      expect(end).toBeGreaterThan(100);
      for (let length = 0; length < end; length += 1) {
        expect(why("jpg", bytes.slice(0, length))).not.toBe("ok");
      }
      expect(ok("jpg", bytes.slice(0, end)).ok).toBe(true);
    }
  });
});

describe("a file that is not what its extension says", () => {
  test("every real file under every other extension", () => {
    const files = {
      png: PNG_RGB_3X2,
      jpg: JPEG_BASE_3X2,
      jpeg: JPEG_PROG_3X2,
      gif: GIF_3X2,
      webp: WEBP_LOSSY_3X2,
    } as const;
    const type = (extension: string) => (extension === "jpeg" ? "jpg" : extension);
    for (const extension of Object.keys(files)) {
      for (const [name, bytes] of Object.entries(files)) {
        const expected = type(extension) === type(name) ? "ok" : "signature";
        expect({ extension, name, result: why(extension as PictureExtension, bytes) }).toEqual({
          extension,
          name,
          result: expected,
        });
      }
    }
  });

  test("an HTML or SVG file named as a picture", () => {
    const html = text("<!doctype html><script>alert(1)</script>");
    const svg = text('<svg xmlns="http://www.w3.org/2000/svg" width="1" height="1"></svg>');
    for (const extension of ["png", "jpg", "jpeg", "gif", "webp"] as const) {
      expect(why(extension, html)).toBe("signature");
      expect(why(extension, svg)).toBe("signature");
      expect(why(extension, new Uint8Array())).toBe("signature");
    }
  });

  test("a signature with nothing after it", () => {
    expect(why("png", join(PNG_SIGNATURE))).toBe("header");
    expect(why("jpg", join([0xff, 0xd8]))).toBe("header");
    expect(why("gif", text("GIF89a"))).toBe("header");
    expect(why("webp", join(text("RIFF"), le32(4), text("WEBP")))).toBe("header");
  });

  test("a near miss of each signature", () => {
    expect(
      why("png", join([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0b], png(1, 1).slice(8))),
    ).toBe("signature");
    expect(why("gif", join(text("GIF88a"), gif(1, 1).slice(6)))).toBe("signature");
    expect(why("gif", join(text("GIF89b"), gif(1, 1).slice(6)))).toBe("signature");
    expect(why("webp", join(text("RIFX"), vp8x(1, 1).slice(4)))).toBe("signature");
    expect(why("webp", join(vp8x(1, 1).slice(0, 8), text("WEBQ"), vp8x(1, 1).slice(12)))).toBe(
      "signature",
    );
    expect(why("jpg", join([0xff, 0xd9], jpeg(1, 1).slice(2)))).toBe("signature");
  });
});

describe("PNG", () => {
  test("the size is the IHDR's, read unsigned", () => {
    expect(ok("png", png(1, 1))).toEqual(size(1, 1));
    expect(ok("png", png(8192, 1953))).toEqual(size(8192, 1953));
    expect(why("png", png(0x80000000, 1))).toBe("size");
    expect(why("png", png(1, 0xffffffff))).toBe("size");
  });

  test("the IHDR comes first and holds 13 bytes", () => {
    const body = png(3, 3).slice(8);
    expect(why("png", join(PNG_SIGNATURE, be32(13), text("IDAT"), body.slice(8)))).toBe("header");
    expect(why("png", join(PNG_SIGNATURE, be32(12), body.slice(4)))).toBe("header");
    expect(why("png", join(PNG_SIGNATURE, be32(14), body.slice(4)))).toBe("header");
    expect(why("png", join(PNG_SIGNATURE, be32(0x0d000000), body.slice(4)))).toBe("header");
  });
});

describe("GIF", () => {
  test("GIF87a and GIF89a", () => {
    expect(ok("gif", gif(7, 5, undefined, "GIF87a"))).toEqual(size(7, 5));
    expect(ok("gif", gif(7, 5, undefined, "GIF89a"))).toEqual(size(7, 5));
  });

  test("a global colour table and an image's own are walked over", () => {
    const global = join(
      text("GIF89a"),
      le16(4),
      le16(4),
      [0x80 | 1, 0, 0],
      [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12],
      [0x2c],
      le16(0),
      le16(0),
      le16(4),
      le16(4),
      [0x80 | 0],
      [9, 9, 9, 8, 8, 8],
      [2, 2, 0x44, 0x01, 0],
      [0x3b],
    );
    expect(ok("gif", global)).toEqual(size(4, 4));
  });

  test("a frame larger than the logical screen counts: a browser draws the canvas from it", () => {
    // Chromium sizes the image from the frame when it passes the screen (a 1 x 1 screen with a
    // 50 x 40 frame is 50 x 40 there), so the header's size is the larger of the two.
    expect(ok("gif", gif(1, 1, [[0, 0, 50, 40]]))).toEqual(size(50, 40));
    expect(ok("gif", gif(10, 10, [[5, 6, 20, 20]]))).toEqual(size(25, 26));
    expect(why("gif", gif(1, 1, [[0, 0, 8193, 1]]))).toBe("size");
    expect(why("gif", gif(1, 1, [[0, 8000, 1, 1000]]))).toBe("size");
    expect(why("gif", gif(100, 100, [[0, 0, 4001, 4000]]))).toBe("size");
  });

  // A GIF of more than one image is an animation, which a browser plays frame by frame: refused, so
  // that what a picture costs the tab is its pixels, once (W-1).
  test("a second image refuses, wherever it starts, whatever the frames' sizes", () => {
    const twice = gif(2, 2, [
      [0, 0, 2, 2],
      [0, 0, 2, 2],
    ]);
    expect(why("gif", twice)).toBe("animated");
    expect(
      why(
        "gif",
        gif(2, 2, [
          [0, 0, 2, 2],
          [0, 0, 2, 2],
          [1, 1, 9, 9],
        ]),
      ),
    ).toBe("animated");
    expect(
      why(
        "gif",
        gif(100, 100, [
          [0, 0, 100, 100],
          [0, 0, 4001, 4000],
        ]),
      ),
    ).toBe("animated");
  });

  test("a second image after an extension block refuses, and a trailing extension alone does not", () => {
    const image = [0x2c, 0, 0, 0, 0, 2, 0, 2, 0, 0, 2, 2, 0x44, 0x01, 0];
    const comment = [0x21, 0xfe, 3, 0x61, 0x62, 0x63, 0];
    const control = [0x21, 0xf9, 4, 0, 10, 0, 0, 0];
    const head = [...text("GIF89a"), ...le16(2), ...le16(2), 0, 0, 0];
    expect(why("gif", join(head, control, image, comment, control, image, [0x3b]))).toBe(
      "animated",
    );
    expect(
      why(
        "gif",
        join(head, image, [0x21, 0xff, 11, ...text("NETSCAPE2.0"), 3, 1, 0, 0, 0], image, [0x3b]),
      ),
    ).toBe("animated");
    // One image and a comment, a graphic control and an application extension after it: a still.
    expect(ok("gif", join(head, control, image, comment, [0x3b]))).toEqual(size(2, 2));
    expect(ok("gif", join(head, image, comment, control, [0x3b]))).toEqual(size(2, 2));
    expect(
      ok("gif", join(head, image, [0x21, 0xff, 11, ...text("NETSCAPE2.0"), 3, 1, 0, 0, 0, 0x3b])),
    ).toEqual(size(2, 2));
  });

  test("the images are counted over the whole file: a second one after a long run of extensions, near the end, refuses", () => {
    const image = [0x2c, 0, 0, 0, 0, 2, 0, 2, 0, 0, 2, 2, 0x44, 0x01, 0];
    const comment = [0x21, 0xfe, 3, 0x61, 0x62, 0x63, 0];
    const head = [...text("GIF89a"), ...le16(2), ...le16(2), 0, 0, 0];
    const run = Array.from({ length: 5000 }, () => comment).flat();
    expect(why("gif", join(head, image, run, image, [0x3b]))).toBe("animated");
    expect(why("gif", join(head, image, run, image))).toBe("animated");
    expect(ok("gif", join(head, image, run, [0x3b]))).toEqual(size(2, 2));
  });

  test("the real animated GIF refuses, the real still ones are taken", () => {
    expect(why("gif", GIF_ANIM_3X2)).toBe("animated");
    expect(ok("gif", GIF_3X2)).toEqual(size(3, 2));
  });

  test("a second image whose block is cut short is a header, not a pass", () => {
    const twice = gif(2, 2, [
      [0, 0, 2, 2],
      [0, 0, 2, 2],
    ]);
    // The first image ends at its own 0 sub-block terminator: cut inside the second image's descriptor.
    const first = gif(2, 2).length - 1;
    expect(why("gif", twice.slice(0, first + 4))).toBe("header");
  });

  test("a file with no frame, or a walk that runs out, is refused", () => {
    expect(why("gif", join(text("GIF89a"), le16(2), le16(2), [0, 0, 0, 0x3b]))).toBe("header");
    expect(why("gif", gif(2, 2).slice(0, -2))).toBe("header");
    expect(ok("gif", gif(2, 2).slice(0, -1))).toEqual(size(2, 2));
    expect(why("gif", join(text("GIF89a"), le16(2), le16(2), [0, 0, 0, 0x99]))).toBe("header");
    expect(why("gif", join(text("GIF89a"), le16(2), le16(2), [0x80 | 7, 0, 0, 1, 2, 3]))).toBe(
      "header",
    );
  });
});

describe("JPEG", () => {
  const sof = [0xc0, 0xc1, 0xc2, 0xc3, 0xc5, 0xc6, 0xc7, 0xc9, 0xca, 0xcb, 0xcd, 0xce, 0xcf];

  test.each(sof)("the frame header of marker 0x%x gives the size, the height first", (marker) => {
    expect(ok("jpg", jpeg(30, 20, marker))).toEqual(size(30, 20));
  });

  test.each([0xc4, 0xc8, 0xcc])("marker 0x%x is no frame header", (marker) => {
    expect(why("jpg", jpeg(30, 20, marker))).toBe("header");
  });

  test("segments before the frame are skipped by their length, whatever they hold", () => {
    // An EXIF thumbnail inside an APP1 segment has a frame header of its own.
    const thumbnail = jpeg(160, 120).slice();
    const app1 = segment(0xe1, [...text("Exif\0\0"), ...thumbnail]);
    expect(ok("jpg", jpeg(30, 20, 0xc0, app1))).toEqual(size(30, 20));
    const dht = segment(0xc4, [0, 0xff, 0xc0, 0, 5, 1, 2, 3]);
    expect(ok("jpg", jpeg(30, 20, 0xc2, dht))).toEqual(size(30, 20));
  });

  test("fill bytes and markers with no length are stepped over", () => {
    expect(ok("jpg", jpeg(30, 20, 0xc0, [0xff, 0xff, 0xff, 0xd0, 0xff, 0x01, 0xff, 0xd7]))).toEqual(
      size(30, 20),
    );
    expect(ok("jpg", join([0xff, 0xd8, 0xff, 0xff], jpeg(30, 20).slice(3)))).toEqual(size(30, 20));
  });

  test("the scan or the end before any frame header is refused", () => {
    expect(why("jpg", join([0xff, 0xd8], segment(0xda, [1, 1, 0]), jpeg(30, 20).slice(2)))).toBe(
      "header",
    );
    expect(why("jpg", join([0xff, 0xd8, 0xff, 0xd9], jpeg(30, 20).slice(2)))).toBe("header");
  });

  test("a stray byte, a short length, a segment that runs past the end", () => {
    expect(why("jpg", join([0xff, 0xd8, 0x00], jpeg(30, 20).slice(2)))).toBe("header");
    expect(why("jpg", join([0xff, 0xd8, 0xff, 0xe0, 0, 1], jpeg(30, 20).slice(2)))).toBe("header");
    expect(why("jpg", join([0xff, 0xd8, 0xff, 0xe0, 0xff, 0xff, 1, 2, 3]))).toBe("header");
    expect(why("jpg", jpeg(30, 20).slice(0, 9))).toBe("header");
  });
});

describe("WebP", () => {
  test("the canvas of a VP8X chunk is stored as its size less one", () => {
    expect(ok("webp", vp8x(1, 1))).toEqual(size(1, 1));
    expect(ok("webp", vp8x(8192, 1953))).toEqual(size(8192, 1953));
    expect(why("webp", vp8x(0x1000000, 1))).toBe("size");
  });

  test("a VP8 frame has a key frame, its start code and a 14-bit size", () => {
    expect(ok("webp", vp8(30, 20))).toEqual(size(30, 20));
    expect(ok("webp", vp8(8192, 1))).toEqual(size(8192, 1));
    expect(why("webp", vp8(16383, 1))).toBe("size");
    // The two bits above the size are a scale, not part of the size.
    expect(ok("webp", vp8(30, 20, 3))).toEqual(size(30, 20));
    const frame = (change: (bytes: Uint8Array) => void) => {
      const bytes = vp8(30, 20);
      change(bytes);
      return bytes;
    };
    expect(
      why(
        "webp",
        frame((bytes) => (bytes[20] = 0x11)),
      ),
    ).toBe("header");
    expect(
      why(
        "webp",
        frame((bytes) => (bytes[23] = 0x9c)),
      ),
    ).toBe("header");
    expect(
      why(
        "webp",
        frame((bytes) => (bytes[25] = 0x2b)),
      ),
    ).toBe("header");
  });

  test("a VP8L header has its signature byte, a version of 0, and the size less one in 14 bits each", () => {
    expect(ok("webp", vp8l(30, 20))).toEqual(size(30, 20));
    expect(ok("webp", vp8l(16384, 16384))).toMatchObject({ ok: false, reason: "size" });
    const bytes = vp8l(30, 20);
    bytes[20] = 0x2e;
    expect(why("webp", bytes)).toBe("header");
    const versioned = vp8l(30, 20);
    versioned[24] = (versioned[24] ?? 0) | 0x20;
    expect(why("webp", versioned)).toBe("header");
  });

  test("the first chunk is one that holds a size", () => {
    expect(why("webp", riff(chunk("EXIF", [1, 2, 3, 4])))).toBe("header");
    expect(why("webp", riff(chunk("ALPH", Array(30).fill(0))))).toBe("header");
    expect(why("webp", vp8x(5, 5).slice(0, 25))).toBe("header");
  });
});

describe("PNG animation (W-1)", () => {
  const stillChunks = (width: number, height: number) => png(width, height);
  const pngChunk = (type: string, payload: readonly number[]) =>
    join(be32(payload.length), text(type), payload, be32(0));
  const body = (...chunks: Uint8Array[]) => join(PNG_SIGNATURE, ...chunks);
  const ihdr = pngChunk("IHDR", [...be32(3), ...be32(2), 8, 2, 0, 0, 0]);
  const idat = pngChunk("IDAT", [1, 2, 3]);

  test("the real APNG refuses, the real still ones are taken", () => {
    expect(why("png", APNG_3X2)).toBe("animated");
    expect(ok("png", PNG_RGB_3X2)).toEqual(size(3, 2));
    expect(ok("png", PNG_PAL_1X1)).toEqual(size(1, 1));
    expect(ok("png", stillChunks(5, 4))).toEqual(size(5, 4));
  });

  test("an acTL, an fcTL or an fdAT chunk anywhere before IEND refuses, before the IDAT or after it", () => {
    for (const type of ["acTL", "fcTL", "fdAT"]) {
      expect(why("png", body(ihdr, pngChunk(type, [0, 0, 0, 2, 0, 0, 0, 0]), idat))).toBe(
        "animated",
      );
    }
    // Other chunks before the IDAT, ancillary or not, are walked over.
    expect(
      ok("png", body(ihdr, pngChunk("PLTE", [0, 0, 0]), pngChunk("tEXt", [65, 0, 66]), idat)),
    ).toEqual(size(3, 2));
  });

  test("one test for each form: acTL, fcTL and fdAT after the first IDAT refuse as they do before it", () => {
    const iend = pngChunk("IEND", []);
    expect(
      why("png", body(ihdr, idat, pngChunk("acTL", [0, 0, 0, 2, 0, 0, 0, 0]), idat, iend)),
    ).toBe("animated");
    expect(why("png", body(ihdr, idat, pngChunk("fcTL", Array(26).fill(0)), iend))).toBe(
      "animated",
    );
    expect(why("png", body(ihdr, idat, idat, pngChunk("fdAT", [0, 0, 0, 1, 1]), iend))).toBe(
      "animated",
    );
    // After IEND the walk has ended: whatever follows is not read as a chunk.
    expect(ok("png", body(ihdr, idat, iend, Uint8Array.from([0xff, 0xff, 0xff])))).toEqual(
      size(3, 2),
    );
    expect(ok("png", body(ihdr, idat, iend))).toEqual(size(3, 2));
  });

  test("a chunk length past the end of the file refuses, as does one cut in its type", () => {
    const whole = body(ihdr, pngChunk("tEXt", [1, 2, 3, 4]), idat);
    const at = ihdr.length + 8;
    for (let cut = 8 + ihdr.length + 1; cut < at + 4 + 8; cut += 1) {
      expect({ cut, result: why("png", whole.slice(0, cut)) }).toEqual({ cut, result: "header" });
    }
    expect(why("png", body(ihdr, join(be32(0xffffffff), text("tEXt"))))).toBe("header");
    expect(why("png", body(ihdr, join(be32(0x7fffffff), text("acTL"), [0, 0])))).toBe("header");
    // Ends exactly between chunks before any IDAT: a header-only PNG, as the bounds tests make.
    expect(ok("png", body(ihdr))).toEqual(size(3, 2));
    expect(ok("png", body(ihdr, pngChunk("tEXt", [1])))).toEqual(size(3, 2));
  });
});

describe("WebP animation (W-1)", () => {
  const vp8xFlags = (flags: number, ...more: Uint8Array[]) =>
    riff(chunk("VP8X", [flags, 0, 0, 0, ...le24(2), ...le24(1)]), ...more);
  const still = chunk("VP8L", [0x2f, ...le32(2 + (1 << 14)), 0, 0]);

  test("the real animated WebP refuses, the real still ones are taken", () => {
    expect(why("webp", WEBP_ANIM_3X2)).toBe("animated");
    expect(ok("webp", WEBP_ALPHA_3X2)).toEqual(size(3, 2));
    expect(ok("webp", WEBP_LOSSY_3X2)).toEqual(size(3, 2));
    expect(ok("webp", WEBP_LOSSLESS_3X2)).toEqual(size(3, 2));
  });

  test("a VP8X with the animation flag refuses, wherever the other flags stand", () => {
    expect(why("webp", vp8xFlags(0x02, still))).toBe("animated");
    expect(why("webp", vp8xFlags(0x02 | 0x10, still))).toBe("animated");
    expect(why("webp", vp8xFlags(0xff, still))).toBe("animated");
    expect(why("webp", vp8xFlags(0x02))).toBe("animated");
  });

  test("a still VP8X with alpha, an ICC profile, EXIF or XMP is taken", () => {
    for (const flags of [0x10, 0x20, 0x08, 0x04, 0x10 | 0x20 | 0x08 | 0x04]) {
      expect(
        ok("webp", vp8xFlags(flags, chunk("ICCP", [1, 2]), still, chunk("EXIF", [1]))),
      ).toEqual(size(3, 2));
    }
  });

  test("a first chunk that is plain VP8 or VP8L, with ANIM or ANMF later, refuses", () => {
    const lossy = vp8(2, 1).slice(12);
    expect(why("webp", riff(lossy, chunk("ANMF", [0, 0, 0, 0])))).toBe("animated");
    expect(why("webp", riff(lossy, chunk("EXIF", [1, 2]), chunk("ANIM", [0, 0, 0, 0, 0, 0])))).toBe(
      "animated",
    );
    expect(why("webp", riff(still, chunk("ANMF", [0, 0, 0, 0])))).toBe("animated");
    expect(why("webp", riff(still, chunk("ANIM", [0, 0, 0, 0, 0, 0])))).toBe("animated");
    expect(ok("webp", riff(lossy, chunk("EXIF", [1, 2])))).toEqual(size(2, 1));
  });

  test("an ANIM or an ANMF chunk anywhere refuses, though the flag is clear", () => {
    expect(why("webp", vp8xFlags(0, still, chunk("ANMF", Array(16).fill(0))))).toBe("animated");
    expect(why("webp", vp8xFlags(0, chunk("ANIM", [0, 0, 0, 0, 0, 0]), still))).toBe("animated");
    expect(
      why(
        "webp",
        vp8xFlags(0, chunk("EXIF", [1, 2, 3]), chunk("XMP ", [1]), still, chunk("ANMF", [])),
      ),
    ).toBe("animated");
    expect(
      why("webp", riff(chunk("VP8L", [0x2f, ...le32(2 + (1 << 14)), 0, 0]), chunk("ANMF", []))),
    ).toBe("animated");
  });

  test("a chunk's declared size past the end of the file refuses; an odd size is padded to even", () => {
    const whole = vp8xFlags(0, still, chunk("EXIF", [1, 2, 3]));
    expect(ok("webp", whole)).toEqual(size(3, 2));
    expect(why("webp", whole.slice(0, whole.length - 2))).toBe("header");
    expect(why("webp", whole.slice(0, whole.length - 5))).toBe("header");
    // The pad of the last odd chunk is not needed to be there.
    expect(ok("webp", whole.slice(0, whole.length - 1))).toEqual(size(3, 2));
    const huge = join(vp8xFlags(0), text("ANMF"), le32(0xffffffff));
    expect(why("webp", huge)).toBe("header");
    // An ANMF whose pad byte hides the next chunk's start: the walk steps by size padded to even.
    expect(why("webp", vp8xFlags(0, chunk("JUNK", [1, 2, 3]), chunk("ANMF", [])))).toBe("animated");
    // A trailing stub of fewer than 8 bytes is a header.
    expect(why("webp", join(vp8xFlags(0, still), [1, 2, 3]))).toBe("header");
  });
});

describe("what the check does with bytes it should not trust (W-1)", () => {
  // A seeded generator, so a failure repeats.
  const generator = (seed: number) => () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed;
  };
  const files: readonly [PictureExtension, Uint8Array][] = [
    ["png", PNG_RGB_3X2],
    ["png", APNG_3X2],
    ["gif", GIF_3X2],
    ["gif", GIF_ANIM_3X2],
    ["webp", WEBP_ALPHA_3X2],
    ["webp", WEBP_ANIM_3X2],
    ["jpg", JPEG_BASE_3X2],
  ];

  test("every cut and many flipped bytes of each real file give a verdict, and never throw", () => {
    const next = generator(124);
    for (const [extension, bytes] of files) {
      for (let length = 0; length <= bytes.length; length += 1) {
        expect(() => checkPicture(extension, bytes.slice(0, length))).not.toThrow();
      }
      for (let round = 0; round < 400; round += 1) {
        const copy = bytes.slice();
        for (let flips = 1 + (next() % 3); flips > 0; flips -= 1)
          copy[next() % copy.length] = next() & 255;
        expect(() => checkPicture(extension, copy)).not.toThrow();
      }
    }
  });

  test("a 2 MiB file of chunks as short as a format allows is walked in a time that does not grow past a pass", () => {
    const SIZE = 2 * 1024 * 1024;
    const worst: [PictureExtension, Uint8Array][] = [];
    // PNG: 12-byte empty chunks of an ancillary type, then an IDAT.
    const pngBig = new Uint8Array(SIZE);
    pngBig.set(png(1, 1).slice(0, 33));
    for (let at = 33; at + 12 <= SIZE; at += 12)
      pngBig.set([0, 0, 0, 0, 0x74, 0x45, 0x58, 0x74], at);
    worst.push(["png", pngBig]);
    // WebP: 8-byte empty chunks after the canvas.
    const webpBig = new Uint8Array(SIZE);
    webpBig.set(vp8x(1, 1).slice(0, 30));
    for (let at = 30; at + 8 <= SIZE; at += 8)
      webpBig.set([0x4a, 0x55, 0x4e, 0x4b, 0, 0, 0, 0], at);
    worst.push(["webp", webpBig]);
    // GIF: 3-byte comment extensions (0x21, 0xfe, 0) after one image.
    const gifBig = new Uint8Array(SIZE);
    gifBig.set(gif(1, 1).slice(0, -1));
    for (let at = gif(1, 1).length - 1; at + 3 <= SIZE; at += 3) gifBig.set([0x21, 0xfe, 0], at);
    worst.push(["gif", gifBig]);
    for (const [extension, bytes] of worst) {
      const started = performance.now();
      const result = checkPicture(extension, bytes);
      const took = performance.now() - started;
      // Every chunk is stepped over once: a 2 MiB file takes milliseconds.
      expect({ extension, took: took < 250 }).toEqual({ extension, took: true });
      expect(result.ok || result.reason === "header").toBe(true);
    }
  });
});

describe("the bounds on the size the header declares", () => {
  const SIDE = LINK_PICTURE_SIDE;
  const PIXELS = LINK_PICTURE_PIXELS;
  const cases = [
    ["png", png],
    ["gif", (w: number, h: number) => gif(w, h)],
    ["jpg", (w: number, h: number) => jpeg(w, h)],
    ["webp", vp8x],
  ] as const;

  test.each(cases)(
    "%s: a side of 1 and of 8,192 is taken, 0 and 8,193 are not",
    (extension, make) => {
      // GIF and JPEG sizes are 16 bits wide, so a side of 0 is writable in each.
      expect(ok(extension, make(1, 1))).toEqual(size(1, 1));
      expect(ok(extension, make(SIDE, 1))).toEqual(size(SIDE, 1));
      expect(ok(extension, make(1, SIDE))).toEqual(size(1, SIDE));
      expect(why(extension, make(SIDE + 1, 1))).toBe("size");
      expect(why(extension, make(1, SIDE + 1))).toBe("size");
      if (extension !== "webp") {
        expect(why(extension, make(0, 5))).toBe("size");
        expect(why(extension, make(5, 0))).toBe("size");
      }
    },
  );

  test.each(cases)("%s: 16 million pixels are taken, one more is not", (extension, make) => {
    expect(ok(extension, make(4000, 4000))).toEqual(size(4000, 4000));
    expect(ok(extension, make(SIDE, 1953))).toEqual(size(SIDE, 1953)); // 15,998,976
    expect(why(extension, make(SIDE, 1954))).toBe("size"); // 16,007,168
    expect(why(extension, make(4001, 4000))).toBe("size"); // 16,004,000
    expect(PIXELS).toBe(16_000_000);
  });

  test("a size of 0 in a PNG, a JPEG, a GIF and a VP8 frame", () => {
    expect(why("png", png(0, 0))).toBe("size");
    expect(why("webp", vp8(0, 5))).toBe("size");
    expect(why("webp", vp8(5, 0))).toBe("size");
  });
});
