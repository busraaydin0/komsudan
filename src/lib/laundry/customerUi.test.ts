import { describe, expect, it } from "vitest";
import {
  canListForExpress,
  checkoutPlaceState,
  orderLimitCopy,
  closedOrderExplanation,
  expressBlockReason,
  handoffTrackLine,
  helloBlurb,
  priceBreakdown,
  priceBreakdownText,
  quoteForProvider,
  suggestsOtherProvider,
} from "./customerUi";
import type { Provider, ProviderCapacitySummary } from "@/lib/types";

function stub(over: Partial<Provider> = {}): Provider {
  return {
    id: "p1",
    name: "Test",
    neighborhood: "Çukurambar",
    loc: { lat: 39.9, lng: 32.8 },
    rating: 5,
    reviews: 1,
    packages: [{ id: "tam", title: "Tam", blurb: "", pricePerPiece: 216 }],
    hasDryer: true,
    express: false,
    trust: "yeni",
    drops: ["kapi"],
    slots: [],
    bio: "",
    avatarUrl: null,
    workPhotos: [],
    recentReviews: [],
    ...over,
  };
}

describe("quoteForProvider", () => {
  it("teklif yalnız ızgaradan; eski pricePerPiece kullanılmaz", () => {
    const args = { size: "orta" as const, addons: [], pkg: "tam" as const, pickupDate: "2026-11-10" };
    const empty = quoteForProvider(stub({ laundryPrices: { sizes: { tam: {} }, addons: {} } }), args);
    expect(empty.total).toBe(0);
    const q = quoteForProvider(stub({ laundryPrices: { sizes: { tam: { orta: 240 } }, addons: {} } }), args);
    expect(q.total).toBe(240);
    expect(q.machineUnits).toBe(2);
  });
});

function cap(over: Partial<ProviderCapacitySummary> = {}): ProviderCapacitySummary {
  return {
    configured: true,
    maxUnitsPerOrder: 10,
    earliestDelivery: null,
    earliestDeliveryLabel: null,
    weekLoad: [],
    weekTone: "ok",
    todayFreeUnits: 4,
    todayExpressFreeUnits: 2,
    expressQuota: 2,
    expressPickupOpenToday: true,
    ...over,
  };
}

describe("acil listesi", () => {
  it("kontenjan yetse de bugün açık alım penceresi yoksa listelenmez", () => {
    expect(canListForExpress(stub({ express: true, capacity: cap() }), 1)).toBe(true);
    const late = stub({ express: true, capacity: cap({ expressPickupOpenToday: false }) });
    expect(canListForExpress(late, 1)).toBe(false);
    expect(expressBlockReason(late, 1)).toMatch(/uygun pencere kalmadı/);
    expect(expressBlockReason(stub({ express: true, capacity: cap({ todayExpressFreeUnits: 0 }) }), 1)).toMatch(
      /acil kontenjanı yok/,
    );
    expect(expressBlockReason(stub({ capacity: cap() }), 1)).toMatch(/sunmuyor/);
  });
});

describe("checkout", () => {
  const p = stub({
    express: true,
    laundryPrices: { sizes: { tam: { orta: 216 } }, addons: { yorgan_tek: 95 } },
  });

  it("fiyat dökümü: boy + ek + acil", () => {
    const args = {
      size: "orta" as const,
      addons: [{ addon: "yorgan" as const, variant: "tek" as const, qty: 1 }],
      pkg: "tam" as const,
      express: true,
    };
    const q = quoteForProvider(p, { ...args, pickupDate: "2026-11-10" });
    const lines = priceBreakdown(p, args, q);
    expect(lines.map((l) => l.label)).toEqual(["Orta boy", "Yorgan (tek kişilik)", "Acil"]);
    expect(lines.reduce((a, l) => a + l.amount, 0)).toBe(q.total);
    expect(priceBreakdownText(lines, q.total)).toContain("Acil +");
  });

  it("sipariş düğmesi nedeni", () => {
    const w = { date: "2026-11-10", windowStart: "10:00", windowEnd: "12:00" };
    const base = { blockReason: null, pickup: w, delivery: w, total: 216, walletBalance: 500 };
    expect(checkoutPlaceState({ ...base, pickup: null }).reason).toBe("Alım penceresi seç");
    expect(checkoutPlaceState({ ...base, delivery: null }).reason).toBe("Teslim penceresi seç");
    expect(checkoutPlaceState({ ...base, walletBalance: 100 })).toEqual({ reason: "Bakiye yetersiz", shortfall: 116 });
    expect(checkoutPlaceState(base)).toEqual({ reason: null, shortfall: 0 });
    expect(checkoutPlaceState({ ...base, address: " " }).reason).toBe("Kapı adresini yaz");
    expect(checkoutPlaceState({ ...base, address: "Cadde 5, D:3" }).reason).toBeNull();
  });

  it("sipariş limiti iç kod göstermez, makine sayısıyla anlatır (O16)", () => {
    const copy = orderLimitCopy(8, 10);
    expect(copy).not.toMatch(/BR-/);
    expect(copy).toContain("≈4 makine");
    expect(copy).toContain("≈5 makine");
  });
});

describe("kapanan sipariş açıklaması", () => {
  it("cancelReason'a göre metin ve başka veren önerisi", () => {
    expect(closedOrderExplanation("rejected", "expired")).toMatch(/süresinde yanıt vermedi/);
    expect(closedOrderExplanation("rejected", "provider_declined")).toMatch(/reddetti/);
    expect(suggestsOtherProvider("rejected", "expired")).toBe(true);
    expect(suggestsOtherProvider("cancelled", "customer_cancelled")).toBe(false);
  });

  it("müşteri getirmediyse suç hizmet verene yazılmaz", () => {
    const copy = closedOrderExplanation("cancelled", "customer_no_show");
    expect(copy).toMatch(/götürülmedi/);
    expect(copy).not.toMatch(/Hizmet veren .*gelmedi/);
    expect(suggestsOtherProvider("cancelled", "customer_no_show")).toBe(false);
    expect(closedOrderExplanation("cancelled", "pickup_timeout")).toMatch(/alım kodu girilmedi/);
  });
});

describe("el değiştirme satırı (alımda kim götürür)", () => {
  it("müşteri bırakacaksa 'hizmet veren kapına gelir' denmez; yol tarifi ve zil ipucu var", () => {
    const line = handoffTrackLine("customer_drops", "accepted")!;
    expect(line).toMatch(/kapısına sen götürürsün/);
    expect(line).not.toMatch(/Hizmet veren kapına gelir/);
    expect(handoffTrackLine("provider_picks", "pending")).toMatch(/Hizmet veren kapına gelir/);
  });

  it("alımdan sonra yalnız dönüş anlatılır; hazır/bitmiş/iptalde satır yok", () => {
    for (const h of ["customer_drops", "provider_picks"]) {
      expect(handoffTrackLine(h, "washing")).toMatch(/Temiz çamaşırı hizmet veren kapına getirir/);
      expect(handoffTrackLine(h, "washing")).not.toMatch(/götürürsün|Hizmet veren kapına gelir/);
      expect(handoffTrackLine(h, "ready")).toBeNull();
      expect(handoffTrackLine(h, "completed")).toBeNull();
      expect(handoffTrackLine(h, "cancelled")).toBeNull();
    }
  });

  it("karşılama metni iki yöntemi de söyler, 'bırak' demez", () => {
    expect(helloBlurb()).toMatch(/kapından alır/);
    expect(helloBlurb()).toMatch(/kapısına götürürsün/);
    expect(helloBlurb()).not.toMatch(/bırak/);
  });
});
