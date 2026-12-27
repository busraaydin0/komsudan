import { ApiError } from "@/lib/errors";

/**
 * Yüklenen fotoğraftan meta veriyi (EXIF: GPS konumu, cihaz modeli, çekim zamanı; XMP; IPTC; yorum) siler.
 * Kapı fotoğrafı veya portföy fotoğrafı ev konumunu sızdırmasın (KVKK). Piksel verisine dokunulmaz,
 * yeniden kodlama yok. JPEG'de yalnız yönlendirme (Orientation) korunur; yoksa telefon fotoğrafı yan döner.
 */
export function stripImageMetadata(buf: Buffer, mime: string): Buffer {
  if (mime === "image/jpeg") return stripJpeg(buf);
  if (mime === "image/png") return stripPng(buf);
  if (mime === "image/webp") return stripWebp(buf);
  return buf;
}

function broken(): never {
  throw new ApiError(400, "Fotoğraf dosyası okunamadı.", "VALIDATION_ERROR");
}

// ---------- JPEG ----------

/** EXIF (TIFF) bloğundan IFD0 Orientation (0x0112) değerini okur; yoksa null. */
function readExifOrientation(seg: Buffer): number | null {
  // seg: "Exif\0\0" + TIFF
  if (seg.length < 14 || seg.toString("latin1", 0, 6) !== "Exif\0\0") return null;
  const tiff = seg.subarray(6);
  const order = tiff.toString("latin1", 0, 2);
  const le = order === "II";
  if (!le && order !== "MM") return null;
  const u16 = (o: number) => (le ? tiff.readUInt16LE(o) : tiff.readUInt16BE(o));
  const u32 = (o: number) => (le ? tiff.readUInt32LE(o) : tiff.readUInt32BE(o));
  try {
    const ifd = u32(4);
    const count = u16(ifd);
    for (let i = 0; i < count; i++) {
      const e = ifd + 2 + i * 12;
      if (u16(e) === 0x0112) {
        const v = u16(e + 8);
        return v >= 1 && v <= 8 ? v : null;
      }
    }
  } catch {
    return null;
  }
  return null;
}

/** Yalnız Orientation içeren en küçük EXIF APP1 segmenti (big-endian TIFF). */
function orientationApp1(orientation: number): Buffer {
  const tiff = Buffer.alloc(8 + 2 + 12 + 4);
  tiff.write("MM", 0, "latin1");
  tiff.writeUInt16BE(42, 2);
  tiff.writeUInt32BE(8, 4); // IFD0 ofseti
  tiff.writeUInt16BE(1, 8); // 1 kayıt
  tiff.writeUInt16BE(0x0112, 10); // Orientation
  tiff.writeUInt16BE(3, 12); // SHORT
  tiff.writeUInt32BE(1, 14); // adet
  tiff.writeUInt16BE(orientation, 18);
  tiff.writeUInt32BE(0, 22); // sonraki IFD yok
  const payload = Buffer.concat([Buffer.from("Exif\0\0", "latin1"), tiff]);
  const head = Buffer.alloc(4);
  head.writeUInt16BE(0xffe1, 0);
  head.writeUInt16BE(payload.length + 2, 2);
  return Buffer.concat([head, payload]);
}

function stripJpeg(buf: Buffer): Buffer {
  if (buf.length < 4 || buf[0] !== 0xff || buf[1] !== 0xd8) broken();
  const out: Buffer[] = [buf.subarray(0, 2)];
  let orientation: number | null = null;
  let orientationWritten = false;
  let i = 2;
  while (i < buf.length) {
    if (buf[i] !== 0xff) broken();
    // Dolgu 0xFF baytları
    while (i < buf.length && buf[i] === 0xff) i++;
    if (i >= buf.length) broken();
    const marker = buf[i]!;
    const markerStart = i - 1;
    i++;
    // Uzunluksuz işaretçiler
    if (marker === 0xd9) {
      // EOI: sonrasına eklenmiş veri (MPF ikincil görüntüler, kendi EXIF'leriyle) atılır.
      out.push(buf.subarray(markerStart, i));
      return Buffer.concat(out);
    }
    if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) {
      out.push(buf.subarray(markerStart, i));
      continue;
    }
    if (i + 2 > buf.length) broken();
    const len = buf.readUInt16BE(i);
    if (len < 2 || i + len > buf.length) broken();
    const segEnd = i + len;
    const data = buf.subarray(i + 2, segEnd);

    if (marker === 0xda) {
      // SOS: başlık + sıkıştırılmış veri olduğu gibi kopyalanır. Veri, 0xFF'den sonra 0x00 (dolgu) veya
      // RST gelmeyen ilk işaretçide biter (progresif JPEG'de sonraki DHT/SOS; sonunda EOI).
      if (orientation && orientation !== 1 && !orientationWritten) {
        out.push(orientationApp1(orientation));
        orientationWritten = true;
      }
      let j = segEnd;
      while (j + 1 < buf.length) {
        if (buf[j] === 0xff) {
          const next = buf[j + 1]!;
          if (next !== 0x00 && next !== 0xff && !(next >= 0xd0 && next <= 0xd7)) break;
        }
        j++;
      }
      if (j + 1 >= buf.length) broken();
      out.push(buf.subarray(markerStart, j));
      i = j;
      continue;
    }

    const isApp1 = marker === 0xe1; // EXIF (GPS dahil) ve XMP
    const isMetadata =
      isApp1 ||
      marker === 0xed || // APP13: Photoshop / IPTC
      marker === 0xfe || // COM: yorum
      (marker >= 0xe3 && marker <= 0xef && marker !== 0xee); // APP3–APP15 (üretici blokları), APP14 Adobe kalır

    if (isApp1 && orientation === null) orientation = readExifOrientation(data);

    if (!isMetadata) {
      // SOF/DQT/DHT ilk geldiğinde yönlendirmeyi JFIF/ICC sonrasına, görüntü tablolarından önce yaz.
      const isAppHeader = marker === 0xe0 || marker === 0xe2 || marker === 0xee;
      if (!isAppHeader && orientation && orientation !== 1 && !orientationWritten) {
        out.push(orientationApp1(orientation));
        orientationWritten = true;
      }
      out.push(buf.subarray(markerStart, segEnd));
    }
    i = segEnd;
  }
  broken();
}

// ---------- PNG ----------

const PNG_DROP = new Set(["eXIf", "tEXt", "zTXt", "iTXt", "tIME"]);

function stripPng(buf: Buffer): Buffer {
  if (buf.length < 8) broken();
  const out: Buffer[] = [buf.subarray(0, 8)];
  let i = 8;
  while (i + 12 <= buf.length) {
    const len = buf.readUInt32BE(i);
    const type = buf.toString("latin1", i + 4, i + 8);
    const end = i + 12 + len;
    if (end > buf.length) broken();
    if (!PNG_DROP.has(type)) out.push(buf.subarray(i, end));
    i = end;
    if (type === "IEND") return Buffer.concat(out);
  }
  broken();
}

// ---------- WebP ----------

function stripWebp(buf: Buffer): Buffer {
  if (buf.length < 12) broken();
  const chunks: Buffer[] = [];
  let i = 12;
  while (i + 8 <= buf.length) {
    const type = buf.toString("latin1", i, i + 4);
    const len = buf.readUInt32LE(i + 4);
    const end = i + 8 + len + (len % 2);
    if (i + 8 + len > buf.length) broken();
    const chunk = Buffer.from(buf.subarray(i, Math.min(end, buf.length)));
    if (type === "VP8X" && chunk.length >= 9) {
      // Bayraklar: 0x08 EXIF, 0x04 XMP → temizle
      chunk[8] = chunk[8]! & ~0x0c;
    }
    if (type !== "EXIF" && type !== "XMP ") chunks.push(chunk);
    i = end;
  }
  const body = Buffer.concat(chunks);
  const header = Buffer.alloc(12);
  header.write("RIFF", 0, "latin1");
  header.writeUInt32LE(body.length + 4, 4);
  header.write("WEBP", 8, "latin1");
  return Buffer.concat([header, body]);
}
