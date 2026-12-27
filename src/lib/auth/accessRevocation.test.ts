import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/auth/cookies", () => ({
  readCookie: vi.fn(async () => undefined),
  ACCESS_COOKIE: "komsu_at",
  REFRESH_COOKIE: "komsu_rt",
  SESSION_COOKIE: "komsu_sid",
}));

import { SignJWT } from "jose";
import { db } from "@/lib/db/client";
import { getAuth } from "./middleware";
import { verifyAccess } from "./jwt";
import { loadUserBySession, logoutUser, requestOtp, verifyOtp } from "@/lib/services/authService";

function bearer(token: string) {
  return new Request("http://localhost/api/me", { headers: { authorization: `Bearer ${token}` } });
}

describe("oturum güvenliği", () => {
  it("çıkıştan sonra eski access JWT reddedilir (15 dk beklemeden)", async () => {
    const phone = "5550000771";
    const sent = requestOtp(phone);
    const tokens = await verifyOtp(phone, sent.demoCode!, true);
    expect((await getAuth(bearer(tokens.accessToken)))?.id).toBe(tokens.user.id);
    // Çıkış bir sonraki saniyede: token iat'ı çıkış anından önce kalsın.
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(Date.now() + 2000);
    await logoutUser({ userId: tokens.user.id });
    expect(await getAuth(bearer(tokens.accessToken))).toBeNull();
    vi.useRealTimers();
  });

  it("alg=none ve yanlış anahtar/issuer'lı token kabul edilmez", async () => {
    const none = [
      Buffer.from(JSON.stringify({ alg: "none", typ: "JWT" })).toString("base64url"),
      Buffer.from(JSON.stringify({ sub: "elif", role: "admin", iat: 1, exp: 9999999999 })).toString("base64url"),
      "",
    ].join(".");
    expect(await verifyAccess(none)).toBeNull();
    const wrongKey = await new SignJWT({ role: "admin" })
      .setProtectedHeader({ alg: "HS256" })
      .setSubject("elif")
      .setIssuedAt()
      .setExpirationTime("5m")
      .sign(new TextEncoder().encode("x".repeat(40)));
    expect(await verifyAccess(wrongKey)).toBeNull();
    const noIssuer = await new SignJWT({ role: "admin" })
      .setProtectedHeader({ alg: "HS256" })
      .setSubject("elif")
      .setIssuedAt()
      .setExpirationTime("5m")
      .sign(new TextEncoder().encode(process.env.JWT_SECRET!));
    expect(await verifyAccess(noIssuer)).toBeNull();
  });

  it("oturum çerezi DB'de düz metin değil, özet olarak durur", async () => {
    const phone = "5550000772";
    const sent = requestOtp(phone);
    const tokens = await verifyOtp(phone, sent.demoCode!, true);
    const raw = tokens.sessionToken!;
    const plain = db().prepare("SELECT COUNT(*) AS n FROM sessions WHERE token = ?").get(raw) as { n: number };
    expect(plain.n).toBe(0);
    expect(loadUserBySession(raw)?.id).toBe(tokens.user.id);
  });
});
