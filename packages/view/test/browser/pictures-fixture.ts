// Real pictures for the browser tests of the Markdown view (page contract, 3.1; threat model, T-16):
// a wide PNG built here, so that a picture wider than the document can be shown, and a JPEG, a GIF and
// a WebP of 3 x 2 pixels, as hex, made with Pillow 12.0.0 and drawn by Chromium at the size their
// headers say (the same files as the session process's own tests, which the view's tests may not
// import).

import { crc32, deflateSync } from "node:zlib";

const bytes = (hex: string): Uint8Array => Uint8Array.from(Buffer.from(hex, "hex"));

const chunk = (type: string, data: Buffer): Buffer => {
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type, "latin1"), data]);
  const check = Buffer.alloc(4);
  check.writeUInt32BE(crc32(body) >>> 0);
  return Buffer.concat([length, body, check]);
};

/** A PNG of `width` x `height` pixels, in one flat colour. */
export const pngOf = (width: number, height: number): Uint8Array => {
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header[8] = 8;
  header[9] = 2;
  const row = Buffer.concat([Buffer.from([0]), Buffer.alloc(width * 3, 0x66)]);
  const pixels = Buffer.concat(Array.from({ length: height }, () => row));
  return Uint8Array.from(
    Buffer.concat([
      Buffer.from("89504e470d0a1a0a", "hex"),
      chunk("IHDR", header),
      chunk("IDAT", deflateSync(pixels)),
      chunk("IEND", Buffer.alloc(0)),
    ]),
  );
};

export const JPEG_3X2 = bytes(
  "ffd8ffe000104a46494600010100000100010000ffdb004300100b0c0e0c0a100e0d0e1211101318281a1816" +
    "16183123251d283a333d3c3933383740485c4e404457453738506d51575f626768673e4d71797064785c6567" +
    "63ffdb0043011112121815182f1a1a2f63423842636363636363636363636363636363636363636363636363" +
    "6363636363636363636363636363636363636363636363636363ffc000110800020003030122000211010311" +
    "01ffc4001f0000010501010101010100000000000000000102030405060708090a0bffc400b5100002010303" +
    "020403050504040000017d01020300041105122131410613516107227114328191a1082342b1c11552d1f024" +
    "33627282090a161718191a25262728292a3435363738393a434445464748494a535455565758595a63646566" +
    "6768696a737475767778797a838485868788898a92939495969798999aa2a3a4a5a6a7a8a9aab2b3b4b5b6b7" +
    "b8b9bac2c3c4c5c6c7c8c9cad2d3d4d5d6d7d8d9dae1e2e3e4e5e6e7e8e9eaf1f2f3f4f5f6f7f8f9faffc400" +
    "1f0100030101010101010101010000000000000102030405060708090a0bffc400b511000201020404030407" +
    "05040400010277000102031104052131061241510761711322328108144291a1b1c109233352f0156272d10a" +
    "162434e125f11718191a262728292a35363738393a434445464748494a535455565758595a63646566676869" +
    "6a737475767778797a82838485868788898a92939495969798999aa2a3a4a5a6a7a8a9aab2b3b4b5b6b7b8b9" +
    "bac2c3c4c5c6c7c8c9cad2d3d4d5d6d7d8d9dae2e3e4e5e6e7e8e9eaf2f3f4f5f6f7f8f9faffda000c030100" +
    "02110311003f00c58892a7273f337f3345145724fe267d347647ffd9",
);

export const GIF_3X2 = bytes(
  "47494638376103000200810000cc0000cc3300cc33330000ff2c000000000300020000080900050010206040" +
    "8080003b",
);

export const WEBP_3X2 = bytes(
  "5249464622000000574542505650384c150000002f024000000f301e83fc8ffff90f1ebce020a2ff1100",
);
