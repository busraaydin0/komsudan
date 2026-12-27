/**
 * HTTP güvenlik başlıkları ve CSRF (Origin) kontrolü.
 * `src/proxy.ts` (sayfa CSP nonce'u + /api Origin kontrolü) ve `next.config.ts` (statik başlıklar) kullanır.
 * Bu dosya Node/Edge bağımsızdır: yalnız Web API (URL, Headers) kullanır.
 */

/** MapLibre stil JSON'u, vektör karolar, glifler ve sprite'lar bu hosttan gelir (MapCanvas.tsx STYLE). */
export const MAP_TILE_ORIGIN = "https://tiles.openfreemap.org";

/** Kamera (kapı fotoğrafı) ve konum (harita) kendi alan adımızda açık; diğer güçlü API'ler kapalı. */
export const PERMISSIONS_POLICY = [
  "camera=(self)",
  "geolocation=(self)",
  "microphone=()",
  "payment=()",
  "usb=()",
  "serial=()",
  "bluetooth=()",
  "browsing-topics=()",
].join(", ");

/** HSTS: 2 yıl. preload listesine kendi alan adı olmadan girilmez; bu yüzden preload yok. */
export const HSTS_VALUE = "max-age=63072000; includeSubDomains";

/** JSON / fotoğraf yanıtları belge olarak açılsa bile hiçbir şey çalıştırmasın, çerçevelenmesin. */
export const API_CSP = "default-src 'none'; img-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'";

export type StaticHeader = { key: string; value: string };

/** Her yanıta (sayfa, API, statik dosya) eklenen başlıklar. CSP sayfalarda proxy'den gelir. */
export function staticSecurityHeaders(production: boolean): StaticHeader[] {
  const list: StaticHeader[] = [
    { key: "X-Content-Type-Options", value: "nosniff" },
    { key: "X-Frame-Options", value: "DENY" },
    { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
    { key: "Permissions-Policy", value: PERMISSIONS_POLICY },
    { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
    { key: "X-DNS-Prefetch-Control", value: "off" },
  ];
  // HSTS yalnız production'da; HTTP üzerinden gelen HSTS'yi tarayıcı zaten yok sayar (localhost güvenli).
  if (production) list.push({ key: "Strict-Transport-Security", value: HSTS_VALUE });
  return list;
}

/** Her istekte yeni, tahmin edilemez nonce (128 bit, base64). */
export function createNonce(): string {
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  let bin = "";
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin);
}

/**
 * Sayfa CSP'si. script-src nonce + 'strict-dynamic': yalnız sunucunun bu istek için imzaladığı
 * script'ler (Next çalışma zamanı, THEME_BOOT_SCRIPT) ve onların yüklediği chunk'lar çalışır;
 * enjekte edilmiş inline <script> veya yabancı alan adı çalışmaz.
 * style-src 'unsafe-inline': React `style={{}}` ve MapLibre inline stil özniteliği yazar; stil
 * enjeksiyonu script çalıştırmaz (bilinçli kabul).
 */
export function pageCsp(input: { nonce: string; dev: boolean; https: boolean }): string {
  const { nonce, dev, https } = input;
  const directives = [
    "default-src 'self'",
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'${dev ? " 'unsafe-eval'" : ""}`,
    "style-src 'self' 'unsafe-inline'",
    `img-src 'self' data: blob: ${MAP_TILE_ORIGIN}`,
    "font-src 'self' data:",
    `connect-src 'self' ${MAP_TILE_ORIGIN}${dev ? " ws: wss:" : ""}`,
    // MapLibre karo işçisi /maplibre/*.mjs (setWorkerUrl) veya blob:; servis işçisi /sw.js.
    "worker-src 'self' blob:",
    "child-src 'self' blob:",
    "manifest-src 'self'",
    "media-src 'self' data: blob:",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
  ];
  // Yalnız HTTPS arkasında: http://localhost'ta `next start` alt kaynakları https'e zorlamasın.
  if (https) directives.push("upgrade-insecure-requests");
  return directives.join("; ");
}

const UNSAFE_METHODS = new Set(["POST", "PUT", "PATCH", "DELETE"]);

/** Sunucudan sunucuya çağrılan uçlar: tarayıcı çerezi kullanmazlar, kendi gizli anahtarlarıyla korunurlar. */
const ORIGIN_EXEMPT = new Set(["/api/payments/webhook", "/api/internal/expire"]);

function firstHeader(value: string | null): string {
  return (value ?? "").split(",")[0]?.trim().toLowerCase() ?? "";
}

/**
 * CSRF savunması (SameSite=Lax çerezine ek ikinci katman).
 * Tarayıcılar POST/PUT/PATCH/DELETE isteklerinde `Origin` gönderir; başka bir siteden gelen istek reddedilir.
 * Origin yoksa (curl, mobil istemci, sunucu) çerezli tarayıcı saldırısı söz konusu değildir; geçer.
 * `Sec-Fetch-Site: cross-site` her durumda reddedilir.
 */
export function isCrossSiteWrite(input: {
  method: string;
  pathname: string;
  origin: string | null;
  secFetchSite: string | null;
  host: string | null;
  forwardedHost: string | null;
  /** Ek izinli hostlar (ör. özel alan adı): `ALLOWED_ORIGIN_HOSTS=komsudan.app,www.komsudan.app`. */
  extraHosts?: string[];
}): boolean {
  if (!UNSAFE_METHODS.has(input.method.toUpperCase())) return false;
  if (!input.pathname.startsWith("/api/") || ORIGIN_EXEMPT.has(input.pathname)) return false;
  if (firstHeader(input.secFetchSite) === "cross-site") return true;
  const origin = input.origin?.trim();
  if (!origin) return false;
  if (origin === "null") return true;
  let originHost: string;
  try {
    originHost = new URL(origin).host.toLowerCase();
  } catch {
    return true;
  }
  const allowed = new Set(
    [firstHeader(input.host), firstHeader(input.forwardedHost), ...(input.extraHosts ?? [])]
      .map((h) => h.trim().toLowerCase())
      .filter(Boolean),
  );
  return !allowed.has(originHost);
}
