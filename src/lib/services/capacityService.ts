import {
  computeSchedule,
  weekLoadRatios,
  type CapacitySettings,
  type DayUsage,
  type ScheduleAllocation,
  type ScheduleOrderLine,
  type ScheduleResult,
} from "@/lib/capacity/computeSchedule";
import { formatDeliveryDayTr, isoDateInIstanbul, addCalendarDaysIso } from "@/lib/capacity/istanbul";
import { weekTone } from "@/lib/capacity/loadTone";
import type { OrderAddonLine } from "@/lib/laundryModel";
import {
  getCapacitySettings,
  listCapacityDays,
  listCapacityDaysForProviders,
  listCapacitySettings,
  parseWorkingDays,
  releaseAllocations,
  releaseExpressAllocations,
  reserveAllocations,
  reserveExpressAllocations,
} from "@/lib/db/providerCapacity";
import type { PackageId, ProviderCapacitySummary } from "@/lib/types";
import { ApiError } from "@/lib/errors";
import { listSlots } from "@/lib/db/providers";
import { deliveryCalendarFromSlots, pickDeliveryDay, slotWindowsOn } from "@/lib/scheduling/deliveryDay";
import { EXPRESS_TODAY_LEAD_MS, PICKUP_TODAY_LEAD_MS } from "@/lib/scheduling/leadTimes";
import { pickupInstantIso } from "@/lib/scheduling/windows";

export function settingsFromRow(row: NonNullable<ReturnType<typeof getCapacitySettings>>): CapacitySettings {
  return {
    halfUnitsPerDay: row.half_units_per_day,
    workingDays: parseWorkingDays(row.working_days),
    maxUnitsPerOrder: row.max_units_per_order,
    expressQuota: row.express_quota ?? 0,
  };
}

export function loadDayUsage(providerId: string, fromIso: string, days: number, settings: CapacitySettings): DayUsage[] {
  const toIso = addCalendarDaysIso(fromIso, days - 1);
  const rows = listCapacityDays(providerId, fromIso, toIso);
  const map = new Map(rows.map((r) => [r.date, r]));
  const out: DayUsage[] = [];
  let cursor = fromIso;
  for (let i = 0; i < days; i++) {
    const hit = map.get(cursor);
    out.push({
      date: cursor,
      // Plan ve rezerv aynı sınırı kullanır: gün satırındaki eski max_units değil, güncel ayar (01-Y3).
      maxUnits: settings.halfUnitsPerDay,
      usedUnits: hit?.usedUnits ?? 0,
      usedExpressUnits: hit?.usedExpressUnits ?? 0,
    });
    cursor = addCalendarDaysIso(cursor, 1);
  }
  return out;
}

export function scheduleLine(input: {
  packageId: PackageId;
  machineUnits: number;
  addons: OrderAddonLine[];
  pickupDate: string;
  express?: boolean;
  pickupWindowStart?: string;
}): ScheduleOrderLine {
  const hasHeavyAddon = input.addons.some((a) => a.qty > 0);
  return {
    packageId: input.packageId,
    machineUnits: input.machineUnits,
    hasHeavyAddon,
    pickupDate: input.pickupDate,
    express: input.express,
    pickupWindowStart: input.pickupWindowStart,
  };
}

export function remainingUnitsOnDate(providerId: string, date: string): number {
  const row = getCapacitySettings(providerId);
  if (!row) return 0;
  const settings = settingsFromRow(row);
  const usage = loadDayUsage(providerId, date, 1, settings)[0];
  if (!usage) return 0;
  const quota = settings.expressQuota ?? 0;
  const normalCap = Math.max(0, usage.maxUnits - quota);
  return Math.max(0, normalCap - usage.usedUnits);
}

export function remainingExpressQuotaOnDate(providerId: string, date: string): number {
  const row = getCapacitySettings(providerId);
  if (!row) return 0;
  const settings = settingsFromRow(row);
  const quota = settings.expressQuota ?? 0;
  if (quota <= 0) return 0;
  const usage = loadDayUsage(providerId, date, 1, settings)[0];
  if (!usage) return 0;
  return Math.max(0, quota - (usage.usedExpressUnits ?? 0));
}

export function planOrder(
  providerId: string,
  line: ScheduleOrderLine,
  now = new Date(),
): ScheduleResult | null {
  const row = getCapacitySettings(providerId);
  if (!row) return null;
  const settings = settingsFromRow(row);
  const today = isoDateInIstanbul(now);
  const usage = loadDayUsage(providerId, today, 90, settings);
  return computeSchedule(settings, usage, line, now);
}

export function assertCanServeOrder(providerId: string, machineUnits: number) {
  const row = getCapacitySettings(providerId);
  if (!row) {
    throw new ApiError(409, "Hizmet veren kapasite ayarı yapmamış.", "CAPACITY_NOT_CONFIGURED");
  }
  if (machineUnits > row.max_units_per_order) {
    throw new ApiError(409, "Bu boy ve ekler tek sipariş limitini aşıyor.", "CAPACITY");
  }
}

export function reserveOrderCapacity(
  providerId: string,
  line: ScheduleOrderLine,
  now = new Date(),
): { schedule: ScheduleResult; allocations: ScheduleAllocation[] } {
  const row = getCapacitySettings(providerId);
  if (!row) throw new ApiError(409, "Kapasite kurulumu gerekli.", "CAPACITY_NOT_CONFIGURED");
  const settings = settingsFromRow(row);
  const schedule = planOrder(providerId, line, now);
  if (!schedule) {
    throw new ApiError(409, "Seçilen tarihte kapasite yeterli değil.", "CAPACITY");
  }
  const quota = settings.expressQuota ?? 0;
  const ok = line.express
    ? reserveExpressAllocations(providerId, schedule.allocations, settings.halfUnitsPerDay, quota)
    : reserveAllocations(providerId, schedule.allocations, settings.halfUnitsPerDay, quota);
  if (!ok) {
    throw new ApiError(
      409,
      line.express
        ? "Acil kontenjan başka siparişle doldu; tekrar deneyin."
        : "Kapasite başka siparişle doldu; tekrar deneyin.",
      "CAPACITY_CONFLICT",
    );
  }
  return { schedule, allocations: schedule.allocations };
}

export function releaseOrderCapacity(
  providerId: string,
  allocations: ScheduleAllocation[],
  express = false,
) {
  if (!allocations.length) return;
  if (express) releaseExpressAllocations(providerId, allocations);
  else releaseAllocations(providerId, allocations);
}

function loadDayUsageFromRows(
  providerId: string,
  fromIso: string,
  days: number,
  settings: CapacitySettings,
  rows: {
    providerId: string;
    date: string;
    maxUnits: number;
    usedUnits: number;
    usedExpressUnits?: number;
  }[],
): DayUsage[] {
  const map = new Map(rows.filter((r) => r.providerId === providerId).map((r) => [r.date, r]));
  const out: DayUsage[] = [];
  let cursor = fromIso;
  for (let i = 0; i < days; i++) {
    const hit = map.get(cursor);
    out.push({
      date: cursor,
      // Plan ve rezerv aynı sınırı kullanır: gün satırındaki eski max_units değil, güncel ayar (01-Y3).
      maxUnits: settings.halfUnitsPerDay,
      usedUnits: hit?.usedUnits ?? 0,
      usedExpressUnits: hit?.usedExpressUnits ?? 0,
    });
    cursor = addCalendarDaysIso(cursor, 1);
  }
  return out;
}

function capacitySummaryFromSettings(
  providerId: string,
  row: NonNullable<ReturnType<typeof getCapacitySettings>>,
  dayRows: {
    providerId: string;
    date: string;
    maxUnits: number;
    usedUnits: number;
    usedExpressUnits?: number;
  }[],
  now: Date,
): ProviderCapacitySummary {
  const settings = settingsFromRow(row);
  const today = isoDateInIstanbul(now);
  const usage7 = loadDayUsageFromRows(providerId, today, 7, settings, dayRows);
  const week = weekLoadRatios(settings, usage7, today);
  const usage90 = loadDayUsageFromRows(providerId, today, 90, settings, dayRows);
  const quota = settings.expressQuota ?? 0;
  const slots = listSlots(providerId, true);
  const nowMs = now.getTime();

  // Acil yalnız bugün alım: kontenjan + bugün başlangıcı ≥ now + acil ön süre olan pencere (03-K4).
  const todayExpressFree = Math.max(0, quota - (usage7[0]?.usedExpressUnits ?? 0));
  const expressPickupOpenToday =
    todayExpressFree > 0 &&
    slotWindowsOn(today, slots, settings.workingDays, now).some(
      (w) => pickupInstantIso(today, w.start).getTime() >= nowMs + EXPRESS_TODAY_LEAD_MS,
    );

  // En erken teslim: ilk SEÇİLEBİLİR alım penceresinden plan + teslim penceresine yuvarlama (01-Y6).
  let earliestDelivery: string | null = null;
  let earliestByPackage: Record<PackageId, string | null> = { yikama: null, katlama: null, tam: null };
  for (const day of usage7) {
    const normalFree = Math.max(0, day.maxUnits - quota - day.usedUnits);
    if (normalFree <= 0) continue;
    const lead = day.date === today ? PICKUP_TODAY_LEAD_MS : 0;
    const open = slotWindowsOn(day.date, slots, settings.workingDays, now).some(
      (w) => pickupInstantIso(day.date, w.start).getTime() >= nowMs + lead,
    );
    if (!open) continue;
    // O9/D4: paket başına (yıkama ve katlama aynı süre; tam paket ütü yüzünden daha uzun).
    const probeFor = (packageId: "katlama" | "tam") => {
      const probe = computeSchedule(
        settings,
        usage90,
        { packageId, machineUnits: 2, hasHeavyAddon: false, pickupDate: day.date },
        now,
      );
      if (!probe) return null;
      return (
        pickDeliveryDay({
          baseDate: probe.deliveryDate,
          days: deliveryCalendarFromSlots(slots, settings.workingDays, probe.deliveryDate, 14, now),
        })?.date ?? null
      );
    };
    earliestDelivery = probeFor("katlama");
    const tam = probeFor("tam");
    earliestByPackage = {
      yikama: earliestDelivery,
      katlama: earliestDelivery,
      tam,
    };
    break;
  }
  const freeRatios = week.map((w) => w.freeRatio);
  const todayMax = usage7[0]?.maxUnits ?? 0;
  const todayUsed = usage7[0]?.usedUnits ?? 0;
  const todayUsedExpress = usage7[0]?.usedExpressUnits ?? 0;
  const normalCap = Math.max(0, todayMax - quota);
  return {
    configured: true,
    maxUnitsPerOrder: settings.maxUnitsPerOrder,
    earliestDelivery,
    earliestDeliveryLabel: earliestDelivery ? formatDeliveryDayTr(earliestDelivery) : null,
    earliestDeliveryByPackage: {
      yikama: earliestByPackage.yikama ? formatDeliveryDayTr(earliestByPackage.yikama) : null,
      katlama: earliestByPackage.katlama ? formatDeliveryDayTr(earliestByPackage.katlama) : null,
      tam: earliestByPackage.tam ? formatDeliveryDayTr(earliestByPackage.tam) : null,
    },
    weekLoad: week.map((w) => ({ date: w.date, freeRatio: w.freeRatio, usedRatio: w.usedRatio })),
    weekTone: weekTone(freeRatios),
    todayFreeUnits: Math.max(0, normalCap - todayUsed),
    todayExpressFreeUnits: Math.max(0, quota - todayUsedExpress),
    expressQuota: quota,
    expressPickupOpenToday,
  };
}

export function capacitySummariesForProviders(
  providerIds: string[],
  now = new Date(),
): Map<string, ProviderCapacitySummary> {
  const out = new Map<string, ProviderCapacitySummary>();
  if (providerIds.length === 0) return out;
  const settingsRows = listCapacitySettings(providerIds);
  const settingsById = new Map(settingsRows.map((r) => [r.provider_id, r]));
  const today = isoDateInIstanbul(now);
  const to90 = addCalendarDaysIso(today, 89);
  const dayRows = listCapacityDaysForProviders(providerIds, today, to90);
  const empty: ProviderCapacitySummary = {
    configured: false,
    maxUnitsPerOrder: 0,
    earliestDelivery: null,
    earliestDeliveryLabel: null,
    earliestDeliveryByPackage: { yikama: null, katlama: null, tam: null },
    weekLoad: [],
    weekTone: "full",
    todayFreeUnits: 0,
    todayExpressFreeUnits: 0,
    expressQuota: 0,
    expressPickupOpenToday: false,
  };
  for (const id of providerIds) {
    const row = settingsById.get(id);
    out.set(id, row ? capacitySummaryFromSettings(id, row, dayRows, now) : empty);
  }
  return out;
}

