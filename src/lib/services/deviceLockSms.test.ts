import { describe, expect, it } from "vitest";
import { db } from "@/lib/db/client";
import { getUserById } from "@/lib/db/auth";
import { enableSmsDeviceLock, requestDeviceLockSms, requestOtp, verifyIdentity, verifyOtp } from "./authService";

async function login(phone: string) {
  const sent = requestOtp(phone);
  return (await verifyOtp(phone, sent.demoCode!, true)).user;
}

/** Dakika limitine takılmamak için önceki kodları geçmişe çeker. */
function ageOtps(phone: string) {
  db().prepare("UPDATE otp_codes SET created_at = ? WHERE phone = ?").run("2000-01-01T00:00:00.000Z", phone);
}

describe("cihaz kilidi SMS yedeği (O18)", () => {
  it("kimlik doğrulanmadan kod istenemez", async () => {
    const u = await login("5550007301");
    expect(() => requestDeviceLockSms(u)).toThrow(expect.objectContaining({ status: 403 }));
  });

  it("yanlış kod reddedilir; doğru kod cihazı onaylar", async () => {
    const u = await login("5550007302");
    const verified = verifyIdentity(u, "Deniz Kaya");
    ageOtps(verified.phone);
    const sent = requestDeviceLockSms(verified);
    expect(sent.demoCode).toMatch(/^\d{6}$/);
    const wrong = sent.demoCode === "000000" ? "111111" : "000000";
    expect(() => enableSmsDeviceLock(verified, wrong)).toThrow(expect.objectContaining({ code: "INVALID_OTP" }));
    const locked = enableSmsDeviceLock(verified, sent.demoCode!);
    expect(locked.passkeyEnabled).toBe(true);
    expect(getUserById(verified.id)?.passkey_id).toBe(`sms-confirmed:${verified.id}`);
    expect(() => enableSmsDeviceLock(verified, sent.demoCode!)).toThrow(); // kod tek kullanımlık
  });
});
