/**
 * Telefon kamerası fotoğrafları (12–48 MP, 3–15 MB, iPhone'da HEIC kaynaklı) sunucu sınırını (2,5 MB)
 * aşar ve mobil ağda yavaş gider. Yüklemeden önce tarayıcıda en uzun kenar UPLOAD_MAX_SIDE olacak
 * şekilde küçültülür ve JPEG'e çevrilir. Canvas çıktısında EXIF/GPS yoktur (sunucu da ayrıca siler).
 */
export const UPLOAD_MAX_SIDE = 1600;
const JPEG_QUALITY = 0.82;
/** Bu boyutun altındaki JPEG/PNG/WebP olduğu gibi gider (zaten küçük). */
const SMALL_ENOUGH = 900 * 1024;

/** En uzun kenarı `max` olacak şekilde oranı koruyan boyut; küçükse dokunmaz. */
export function fitWithin(width: number, height: number, max = UPLOAD_MAX_SIDE) {
  const w = Math.max(1, Math.round(width));
  const h = Math.max(1, Math.round(height));
  const longest = Math.max(w, h);
  if (longest <= max) return { width: w, height: h };
  const k = max / longest;
  return { width: Math.max(1, Math.round(w * k)), height: Math.max(1, Math.round(h * k)) };
}

const PASS_THROUGH = new Set(["image/jpeg", "image/png", "image/webp"]);

async function decode(file: File): Promise<{ source: CanvasImageSource; width: number; height: number; close: () => void }> {
  if (typeof createImageBitmap === "function") {
    try {
      const bmp = await createImageBitmap(file, { imageOrientation: "from-image" });
      return { source: bmp, width: bmp.width, height: bmp.height, close: () => bmp.close() };
    } catch {
      // Eski Safari: aşağıdaki <img> yoluna düş.
    }
  }
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.decoding = "async";
    img.src = url;
    await img.decode();
    return { source: img, width: img.naturalWidth, height: img.naturalHeight, close: () => URL.revokeObjectURL(url) };
  } catch (e) {
    URL.revokeObjectURL(url);
    throw e;
  }
}

/** Yüklemeye hazır dosya: küçültülmüş JPEG ve ASCII ad. Küçültme olmazsa orijinal (ASCII adla) döner. */
export async function prepareUploadImage(file: File): Promise<File> {
  const named = (blob: Blob, type: string) => {
    const ext = type.includes("png") ? "png" : type.includes("webp") ? "webp" : "jpg";
    return new File([blob], `photo.${ext}`, { type });
  };
  if (typeof document === "undefined") return named(file, file.type || "image/jpeg");
  if (PASS_THROUGH.has(file.type) && file.size <= SMALL_ENOUGH) return named(file, file.type);
  try {
    const img = await decode(file);
    try {
      const size = fitWithin(img.width, img.height);
      const canvas = document.createElement("canvas");
      canvas.width = size.width;
      canvas.height = size.height;
      const ctx = canvas.getContext("2d");
      if (!ctx) throw new Error("canvas");
      ctx.drawImage(img.source, 0, 0, size.width, size.height);
      const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", JPEG_QUALITY));
      if (!blob) throw new Error("toBlob");
      return named(blob, "image/jpeg");
    } finally {
      img.close();
    }
  } catch {
    // Çözülemeyen biçim: olduğu gibi gönder; sunucu anlaşılır bir hata döner.
    return named(file, file.type || "image/jpeg");
  }
}
