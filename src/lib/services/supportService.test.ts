import { describe, expect, it } from "vitest";
import { db } from "@/lib/db/client";
import { DEMO_SERVICE_ADMIN_PHONE, seedStaffUsers } from "@/lib/db/seed";
import { ApiError } from "@/lib/errors";
import { requestOtp, verifyOtp } from "./authService";
import { createSupportRequest, listSupportRequestsForStaff, SUPPORT_PER_HOUR } from "./supportService";

async function login(phone: string) {
  const sent = requestOtp(phone);
  return (await verifyOtp(phone, sent.demoCode!, true)).user;
}

describe("destek talepleri", () => {
  it("konu, mesaj uzunluğu ve sipariş kodunu doğrular", async () => {
    const user = await login("5550009201");
    expect(() => createSupportRequest(user, { topic: "siparis", message: "kısa" })).toThrow(ApiError);
    expect(() => createSupportRequest(user, { topic: "yok", message: "Yeterince uzun bir mesaj." })).toThrow(
      ApiError,
    );
    expect(() => createSupportRequest(user, { topic: "diger", message: "x".repeat(1001) })).toThrow(ApiError);
    expect(() =>
      createSupportRequest(user, { topic: "siparis", message: "Yeterince uzun bir mesaj.", orderCode: "KL 4F7K;" }),
    ).toThrow(ApiError);
    const ok = createSupportRequest(user, {
      topic: "siparis",
      message: "  Teslim kodum çalışmıyor, yardım eder misiniz?  ",
      orderCode: "kl-4f7k",
    });
    const row = db().prepare("SELECT message, order_code FROM support_requests WHERE id = ?").get(ok.id) as {
      message: string;
      order_code: string;
    };
    expect(row.message).toBe("Teslim kodum çalışmıyor, yardım eder misiniz?");
    expect(row.order_code).toBe("KL-4F7K");
  });

  it("kullanıcı başına saatte 5 talep", async () => {
    const user = await login("5550009202");
    const now = new Date();
    for (let i = 0; i < SUPPORT_PER_HOUR; i++) {
      createSupportRequest(user, { topic: "hesap", message: `Deneme mesajı numara ${i}` }, now);
    }
    expect(() => createSupportRequest(user, { topic: "hesap", message: "Altıncı deneme mesajı" }, now)).toThrow(
      expect.objectContaining({ status: 429, code: "SUPPORT_RATE_LIMIT" }),
    );
    const later = new Date(now.getTime() + 3_600_000 + 1000);
    expect(createSupportRequest(user, { topic: "hesap", message: "Bir saat sonra tekrar" }, later).id).toBeTruthy();
  });

  it("listeyi yalnız yönetim görür", async () => {
    const customer = await login("5550009203");
    createSupportRequest(customer, { topic: "kvkk", message: "Verilerimin silinmesini istiyorum." });
    expect(() => listSupportRequestsForStaff(customer)).toThrow(expect.objectContaining({ status: 403 }));

    seedStaffUsers(db());
    const staff = await login(DEMO_SERVICE_ADMIN_PHONE);
    const list = listSupportRequestsForStaff(staff);
    const mine = list.find((r) => r.message === "Verilerimin silinmesini istiyorum.");
    expect(mine?.topic).toBe("kvkk");
    expect(mine?.userPhone).not.toContain("5550009203");
  });
});
