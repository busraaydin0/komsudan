"use client";

import { useEffect, useRef, useState } from "react";
import { REPORT_REASONS, REPORT_REASON_LABELS, type ReportReason } from "@/lib/userControls";
import { blockProvider, reportProvider } from "@/lib/userControlsApi";
import { useBackClose } from "@/lib/useBackClose";

/** Hizmet veren kartında "⋯": şikâyet et (form) ve engelle (onay). */
export function ProviderSafetyMenu({
  providerId,
  providerName,
  onBlocked,
}: {
  providerId: string;
  providerName: string;
  onBlocked: () => void;
}) {
  const [mode, setMode] = useState<"closed" | "menu" | "report" | "block">("closed");
  const [reason, setReason] = useState<ReportReason | "">("");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");

  function close() {
    setMode("closed");
    setReason("");
    setNote("");
  }

  // Bilgi notu bir süre sonra kendiliğinden kaybolur (paket kartının üstünde asılı kalmasın).
  useEffect(() => {
    if (!msg || mode !== "closed") return;
    const t = window.setTimeout(() => setMsg(""), 4500);
    return () => window.clearTimeout(t);
  }, [msg, mode]);

  // Telefonun geri tuşu menüyü kapatır (paket ekranından çıkmaz).
  useBackClose(mode !== "closed", close);

  // Menünün dışına dokununca kapanır (yalnız açılır menüde; form yarım kalmasın diye şikâyet/engelde değil).
  const root = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (mode !== "menu") return;
    function onDown(e: PointerEvent) {
      if (root.current && !root.current.contains(e.target as Node)) setMode("closed");
    }
    document.addEventListener("pointerdown", onDown);
    return () => document.removeEventListener("pointerdown", onDown);
  }, [mode]);

  async function submitReport() {
    if (!reason) return;
    setBusy(true);
    setMsg("");
    try {
      await reportProvider({ providerId, reason, note });
      close();
      setMsg("Şikâyetin yönetime iletildi. Teşekkürler.");
    } catch (e) {
      setMsg(e instanceof Error ? e.message : "Şikâyet gönderilemedi.");
    } finally {
      setBusy(false);
    }
  }

  async function confirmBlock() {
    setBusy(true);
    setMsg("");
    try {
      await blockProvider(providerId);
      close();
      onBlocked();
    } catch (e) {
      setMsg(e instanceof Error ? e.message : "Engellenemedi.");
      setBusy(false);
    }
  }

  return (
    <div ref={root} className="relative">
      <button
        type="button"
        aria-label="Diğer seçenekler"
        aria-expanded={mode !== "closed"}
        onClick={() => setMode(mode === "closed" ? "menu" : "closed")}
        className="k-press grid h-10 w-10 place-items-center rounded-full text-lg leading-none text-[var(--muted)] ring-1 ring-[var(--line)]"
      >
        ⋯
      </button>
      {mode !== "closed" && (
        <div className="absolute right-0 top-12 z-20 w-72 rounded-2xl bg-[var(--card)] p-3 shadow-[var(--shadow-pop)] ring-1 ring-[var(--line)]">
          {mode === "menu" && (
            <div className="grid">
              <button type="button" onClick={() => setMode("report")} className="min-h-11 rounded-xl px-2 py-2 text-left text-sm">
                Şikâyet et
              </button>
              <button
                type="button"
                onClick={() => setMode("block")}
                className="min-h-11 rounded-xl px-2 py-2 text-left text-sm text-[var(--load-full)]"
              >
                Engelle
              </button>
            </div>
          )}
          {mode === "report" && (
            <div>
              <p className="text-sm font-medium">{providerName} için şikâyet</p>
              <div className="mt-2 grid gap-1">
                {REPORT_REASONS.map((r) => (
                  <label key={r} className="flex min-h-9 items-center gap-2 text-sm">
                    <input type="radio" name="report-reason" checked={reason === r} onChange={() => setReason(r)} />
                    {REPORT_REASON_LABELS[r]}
                  </label>
                ))}
              </div>
              <textarea
                value={note}
                onChange={(e) => setNote(e.target.value.slice(0, 500))}
                rows={3}
                placeholder="Kısaca ne oldu? (isteğe bağlı)"
                className="mt-2 w-full rounded-xl bg-[var(--paper)] px-3 py-2 text-sm ring-1 ring-[var(--line)] outline-none focus:ring-[var(--teal)]"
              />
              <div className="mt-2 flex gap-2">
                <button
                  type="button"
                  disabled={busy || !reason}
                  onClick={() => void submitReport()}
                  className="k-press flex-1 rounded-full bg-[var(--ink)] py-2 text-sm font-medium text-[var(--paper)] disabled:opacity-50"
                >
                  {busy ? "Gönderiliyor…" : "Gönder"}
                </button>
                <button type="button" onClick={close} className="min-h-10 px-3 text-xs text-[var(--muted)]">
                  Vazgeç
                </button>
              </div>
            </div>
          )}
          {mode === "block" && (
            <div>
              <p className="text-sm font-medium">{providerName} engellensin mi?</p>
              <p className="mt-1 text-xs text-[var(--muted)]">
                Listende görünmez, yeni sipariş veremezsin. Açık siparişin ve yazışması sürer. Hesap ekranından
                kaldırabilirsin.
              </p>
              <div className="mt-2 flex gap-2">
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void confirmBlock()}
                  className="k-press flex-1 rounded-full bg-[var(--load-full)] py-2 text-sm font-medium text-white disabled:opacity-50"
                >
                  {busy ? "Engelleniyor…" : "Engelle"}
                </button>
                <button type="button" onClick={close} className="min-h-10 px-3 text-xs text-[var(--muted)]">
                  Vazgeç
                </button>
              </div>
            </div>
          )}
        </div>
      )}
      {msg && mode === "closed" && (
        <p role="status" className="absolute right-0 top-12 z-20 w-60 rounded-xl bg-[var(--card)] px-3 py-2 text-xs ring-1 ring-[var(--line)]">
          {msg}
        </p>
      )}
    </div>
  );
}
