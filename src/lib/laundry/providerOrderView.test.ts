import { describe, expect, it } from "vitest";
import { providerAdvanceLabel } from "@/lib/status";
import {
  doorStage,
  formatDayTr,
  formatMachines,
  formatSlotTr,
  remainingDelayDays,
  formatWindowTr,
  hasPhotoKind,
  lastPhotoId,
  paymentLabel,
  providerNextStep,
  respondCountdown,
} from "./providerOrderView";

const base = {
  status: "accepted" as const,
  packageId: "katlama" as const,
  pickupConfirmedAt: null as string | null,
  pickupSummaryApprovedAt: null as string | null,
  priceChange: "none" as const,
};

describe("providerAdvanceLabel (04-Y1)", () => {
  it("özet onayı beklenirken 'Kapıda bırakıldı' düğmesi çıkmaz", () => {
    expect(
      providerAdvanceLabel("accepted", "katlama", {
        needsPickupCode: false,
        pickupConfirmed: true,
        priceChangePending: false,
      }),
    ).toBeNull();
    expect(
      providerAdvanceLabel("accepted", "katlama", {
        needsPickupCode: true,
        pickupConfirmed: true,
        priceChangePending: false,
      }),
    ).toBe("Alım kodu ile teslim al");
    expect(
      providerAdvanceLabel("dropped_off", "katlama", {
        needsPickupCode: false,
        pickupConfirmed: true,
        priceChangePending: false,
      }),
    ).toBe("Yıkamaya geç");
  });
});

describe("veren kartı metinleri", () => {
  it("makine sayısı insan diliyle", () => {
    expect(formatMachines(1)).toBe("½");
    expect(formatMachines(2)).toBe("1");
    expect(formatMachines(3)).toBe("1½");
    expect(formatMachines(4)).toBe("2");
  });

  it("tarih ve pencere Türkçe kısa biçimde", () => {
    expect(formatDayTr("2026-12-19")).toBe("19 Ara Cmt");
    expect(formatWindowTr({ date: "2026-12-22", windowStart: "10:00", windowEnd: "12:00" })).toBe(
      "22 Ara Sal 10:00–12:00",
    );
  });

  it("cevap geri sayımı", () => {
    const now = Date.parse("2026-12-18T10:00:00Z");
    expect(respondCountdown("2026-12-18T10:12:00Z", now)).toBe("Cevap için 12 dk");
    expect(respondCountdown("2026-12-18T11:05:00Z", now)).toBe("Cevap için 1 sa 5 dk");
    expect(respondCountdown("2026-12-18T09:00:00Z", now)).toBe("Cevap süresi doldu");
    expect(respondCountdown(null, now)).toBeNull();
  });

  it("ödeme etiketi iç terim değil", () => {
    expect(paymentLabel("authorized")).toBe("Ödeme bloke");
    expect(paymentLabel("captured")).toBe("Tahsil edildi");
    expect(paymentLabel("voided")).toBeNull();
  });

  it("foto türü ve son teslim fotoğrafı", () => {
    const photos = [
      { id: "a", url: "", createdAt: "", kind: "dropoff" },
      { id: "b", url: "", createdAt: "", kind: "delivery" },
      { id: "c", url: "", createdAt: "", kind: "delivery" },
    ];
    expect(hasPhotoKind(photos, "dropoff")).toBe(true);
    expect(hasPhotoKind(photos, "damage")).toBe(false);
    expect(lastPhotoId(photos, "delivery")).toBe("c");
    expect(lastPhotoId([], "delivery")).toBeNull();
  });
});

describe("kapı aşaması ve sıradaki adım (04-O4)", () => {
  it("accepted alt aşamaları", () => {
    expect(doorStage(base)).toBe("pickup");
    expect(doorStage({ ...base, pickupConfirmedAt: "x", priceChange: "pending" })).toBe("price_pending");
    expect(doorStage({ ...base, pickupConfirmedAt: "x" })).toBe("summary_pending");
    expect(doorStage({ ...base, pickupConfirmedAt: "x", pickupSummaryApprovedAt: "y" })).toBe("pickup_code");
    expect(doorStage({ ...base, status: "washing" })).toBeNull();
  });

  it("ipuçları", () => {
    expect(providerNextStep(base)).toMatch(/kapıya git/);
    expect(providerNextStep({ ...base, handoff: "provider_picks" })).toMatch(/kapıya git/);
    expect(providerNextStep({ ...base, handoff: "customer_drops" })).toMatch(/kapına getirince/);
    expect(providerNextStep({ ...base, pickupConfirmedAt: "x" })).toBe("Müşteri onayı bekleniyor");
    expect(
      providerNextStep({ ...base, pickupConfirmedAt: "x", pickupSummaryApprovedAt: "y" }),
    ).toBe("Müşteriden 4 haneli alım kodunu al");
    expect(providerNextStep({ ...base, status: "dropped_off" })).toBe("Yıkamaya başlayınca bas");
    expect(providerNextStep({ ...base, status: "ready" })).toBe("Teslimde fotoğraf + kod");
    expect(providerNextStep({ ...base, status: "completed" })).toBeNull();
  });
});

describe("formatSlotTr (Y-N13)", () => {
  it("ISO tarihli slotu Türkçe güne çevirir, eski metni korur", () => {
    expect(formatSlotTr("2026-12-22 15:00–18:00")).toBe(`${formatDayTr("2026-12-22")} 15:00–18:00`);
    expect(formatSlotTr("2026-12-22 15:00–18:00")).not.toContain("2026");
    expect(formatSlotTr("Bugün 18:00–19:00")).toBe("Bugün 18:00–19:00");
  });
});

describe("remainingDelayDays (Y-N7)", () => {
  it("ilk sözden itibaren 3 günlük hakkı düşer", () => {
    expect(remainingDelayDays(null, "2026-12-25")).toBe(3);
    expect(remainingDelayDays("2026-12-25", "2026-12-26")).toBe(2);
    expect(remainingDelayDays("2026-12-25", "2026-12-28")).toBe(0);
    expect(remainingDelayDays("2026-12-30", "2027-01-01")).toBe(1);
    expect(remainingDelayDays(null, null)).toBe(0);
  });
});
