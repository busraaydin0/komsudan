import type { NextConfig } from "next";
import { API_CSP, staticSecurityHeaders } from "./src/lib/http/securityHeaders";

/** Yalnız `next dev`. Hostname, şema/port yok. Production derlemesine yazılmaz. */
function allowedDevOrigins(): string[] {
  const extra = (process.env.DEV_ALLOWED_ORIGINS ?? "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  return ["*.trycloudflare.com", "192.168.1.27", ...extra];
}

const nextConfig: NextConfig = {
  serverExternalPackages: ["better-sqlite3", "pino", "thread-stream"],
  // `X-Powered-By: Next.js` sürüm/çatı bilgisini sızdırmasın.
  poweredByHeader: false,
  async headers() {
    const production = process.env.NODE_ENV === "production";
    return [
      { source: "/:path*", headers: staticSecurityHeaders(production) },
      // Sayfa CSP'si (nonce) src/proxy.ts'ten gelir; API yanıtları (JSON, fotoğraf) hiçbir şey çalıştırmaz.
      { source: "/api/:path*", headers: [{ key: "Content-Security-Policy", value: API_CSP }] },
    ];
  },
};

if (process.env.NODE_ENV !== "production") {
  nextConfig.allowedDevOrigins = allowedDevOrigins();
}

export default nextConfig;
