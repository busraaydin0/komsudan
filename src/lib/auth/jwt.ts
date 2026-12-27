import { SignJWT, jwtVerify } from "jose";

export const ACCESS_TTL_SEC = 15 * 60;
export const REFRESH_TTL_SEC = 30 * 86400;

export type AccessPayload = {
  sub: string;
  role: string;
  /** İmza zamanı (sn). Çıkış sonrası iptal kontrolü için. */
  iat: number;
};

/** Algoritma sabit: başlıktaki `alg` (none, RS256 …) dikkate alınmaz. */
const JWT_ALG = "HS256";
const JWT_ISSUER = "komsudan";
const JWT_AUDIENCE = "komsudan-app";

/** Eski .env.example değeri; herkese açık olduğu için üretimde kabul edilmez. */
const EXAMPLE_SECRETS = new Set(["change-me-to-a-long-random-string-at-least-32-chars"]);

export function requireJwtSecret() {
  const raw = process.env.JWT_SECRET?.trim() ?? "";
  if (raw.length < 32) {
    throw new Error(
      "JWT_SECRET yok veya 32 karakterden kısa. Rastgele üretilmez — .env dosyasına en az 32 karakter yazın (bkz. .env.example).",
    );
  }
  if (
    process.env.NODE_ENV === "production" &&
    (EXAMPLE_SECRETS.has(raw) || raw.toLowerCase().startsWith("change-me"))
  ) {
    throw new Error("JWT_SECRET örnek değerde kalmış. Üretimde `openssl rand -hex 32` ile yeni bir anahtar yazın.");
  }
  return raw;
}

function secretKey() {
  return new TextEncoder().encode(requireJwtSecret());
}

export async function signAccess(userId: string, role: string) {
  return new SignJWT({ role })
    .setProtectedHeader({ alg: JWT_ALG, typ: "JWT" })
    .setSubject(userId)
    .setIssuer(JWT_ISSUER)
    .setAudience(JWT_AUDIENCE)
    .setIssuedAt()
    .setExpirationTime(`${ACCESS_TTL_SEC}s`)
    .sign(secretKey());
}

export async function verifyAccess(token: string): Promise<AccessPayload | null> {
  try {
    const { payload } = await jwtVerify(token, secretKey(), {
      algorithms: [JWT_ALG],
      issuer: JWT_ISSUER,
      audience: JWT_AUDIENCE,
      requiredClaims: ["sub", "iat", "exp"],
    });
    if (typeof payload.sub !== "string" || typeof payload.role !== "string" || typeof payload.iat !== "number") {
      return null;
    }
    return { sub: payload.sub, role: payload.role, iat: payload.iat };
  } catch {
    return null;
  }
}
