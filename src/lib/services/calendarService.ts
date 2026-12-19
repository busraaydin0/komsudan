import { isoDateInIstanbul, isoWeekdayFromIsoDate, addCalendarDaysIso, slotDayFromIsoWeekday } from "@/lib/capacity/istanbul";
import { loadToneFromFreeRatio } from "@/lib/capacity/loadTone";
import { loadDayUsage, planOrder, scheduleLine, settingsFromRow } from "@/lib/services/capacityService";
import { getCapacitySettings } from "@/lib/db/providerCapacity";
import { listSlots } from "@/lib/db/providers";
import { windowsFromAvailabilitySlots, pickupInstantIso } from "@/lib/scheduling/windows";
import { CALENDAR_COPY } from "@/lib/calendar/gapCopy";
import { EXPRESS_TODAY_LEAD_MS, PICKUP_TODAY_LEAD_MS } from "@/lib/scheduling/leadTimes";
import { deliveryCalendarFromSlots, pickDeliveryDay } from "@/lib/scheduling/deliveryDay";
import { machineUnitsFor, type LaundrySize, type OrderAddonLine } from "@/lib/laundryModel";
import { hmmToMinutes, minutesToHmm } from "@/lib/timeWindow";
import type { PackageId } from "@/lib/types";

export type WindowStatus = "ok" | "low" | "full" | "closed";

export type CalendarWindow = {
  date: string;
  start: string;
  end: string;
  status: WindowStatus;
  selectable: boolean;
  reason: string | null;
};

export type CalendarDay = {
  date: string;
  status: WindowStatus;
  reason: string | null;
  windows: CalendarWindow[];
};


function remainingOnDay(
  providerId: string,
  date: string,
  settings: ReturnType<typeof settingsFromRow>,
  express: boolean,
) {
  const usage = loadDayUsage(providerId, date, 1, settings)[0];
  const quota = settings.expressQuota ?? 0;
  if (!usage) {
    return { remaining: 0, cap: 0, quota };
  }
  if (express) {
    return {
      remaining: Math.max(0, quota - (usage.usedExpressUnits ?? 0)),
      cap: quota,
      quota,
    };
  }
  const cap = Math.max(0, usage.maxUnits - quota);
  return {
    remaining: Math.max(0, cap - usage.usedUnits),
    cap,
    quota,
  };
}

function toneFromRemaining(remaining: number, cap: number): Exclude<WindowStatus, "closed"> {
  if (cap <= 0 || remaining <= 0) return "full";
  return loadToneFromFreeRatio(remaining / cap);
}

function dayCapacity(
  providerId: string,
  date: string,
  settings: ReturnType<typeof settingsFromRow> | null,
  express: boolean,
  neededUnits?: number,
): { status: WindowStatus; reason: string | null } {
  if (!settings) return { status: "ok", reason: null };
  const { remaining, cap, quota } = remainingOnDay(providerId, date, settings, express);
  if (express && quota <= 0) {
    return { status: "full", reason: CALENDAR_COPY.expressNone };
  }
  if (cap <= 0 || remaining <= 0) {
    return { status: "full", reason: express ? CALENDAR_COPY.expressNone : CALENDAR_COPY.full };
  }
  if (express && neededUnits != null && neededUnits > remaining) {
    return { status: "full", reason: CALENDAR_COPY.size };
  }
  if (!express && neededUnits != null && neededUnits > settings.maxUnitsPerOrder) {
    return { status: "full", reason: CALENDAR_COPY.size };
  }
  return { status: toneFromRemaining(remaining, cap), reason: null };
}

export function buildProviderCalendarDays(
  providerId: string,
  now = new Date(),
  express = false,
  neededUnits?: number,
): CalendarDay[] {
  const settingsRow = getCapacitySettings(providerId);
  const settings = settingsRow ? settingsFromRow(settingsRow) : null;
  const workingDays = settings?.workingDays ?? [];
  const slots = listSlots(providerId, true);
  const today = isoDateInIstanbul(now);
  const leadMs = express ? EXPRESS_TODAY_LEAD_MS : PICKUP_TODAY_LEAD_MS;
  const days: CalendarDay[] = [];

  for (let i = 0; i < 7; i++) {
    const date = addCalendarDaysIso(today, i);
    const dow = isoWeekdayFromIsoDate(date);
    const daySlots = slots.filter((s) => s.day_of_week === slotDayFromIsoWeekday(dow));
    const working = workingDays.length === 0 ? daySlots.length > 0 : workingDays.includes(dow);
    if (!working || daySlots.length === 0) {
      days.push({ date, status: "closed", reason: CALENDAR_COPY.closed, windows: [] });
      continue;
    }

    const cap = dayCapacity(providerId, date, settings, express, neededUnits);
    const windows: CalendarWindow[] = [];
    for (const w of windowsFromAvailabilitySlots(daySlots)) {
      const startInstant = pickupInstantIso(date, w.start);
      // Bugünün geçmiş pencereleri listelenmez.
      if (date === today && startInstant.getTime() <= now.getTime()) continue;
      const tooSoon = date === today && startInstant.getTime() < now.getTime() + leadMs;
      const selectable = cap.status !== "full" && cap.status !== "closed" && !tooSoon;
      windows.push({
        date,
        start: w.start,
        end: w.end,
        status: cap.status,
        selectable,
        reason: selectable ? null : cap.reason,
      });
    }

    const anySelectable = windows.some((w) => w.selectable);
    let reason = cap.reason;
    if (!anySelectable && !reason) {
      reason = express && date === today ? CALENDAR_COPY.expressTodayNone : CALENDAR_COPY.leadToday;
    }
    days.push({ date, status: cap.status, reason, windows });
  }

  return days;
}

export function buildProviderCalendar(
  providerId: string,
  now = new Date(),
  express = false,
  neededUnits?: number,
): CalendarWindow[] {
  return buildProviderCalendarDays(providerId, now, express, neededUnits).flatMap((d) => d.windows);
}

export function assertCalendarWindow(
  providerId: string,
  window: { date: string; windowStart: string; windowEnd: string },
  now = new Date(),
  express = false,
) {
  const hit = buildProviderCalendar(providerId, now, express).find(
    (w) => w.date === window.date && w.start === window.windowStart && w.end === window.windowEnd,
  );
  if (!hit) {
    throw new Error("WINDOW_NOT_FOUND");
  }
  if (!hit.selectable) {
    throw new Error("WINDOW_NOT_SELECTABLE");
  }
}

/** Teslim takvimi kaç gün ileri bakar (alım takvimi 7 gün, teslim 14). */
export const DELIVERY_HORIZON_DAYS = 14;

/**
 * Teslim pencereleri: yalnız çalışma günü + slot; kapasite durumu yok (teslim makine harcamaz).
 * Geçmiş pencereler listelenmez.
 */
export function buildDeliveryWindows(
  providerId: string,
  fromDate: string,
  days = DELIVERY_HORIZON_DAYS,
  now = new Date(),
): CalendarDay[] {
  const settingsRow = getCapacitySettings(providerId);
  const workingDays = settingsRow ? settingsFromRow(settingsRow).workingDays : [];
  return deliveryCalendarFromSlots(listSlots(providerId, true), workingDays, fromDate, days, now).map((d) => ({
    date: d.date,
    status: d.windows.length ? "ok" : "closed",
    reason: d.windows.length ? null : CALENDAR_COPY.closed,
    windows: d.windows.map((w) => ({
      date: d.date,
      start: w.start,
      end: w.end,
      status: "ok",
      selectable: true,
      reason: null,
    })),
  }));
}

export type DeliveryDayInput = {
  pickupDate: string;
  windowStart: string;
  windowEnd?: string;
  packageId: PackageId;
  size: LaundrySize;
  addons: OrderAddonLine[];
  express: boolean;
};

export type DeliveryDayResult =
  | { ok: true; deliveryDate: string; windows: CalendarWindow[] }
  | { ok: false; reason: string };

/**
 * BR-017: sistem teslim gününü hesaplar (scheduleLine + planOrder), sonra ilk penceresi olan
 * güne yuvarlar. Acilde pencere bitişi ≤ alım başlangıcı + 24 sa.
 */
export function computeDeliveryDay(
  providerId: string,
  input: DeliveryDayInput,
  now = new Date(),
): DeliveryDayResult {
  const line = scheduleLine({
    packageId: input.packageId,
    machineUnits: machineUnitsFor(input.size, input.addons),
    addons: input.addons,
    pickupDate: input.pickupDate,
    express: input.express,
    pickupWindowStart: input.windowStart,
  });
  const plan = planOrder(providerId, line, now);
  if (!plan) {
    return { ok: false, reason: input.express ? CALENDAR_COPY.expressNone : CALENDAR_COPY.size };
  }
  const from = input.express ? input.pickupDate : plan.deliveryDate;
  const days = buildDeliveryWindows(providerId, from, input.express ? 2 : DELIVERY_HORIZON_DAYS, now);
  const pick = pickDeliveryDay({
    baseDate: plan.deliveryDate,
    days: days.map((d) => ({ date: d.date, windows: d.windows })),
    express: input.express
      ? {
          pickupDate: input.pickupDate,
          pickupStart: input.windowStart,
          pickupEnd: input.windowEnd ?? minutesToHmm((hmmToMinutes(input.windowStart) ?? 0) + 120),
        }
      : undefined,
  });
  if (!pick) {
    return { ok: false, reason: input.express ? CALENDAR_COPY.expressNoDelivery : CALENDAR_COPY.noDelivery };
  }
  return {
    ok: true,
    deliveryDate: pick.date,
    windows: pick.windows.map((w) => ({
      date: pick.date,
      start: w.start,
      end: w.end,
      status: "ok",
      selectable: true,
      reason: null,
    })),
  };
}
