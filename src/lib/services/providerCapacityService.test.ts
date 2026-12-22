import { afterEach, describe, expect, it } from "vitest";
import { db } from "@/lib/db/client";
import { getCapacitySettings, listCapacityDays, upsertCapacitySettings } from "@/lib/db/providerCapacity";
import { getCatalogExpress, listSlots, patchCatalogPayload } from "@/lib/db/providers";
import { ApiError } from "@/lib/errors";
import { buildProviderCalendarDays } from "./calendarService";
import { loadUser } from "./authService";
import { getMyCapacitySettings, saveMyCapacitySettings, saveMyPickupHours } from "./providerCapacityService";

const NOW = new Date("2026-06-15T09:00:00+03:00"); // Pazartesi

function elif() {
  return loadUser("elif")!;
}

function base(over: Partial<Parameters<typeof saveMyCapacitySettings>[1]> = {}) {
  return { halfUnitsPerDay: 8, workingDays: [1, 2, 3, 4, 5, 6], maxUnitsPerOrder: 10, ...over };
}

function expectValidation(fn: () => unknown, re: RegExp) {
  try {
    fn();
    expect.fail("doğrulama hatası bekleniyordu");
  } catch (e) {
    expect(e).toBeInstanceOf(ApiError);
    expect((e as ApiError).code).toBe("VALIDATION_ERROR");
    expect((e as ApiError).message).toMatch(re);
  }
}

afterEach(() => {
  upsertCapacitySettings({
    providerId: "elif",
    halfUnitsPerDay: 8,
    workingDays: [1, 2, 3, 4, 5, 6],
    maxUnitsPerOrder: 10,
    expressQuota: 2,
  });
  patchCatalogPayload("elif", { express: true });
});

describe("kapasite ayarı kuralları (04-Y6/Y8/O11)", () => {
  it("hiç çalışma günü seçilmeden kaydedilmez (O12)", () => {
    expectValidation(() => saveMyCapacitySettings(elif(), base({ workingDays: [] }), NOW), /En az bir çalışma günü/);
  });

  it("acil kontenjan günlük kapasitenin tamamı olamaz (≤ günlük − ½ makine)", () => {
    expectValidation(() => saveMyCapacitySettings(elif(), base({ expressQuota: 8 }), NOW), /tamamı olamaz/);
    const saved = saveMyCapacitySettings(elif(), base({ expressQuota: 7 }), NOW);
    expect(saved.expressQuota).toBe(7);
  });

  it("acil kapalıyken kontenjan 0 kaydedilir; açıkken 0 kabul edilmez", () => {
    const off = saveMyCapacitySettings(elif(), base({ express: false, expressQuota: 4 }), NOW);
    expect(off.express).toBe(false);
    expect(off.expressQuota).toBe(0);
    expect(getCatalogExpress("elif")).toBe(false);
    expectValidation(
      () => saveMyCapacitySettings(elif(), base({ express: true, expressQuota: 0 }), NOW),
      /en az ½ makine/,
    );
    const on = saveMyCapacitySettings(elif(), base({ express: true, expressQuota: 2 }), NOW);
    expect(on).toMatchObject({ express: true, expressQuota: 2, configured: true });
  });

  it("kaydedince gelecek gün satırları yeni üst sınıra çekilir", () => {
    db()
      .prepare(
        `INSERT OR REPLACE INTO provider_capacity_days (provider_id, date, max_units, used_units, used_express_units)
         VALUES ('elif', '2026-06-16', 8, 1, 0)`,
      )
      .run();
    saveMyCapacitySettings(elif(), base({ halfUnitsPerDay: 4, expressQuota: 2 }), NOW);
    expect(listCapacityDays("elif", "2026-06-16", "2026-06-16")[0]?.maxUnits).toBe(4);
    expect(getCapacitySettings("elif")?.half_units_per_day).toBe(4);
  });

  it("alım saati olmayan çalışma gününe varsayılan saat eklenir; pazar açılınca takvimde görünür", () => {
    saveMyPickupHours(elif(), [{ dayOfWeek: 1, startTime: "08:00", endTime: "20:00" }]);
    saveMyCapacitySettings(elif(), base({ workingDays: [1, 7], expressQuota: 2 }), NOW);
    const days = new Set(listSlots("elif").map((s) => s.day_of_week));
    expect(days.has(0)).toBe(true); // DB: 0 = Pazar
    const sunday = buildProviderCalendarDays("elif", NOW, false).find((d) => d.date === "2026-06-21");
    expect(sunday?.status).not.toBe("closed");
  });

  it("alım saatleri topluca değişir; 2 saatten kısa aralık reddedilir", () => {
    expectValidation(
      () => saveMyPickupHours(elif(), [{ dayOfWeek: 2, startTime: "10:00", endTime: "11:00" }]),
      /en az 2 saat/,
    );
    const hours = saveMyPickupHours(elif(), [
      { dayOfWeek: 2, startTime: "10:00", endTime: "14:00" },
      { dayOfWeek: 6, startTime: "09:00", endTime: "13:00" },
    ]);
    expect(hours).toEqual([
      { dayOfWeek: 2, startTime: "10:00", endTime: "14:00" },
      { dayOfWeek: 6, startTime: "09:00", endTime: "13:00" },
    ]);
  });

  it("ayar yoksa configured=false döner", () => {
    db().prepare(`DELETE FROM provider_capacity_settings WHERE provider_id = 'ayse'`).run();
    const ayse = loadUser("ayse");
    if (!ayse) return;
    expect(getMyCapacitySettings(ayse).configured).toBe(false);
  });
});
