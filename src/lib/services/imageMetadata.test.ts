import { describe, expect, it } from "vitest";
import { ApiError } from "@/lib/errors";
import { stripImageMetadata } from "./imageMetadata";

function seg(marker: number, payload: Buffer) {
  const head = Buffer.alloc(4);
  head.writeUInt16BE(0xff00 | marker, 0);
  head.writeUInt16BE(payload.length + 2, 2);
  return Buffer.concat([head, payload]);
}

/** Küçük-endian EXIF: IFD0 = Orientation 8 + GPS IFD işaretçisi; GPS bloğunda gizli metin. */
function exifWithGps() {
  const tiff = Buffer.alloc(64);
  tiff.write("II", 0, "latin1");
  tiff.writeUInt16LE(42, 2);
  tiff.writeUInt32LE(8, 4);
  tiff.writeUInt16LE(2, 8);
  tiff.writeUInt16LE(0x0112, 10); // Orientation
  tiff.writeUInt16LE(3, 12);
  tiff.writeUInt32LE(1, 14);
  tiff.writeUInt16LE(8, 18);
  tiff.writeUInt16LE(0x8825, 22); // GPS IFD
  tiff.writeUInt16LE(4, 24);
  tiff.writeUInt32LE(1, 26);
  tiff.writeUInt32LE(40, 30);
  tiff.write("GPS-39.9-32.8-SECRET", 40, "latin1");
  return Buffer.concat([Buffer.from("Exif\0\0", "latin1"), tiff]);
}

function fakeJpeg() {
  return Buffer.concat([
    Buffer.from([0xff, 0xd8]),
    seg(0xe0, Buffer.from("JFIF\0\x01\x01\0\0\x01\0\x01\0\0", "latin1")),
    seg(0xe1, exifWithGps()),
    seg(0xe1, Buffer.from("http://ns.adobe.com/xap/1.0/\0<xmp>XMP-SECRET</xmp>", "latin1")),
    seg(0xfe, Buffer.from("COMMENT-SECRET", "latin1")),
    seg(0xdb, Buffer.alloc(65, 1)), // DQT
    seg(0xda, Buffer.from([1, 1, 0, 0, 0x3f, 0])), // SOS başlığı
    Buffer.from([0x12, 0xff, 0x00, 0x34, 0xff, 0xd0, 0x56]), // sıkıştırılmış veri (dolgu + RST)
    Buffer.from([0xff, 0xd9]),
    Buffer.from("TRAILING-SECRET", "latin1"),
  ]);
}

describe("fotoğraf meta verisi (EXIF/GPS) silinir", () => {
  it("JPEG: GPS, XMP, yorum ve EOI sonrası veri gider; Orientation ve görüntü verisi kalır", () => {
    const out = stripImageMetadata(fakeJpeg(), "image/jpeg");
    const text = out.toString("latin1");
    expect(text).not.toContain("SECRET");
    expect(out.subarray(0, 2)).toEqual(Buffer.from([0xff, 0xd8]));
    expect(out.subarray(-2)).toEqual(Buffer.from([0xff, 0xd9]));
    // Yalnız Orientation=8 içeren EXIF yazıldı (big-endian TIFF).
    expect(out.includes(Buffer.from([0x01, 0x12, 0x00, 0x03, 0, 0, 0, 1, 0x00, 0x08]))).toBe(true);
    expect(out.includes(Buffer.from([0x12, 0xff, 0x00, 0x34, 0xff, 0xd0, 0x56]))).toBe(true);
    expect(text).toContain("JFIF");
  });

  it("PNG: eXIf / tEXt parçaları gider, IHDR/IDAT/IEND kalır", () => {
    const chunk = (type: string, data: Buffer) => {
      const len = Buffer.alloc(4);
      len.writeUInt32BE(data.length);
      return Buffer.concat([len, Buffer.from(type, "latin1"), data, Buffer.alloc(4)]);
    };
    const png = Buffer.concat([
      Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
      chunk("IHDR", Buffer.alloc(13)),
      chunk("eXIf", Buffer.from("GPS-SECRET")),
      chunk("tEXt", Buffer.from("Comment\0SECRET")),
      chunk("IDAT", Buffer.from("pixels")),
      chunk("IEND", Buffer.alloc(0)),
    ]);
    const out = stripImageMetadata(png, "image/png").toString("latin1");
    expect(out).not.toContain("SECRET");
    expect(out).toContain("IHDR");
    expect(out).toContain("pixels");
    expect(out).toContain("IEND");
  });

  it("WebP: EXIF/XMP parçaları ve VP8X bayrakları temizlenir, RIFF boyu güncellenir", () => {
    const chunk = (type: string, data: Buffer) => {
      const len = Buffer.alloc(4);
      len.writeUInt32LE(data.length);
      return Buffer.concat([Buffer.from(type, "latin1"), len, data, data.length % 2 ? Buffer.alloc(1) : Buffer.alloc(0)]);
    };
    const vp8x = Buffer.alloc(10);
    vp8x[0] = 0x0c;
    const body = Buffer.concat([chunk("VP8X", vp8x), chunk("VP8 ", Buffer.from("frame!")), chunk("EXIF", Buffer.from("GPS-SECRET"))]);
    const head = Buffer.alloc(12);
    head.write("RIFF", 0, "latin1");
    head.writeUInt32LE(body.length + 4, 4);
    head.write("WEBP", 8, "latin1");
    const out = stripImageMetadata(Buffer.concat([head, body]), "image/webp");
    expect(out.toString("latin1")).not.toContain("SECRET");
    expect(out.readUInt32LE(4)).toBe(out.length - 8);
    expect(out[20]! & 0x0c).toBe(0);
  });

  it("yapısı bozuk JPEG 400 ile reddedilir (meta veri sızdırarak kaydedilmez)", () => {
    expect(() => stripImageMetadata(Buffer.from([0xff, 0xd8, 0xff, 0xe1, 0xff, 0xff]), "image/jpeg")).toThrow(ApiError);
  });
});
