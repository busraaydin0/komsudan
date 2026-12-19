import {
  getCapacitySettings,
  parseWorkingDays,
  syncFutureCapacityDays,
  upsertCapacitySettings,
} from "@/lib/db/providerCapacity";
import { getCatalogExpress, insertSlot, listSlots, patchCatalogPayload, replaceSlots } from "@/lib/db/providers";
import { isoDateInIstanbul, isoWeekdayFromSlotDay, slotDayFromIsoWeekday } from "@/lib/capacity/istanbul";
import { hmmToMinutes } from "@/lib/timeWindow";
import { db } from "@/lib/db/client";
import type { AuthUser } from "@/lib/auth/types";
import { ApiError } from "@/lib/errors";
import { MAX_UNITS_PER_ORDER } from "@/lib/laundryModel";

/** Yeni çalışma gününe slot yoksa verilecek varsayılan alım aralığı. */
const DEFAULT_PICKUP_WINDOW = { startTime: "10:00", endTime: "20:00" } as const;

export function getMyCapacitySettings(user: AuthUser) {
  const row = getCapacitySettings(user.id);
  const express = getCatalogExpress(user.id) ?? false;
  if (!row) {
    return {
      configured: false as const,
      halfUnitsPerDay: 6,
      workingDays: [1, 2, 3, 4, 5, 6],
      maxUnitsPerOrder: MAX_UNITS_PER_ORDER,
      expressQuota: 0,
      express,
    };
  }
  return {
    configured: true as const,
    halfUnitsPerDay: row.half_units_per_day,
    workingDays: parseWorkingDays(row.working_days),
    maxUnitsPerOrder: row.max_units_per_order,
    expressQuota: row.express_quota ?? 0,
    express,
  };
}

/** Acil kontenjan günlük kapasitenin tamamını alamaz: normal siparişe en az ½ makine kalır. */
export function assertExpressQuota(expressQuota: number, halfUnitsPerDay: number) {
  if (expressQuota < 0) {
    throw new ApiError(400, "Acil kontenjan negatif olamaz.", "VALIDATION_ERROR");
  }
  if (expressQuota > halfUnitsPerDay) {
    throw new ApiError(400, "Acil kontenjan günlük makine kapasitesini aşamaz.", "VALIDATION_ERROR");
  }
  if (expressQuota > 0 && expressQuota >= halfUnitsPerDay) {
    throw new ApiError(
      400,
      "Acil kontenjan günlük makinenin tamamı olamaz; normal siparişlere en az ½ makine bırak.",
      "VALIDATION_ERROR",
    );
  }
}

/** Çalışma gününün alım saati yoksa varsayılan aralığı ekler (takvimde gün açık görünsün). */
function ensureSlotsForWorkingDays(providerId: string, workingDays: number[]) {
  const slots = listSlots(providerId, true);
  for (const day of workingDays) {
    if (slots.some((s) => s.day_of_week === slotDayFromIsoWeekday(day))) continue;
    insertSlot({ providerId, dayOfWeek: slotDayFromIsoWeekday(day), ...DEFAULT_PICKUP_WINDOW, deliveryMode: "door" });
  }
}

export function saveMyCapacitySettings(
  user: AuthUser,
  input: {
    halfUnitsPerDay: number;
    workingDays: number[];
    maxUnitsPerOrder: number;
    expressQuota?: number;
    express?: boolean;
  },
  now = new Date(),
) {
  if (user.role !== "provider") {
    throw new ApiError(403, "Kapasite ayarı hizmet verene ait.", "FORBIDDEN");
  }
  if (input.halfUnitsPerDay < 2 || input.halfUnitsPerDay > 24) {
    throw new ApiError(400, "Günlük makine kapasitesi 1–12 makine aralığında.", "VALIDATION_ERROR");
  }
  if (input.maxUnitsPerOrder < 1 || input.maxUnitsPerOrder > MAX_UNITS_PER_ORDER) {
    throw new ApiError(400, "Tek sipariş üst sınırı en fazla 5 makine (10 birim).", "VALIDATION_ERROR");
  }
  if (input.workingDays.length < 1) {
    throw new ApiError(400, "En az bir çalışma günü seç.", "VALIDATION_ERROR");
  }
  // Acil kapalıysa kontenjan normal kapasiteden boşuna düşmesin.
  const expressQuota = input.express === false ? 0 : input.expressQuota;
  if (expressQuota != null) {
    assertExpressQuota(expressQuota, input.halfUnitsPerDay);
  }
  if (input.express === true && (expressQuota ?? 0) <= 0) {
    throw new ApiError(400, "Acil teslim açıkken acil işlere en az ½ makine ayır.", "VALIDATION_ERROR");
  }
  db().transaction(() => {
    upsertCapacitySettings({
      providerId: user.id,
      halfUnitsPerDay: input.halfUnitsPerDay,
      workingDays: input.workingDays,
      maxUnitsPerOrder: input.maxUnitsPerOrder,
      expressQuota,
    });
    syncFutureCapacityDays(user.id, isoDateInIstanbul(now), input.halfUnitsPerDay);
    if (input.express !== undefined) patchCatalogPayload(user.id, { express: input.express });
    ensureSlotsForWorkingDays(user.id, input.workingDays);
  })();
  return getMyCapacitySettings(user);
}

export type PickupHoursInput = { dayOfWeek: number; startTime: string; endTime: string }[];

/** Alım saatleri: gün başına tek aralık (ISO gün 1=Pzt … 7=Paz). */
export function listMyPickupHours(user: AuthUser) {
  if (user.role !== "provider") {
    throw new ApiError(403, "Alım saatleri hizmet verene ait.", "FORBIDDEN");
  }
  return listSlots(user.id, true)
    .map((s) => ({
      dayOfWeek: isoWeekdayFromSlotDay(s.day_of_week),
      startTime: s.start_time,
      endTime: s.end_time,
    }))
    .sort((a, b) => a.dayOfWeek - b.dayOfWeek || a.startTime.localeCompare(b.startTime));
}

export function saveMyPickupHours(user: AuthUser, hours: PickupHoursInput) {
  if (user.role !== "provider") {
    throw new ApiError(403, "Alım saatleri hizmet verene ait.", "FORBIDDEN");
  }
  const seen = new Set<number>();
  for (const h of hours) {
    if (h.dayOfWeek < 1 || h.dayOfWeek > 7) {
      throw new ApiError(400, "Gün 1 (Pzt) ile 7 (Paz) arasında olmalı.", "VALIDATION_ERROR");
    }
    if (seen.has(h.dayOfWeek)) {
      throw new ApiError(400, "Her gün için tek alım aralığı yaz.", "VALIDATION_ERROR");
    }
    seen.add(h.dayOfWeek);
    const start = hmmToMinutes(h.startTime);
    const end = hmmToMinutes(h.endTime);
    if (start == null || end == null) {
      throw new ApiError(400, "Saat SS:dd biçiminde olmalı.", "VALIDATION_ERROR");
    }
    if (end - start < 120) {
      throw new ApiError(400, "Alım aralığı en az 2 saat olmalı.", "VALIDATION_ERROR");
    }
  }
  if (hours.length === 0) {
    throw new ApiError(400, "En az bir gün için alım saati yaz.", "VALIDATION_ERROR");
  }
  replaceSlots(
    user.id,
    hours.map((h) => ({ ...h, dayOfWeek: slotDayFromIsoWeekday(h.dayOfWeek) })),
  );
  return listMyPickupHours(user);
}
