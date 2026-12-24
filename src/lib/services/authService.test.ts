import { afterEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "@/lib/errors";
import { requestOtp, verifyOtp } from "./authService";

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("OTP request/verify", () => {
  it("production'da OTP_ECHO yokken kod hiçbir alanda dönmez", () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("OTP_ECHO", "");
    const sent = requestOtp("5550000104");
    expect(sent.demoCode).toBeUndefined();
    expect(JSON.stringify(sent)).not.toMatch(/\b\d{6}\b/);
    expect(sent.sms).toBe("Kod telefonuna gönderildi.");
  });

  it("production'da OTP_ECHO=1 ile kod döner", () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("OTP_ECHO", "1");
    const sent = requestOtp("5550000105");
    expect(sent.demoCode).toMatch(/^\d{6}$/);
    expect(sent.sms).toContain(sent.demoCode!);
  });

  it("geçersiz numarayı reddeder", () => {
    expect(() => requestOtp("123")).toThrow(ApiError);
  });

  it("kod üretir ve doğru kodla oturum açar", async () => {
    const phone = "5550000101";
    const sent = requestOtp(phone);
    expect(sent.phone).toBe("5550000101");
    expect(sent.demoCode).toMatch(/^\d{6}$/);
    const session = await verifyOtp(phone, sent.demoCode!, true);
    expect(session.user.phone).toBe("5550000101");
    expect(session.accessToken).toBeTruthy();
    expect(session.refreshToken).toBeTruthy();
  });

  it("yanlış kodu reddeder", async () => {
    const phone = "5550000102";
    const sent = requestOtp(phone);
    const wrong = sent.demoCode === "000000" ? "111111" : "000000";
    await expect(verifyOtp(phone, wrong, true)).rejects.toMatchObject({ code: "INVALID_OTP" });
  });

  it("aynı numaraya dakikada ikinci kodu keser", () => {
    const phone = "5550000103";
    requestOtp(phone);
    expect(() => requestOtp(phone)).toThrow(ApiError);
    try {
      requestOtp(phone);
    } catch (e) {
      expect(e).toBeInstanceOf(ApiError);
      expect((e as ApiError).code).toBe("OTP_RATE_LIMIT");
    }
  });
});
