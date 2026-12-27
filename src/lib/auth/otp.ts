import { createHmac } from "node:crypto";
import { requireJwtSecret } from "./jwt";
import { logger } from "@/lib/logger";

export const OTP_TTL_MS = 5 * 60 * 1000;
export const OTP_MAX_ATTEMPTS = 5;
export const OTP_PER_MINUTE = 1;
export const OTP_PER_HOUR = 5;

/**
 * Kod düz SHA-256 yerine sunucu anahtarıyla (pepper) HMAC'lenir: 6 hane = 10^6 olasılık; DB sızsa bile
 * anahtar olmadan özet çevrimdışı denenemez.
 */
export function hashOtp(phone: string, code: string) {
  return createHmac("sha256", requireJwtSecret()).update(`otp:${phone}:${code}`).digest("hex");
}

let warned = false;

export function echoOtp() {
  const echo = process.env.NODE_ENV !== "production" || process.env.OTP_ECHO === "1";
  if (echo && process.env.NODE_ENV === "production" && !warned) {
    warned = true;
    // Kodun kendisi asla loglanmaz; yalnız modun açık olduğu uyarısı.
    logger.warn("OTP_ECHO=1: giriş kodu yanıtta gösteriliyor (demo modu). Gerçek SMS bağlanınca kapatın.");
  }
  return echo;
}
