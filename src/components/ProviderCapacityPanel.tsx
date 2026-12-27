"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { readJson, unwrapEnvelope } from "@/lib/http/client";
import { halfUnitsToMachines } from "@/lib/laundryModel";
import { checkCapacityForm } from "@/lib/capacity/capacityForm";

const DAY_LABELS = ["Pzt", "Sal", "Çar", "Per", "Cum", "Cmt", "Paz"];
const DEFAULT_HOURS = { startTime: "10:00", endTime: "20:00" };

type CapacityDto = {
  configured: boolean;
  halfUnitsPerDay: number;
  workingDays: number[];
  maxUnitsPerOrder: number;
  expressQuota: number;
  express: boolean;
};

type PickupHour = { dayOfWeek: number; startTime: string; endTime: string };

async function fetchCapacity(): Promise<CapacityDto> {
  const data = unwrapEnvelope(
    await readJson<{ data?: { capacity: CapacityDto }; capacity?: CapacityDto }>(
      await fetch("/api/providers/me/capacity", { credentials: "same-origin" }),
    ),
  );
  if (!data.capacity) throw new Error("Kapasite bilgisi alınamadı.");
  return data.capacity;
}

async function saveCapacity(body: Omit<CapacityDto, "configured">): Promise<CapacityDto> {
  const data = unwrapEnvelope(
    await readJson<{ data?: { capacity: CapacityDto }; capacity?: CapacityDto }>(
      await fetch("/api/providers/me/capacity", {
        method: "PUT",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      }),
    ),
  );
  return data.capacity!;
}

async function fetchPickupHours(): Promise<PickupHour[]> {
  const data = unwrapEnvelope(
    await readJson<{ data?: { hours: PickupHour[] }; hours?: PickupHour[] }>(
      await fetch("/api/providers/me/availability", { credentials: "same-origin" }),
    ),
  );
  return data.hours ?? [];
}

async function savePickupHours(hours: PickupHour[]): Promise<PickupHour[]> {
  const data = unwrapEnvelope(
    await readJson<{ data?: { hours: PickupHour[] }; hours?: PickupHour[] }>(
      await fetch("/api/providers/me/availability", {
        method: "PUT",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ hours }),
      }),
    ),
  );
  return data.hours ?? [];
}

function machinesText(halfUnits: number) {
  return String(halfUnitsToMachines(halfUnits)).replace(".", ",");
}

/** Gün başına tek aralık: aynı günün slotlarını en erken başlangıç – en geç bitiş olarak birleştirir. */
function hoursByDay(list: PickupHour[]): Record<number, { startTime: string; endTime: string }> {
  const out: Record<number, { startTime: string; endTime: string }> = {};
  for (const h of list) {
    const cur = out[h.dayOfWeek];
    out[h.dayOfWeek] = cur
      ? {
          startTime: h.startTime < cur.startTime ? h.startTime : cur.startTime,
          endTime: h.endTime > cur.endTime ? h.endTime : cur.endTime,
        }
      : { startTime: h.startTime, endTime: h.endTime };
  }
  return out;
}

export function ProviderCapacityPanel({
  onSaved,
  onConfigured,
}: {
  onSaved?: () => void;
  /** Kapasite kayıtlı mı (masanın üstündeki "son adım" uyarısı için). */
  onConfigured?: (configured: boolean) => void;
}) {
  const [loadState, setLoadState] = useState<"loading" | "ready" | "error">("loading");
  const [configured, setConfigured] = useState(true);
  const [dailyText, setDailyText] = useState("3");
  const [quotaText, setQuotaText] = useState("0");
  const [express, setExpress] = useState(false);
  const [workingDays, setWorkingDays] = useState<number[]>([1, 2, 3, 4, 5, 6]);
  const [maxUnitsPerOrder, setMaxUnitsPerOrder] = useState(10);
  const [touched, setTouched] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [ok, setOk] = useState("");
  const [hours, setHours] = useState<Record<number, { startTime: string; endTime: string }>>({});
  const [hoursOpen, setHoursOpen] = useState(false);
  const [hoursBusy, setHoursBusy] = useState(false);
  const [hoursMsg, setHoursMsg] = useState<{ ok: boolean; text: string } | null>(null);

  // Geri çağrı her çizimde yeni olabilir; yükleme etkisini yeniden tetiklemesin diye ref'te tutulur.
  const onConfiguredRef = useRef(onConfigured);
  useEffect(() => {
    onConfiguredRef.current = onConfigured;
  }, [onConfigured]);

  const apply = useCallback(
    (c: CapacityDto) => {
      setConfigured(c.configured);
      onConfiguredRef.current?.(c.configured);
      setDailyText(machinesText(c.halfUnitsPerDay));
      setExpress(c.express);
      setQuotaText(c.expressQuota > 0 ? machinesText(c.expressQuota) : c.express ? "" : "0,5");
      setWorkingDays(c.workingDays);
      setMaxUnitsPerOrder(c.maxUnitsPerOrder);
    },
    [],
  );

  const load = useCallback(async () => {
    setLoadState("loading");
    setErr("");
    try {
      const [c, h] = await Promise.all([fetchCapacity(), fetchPickupHours().catch(() => [])]);
      apply(c);
      setHours(hoursByDay(h));
      setLoadState("ready");
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Kapasite bilgisi alınamadı.");
      setLoadState("error");
    }
  }, [apply]);

  useEffect(() => {
    void load();
  }, [load]);

  const check = checkCapacityForm({ machinesText: dailyText, quotaText, express });

  function toggleDay(iso: number) {
    setOk("");
    setWorkingDays((prev) => {
      const has = prev.includes(iso);
      return has ? prev.filter((d) => d !== iso) : [...prev, iso].sort();
    });
  }

  async function save() {
    setTouched(true);
    setErr("");
    setOk("");
    if (check.dailyError || check.quotaError || check.halfUnitsPerDay == null) return;
    if (workingDays.length === 0) {
      setErr("En az bir çalışma günü seç; hiç gün seçmezsen sipariş gelmez.");
      return;
    }
    setBusy(true);
    try {
      const saved = await saveCapacity({
        halfUnitsPerDay: check.halfUnitsPerDay,
        workingDays,
        maxUnitsPerOrder,
        expressQuota: check.expressQuota,
        express,
      });
      apply(saved);
      setHours(hoursByDay(await fetchPickupHours().catch(() => [])));
      setTouched(false);
      setOk(
        configured
          ? "Kapasite kaydedildi. Müşteriler takvimde doluluğunu görür."
          : "Kapasite kaydedildi. Artık haritada görünüyorsun; müşteriler takvimde doluluğunu görür.",
      );
      onSaved?.();
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Kaydedilemedi, tekrar dene.");
    } finally {
      setBusy(false);
    }
  }

  async function saveHours() {
    setHoursMsg(null);
    const list: PickupHour[] = workingDays.map((d) => ({ dayOfWeek: d, ...(hours[d] ?? DEFAULT_HOURS) }));
    const bad = list.find((h) => h.endTime <= h.startTime);
    if (bad) {
      setHoursMsg({ ok: false, text: `${DAY_LABELS[bad.dayOfWeek - 1]}: bitiş başlangıçtan sonra olmalı.` });
      return;
    }
    setHoursBusy(true);
    try {
      setHours(hoursByDay(await savePickupHours(list)));
      setHoursMsg({ ok: true, text: "Alım saatleri kaydedildi." });
      onSaved?.();
    } catch (e) {
      setHoursMsg({ ok: false, text: e instanceof Error ? e.message : "Alım saatleri kaydedilemedi." });
    } finally {
      setHoursBusy(false);
    }
  }

  if (loadState === "loading") {
    return <div className="k-skel mt-3 h-72 rounded-3xl" aria-label="Kapasite yükleniyor" />;
  }

  const showErrors = touched || dailyText.trim() !== "";
  const normalLeft = check.normalLeftMachines;

  return (
    <div className="k-rise mt-3 rounded-3xl bg-[var(--card)] p-4 ring-1 ring-[var(--line)]">
      <p className="text-[11px] font-medium tracking-[0.14em] text-[var(--teal)] uppercase">Kapasite</p>
      {loadState === "error" ? (
        <div className="mt-2 rounded-2xl bg-[var(--sand)] px-3 py-2 text-sm text-[var(--clay)]">
          {err || "Kapasite bilgisi alınamadı."}{" "}
          <button type="button" onClick={() => void load()} className="k-press underline">
            Tekrar dene
          </button>
        </div>
      ) : !configured ? (
        <p className="mt-2 rounded-2xl bg-[var(--clay)] px-3 py-2 text-sm text-white">
          Kapasiteni kaydetmeden haritada görünmezsin. Aşağıdaki önerilen değerleri kontrol edip “Kapasiteyi kaydet”e
          bas.
        </p>
      ) : null}
      <p className="mt-2 text-xs leading-snug text-[var(--muted)]">
        Günde kaç makine yıkayabilirsin? Küçük ≈ ½, Orta ≈ 1, Büyük ≈ 2 makine.
      </p>
      <label className="mt-3 block text-sm">
        Günlük makine sayısı
        <input
          inputMode="decimal"
          value={dailyText}
          onChange={(e) => {
            setDailyText(e.target.value.replace(/[^\d.,]/g, "").slice(0, 4));
            setOk("");
          }}
          onBlur={() => {
            if (check.halfUnitsPerDay != null) setDailyText(machinesText(check.halfUnitsPerDay));
          }}
          className="mt-1 w-full rounded-xl bg-[var(--paper)] px-3 py-2 ring-1 ring-[var(--line)]"
        />
      </label>
      {showErrors && check.dailyError ? <p className="mt-1 text-xs text-[var(--clay)]">{check.dailyError}</p> : null}

      <p className="mt-4 text-sm font-medium">Hangi günler yıkarsın?</p>
      <p className="mt-1 text-xs leading-snug text-[var(--muted)]">Sadece seçtiğin günler sipariş gelir.</p>
      <div className="mt-2 flex flex-wrap gap-2">
        {DAY_LABELS.map((label, i) => {
          const iso = i + 1;
          const on = workingDays.includes(iso);
          return (
            <button
              key={iso}
              type="button"
              aria-pressed={on}
              onClick={() => toggleDay(iso)}
              className={`k-chip min-h-9 rounded-full px-3 py-1.5 text-xs ring-1 ${on ? "bg-[var(--ink)] text-[var(--paper)] ring-[var(--ink)]" : "ring-[var(--line)]"}`}
            >
              {label}
            </button>
          );
        })}
      </div>
      {workingDays.length === 0 ? (
        <p role="alert" className="mt-1 text-xs text-[var(--clay)]">
          En az bir çalışma günü seç; hiç gün seçmezsen sipariş gelmez.
        </p>
      ) : null}

      <div className="mt-4 rounded-2xl bg-[var(--paper)] p-3 ring-1 ring-[var(--line)]">
        <label className="flex items-center justify-between gap-3 text-sm">
          <span>
            Acil teslim sunuyorum
            <span className="block text-xs text-[var(--muted)]">24 saatte teslim; müşteri fazladan öder.</span>
          </span>
          <input
            type="checkbox"
            checked={express}
            onChange={(e) => {
              setExpress(e.target.checked);
              if (e.target.checked && !quotaText.trim()) setQuotaText("0,5");
              setOk("");
            }}
            className="h-5 w-5 accent-[var(--teal)]"
          />
        </label>
        {express && (
          <>
            <label className="mt-3 block text-sm">
              Acil işlere ayırdığın makine (gün)
              <input
                inputMode="decimal"
                value={quotaText}
                onChange={(e) => {
                  setQuotaText(e.target.value.replace(/[^\d.,]/g, "").slice(0, 4));
                  setOk("");
                }}
                className="mt-1 w-full rounded-xl bg-[var(--card)] px-3 py-2 ring-1 ring-[var(--line)]"
              />
            </label>
            {check.quotaError ? <p className="mt-1 text-xs text-[var(--clay)]">{check.quotaError}</p> : null}
            <p className="mt-1 text-xs leading-snug text-[var(--muted)]">
              Bu makineler yalnız acil işlere ayrılır; boş kalsa da normal siparişe verilmez.
            </p>
          </>
        )}
      </div>
      {normalLeft != null && (
        <p className={`mt-2 text-sm ${normalLeft <= 0 ? "text-[var(--clay)]" : "text-[var(--muted)]"}`}>
          Normal siparişlere kalan:{" "}
          <span className="font-medium tabular-nums">{String(normalLeft).replace(".", ",")} makine/gün</span>
          {normalLeft <= 0 ? " — normal sipariş alamazsın." : ""}
        </p>
      )}

      <label className="mt-4 block text-sm">
        Tek siparişte en fazla kaç makine alırsın?
        <select
          value={maxUnitsPerOrder}
          onChange={(e) => {
            setMaxUnitsPerOrder(Number(e.target.value));
            setOk("");
          }}
          className="mt-1 w-full rounded-xl bg-[var(--paper)] px-3 py-2 ring-1 ring-[var(--line)]"
        >
          {[
            { n: 1, label: "½ makine" },
            { n: 2, label: "1 makine" },
            { n: 4, label: "2 makine" },
            { n: 6, label: "3 makine" },
            { n: 8, label: "4 makine" },
            { n: 10, label: "5 makine" },
          ].map(({ n, label }) => (
            <option key={n} value={n}>
              {label}
            </option>
          ))}
        </select>
      </label>
      <p className="mt-1 text-xs leading-snug text-[var(--muted)]">Bundan büyük sipariş sana gelmez.</p>
      {loadState === "ready" && err ? <p className="mt-2 text-xs text-[var(--clay)]">{err}</p> : null}
      {ok ? <p className="mt-2 text-xs text-[var(--teal)]">{ok}</p> : null}
      <button
        type="button"
        disabled={
          busy || loadState !== "ready" || workingDays.length === 0 || Boolean(check.dailyError || check.quotaError)
        }
        onClick={() => void save()}
        className={`k-press mt-4 w-full rounded-2xl py-3 text-sm font-medium disabled:opacity-50 ${
          configured ? "bg-[var(--ink)] text-[var(--paper)]" : "bg-[var(--clay)] text-white"
        }`}
      >
        {busy ? "Kaydediliyor…" : "Kapasiteyi kaydet"}
      </button>

      {loadState === "ready" && (
        <div className="mt-4 border-t border-[var(--line)] pt-3">
          <button
            type="button"
            aria-expanded={hoursOpen}
            onClick={() => setHoursOpen((v) => !v)}
            className="k-press flex w-full items-center justify-between text-left text-sm font-medium"
          >
            Alım saatleri
            <span className="text-xs font-normal text-[var(--muted)]">{hoursOpen ? "Kapat" : "Düzenle"}</span>
          </button>
          {hoursOpen && (
            <div className="mt-2 space-y-2">
              <p className="text-xs text-[var(--muted)]">
                Müşteri alım penceresini bu saatlerden 2 saatlik dilimlerle seçer. Yalnız çalışma günlerin listelenir.
              </p>
              {workingDays.map((d) => {
                const h = hours[d] ?? DEFAULT_HOURS;
                return (
                  <div key={d} className="flex items-center gap-2 text-sm">
                    <span className="w-10 text-[var(--muted)]">{DAY_LABELS[d - 1]}</span>
                    <input
                      type="time"
                      step={3600}
                      value={h.startTime}
                      aria-label={`${DAY_LABELS[d - 1]} başlangıç`}
                      onChange={(e) => setHours((prev) => ({ ...prev, [d]: { ...h, startTime: e.target.value } }))}
                      className="rounded-lg bg-[var(--paper)] px-2 py-1 ring-1 ring-[var(--line)]"
                    />
                    <span>–</span>
                    <input
                      type="time"
                      step={3600}
                      value={h.endTime}
                      aria-label={`${DAY_LABELS[d - 1]} bitiş`}
                      onChange={(e) => setHours((prev) => ({ ...prev, [d]: { ...h, endTime: e.target.value } }))}
                      className="rounded-lg bg-[var(--paper)] px-2 py-1 ring-1 ring-[var(--line)]"
                    />
                  </div>
                );
              })}
              {hoursMsg ? (
                <p className={`text-xs ${hoursMsg.ok ? "text-[var(--teal)]" : "text-[var(--clay)]"}`}>{hoursMsg.text}</p>
              ) : null}
              <button
                type="button"
                disabled={hoursBusy}
                onClick={() => void saveHours()}
                className="k-press w-full rounded-2xl py-2.5 text-sm ring-1 ring-[var(--line)] disabled:opacity-50"
              >
                {hoursBusy ? "Kaydediliyor…" : "Alım saatlerini kaydet"}
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
