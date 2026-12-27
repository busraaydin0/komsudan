import { createHash, timingSafeEqual } from "node:crypto";

/**
 * Sabit zamanlı karşılaştırma (gizli anahtar, webhook imzası, OTP özeti).
 * `===` ilk farklı karakterde durur; yanıt süresinden anahtarın ön eki tahmin edilebilir.
 * Önce SHA-256'ya indirgenir: uzunluk farkı da süreyi değiştirmez.
 */
export function safeEqual(a: string, b: string): boolean {
  const ha = createHash("sha256").update(a, "utf8").digest();
  const hb = createHash("sha256").update(b, "utf8").digest();
  return timingSafeEqual(ha, hb) && a.length === b.length;
}
