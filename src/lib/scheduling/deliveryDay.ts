import { EXPRESS_HOURS } from "@/lib/capacity/computeSchedule";
import { addCalendarDaysIso, isoWeekdayFromIsoDate, slotDayFromIsoWeekday } from "@/lib/capacity/istanbul";
import { pickupInstantIso, windowsFromAvailabilitySlots, type TimeWindow } from "@/lib/scheduling/windows";

type SlotRow = { day_of_week: number; start_time: string; end_time: string };

/** Çalışma günü mü + o günün 2 sa pencereleri (geçmiş olanlar hariç). Kapasiteye bakmaz. */
export function slotWindowsOn(
  date: string,
  slots: SlotRow[],
  workingDays: number[],
  now: Date,
): TimeWindow[] {
  const dow = isoWeekdayFromIsoDate(date);
  const daySlots = slots.filter((s) => s.day_of_week === slotDayFromIsoWeekday(dow));
  const working = workingDays.length === 0 ? daySlots.length > 0 : workingDays.includes(dow);
  if (!working || daySlots.length === 0) return [];
  return windowsFromAvailabilitySlots(daySlots).filter(
    (w) => pickupInstantIso(date, w.start).getTime() > now.getTime(),
  );
}

export function deliveryCalendarFromSlots(
  slots: SlotRow[],
  workingDays: number[],
  fromDate: string,
  days: number,
  now: Date,
): DeliveryCalendarDay[] {
  const out: DeliveryCalendarDay[] = [];
  for (let i = 0; i < days; i++) {
    const date = addCalendarDaysIso(fromDate, i);
    out.push({ date, windows: slotWindowsOn(date, slots, workingDays, now) });
  }
  return out;
}

/** Teslim takvimi günü: yalnız çalışma slotları; kapasite yok (teslim makine harcamaz). */
export type DeliveryCalendarDay = { date: string; windows: TimeWindow[] };

export type DeliveryDayPick = { date: string; windows: TimeWindow[] };

/** Acil teslim penceresinin bitebileceği en geç an: alım başlangıcı + 24 sa. */
export function expressDeliveryDeadline(pickupDate: string, pickupStart: string): Date {
  return new Date(pickupInstantIso(pickupDate, pickupStart).getTime() + EXPRESS_HOURS * 3_600_000);
}

/**
 * BR-017: teslim gününü sistem seçer.
 * Normal: işlem süresinden sonraki (`baseDate`) ilk penceresi olan gün.
 * Acil: bitişi ≤ alım başlangıcı + 24 sa olan pencereler; alım penceresi bitmeden başlayan pencere olmaz.
 */
export function pickDeliveryDay(input: {
  baseDate: string;
  days: DeliveryCalendarDay[];
  express?: { pickupDate: string; pickupStart: string; pickupEnd: string };
}): DeliveryDayPick | null {
  const sorted = [...input.days].sort((a, b) => a.date.localeCompare(b.date));
  if (!input.express) {
    const hit = sorted.find((d) => d.date >= input.baseDate && d.windows.length > 0);
    return hit ? { date: hit.date, windows: hit.windows } : null;
  }
  const { pickupDate, pickupStart, pickupEnd } = input.express;
  const deadline = expressDeliveryDeadline(pickupDate, pickupStart).getTime();
  const earliest = pickupInstantIso(pickupDate, pickupEnd).getTime();
  let best: DeliveryDayPick | null = null;
  for (const day of sorted) {
    if (day.date < pickupDate) continue;
    const fits = day.windows.filter((w) => {
      const s = pickupInstantIso(day.date, w.start).getTime();
      const e = pickupInstantIso(day.date, w.end).getTime();
      return s >= earliest && e <= deadline;
    });
    // Yıkamaya en çok zaman tanıyan gün: sınır içindeki en geç gün.
    if (fits.length > 0) best = { date: day.date, windows: fits };
  }
  return best;
}
