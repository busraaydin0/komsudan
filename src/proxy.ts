import { NextResponse, type NextRequest } from "next/server";
import { createNonce, isCrossSiteWrite, pageCsp } from "@/lib/http/securityHeaders";

/**
 * Next 16 Proxy (eski adıyla middleware). İki iş:
 * 1) /api yazma isteklerinde Origin kontrolü (CSRF, SameSite=Lax'e ek katman).
 * 2) Sayfalarda her istekte yeni nonce ile Content-Security-Policy.
 * Yetki kontrolü burada DEĞİL; her route kendi `requireAuth`/`requireStaffAdmin` çağrısını yapar.
 */
export function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;
  const dev = process.env.NODE_ENV === "development";

  if (pathname.startsWith("/api/")) {
    // Geliştirmede (LAN IP, tünel) Host başlığı yeniden yazılabildiği için yalnız production'da zorunlu.
    if (!dev) {
      const blocked = isCrossSiteWrite({
        method: request.method,
        pathname,
        origin: request.headers.get("origin"),
        secFetchSite: request.headers.get("sec-fetch-site"),
        host: request.headers.get("host"),
        forwardedHost: request.headers.get("x-forwarded-host"),
        extraHosts: (process.env.ALLOWED_ORIGIN_HOSTS ?? "").split(","),
      });
      if (blocked) {
        return NextResponse.json(
          { error: { code: "CSRF_BLOCKED", message: "Bu istek başka bir siteden geldiği için reddedildi." } },
          { status: 403 },
        );
      }
    }
    return NextResponse.next();
  }

  const nonce = createNonce();
  const https = (request.headers.get("x-forwarded-proto") ?? request.nextUrl.protocol)
    .split(",")[0]!
    .trim()
    .replace(/:$/, "")
    .toLowerCase() === "https";
  const csp = pageCsp({ nonce, dev, https });

  // Next, istek başlığındaki CSP'den nonce'u okuyup kendi script'lerine ekler (docs: content-security-policy).
  const requestHeaders = new Headers(request.headers);
  requestHeaders.set("x-nonce", nonce);
  requestHeaders.set("Content-Security-Policy", csp);
  const response = NextResponse.next({ request: { headers: requestHeaders } });
  response.headers.set("Content-Security-Policy", csp);
  return response;
}

export const config = {
  matcher: [
    /*
     * Hariç: Next statik çıktısı, görsel optimizasyonu, MapLibre işçi dosyaları, servis işçisi,
     * uzantılı public dosyalar (favicon.ico, *.svg, *.png …) ve ikon/manifest rotaları.
     * Servis işçisi (sw.js) sayfa CSP'si almaz: aksi halde kendi fetch'i karo hostunu engellerdi.
     */
    "/((?!_next/static|_next/image|maplibre/|sw\\.js|icon|apple-icon|manifest\\.webmanifest|.*\\.[a-zA-Z0-9]+$).*)",
  ],
};
