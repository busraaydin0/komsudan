import { ApiError } from "@/lib/errors";

/**
 * Süreç içi kayan pencere sınırlayıcı. Uygulama tek süreç (SQLite, `next start`) çalıştığı için yeterli;
 * birden çok örneğe ölçeklenirse Redis gibi paylaşılan bir depoya taşınmalı.
 * Yeniden başlatmada sayaçlar sıfırlanır; telefon başına OTP limitleri ise DB'de kalıcıdır.
 */
const g = globalThis as typeof globalThis & { __komsuRateLimit?: Map<string, number[]> };
const hits = (g.__komsuRateLimit ??= new Map<string, number[]>());
const MAX_KEYS = 50_000;

/** Limit aşılmadıysa isteği sayar ve true döner; aşıldıysa saymadan false. */
export function takeToken(key: string, limit: number, windowMs: number, nowMs = Date.now()): boolean {
  const recent = (hits.get(key) ?? []).filter((t) => nowMs - t < windowMs);
  if (recent.length >= limit) {
    hits.set(key, recent);
    return false;
  }
  recent.push(nowMs);
  hits.set(key, recent);
  if (hits.size > MAX_KEYS) {
    // Bellek tavanı: en eski anahtarlar düşer (Map ekleme sırasını korur).
    for (const k of hits.keys()) {
      hits.delete(k);
      if (hits.size <= MAX_KEYS * 0.9) break;
    }
  }
  return true;
}

export function assertRateLimit(
  key: string,
  limit: number,
  windowMs: number,
  message = "Çok fazla istek. Biraz sonra tekrar dene.",
) {
  if (!takeToken(key, limit, windowMs)) throw new ApiError(429, message, "RATE_LIMITED");
}

/**
 * İstemci IP'si. Railway kenar vekili `X-Real-IP`'yi kendisi yazar (istemci değeri ezilir).
 * Yoksa `X-Forwarded-For`: vekil gerçek IP'yi EN SONA ekler, istemcinin yazdığı (sahte) değerler
 * solda kalır; bu yüzden en sağdaki alınır. Vekil yoksa → "unknown" (tek kova; yerel geliştirme).
 */
export function clientIp(req: Request): string {
  const real = req.headers.get("x-real-ip")?.trim();
  if (real) return real;
  const xff = req.headers.get("x-forwarded-for");
  if (xff) {
    const parts = xff.split(",").map((s) => s.trim()).filter(Boolean);
    const last = parts[parts.length - 1];
    if (last) return last;
  }
  return "unknown";
}

/** OTP isteği: aynı IP'den farklı numaralara SMS bombası / numara taraması. */
export function assertOtpRequestRate(req: Request) {
  const ip = clientIp(req);
  assertRateLimit(`otp-req-min:${ip}`, 10, 60_000, "Bu ağdan çok fazla kod istendi. Bir dakika sonra tekrar dene.");
  assertRateLimit(`otp-req-hour:${ip}`, 60, 3_600_000, "Bu ağdan saatlik kod limiti doldu.");
}

/** OTP doğrulama: numara başına 5 deneme zaten var; IP başına da çok numaraya yayılan tahmin sınırlanır. */
export function assertOtpVerifyRate(req: Request) {
  assertRateLimit(`otp-verify:${clientIp(req)}`, 60, 10 * 60_000, "Çok fazla kod denemesi. Biraz sonra tekrar dene.");
}
