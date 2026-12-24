"use client";

import { useEffect, useState } from "react";
import { readJson } from "@/lib/http/client";
import { parseCalendarDays, type CalendarDayDto } from "@/lib/calendar/parseCalendarResponse";
import { CALENDAR_COPY } from "@/lib/calendar/gapCopy";
import { isCalendarChipDisabled, toAppointmentWindow } from "@/lib/calendar/selection";
import type { AppointmentWindow, PackageId } from "@/lib/types";
import type { LaundrySize, OrderAddonLine } from "@/lib/laundryModel";

/** Teslim modu: sistem teslim gününü hesaplar, yalnız o günün pencereleri gösterilir (BR-017). */
export type DeliveryQuery = {
  pickup: AppointmentWindow;
  packageId: PackageId;
  size: LaundrySize;
  addons: OrderAddonLine[];
  express: boolean;
};

function deliveryQs(q: DeliveryQuery): URLSearchParams {
  const qs = new URLSearchParams({
    pickupDate: q.pickup.date,
    windowStart: q.pickup.windowStart,
    windowEnd: q.pickup.windowEnd,
    packageId: q.packageId,
    size: q.size,
  });
  const addons = q.addons.filter((a) => a.qty > 0).map((a) => `${a.addon}_${a.variant}:${a.qty}`);
  if (addons.length) qs.set("addons", addons.join(","));
  if (q.express) qs.set("express", "1");
  return qs;
}

/** D6: boy/ek değişince seçili teslim penceresi hâlâ açık mı? (seçimi gereksiz yere silmemek için) */
export async function deliveryWindowStillOpen(
  providerId: string,
  q: DeliveryQuery,
  value: AppointmentWindow,
): Promise<boolean> {
  try {
    const res = await fetch(
      `/api/providers/${encodeURIComponent(providerId)}/calendar?${deliveryQs(q).toString()}`,
    );
    const days = parseCalendarDays(await readJson(res));
    return days.some((d) =>
      d.windows.some(
        (w) =>
          !isCalendarChipDisabled(w) &&
          w.date === value.date &&
          w.start === value.windowStart &&
          w.end === value.windowEnd,
      ),
    );
  } catch {
    return false;
  }
}

/** O7: başka hizmet verene geçince önceki alım penceresi bu verende de seçilebilir mi? */
export async function pickupWindowStillOpen(
  providerId: string,
  value: AppointmentWindow,
  opts: { units: number; express: boolean },
): Promise<boolean> {
  try {
    const qs = new URLSearchParams({ units: String(opts.units) });
    if (opts.express) qs.set("express", "1");
    const res = await fetch(`/api/providers/${encodeURIComponent(providerId)}/calendar?${qs.toString()}`);
    const days = parseCalendarDays(await readJson(res));
    return days.some((d) =>
      d.windows.some(
        (w) =>
          !isCalendarChipDisabled(w) &&
          w.date === value.date &&
          w.start === value.windowStart &&
          w.end === value.windowEnd,
      ),
    );
  } catch {
    return false;
  }
}

/** D5: mobilde tooltip yok; kapalı pencerelerin nedeni satır olarak yazılır. */
function disabledReasonLines(windows: CalendarDayDto["windows"], fallback: string | null): string[] {
  const byReason = new Map<string, string[]>();
  for (const w of windows) {
    if (!isCalendarChipDisabled(w)) continue;
    const reason = w.reason ?? fallback;
    if (!reason) continue;
    byReason.set(reason, [...(byReason.get(reason) ?? []), `${w.start}–${w.end}`]);
  }
  return [...byReason.entries()].map(([reason, list]) => `${list.join(", ")}: ${reason}`);
}

function longDayTr(iso: string) {
  return new Date(`${iso}T12:00:00+03:00`).toLocaleDateString("tr-TR", {
    day: "numeric",
    month: "short",
    weekday: "long",
  });
}

export function AppointmentCalendar({
  providerId,
  title,
  minDate,
  maxDate,
  express,
  neededUnits,
  delivery,
  value,
  onPick,
}: {
  providerId: string;
  title: string;
  minDate?: string;
  maxDate?: string;
  express?: boolean;
  neededUnits?: number;
  delivery?: DeliveryQuery;
  value: AppointmentWindow | null;
  onPick: (w: AppointmentWindow) => void;
}) {
  const [days, setDays] = useState<CalendarDayDto[]>([]);
  const [ready, setReady] = useState(false);
  const [loadErr, setLoadErr] = useState(false);
  const [deliveryReason, setDeliveryReason] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const deliveryKey = delivery ? deliveryQs(delivery).toString() : "";

  useEffect(() => {
    let cancelled = false;
    setReady(false);
    setLoadErr(false);
    void (async () => {
      try {
        const qs = deliveryKey ? new URLSearchParams(deliveryKey) : new URLSearchParams();
        if (!deliveryKey) {
          if (express) qs.set("express", "1");
          if (neededUnits != null) qs.set("units", String(neededUnits));
        }
        const suffix = qs.toString() ? `?${qs.toString()}` : "";
        const res = await fetch(`/api/providers/${encodeURIComponent(providerId)}/calendar${suffix}`);
        const json = await readJson<{ data?: { reason?: unknown } }>(res);
        const next = parseCalendarDays(json);
        const reason = json.data && typeof json.data.reason === "string" ? json.data.reason : null;
        if (!cancelled) {
          setDays(next);
          setDeliveryReason(reason);
        }
      } catch {
        if (!cancelled) setLoadErr(true);
      } finally {
        if (!cancelled) setReady(true);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [providerId, express, neededUnits, deliveryKey, attempt]);

  const visible = days.filter((d) => (!minDate || d.date >= minDate) && (!maxDate || d.date <= maxDate));
  const selectable = visible.some((d) => d.windows.some((w) => !isCalendarChipDisabled(w)));
  const emptyReason = !selectable
    ? (deliveryReason ??
      visible.find((d) => d.reason)?.reason ??
      (delivery ? CALENDAR_COPY.noDelivery : express ? CALENDAR_COPY.expressTodayNone : CALENDAR_COPY.leadToday))
    : null;
  const deliveryDay = delivery && selectable ? visible.find((d) => d.windows.length > 0)?.date : undefined;

  if (!ready) return <p className="mt-3 text-xs text-[var(--muted)]">Takvim yükleniyor…</p>;
  if (loadErr) {
    return (
      <div className="mt-3 flex items-center gap-2 text-xs text-[var(--clay)]">
        <span>Takvim yüklenemedi.</span>
        <button
          type="button"
          onClick={() => setAttempt((n) => n + 1)}
          className="k-press rounded-full px-3 py-1 ring-1 ring-[var(--line)]"
        >
          Tekrar dene
        </button>
      </div>
    );
  }

  return (
    <div className="mt-3 space-y-3 pb-4">
      <h3 className="text-sm font-medium">{title}</h3>
      {deliveryDay ? (
        <p className="text-sm">
          Teslim günü: <span className="font-medium">{longDayTr(deliveryDay)}</span>{" "}
          <span className="text-xs text-[var(--muted)]">(sistem hesapladı)</span>
        </p>
      ) : null}
      {emptyReason ? <p className="text-xs text-[var(--clay)]">{emptyReason}</p> : null}
      {visible.map((day) => (
        <div key={day.date}>
          <p className="text-xs font-medium text-[var(--muted)]">
            {new Date(`${day.date}T12:00:00+03:00`).toLocaleDateString("tr-TR", {
              weekday: "short",
              day: "numeric",
              month: "short",
            })}
          </p>
          {day.status === "closed" || day.windows.length === 0 ? (
            <p className="mt-1 text-xs text-[var(--clay)]">{day.reason ?? CALENDAR_COPY.closed}</p>
          ) : (
            <>
              {day.reason && !day.windows.some((w) => !isCalendarChipDisabled(w)) ? (
                <p className="mt-1 text-xs text-[var(--clay)]">{day.reason}</p>
              ) : null}
              <div className="mt-1 flex flex-wrap gap-2">
                {day.windows.map((w) => {
                  const selected =
                    value?.date === w.date &&
                    value.windowStart === w.start &&
                    value.windowEnd === w.end;
                  const disabled = isCalendarChipDisabled(w);
                  const tone =
                    w.status === "full" || w.status === "closed"
                      ? "opacity-40 line-through"
                      : w.status === "low"
                        ? "ring-[var(--load-low)]"
                        : "ring-[var(--line)]";
                  return (
                    <button
                      key={`${w.date}-${w.start}`}
                      type="button"
                      disabled={disabled}
                      title={disabled ? (w.reason ?? day.reason ?? undefined) : undefined}
                      onClick={() => onPick(toAppointmentWindow(w))}
                      className={`k-chip min-h-9 rounded-full px-3 py-1.5 text-xs ring-1 ${tone} ${
                        selected ? "bg-[var(--teal)] text-white ring-[var(--teal)]" : ""
                      } ${disabled ? "cursor-not-allowed bg-[var(--paper)]" : ""}`}
                    >
                      {w.start}–{w.end}
                    </button>
                  );
                })}
              </div>
              {day.windows.some((w) => !isCalendarChipDisabled(w))
                ? disabledReasonLines(day.windows, day.reason).map((line) => (
                    <p key={line} className="mt-1 text-[11px] text-[var(--muted)]">
                      {line}
                    </p>
                  ))
                : null}
            </>
          )}
        </div>
      ))}
    </div>
  );
}
