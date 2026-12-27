import { describe, expect, it } from "vitest";
import { ApiError } from "@/lib/errors";
import { assertOtpRequestRate, clientIp, takeToken } from "./rateLimit";
import { JSON_BODY_MAX, readBodyLimited } from "./body";

describe("IP başına hız sınırı", () => {
  it("pencere içinde limit dolunca reddeder, pencere geçince açılır", () => {
    const key = `t-${Math.random()}`;
    expect(takeToken(key, 2, 1000, 0)).toBe(true);
    expect(takeToken(key, 2, 1000, 10)).toBe(true);
    expect(takeToken(key, 2, 1000, 20)).toBe(false);
    expect(takeToken(key, 2, 1000, 1500)).toBe(true);
  });

  it("istemcinin yazdığı sahte X-Forwarded-For değeri IP sayılmaz (en sağdaki vekil değeri)", () => {
    const req = new Request("http://x/api", { headers: { "x-forwarded-for": "1.1.1.1, 203.0.113.9" } });
    expect(clientIp(req)).toBe("203.0.113.9");
    const real = new Request("http://x/api", { headers: { "x-real-ip": "198.51.100.7", "x-forwarded-for": "1.1.1.1" } });
    expect(clientIp(real)).toBe("198.51.100.7");
  });

  it("aynı IP'den farklı numaralara OTP bombası 429", () => {
    const req = () => new Request("http://x/api/auth/otp", { headers: { "x-real-ip": "192.0.2.77" } });
    for (let i = 0; i < 10; i++) assertOtpRequestRate(req());
    expect(() => assertOtpRequestRate(req())).toThrow(ApiError);
  });
});

describe("gövde boyutu", () => {
  it("Content-Length yoksa bile sınırı aşan gövde 413", async () => {
    const big = new Uint8Array(JSON_BODY_MAX + 10);
    const stream = new ReadableStream({
      start(c) {
        c.enqueue(big);
        c.close();
      },
    });
    const req = new Request("http://x/api", { method: "POST", body: stream, duplex: "half" } as RequestInit);
    await expect(readBodyLimited(req, JSON_BODY_MAX)).rejects.toMatchObject({ status: 413 });
    const small = new Request("http://x/api", { method: "POST", body: "{}" });
    expect((await readBodyLimited(small, JSON_BODY_MAX)).byteLength).toBe(2);
  });
});
