import { describe, expect, it } from "vitest";
import { createNonce, isCrossSiteWrite, pageCsp, staticSecurityHeaders } from "./securityHeaders";

const base = {
  method: "POST",
  pathname: "/api/orders",
  origin: "https://komsudan.up.railway.app",
  secFetchSite: "same-origin",
  host: "komsudan.up.railway.app",
  forwardedHost: null,
};

describe("CSRF Origin kontrolü", () => {
  it("aynı kökenden yazma geçer; GET hiç kontrol edilmez", () => {
    expect(isCrossSiteWrite(base)).toBe(false);
    expect(isCrossSiteWrite({ ...base, method: "GET", origin: "https://evil.test" })).toBe(false);
  });

  it("başka siteden POST/PATCH/DELETE reddedilir", () => {
    expect(isCrossSiteWrite({ ...base, origin: "https://evil.test", secFetchSite: null })).toBe(true);
    expect(isCrossSiteWrite({ ...base, method: "DELETE", origin: "https://evil.test" })).toBe(true);
    expect(isCrossSiteWrite({ ...base, origin: "null" })).toBe(true);
    expect(isCrossSiteWrite({ ...base, origin: null, secFetchSite: "cross-site" })).toBe(true);
    // Railway'in başka bir alt alan adı da yabancıdır.
    expect(isCrossSiteWrite({ ...base, origin: "https://other.up.railway.app", secFetchSite: "same-site" })).toBe(true);
  });

  it("Origin'siz istemci (curl, mobil) ve sunucudan sunucuya uçlar geçer", () => {
    expect(isCrossSiteWrite({ ...base, origin: null, secFetchSite: null })).toBe(false);
    expect(isCrossSiteWrite({ ...base, pathname: "/api/payments/webhook", origin: "https://iyzico.test" })).toBe(false);
  });

  it("vekil arkasında X-Forwarded-Host ve ek izinli host kabul", () => {
    expect(isCrossSiteWrite({ ...base, host: "10.0.0.5:3000", forwardedHost: "komsudan.up.railway.app" })).toBe(false);
    expect(
      isCrossSiteWrite({ ...base, origin: "https://komsudan.app", extraHosts: ["komsudan.app"] }),
    ).toBe(false);
  });
});

describe("CSP ve başlıklar", () => {
  it("nonce her seferinde farklı ve script-src'de; unsafe-inline/eval production'da yok", () => {
    const a = createNonce();
    expect(a).not.toBe(createNonce());
    expect(a.length).toBeGreaterThanOrEqual(22);
    const csp = pageCsp({ nonce: a, dev: false, https: true });
    const script = csp.split("; ").find((d) => d.startsWith("script-src"))!;
    expect(script).toContain(`'nonce-${a}'`);
    expect(script).toContain("'strict-dynamic'");
    expect(script).not.toContain("unsafe-inline");
    expect(script).not.toContain("unsafe-eval");
    expect(csp).toContain("frame-ancestors 'none'");
    expect(csp).toContain("object-src 'none'");
    expect(csp).toContain("https://tiles.openfreemap.org");
    expect(csp).toContain("upgrade-insecure-requests");
    expect(pageCsp({ nonce: a, dev: false, https: false })).not.toContain("upgrade-insecure-requests");
  });

  it("HSTS yalnız production; kamera ve konum yalnız kendi alan adımızda", () => {
    const prod = staticSecurityHeaders(true);
    const dev = staticSecurityHeaders(false);
    expect(prod.some((h) => h.key === "Strict-Transport-Security")).toBe(true);
    expect(dev.some((h) => h.key === "Strict-Transport-Security")).toBe(false);
    const pp = prod.find((h) => h.key === "Permissions-Policy")!.value;
    expect(pp).toContain("camera=(self)");
    expect(pp).toContain("geolocation=(self)");
    expect(pp).toContain("microphone=()");
    expect(prod.find((h) => h.key === "X-Content-Type-Options")?.value).toBe("nosniff");
  });
});
