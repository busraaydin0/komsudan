import { ApiError } from "@/lib/errors";

/** JSON uçlarının en büyük gövdesi; en uzun alan (destek metni, not) bunun çok altında. */
export const JSON_BODY_MAX = 64 * 1024;

function tooLarge(): never {
  throw new ApiError(413, "İstek gövdesi çok büyük.", "PAYLOAD_TOO_LARGE");
}

/**
 * Gövdeyi en fazla `maxBytes` okur. Content-Length yalan söylese veya hiç olmasa (chunked) bile
 * sınır aşılınca okuma kesilir: büyük gövdeyle bellek tüketme (DoS) engellenir.
 */
export async function readBodyLimited(req: Request, maxBytes: number): Promise<Uint8Array> {
  const declared = Number(req.headers.get("content-length"));
  if (Number.isFinite(declared) && declared > maxBytes) tooLarge();
  if (!req.body) return new Uint8Array(0);
  const reader = req.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > maxBytes) {
      await reader.cancel().catch(() => undefined);
      tooLarge();
    }
    chunks.push(value);
  }
  const out = new Uint8Array(total);
  let offset = 0;
  for (const c of chunks) {
    out.set(c, offset);
    offset += c.byteLength;
  }
  return out;
}
