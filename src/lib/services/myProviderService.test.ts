import { afterEach, describe, expect, it } from "vitest";
import { setProviderSuspended } from "@/lib/db/admin";
import { loadUser, updateProfile } from "./authService";
import { providersLive } from "./catalogService";
import { getMyProviderView } from "./myProviderService";

afterEach(() => {
  setProviderSuspended("elif", { suspended: false, reason: null, at: new Date().toISOString() });
});

describe("verenin kendi kartı (04-K1/O1)", () => {
  it("katalog kendini çıkarsa da profil ucu kartı fiyat ve kapasiteyle döner", () => {
    const elif = loadUser("elif")!;
    expect(providersLive(elif.id).some((p) => p.id === "elif")).toBe(false);
    const view = getMyProviderView(elif);
    expect(view.card?.id).toBe("elif");
    expect(view.card?.laundryPrices?.sizes).toBeTruthy();
    expect(view.card?.capacity?.configured).toBe(true);
    expect(view.suspended).toBe(false);
    expect(view.suspendedReason).toBeNull();
  });

  it("askıdaysa neden ve tarih döner", () => {
    const at = "2026-06-15T10:00:00.000Z";
    setProviderSuspended("elif", { suspended: true, reason: "Geciken teslimler", at });
    const view = getMyProviderView(loadUser("elif")!);
    expect(view).toMatchObject({ suspended: true, suspendedReason: "Geciken teslimler", suspendedAt: at });
    expect(view.card?.id).toBe("elif");
  });

  it("ad değişikliği müşterinin gördüğü karta kısa adla yansır (Y7)", () => {
    const ayse = loadUser("ayse")!;
    updateProfile(ayse, "Ayşe Nur Kılıç");
    expect(getMyProviderView(loadUser("ayse")!).card?.name).toBe("Ayşe Nur K.");
    expect(providersLive(null).find((p) => p.id === "ayse")?.name).toBe("Ayşe Nur K.");
  });
});
