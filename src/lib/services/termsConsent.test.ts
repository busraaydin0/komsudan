import { describe, expect, it } from "vitest";
import { getUserByPhone } from "@/lib/db/auth";
import { getTermsAcceptance } from "@/lib/db/terms";
import { TERMS_VERSION } from "@/lib/legal/terms";
import { requestOtp, verifyOtp } from "./authService";

describe("ilk kayıtta KVKK / koşul onayı", () => {
  it("onaysız yeni hesap açılmaz; kod tüketilmez, onayla aynı kod geçer", async () => {
    const phone = "5550009101";
    const sent = requestOtp(phone);
    await expect(verifyOtp(phone, sent.demoCode!)).rejects.toMatchObject({
      status: 400,
      code: "TERMS_REQUIRED",
    });
    expect(getUserByPhone(phone)).toBeUndefined();

    const session = await verifyOtp(phone, sent.demoCode!, true);
    const terms = getTermsAcceptance(session.user.id);
    expect(terms?.terms_accepted_at).toBeTruthy();
    expect(terms?.terms_version).toBe(TERMS_VERSION);
  });

  it("mevcut hesap onay bayrağı olmadan da girer; onay tarihi korunur", async () => {
    const phone = "5550009102";
    let sent = requestOtp(phone);
    const first = await verifyOtp(phone, sent.demoCode!, true);
    const before = getTermsAcceptance(first.user.id)?.terms_accepted_at;
    // Dakika limiti: ikinci kodu doğrudan üretmek yerine eski OTP'leri sil.
    const { db } = await import("@/lib/db/client");
    db().prepare("DELETE FROM otp_codes WHERE phone = ?").run(phone);
    sent = requestOtp(phone);
    const again = await verifyOtp(phone, sent.demoCode!);
    expect(again.user.id).toBe(first.user.id);
    expect(getTermsAcceptance(first.user.id)?.terms_accepted_at).toBe(before);
  });
});
