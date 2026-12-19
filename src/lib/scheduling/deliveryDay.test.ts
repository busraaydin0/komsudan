import { describe, expect, it } from "vitest";
import { deliveryCalendarFromSlots, expressDeliveryDeadline, pickDeliveryDay, slotWindowsOn } from "./deliveryDay";

// Pzt–Cmt 08:00–20:00 (slot günü 1..6), çalışma günleri Pzt–Cum.
const SLOTS = [1, 2, 3, 4, 5, 6].map((d) => ({ day_of_week: d, start_time: "08:00", end_time: "20:00" }));
const MON_FRI = [1, 2, 3, 4, 5];
const PAST = new Date("2000-01-01T00:00:00Z");

describe("teslim günü (BR-017)", () => {
  it("işlem günü Pazar düşerse ilk çalışma gününe yuvarlanır", () => {
    // Cuma 2026-06-19 alım + 48 sa = Pazar 21 → Pazartesi 22.
    const days = deliveryCalendarFromSlots(SLOTS, MON_FRI, "2026-06-21", 14, PAST);
    const pick = pickDeliveryDay({ baseDate: "2026-06-21", days });
    expect(pick?.date).toBe("2026-06-22");
    expect(pick?.windows[0]).toEqual({ start: "08:00", end: "10:00" });
  });

  it("çalışılmayan Cumartesi slotu teslim günü olmaz", () => {
    expect(slotWindowsOn("2026-06-20", SLOTS, MON_FRI, PAST)).toEqual([]);
    expect(slotWindowsOn("2026-06-20", SLOTS, [1, 2, 3, 4, 5, 6], PAST)).toHaveLength(6);
  });

  it("geçmiş pencereler listelenmez", () => {
    const now = new Date("2026-06-15T13:00:00+03:00");
    const today = slotWindowsOn("2026-06-15", SLOTS, MON_FRI, now);
    expect(today.map((w) => w.start)).toEqual(["14:00", "16:00", "18:00"]);
  });

  it("acil: teslim penceresi bitişi ≤ alım başlangıcı + 24 sa", () => {
    const days = deliveryCalendarFromSlots(SLOTS, MON_FRI, "2026-06-15", 2, PAST);
    const pick = pickDeliveryDay({
      baseDate: "2026-06-15",
      days,
      express: { pickupDate: "2026-06-15", pickupStart: "14:00", pickupEnd: "16:00" },
    });
    const deadline = expressDeliveryDeadline("2026-06-15", "14:00").getTime();
    expect(pick?.date).toBe("2026-06-16");
    expect(pick?.windows.map((w) => w.end)).toEqual(["10:00", "12:00", "14:00"]);
    for (const w of pick!.windows) {
      expect(new Date(`${pick!.date}T${w.end}:00+03:00`).getTime()).toBeLessThanOrEqual(deadline);
    }
  });

  it("acil: ertesi gün kapalıysa uygun pencere yok", () => {
    // Cuma alımı, Cumartesi çalışılmıyor → sınır içinde teslim yok (Cuma günü kalan pencereler alımla çakışmaz).
    const days = deliveryCalendarFromSlots(SLOTS, MON_FRI, "2026-06-19", 2, PAST);
    const pick = pickDeliveryDay({
      baseDate: "2026-06-19",
      days,
      express: { pickupDate: "2026-06-19", pickupStart: "18:00", pickupEnd: "20:00" },
    });
    expect(pick).toBeNull();
  });
});
