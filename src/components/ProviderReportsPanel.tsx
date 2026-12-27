"use client";

import { useEffect, useState } from "react";
import type { ReportStatus } from "@/lib/userControls";
import { fetchAdminReports, patchAdminReport, type AdminProviderReport } from "@/lib/userControlsApi";

const STATUS_LABEL: Record<ReportStatus, string> = {
  open: "Açık",
  reviewed: "İncelendi",
  dismissed: "Yersiz bulundu",
};

/** Yönetim masası: müşterilerin hizmet veren şikâyetleri. */
export function ProviderReportsPanel() {
  const [reports, setReports] = useState<AdminProviderReport[] | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [err, setErr] = useState("");

  useEffect(() => {
    void fetchAdminReports()
      .then(setReports)
      .catch((e: unknown) => {
        setReports([]);
        setErr(e instanceof Error ? e.message : "Şikâyetler alınamadı.");
      });
  }, []);

  async function mark(id: string, status: ReportStatus) {
    setBusyId(id);
    setErr("");
    try {
      setReports(await patchAdminReport(id, status));
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Güncellenemedi.");
    } finally {
      setBusyId(null);
    }
  }

  if (reports === null) return <div className="k-skel mt-6 h-20 rounded-3xl" />;

  return (
    <section className="k-rise mt-8">
      <h2 className="font-[family-name:var(--font-display)] text-xl">Hizmet veren şikâyetleri</h2>
      {err ? <p className="mt-2 text-sm text-[var(--clay)]">{err}</p> : null}
      {reports.length === 0 ? (
        <p className="mt-2 text-sm text-[var(--muted)]">Şikâyet yok.</p>
      ) : (
        <ul className="mt-3 space-y-2">
          {reports.map((r) => (
            <li key={r.id} className="rounded-3xl bg-[var(--card)] p-4 ring-1 ring-[var(--line)]">
              <div className="flex items-start justify-between gap-2">
                <p className="text-sm font-medium">
                  {r.providerName} · {r.reasonLabel}
                </p>
                <span
                  className={`shrink-0 rounded-full px-2 py-0.5 text-[11px] font-medium ${
                    r.status === "open" ? "bg-[var(--clay)]/15 text-[var(--clay)]" : "text-[var(--muted)] ring-1 ring-[var(--line)]"
                  }`}
                >
                  {STATUS_LABEL[r.status]}
                </span>
              </div>
              {r.note ? <p className="mt-1 text-sm">{r.note}</p> : null}
              <p className="mt-1 text-xs text-[var(--muted)]">
                {r.reporterName} ·{" "}
                {new Date(r.createdAt).toLocaleString("tr-TR", {
                  timeZone: "Europe/Istanbul",
                  day: "numeric",
                  month: "short",
                  hour: "2-digit",
                  minute: "2-digit",
                })}
              </p>
              {r.status === "open" ? (
                <div className="mt-3 flex gap-2 text-xs">
                  <button
                    type="button"
                    disabled={busyId === r.id}
                    onClick={() => void mark(r.id, "reviewed")}
                    className="k-press min-h-9 rounded-full bg-[var(--teal)] px-3 font-medium text-white disabled:opacity-50"
                  >
                    İncelendi
                  </button>
                  <button
                    type="button"
                    disabled={busyId === r.id}
                    onClick={() => void mark(r.id, "dismissed")}
                    className="k-press min-h-9 rounded-full px-3 text-[var(--muted)] ring-1 ring-[var(--line)] disabled:opacity-50"
                  >
                    Yersiz
                  </button>
                </div>
              ) : null}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
